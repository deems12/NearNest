"""Reusable OpenStreetMap-compatible geospatial service layer.

Supports:
- Nominatim (forward geocoding & reverse geocoding)
- Overpass API (real nearby places and facilities with fallback mirror)
- OSRM (driving / walking / cycling routes with geometry and travel duration)

Strictly follows attribution, caching, and rate-limit policies.
Never returns fabricated business listings.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.config import get_settings
from app.models.categories import (
    CATEGORY_MAP,
    infer_category_from_osm_tags,
    resolve_osm_tags,
)
from app.schemas.common import (
    DirectionsResponse,
    GeocodeResult,
    PlaceItem,
    ReverseGeocodeResponse,
    RouteStep,
)
from app.services.cache_and_limits import (
    directions_cache,
    geocode_cache,
    nominatim_throttler,
    osrm_throttler,
    overpass_cache,
    overpass_throttler,
    place_detail_cache,
    reverse_geocode_cache,
)
from app.services.geo import haversine_km

logger = logging.getLogger(__name__)


def _headers() -> Dict[str, str]:
    settings = get_settings()
    return {
        "User-Agent": settings.osm_user_agent,
        "Accept": "application/json",
    }


def _format_address(tags: Dict[str, str]) -> Optional[str]:
    parts: List[str] = []
    if tags.get("addr:housenumber") and tags.get("addr:street"):
        parts.append(f"{tags['addr:housenumber']} {tags['addr:street']}")
    elif tags.get("addr:street"):
        parts.append(tags["addr:street"])
    elif tags.get("addr:full"):
        parts.append(tags["addr:full"])

    for key in ("addr:suburb", "addr:neighbourhood", "addr:district", "addr:city", "addr:state", "addr:postcode"):
        val = tags.get(key)
        if val and val not in parts:
            parts.append(val)
    return ", ".join(parts) if parts else None


def _short_address_from_nominatim(address: Dict[str, Any], fallback: str) -> str:
    keys = ["neighbourhood", "suburb", "road", "city_district", "city", "town", "village", "state"]
    parts: List[str] = []
    for k in keys:
        v = address.get(k)
        if v and v not in parts:
            parts.append(str(v))
        if len(parts) >= 3:
            break
    return ", ".join(parts) if parts else fallback.split(",")[0]


def _element_to_place(el: Dict[str, Any], origin_lat: float, origin_lon: float) -> Optional[PlaceItem]:
    tags: Dict[str, str] = el.get("tags") or {}
    el_type = el.get("type", "node")
    el_id = el.get("id")
    if el_id is None:
        return None

    lat = el.get("lat")
    lon = el.get("lon")
    if lat is None or lon is None:
        center = el.get("center") or {}
        lat = center.get("lat")
        lon = center.get("lon")
    if lat is None or lon is None:
        return None

    cat_id, sub_id, sub_label = infer_category_from_osm_tags(tags)
    cat_obj = CATEGORY_MAP.get(cat_id)
    cat_label = cat_obj.name if cat_obj else cat_id.replace("_", " ").title()

    name = tags.get("name") or tags.get("name:en") or tags.get("brand") or tags.get("operator")
    if not name:
        # Skip completely unnamed items except useful facilities like ATMs, fuel, bus stops, parking
        if tags.get("amenity") in {"atm", "fuel", "parking", "charging_station"} or tags.get("highway") == "bus_stop":
            name = sub_label
        else:
            return None

    phone = tags.get("phone") or tags.get("contact:phone") or tags.get("contact:mobile")
    website = tags.get("website") or tags.get("contact:website") or tags.get("url")
    if website and not website.startswith(("http://", "https://")):
        website = f"https://{website}"

    dist = haversine_km(origin_lat, origin_lon, float(lat), float(lon))
    place_id = f"osm:{el_type}:{el_id}"

    place = PlaceItem(
        id=place_id,
        osmType=el_type,
        osmId=int(el_id),
        source="openstreetmap",
        verified=False,
        name=name,
        category=cat_id,
        categoryLabel=cat_label,
        subcategory=sub_id,
        subcategoryLabel=sub_label,
        lat=float(lat),
        lon=float(lon),
        distanceKm=dist,
        address=_format_address(tags),
        phone=phone,
        website=website,
        openingHours=tags.get("opening_hours"),
        cuisine=tags.get("cuisine"),
        operator=tags.get("operator") or tags.get("brand"),
        wheelchair=tags.get("wheelchair"),
        emergency=tags.get("emergency"),
        description=tags.get("description"),
        priceRange=None,
        rating=None,  # Strictly do not invent ratings for OSM places
        reviewCount=0,
        photos=[],
        tags={k: v for k, v in tags.items() if k in {
            "amenity", "shop", "tourism", "healthcare", "craft", "office",
            "highway", "railway", "cuisine", "opening_hours", "wheelchair",
            "emergency", "brand", "operator", "drive_through", "takeaway",
            "delivery", "internet_access", "fee", "capacity", "socket:type2",
        }},
        attribution="© OpenStreetMap contributors",
    )
    place_detail_cache[place_id] = place
    return place


def _build_overpass_query(
    lat: float,
    lon: float,
    radius_meters: int,
    osm_tags: List[Tuple[str, str]],
    name_filter: Optional[str] = None,
    limit: int = 80,
) -> str:
    clauses: List[str] = []
    if name_filter:
        safe = name_filter.replace('"', "").replace("\\", "").strip()
        if safe:
            clauses.append(f'nwr["name"~"{safe}",i](around:{radius_meters},{lat:.6f},{lon:.6f});')
    for k, v in osm_tags:
        if name_filter:
            safe = name_filter.replace('"', "").replace("\\", "").strip()
            clauses.append(f'nwr["{k}"="{v}"]["name"~"{safe}",i](around:{radius_meters},{lat:.6f},{lon:.6f});')
        else:
            clauses.append(f'nwr["{k}"="{v}"](around:{radius_meters},{lat:.6f},{lon:.6f});')

    body = "\n  ".join(clauses)
    return f"""[out:json][timeout:20];
(
  {body}
);
out center tags {limit};"""


async def fetch_nearby_osm(
    lat: float,
    lon: float,
    radius_km: float = 5.0,
    category: Optional[str] = None,
    subcategory: Optional[str] = None,
    query: Optional[str] = None,
    limit: int = 60,
) -> Tuple[List[PlaceItem], bool, List[str]]:
    """Query Overpass API for real nearby OpenStreetMap places.

    Returns (places, was_cached, warnings).
    """
    settings = get_settings()
    # Bucket coords to ~110m so nearby refreshes hit the cache and protect public Overpass servers
    cache_key = (
        round(lat, 3),
        round(lon, 3),
        round(radius_km, 1),
        (category or "all").lower(),
        (subcategory or "").lower(),
        (query or "").strip().lower(),
        limit,
    )
    if cache_key in overpass_cache:
        cached_places: List[PlaceItem] = overpass_cache[cache_key]
        # Recalculate exact distances relative to caller's exact coords
        updated = [
            p.model_copy(update={"distanceKm": haversine_km(lat, lon, p.lat, p.lon)})
            for p in cached_places
        ]
        updated.sort(key=lambda p: p.distanceKm if p.distanceKm is not None else 9999)
        return updated, True, []

    osm_tags = resolve_osm_tags(category, subcategory) if (category or subcategory or not query) else []
    radius_meters = int(max(300, min(radius_km, 20.0) * 1000))
    ql = _build_overpass_query(
        lat=lat,
        lon=lon,
        radius_meters=radius_meters,
        osm_tags=osm_tags,
        name_filter=query,
        limit=min(max(limit, 15), 120),
    )

    warnings: List[str] = []
    endpoints = [settings.osm_overpass_url, settings.osm_overpass_fallback_url]
    data: Optional[Dict[str, Any]] = None

    await overpass_throttler.wait()
    async with httpx.AsyncClient(timeout=settings.http_timeout_seconds, headers=_headers()) as client:
        for idx, endpoint in enumerate(endpoints):
            if not endpoint:
                continue
            try:
                resp = await client.post(endpoint, data={"data": ql})
                if resp.status_code == 200:
                    data = resp.json()
                    if idx > 0:
                        warnings.append("Served from fallback OpenStreetMap Overpass mirror.")
                    break
                logger.warning("Overpass endpoint %s returned %s", endpoint, resp.status_code)
            except Exception as exc:
                logger.warning("Overpass endpoint %s error: %s", endpoint, exc)

    if data is None:
        return [], False, [
            "OpenStreetMap Overpass servers are temporarily busy or unreachable. Please retry in a moment."
        ]

    seen_ids: set[str] = set()
    places: List[PlaceItem] = []
    for el in data.get("elements", []):
        item = _element_to_place(el, lat, lon)
        if item and item.id not in seen_ids:
            seen_ids.add(item.id)
            places.append(item)

    places.sort(key=lambda p: p.distanceKm if p.distanceKm is not None else 9999)
    overpass_cache[cache_key] = places
    return places[:limit], False, warnings


async def fetch_osm_place_by_id(place_id: str) -> Optional[PlaceItem]:
    """Retrieve details for an OSM place id formatted as 'osm:{node|way|relation}:{id}'."""
    if place_id in place_detail_cache:
        return place_detail_cache[place_id]

    parts = place_id.split(":")
    if len(parts) != 3 or parts[0] != "osm" or parts[1] not in {"node", "way", "relation"}:
        return None
    el_type, el_id = parts[1], parts[2]
    if not el_id.isdigit():
        return None

    settings = get_settings()
    ql = f"[out:json][timeout:15]; {el_type}({el_id}); out center tags;"
    await overpass_throttler.wait()
    async with httpx.AsyncClient(timeout=settings.http_timeout_seconds, headers=_headers()) as client:
        for endpoint in (settings.osm_overpass_url, settings.osm_overpass_fallback_url):
            if not endpoint:
                continue
            try:
                resp = await client.post(endpoint, data={"data": ql})
                if resp.status_code == 200:
                    elements = resp.json().get("elements", [])
                    if elements:
                        el = elements[0]
                        lat = el.get("lat") or (el.get("center") or {}).get("lat") or 0.0
                        lon = el.get("lon") or (el.get("center") or {}).get("lon") or 0.0
                        item = _element_to_place(el, float(lat), float(lon))
                        if item:
                            item.distanceKm = None
                            return item
            except Exception as exc:
                logger.warning("Overpass detail fetch failed on %s: %s", endpoint, exc)
    return None


async def geocode_search(query: str, limit: int = 6) -> List[GeocodeResult]:
    """Forward geocode an address or location query using Nominatim."""
    clean = query.strip()
    if len(clean) < 2:
        return []
    cache_key = (clean.lower(), limit)
    if cache_key in geocode_cache:
        return geocode_cache[cache_key]

    settings = get_settings()
    params = {
        "q": clean,
        "format": "jsonv2",
        "addressdetails": 1,
        "limit": max(1, min(limit, 10)),
        "email": settings.osm_contact_email,
    }
    await nominatim_throttler.wait()
    async with httpx.AsyncClient(timeout=settings.http_timeout_seconds, headers=_headers()) as client:
        resp = await client.get(f"{settings.osm_nominatim_url.rstrip('/')}/search", params=params)
        resp.raise_for_status()
        rows = resp.json()

    results: List[GeocodeResult] = []
    for row in rows:
        bbox = row.get("boundingbox")
        parsed_bbox = [float(x) for x in bbox] if isinstance(bbox, list) and len(bbox) == 4 else None
        results.append(
            GeocodeResult(
                displayName=row.get("display_name", clean),
                lat=float(row["lat"]),
                lon=float(row["lon"]),
                type=row.get("type"),
                category=row.get("category"),
                address=row.get("address") or {},
                boundingBox=parsed_bbox,
            )
        )
    geocode_cache[cache_key] = results
    return results


async def reverse_geocode(lat: float, lon: float) -> ReverseGeocodeResponse:
    """Reverse geocode coordinates into a readable address using Nominatim."""
    cache_key = (round(lat, 4), round(lon, 4))
    if cache_key in reverse_geocode_cache:
        return reverse_geocode_cache[cache_key]

    settings = get_settings()
    params = {
        "lat": lat,
        "lon": lon,
        "format": "jsonv2",
        "addressdetails": 1,
        "email": settings.osm_contact_email,
    }
    await nominatim_throttler.wait()
    async with httpx.AsyncClient(timeout=settings.http_timeout_seconds, headers=_headers()) as client:
        resp = await client.get(f"{settings.osm_nominatim_url.rstrip('/')}/reverse", params=params)
        resp.raise_for_status()
        row = resp.json()

    display = row.get("display_name") or f"{lat:.4f}, {lon:.4f}"
    address = row.get("address") or {}
    result = ReverseGeocodeResponse(
        displayName=display,
        lat=lat,
        lon=lon,
        shortAddress=_short_address_from_nominatim(address, display),
        address=address,
    )
    reverse_geocode_cache[cache_key] = result
    return result


async def get_directions(
    start_lat: float,
    start_lon: float,
    end_lat: float,
    end_lon: float,
    profile: str = "driving",
) -> DirectionsResponse:
    """Compute route directions using OSRM (no API key required)."""
    norm_profile = profile if profile in {"driving", "walking", "cycling"} else "driving"
    osrm_profile_map = {
        "driving": "driving",
        "walking": "foot",
        "cycling": "bike",
    }
    cache_key = (
        round(start_lat, 4),
        round(start_lon, 4),
        round(end_lat, 4),
        round(end_lon, 4),
        norm_profile,
    )
    if cache_key in directions_cache:
        return directions_cache[cache_key]

    settings = get_settings()
    warnings: List[str] = []
    coords = f"{start_lon:.6f},{start_lat:.6f};{end_lon:.6f},{end_lat:.6f}"
    osrm_profile = osrm_profile_map[norm_profile]
    url = f"{settings.osm_osrm_url.rstrip('/')}/route/v1/{osrm_profile}/{coords}"
    params = {"overview": "full", "geometries": "geojson", "steps": "true"}

    await osrm_throttler.wait()
    route_data: Optional[Dict[str, Any]] = None
    async with httpx.AsyncClient(timeout=settings.http_timeout_seconds, headers=_headers()) as client:
        resp = await client.get(url, params=params)
        if resp.status_code == 200:
            payload = resp.json()
            if payload.get("code") == "Ok" and payload.get("routes"):
                route_data = payload["routes"][0]

    if route_data is None:
        # Note: public router.project-osrm.org only reliably routes 'driving' profiles.
        # Clearly warn and compute honest fallback if non-driving fails.
        straight_km = haversine_km(start_lat, start_lon, end_lat, end_lon)
        speed_kmh = {"driving": 32.0, "walking": 4.8, "cycling": 14.0}[norm_profile]
        return DirectionsResponse(
            profile=norm_profile,  # type: ignore[arg-type]
            distanceKm=straight_km,
            durationMinutes=round((straight_km / speed_kmh) * 60.0, 1),
            geometry=[[start_lat, start_lon], [end_lat, end_lon]],
            steps=[
                RouteStep(
                    instruction=f"Direct estimate toward destination ({straight_km:.2f} km).",
                    distanceMeters=straight_km * 1000.0,
                    durationSeconds=(straight_km / speed_kmh) * 3600.0,
                )
            ],
            warnings=[
                f"OSRM '{norm_profile}' routing profile was unavailable; showing straight-line distance estimate."
            ],
        )

    distance_km = round(float(route_data.get("distance", 0.0)) / 1000.0, 2)
    duration_min = round(float(route_data.get("duration", 0.0)) / 60.0, 1)
    # Public demo OSRM serves driving speeds for foot/bike URLs unless self-hosted.
    if norm_profile == "walking" and settings.osm_osrm_url.startswith("https://router.project-osrm.org"):
        est_min = round((distance_km / 4.8) * 60.0, 1)
        if duration_min < est_min * 0.55:
            duration_min = est_min
            warnings.append("Walking duration adjusted using ~4.8 km/h pace on public OSRM server.")
    elif norm_profile == "cycling" and settings.osm_osrm_url.startswith("https://router.project-osrm.org"):
        est_min = round((distance_km / 14.0) * 60.0, 1)
        if duration_min < est_min * 0.65:
            duration_min = est_min
            warnings.append("Cycling duration adjusted using ~14 km/h pace on public OSRM server.")

    geom_coords = (route_data.get("geometry") or {}).get("coordinates") or []
    latlon_geom = [[float(c[1]), float(c[0])] for c in geom_coords if len(c) >= 2]

    steps: List[RouteStep] = []
    for leg in route_data.get("legs", []):
        for step in leg.get("steps", []):
            maneuver = step.get("maneuver") or {}
            m_type = str(maneuver.get("type", "continue")).replace("_", " ").capitalize()
            modifier = maneuver.get("modifier")
            road = step.get("name") or "unnamed road"
            instr = f"{m_type} {modifier} onto {road}" if modifier else f"{m_type} on {road}"
            if m_type.lower() == "arrive":
                instr = "Arrive at destination"
            steps.append(
                RouteStep(
                    instruction=instr,
                    distanceMeters=round(float(step.get("distance", 0.0)), 1),
                    durationSeconds=round(float(step.get("duration", 0.0)), 1),
                    name=step.get("name") or None,
                )
            )

    result = DirectionsResponse(
        profile=norm_profile,  # type: ignore[arg-type]
        distanceKm=distance_km,
        durationMinutes=duration_min,
        geometry=latlon_geom,
        steps=steps,
        warnings=warnings,
    )
    directions_cache[cache_key] = result
    return result

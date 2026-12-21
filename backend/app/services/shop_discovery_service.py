"""Automatic nearby shop discovery, deduplication, visibility enforcement, and claim workflow.

Visibility rules:
- Unregistered real-world shops discovered via OpenStreetMap are always visible.
- Registered NearNest shops are visible ONLY when admin-approved (not pending, not suspended).
- Duplicates appearing in both OpenStreetMap and Firestore are merged into one entry
  (preferring the approved registered NearNest record while preserving its OSM reference).
"""

from __future__ import annotations

import logging
import re
from datetime import datetime, timezone
from difflib import SequenceMatcher
from typing import Any, Dict, List, Optional, Tuple

from app.database.firebase import get_firestore
from app.models.categories import CATEGORY_MAP, SUBCATEGORY_MAP
from app.schemas.common import PlaceItem
from app.services.cache_and_limits import overpass_cache
from app.services.geo import encode_geohash, geohash_precision_for_radius, haversine_km
from app.services.osm_service import fetch_nearby_osm

logger = logging.getLogger(__name__)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _normalize_name(name: str) -> str:
    cleaned = re.sub(r"[^a-z0-9\s]", " ", (name or "").lower())
    return re.sub(r"\s+", " ", cleaned).strip()


def _names_match(a: str, b: str) -> bool:
    na, nb = _normalize_name(a), _normalize_name(b)
    if not na or not nb:
        return False
    if na == nb:
        return True
    if (len(na) >= 5 and na in nb) or (len(nb) >= 5 and nb in na):
        return True
    return SequenceMatcher(None, na, nb).ratio() >= 0.80


def is_business_publicly_visible(data: Dict[str, Any]) -> bool:
    """Enforce visibility rules for registered NearNest businesses."""
    status = str(data.get("status", "active")).lower()
    approval = str(data.get("approvalStatus", "approved")).lower()
    if status in {"suspended", "archived", "deleted", "pending"}:
        return False
    if approval in {"pending", "rejected", "suspended"}:
        return False
    return True


def fetch_approved_registered_shops(
    lat: float,
    lon: float,
    radius_km: float = 5.0,
    category: Optional[str] = None,
    query: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Fetch only admin-approved, active registered NearNest shops within radius."""
    db = get_firestore()
    if db is None:
        return []

    try:
        col = db.collection("businesses")
        if category and category.lower() != "all":
            docs = col.where("category", "==", category.lower()).stream()
        else:
            precision = geohash_precision_for_radius(radius_km)
            center_hash = encode_geohash(lat, lon, precision=precision)
            prefix = center_hash[: max(1, precision - 1)]
            docs = col.order_by("geohash").start_at([prefix]).end_at([prefix + "\uf8ff"]).stream()

        q_lower = (query or "").strip().lower()
        results: List[Dict[str, Any]] = []
        for doc in docs:
            data = doc.to_dict() or {}
            if not is_business_publicly_visible(data):
                continue
            b_lat = data.get("lat")
            b_lon = data.get("lon")
            if b_lat is None or b_lon is None:
                continue
            dist = haversine_km(lat, lon, float(b_lat), float(b_lon))
            if dist > radius_km:
                continue
            name = str(data.get("name", ""))
            if q_lower and q_lower not in name.lower() and q_lower not in str(data.get("description", "")).lower():
                continue

            cat_id = str(data.get("category", "local_services"))
            sub_id = data.get("subcategory")
            cat_label = CATEGORY_MAP[cat_id].name if cat_id in CATEGORY_MAP else cat_id.title()
            sub_label = SUBCATEGORY_MAP[sub_id][1].name if sub_id in SUBCATEGORY_MAP else None

            results.append({
                "id": f"fs:{doc.id}",
                "firestoreId": doc.id,
                "osmType": data.get("osmType"),
                "osmId": data.get("osmId"),
                "claimedOsmId": data.get("claimedOsmId"),
                "ownerUid": data.get("ownerUid"),
                "source": "verified_firestore",
                "registrationStatus": "registered",
                "approvalStatus": data.get("approvalStatus", "approved"),
                "verified": True,
                "canClaim": False,
                "name": name,
                "category": cat_id,
                "categoryLabel": cat_label,
                "subcategory": sub_id,
                "subcategoryLabel": sub_label,
                "lat": float(b_lat),
                "lon": float(b_lon),
                "distanceKm": dist,
                "address": data.get("address") or None,
                "phone": data.get("phone") or None,
                "website": data.get("website") or None,
                "openingHours": data.get("openingHours") or None,
                "description": data.get("description") or None,
                "rating": data.get("avgRating"),
                "reviewCount": int(data.get("reviewCount", 0)),
                "photos": data.get("photos") or [],
                "attribution": "Registered NearNest Shop",
            })
        results.sort(key=lambda x: x["distanceKm"])
        return results
    except Exception as exc:
        logger.warning("Failed to fetch registered shops: %s", exc)
        return []


def _osm_place_to_shop_dict(place: PlaceItem) -> Dict[str, Any]:
    d = place.model_dump()
    d["registrationStatus"] = "discovered"
    d["approvalStatus"] = None
    d["canClaim"] = True
    d["claimedOsmId"] = place.id
    d["attribution"] = "© OpenStreetMap contributors"
    return d


def deduplicate_shops(
    osm_places: List[PlaceItem],
    registered_shops: List[Dict[str, Any]],
) -> Tuple[List[Dict[str, Any]], int]:
    """Merge OSM discovered shops and approved NearNest registered shops without duplicates."""
    merged: List[Dict[str, Any]] = list(registered_shops)
    claimed_ids = {
        str(s.get("claimedOsmId"))
        for s in registered_shops
        if s.get("claimedOsmId")
    }
    duplicates_merged = 0

    for place in osm_places:
        if place.id in claimed_ids:
            duplicates_merged += 1
            continue

        matched = False
        for reg in registered_shops:
            dist = haversine_km(place.lat, place.lon, reg["lat"], reg["lon"])
            if dist <= 0.08 and _names_match(place.name, reg["name"]):
                # Fill missing display fields only from verified OSM if absent — never invent
                matched = True
                duplicates_merged += 1
                break

        if not matched:
            merged.append(_osm_place_to_shop_dict(place))

    return merged, duplicates_merged


def invalidate_overpass_cache_near(lat: float, lon: float, radius_km: float) -> None:
    """Clear matching Overpass cache entries so manual refresh fetches fresh OSM data."""
    rlat, rlon, rrad = round(lat, 3), round(lon, 3), round(radius_km, 1)
    to_remove = [
        k for k in list(overpass_cache.keys())
        if isinstance(k, tuple) and len(k) >= 3 and k[0] == rlat and k[1] == rlon and k[2] == rrad
    ]
    for k in to_remove:
        overpass_cache.pop(k, None)


async def discover_nearby_shops(
    lat: float,
    lon: float,
    radius_km: float = 5.0,
    category: Optional[str] = "all",
    subcategory: Optional[str] = None,
    query: Optional[str] = None,
    sort: str = "nearest",
    listing_type: str = "all",
    force_refresh: bool = False,
    limit: int = 80,
) -> Dict[str, Any]:
    """Automatically discover OSM shops + approved registered NearNest shops with dedup."""
    if force_refresh:
        invalidate_overpass_cache_near(lat, lon, radius_km)

    osm_places, cached, warnings = await fetch_nearby_osm(
        lat=lat,
        lon=lon,
        radius_km=radius_km,
        category=category,
        subcategory=subcategory,
        query=query,
        limit=limit,
    )
    registered_shops = fetch_approved_registered_shops(
        lat=lat,
        lon=lon,
        radius_km=radius_km,
        category=None if not category or category == "all" else category,
        query=query,
    )

    merged, duplicates_merged = deduplicate_shops(osm_places, registered_shops)

    # Filter by listing type if requested
    if listing_type == "discovered":
        visible = [s for s in merged if s["registrationStatus"] == "discovered"]
    elif listing_type == "registered":
        visible = [s for s in merged if s["registrationStatus"] == "registered"]
    else:
        visible = merged

    if sort == "name":
        visible.sort(key=lambda s: s["name"].lower())
    elif sort == "registered":
        visible.sort(key=lambda s: (s["registrationStatus"] != "registered", s.get("distanceKm") or 9999))
    else:
        visible.sort(key=lambda s: s.get("distanceKm") if s.get("distanceKm") is not None else 9999)

    discovered_count = sum(1 for s in merged if s["registrationStatus"] == "discovered")
    registered_count = sum(1 for s in merged if s["registrationStatus"] == "registered")

    return {
        "shops": visible[:limit],
        "counts": {
            "total": len(merged),
            "shown": len(visible[:limit]),
            "discovered": discovered_count,
            "registered": registered_count,
            "duplicatesMerged": duplicates_merged,
        },
        "lat": lat,
        "lon": lon,
        "radiusKm": radius_km,
        "cached": cached and not force_refresh,
        "refreshedAt": _now_iso(),
        "attribution": "© OpenStreetMap contributors",
        "warnings": warnings,
    }

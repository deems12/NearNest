"""Public discovery, OSM geospatial, directions, recommendations, and AI assistant routes."""

from __future__ import annotations

from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.ai.assistant import run_ai_assistant
from app.config import get_settings
from app.database.firebase import AuthenticatedUser, is_firebase_configured, verify_token_optional
from app.models.categories import serialize_categories
from app.schemas.common import (
    AIAssistantRequest,
    AIAssistantResponse,
    DirectionsResponse,
    GeocodeResult,
    NearbyResponse,
    PlaceItem,
    ReverseGeocodeResponse,
)
from app.services.cache_and_limits import enforce_rate_limit
from app.services.firestore_service import (
    fetch_verified_business_by_id,
    fetch_verified_businesses_nearby,
    get_reviews_for_place,
    log_search_event,
)
from app.services.osm_service import (
    fetch_nearby_osm,
    fetch_osm_place_by_id,
    geocode_search,
    get_directions,
    reverse_geocode,
)

router = APIRouter(prefix="/api", tags=["Discovery"])


@router.get("/health")
async def health_check():
    settings = get_settings()
    return {
        "status": "ok",
        "service": settings.app_name,
        "environment": settings.app_env,
        "firebaseConfigured": is_firebase_configured(),
        "mapProvider": {
            "type": "openstreetmap",
            "googleMapsApiKeyRequired": False,
            "tileUrl": settings.osm_tile_url,
            "nominatimUrl": settings.osm_nominatim_url,
            "overpassUrl": settings.osm_overpass_url,
            "osrmUrl": settings.osm_osrm_url,
        },
    }


@router.get("/categories")
async def list_categories():
    return {
        "categories": serialize_categories(),
        "total": 8,
    }


@router.get("/nearby", response_model=NearbyResponse, dependencies=[Depends(enforce_rate_limit)])
async def get_nearby(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius: float = Query(default=5.0, ge=0.5, le=20.0, description="Search radius in km"),
    category: Optional[str] = Query(default="all"),
    subcategory: Optional[str] = Query(default=None),
    sort: str = Query(default="nearest", pattern="^(nearest|rated|popular)$"),
    has_hours: bool = Query(default=False, description="Filter to places with opening hours listed"),
    limit: int = Query(default=60, ge=1, le=120),
    user: Optional[AuthenticatedUser] = Depends(verify_token_optional),
):
    osm_places, cached, warnings = await fetch_nearby_osm(
        lat=lat,
        lon=lon,
        radius_km=radius,
        category=category,
        subcategory=subcategory,
        limit=limit,
    )
    verified_places = fetch_verified_businesses_nearby(
        lat=lat,
        lon=lon,
        radius_km=radius,
        category=None if category == "all" else category,
    )
    combined = verified_places + osm_places

    if has_hours:
        combined = [p for p in combined if p.openingHours]

    if sort == "rated":
        combined.sort(key=lambda p: (p.rating is None, -(p.rating or 0.0), p.distanceKm or 9999))
    elif sort == "popular":
        combined.sort(key=lambda p: (-p.reviewCount, p.distanceKm or 9999))
    else:
        combined.sort(key=lambda p: p.distanceKm if p.distanceKm is not None else 9999)

    source = "openstreetmap+firestore" if verified_places else "openstreetmap"
    return NearbyResponse(
        places=combined[:limit],
        total=len(combined),
        lat=lat,
        lon=lon,
        radiusKm=radius,
        category=category,
        source=source,
        cached=cached,
        warnings=warnings,
    )


@router.get("/search", response_model=NearbyResponse, dependencies=[Depends(enforce_rate_limit)])
async def search_places(
    q: str = Query(..., min_length=1, max_length=150),
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius: float = Query(default=10.0, ge=0.5, le=20.0),
    category: Optional[str] = Query(default=None),
    sort: str = Query(default="nearest", pattern="^(nearest|rated|popular)$"),
    limit: int = Query(default=50, ge=1, le=100),
    user: Optional[AuthenticatedUser] = Depends(verify_token_optional),
):
    log_search_event(q, category, lat, lon, user.uid if user else None)

    osm_places, cached, warnings = await fetch_nearby_osm(
        lat=lat,
        lon=lon,
        radius_km=radius,
        category=category,
        query=q,
        limit=limit,
    )
    verified_places = fetch_verified_businesses_nearby(
        lat=lat,
        lon=lon,
        radius_km=radius,
        category=category,
        query=q,
    )
    combined = verified_places + osm_places
    if sort == "rated":
        combined.sort(key=lambda p: (p.rating is None, -(p.rating or 0.0), p.distanceKm or 9999))
    elif sort == "popular":
        combined.sort(key=lambda p: (-p.reviewCount, p.distanceKm or 9999))
    else:
        combined.sort(key=lambda p: p.distanceKm if p.distanceKm is not None else 9999)

    return NearbyResponse(
        places=combined[:limit],
        total=len(combined),
        lat=lat,
        lon=lon,
        radiusKm=radius,
        category=category,
        source="openstreetmap+firestore" if verified_places else "openstreetmap",
        cached=cached,
        warnings=warnings,
    )


@router.get("/businesses/{business_id}", dependencies=[Depends(enforce_rate_limit)])
async def get_business_details(business_id: str):
    place: Optional[PlaceItem] = None
    if business_id.startswith("fs:"):
        place = fetch_verified_business_by_id(business_id)
    elif business_id.startswith("osm:"):
        place = await fetch_osm_place_by_id(business_id)
    else:
        # Try Firestore first, then fail gracefully
        place = fetch_verified_business_by_id(business_id)

    if place is None:
        raise HTTPException(status_code=404, detail="Place or business not found.")

    reviews = get_reviews_for_place(business_id)
    if reviews and place.rating is None:
        avg = round(sum(int(r.get("rating", 0)) for r in reviews) / len(reviews), 2)
        place = place.model_copy(update={"rating": avg, "reviewCount": len(reviews)})

    return {
        "business": place,
        "reviews": reviews,
        "attribution": place.attribution,
    }


@router.get("/geocode", response_model=List[GeocodeResult], dependencies=[Depends(enforce_rate_limit)])
async def geocode(
    q: str = Query(..., min_length=2, max_length=200),
    limit: int = Query(default=6, ge=1, le=10),
):
    try:
        return await geocode_search(q, limit=limit)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Nominatim geocoding service error: {exc}")


@router.get("/reverse-geocode", response_model=ReverseGeocodeResponse, dependencies=[Depends(enforce_rate_limit)])
async def rev_geocode(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
):
    try:
        return await reverse_geocode(lat, lon)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Nominatim reverse geocoding error: {exc}")


@router.get("/directions", response_model=DirectionsResponse, dependencies=[Depends(enforce_rate_limit)])
async def directions(
    start_lat: float = Query(..., ge=-90, le=90),
    start_lon: float = Query(..., ge=-180, le=180),
    end_lat: float = Query(..., ge=-90, le=90),
    end_lon: float = Query(..., ge=-180, le=180),
    profile: str = Query(default="driving", pattern="^(driving|walking|cycling)$"),
):
    try:
        return await get_directions(start_lat, start_lon, end_lat, end_lon, profile=profile)
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"OSRM routing error: {exc}")


@router.get("/recommendations", dependencies=[Depends(enforce_rate_limit)])
async def recommendations(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius: float = Query(default=5.0, ge=1.0, le=20.0),
):
    """Return real nearby highlights grouped for the home dashboard."""
    osm_places, cached, warnings = await fetch_nearby_osm(
        lat=lat, lon=lon, radius_km=radius, category="all", limit=50
    )
    verified = fetch_verified_businesses_nearby(lat=lat, lon=lon, radius_km=radius)
    all_places = verified + osm_places

    recommended = [p for p in all_places if p.openingHours or p.website or p.phone or p.verified][:8]
    if len(recommended) < 6:
        recommended = all_places[:8]

    emergency = [
        p for p in all_places
        if p.subcategory in {"hospitals", "pharmacies", "police"} or p.category == "healthcare"
    ][:6]

    trending = verified[:6] if verified else all_places[2:8]

    return {
        "recommended": recommended,
        "nearbyBusinesses": all_places[:10],
        "emergency": emergency,
        "trending": trending,
        "cached": cached,
        "warnings": warnings,
        "attribution": "© OpenStreetMap contributors",
    }


@router.post("/ai-assistant", response_model=AIAssistantResponse, dependencies=[Depends(enforce_rate_limit)])
async def ai_assistant(payload: AIAssistantRequest):
    return await run_ai_assistant(
        query=payload.query,
        lat=payload.lat,
        lon=payload.lon,
        radius_km=payload.radiusKm,
    )

"""Firestore persistence layer for verified businesses, reviews, favourites, reports, and analytics."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.database.firebase import get_firestore, is_firebase_configured
from app.models.categories import CATEGORY_MAP, SUBCATEGORY_MAP
from app.schemas.common import PlaceItem
from app.services.geo import encode_geohash, geohash_precision_for_radius, haversine_km

logger = logging.getLogger(__name__)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def fetch_verified_businesses_nearby(
    lat: float,
    lon: float,
    radius_km: float = 5.0,
    category: Optional[str] = None,
    query: Optional[str] = None,
) -> List[PlaceItem]:
    """Fetch manually verified businesses stored in Firestore using geohash bounds."""
    db = get_firestore()
    if db is None:
        return []

    try:
        col = db.collection("businesses")
        if category and category.lower() != "all":
            docs = col.where("category", "==", category.lower()).stream()
        else:
            # Query using geohash prefix range for approximate area
            precision = geohash_precision_for_radius(radius_km)
            center_hash = encode_geohash(lat, lon, precision=precision)
            prefix = center_hash[: max(1, precision - 1)]
            docs = col.order_by("geohash").start_at([prefix]).end_at([prefix + "\uf8ff"]).stream()

        results: List[PlaceItem] = []
        q_lower = (query or "").strip().lower()
        for doc in docs:
            data = doc.to_dict() or {}
            if data.get("status") == "archived":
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

            results.append(
                PlaceItem(
                    id=f"fs:{doc.id}",
                    source="verified_firestore",
                    verified=bool(data.get("verified", True)),
                    name=name,
                    category=cat_id,
                    categoryLabel=cat_label,
                    subcategory=sub_id,
                    subcategoryLabel=sub_label,
                    lat=float(b_lat),
                    lon=float(b_lon),
                    distanceKm=dist,
                    address=data.get("address"),
                    phone=data.get("phone"),
                    website=data.get("website"),
                    openingHours=data.get("openingHours"),
                    description=data.get("description"),
                    priceRange=data.get("priceRange"),
                    rating=data.get("avgRating"),
                    reviewCount=int(data.get("reviewCount", 0)),
                    photos=data.get("photos") or [],
                    attribution="Verified NearNest Listing",
                )
            )
        results.sort(key=lambda p: p.distanceKm if p.distanceKm is not None else 9999)
        return results
    except Exception as exc:
        logger.warning("Firestore business lookup failed: %s", exc)
        return []


def fetch_verified_business_by_id(doc_id: str) -> Optional[PlaceItem]:
    db = get_firestore()
    if db is None:
        return None
    clean_id = doc_id.removeprefix("fs:")
    doc = db.collection("businesses").document(clean_id).get()
    if not doc.exists:
        return None
    data = doc.to_dict() or {}
    cat_id = str(data.get("category", "local_services"))
    sub_id = data.get("subcategory")
    cat_label = CATEGORY_MAP[cat_id].name if cat_id in CATEGORY_MAP else cat_id.title()
    sub_label = SUBCATEGORY_MAP[sub_id][1].name if sub_id in SUBCATEGORY_MAP else None
    return PlaceItem(
        id=f"fs:{doc.id}",
        source="verified_firestore",
        verified=bool(data.get("verified", True)),
        name=str(data.get("name", "")),
        category=cat_id,
        categoryLabel=cat_label,
        subcategory=sub_id,
        subcategoryLabel=sub_label,
        lat=float(data.get("lat", 0.0)),
        lon=float(data.get("lon", 0.0)),
        address=data.get("address"),
        phone=data.get("phone"),
        website=data.get("website"),
        openingHours=data.get("openingHours"),
        description=data.get("description"),
        priceRange=data.get("priceRange"),
        rating=data.get("avgRating"),
        reviewCount=int(data.get("reviewCount", 0)),
        photos=data.get("photos") or [],
        attribution="Verified NearNest Listing",
    )


def get_reviews_for_place(place_id: str) -> List[Dict[str, Any]]:
    db = get_firestore()
    if db is None:
        return []
    docs = (
        db.collection("reviews")
        .where("placeId", "==", place_id)
        .stream()
    )
    rows = []
    for doc in docs:
        d = doc.to_dict() or {}
        if d.get("status") == "removed":
            continue
        d["id"] = doc.id
        rows.append(d)
    rows.sort(key=lambda r: r.get("createdAt", ""), reverse=True)
    return rows


def log_search_event(query: str, category: Optional[str], lat: float, lon: float, user_id: Optional[str] = None) -> None:
    db = get_firestore()
    if db is None:
        return
    try:
        db.collection("searchHistory").add({
            "query": query,
            "category": category,
            "lat": lat,
            "lon": lon,
            "userId": user_id,
            "createdAt": _now_iso(),
        })
    except Exception as exc:
        logger.debug("Could not log search event: %s", exc)


def compute_admin_analytics() -> Dict[str, Any]:
    if not is_firebase_configured():
        return {
            "firebaseConfigured": False,
            "totalUsers": 0,
            "totalBusinesses": 0,
            "totalSearches": 0,
            "totalReviews": 0,
            "openReports": 0,
            "popularCategories": [],
            "recentSearches": [],
            "message": "Connect Firebase Admin credentials in backend/.env to populate live Firestore analytics.",
        }

    from google.cloud.firestore_v1.base_query import FieldFilter

    db = get_firestore()
    user_ids = {doc.id for doc in db.collection("users").stream()}
    try:
        from firebase_admin import auth as fb_auth

        for u in fb_auth.list_users().iterate_all():
            user_ids.add(u.uid)
    except Exception:
        pass
    users_count = len(user_ids)
    businesses_count = sum(1 for _ in db.collection("businesses").stream())
    reviews_count = sum(1 for _ in db.collection("reviews").stream())
    reports_count = sum(
        1 for _ in db.collection("reports").where(filter=FieldFilter("status", "==", "open")).stream()
    )

    cat_counts: Dict[str, int] = {}
    recent_searches: List[Dict[str, Any]] = []
    total_searches = 0
    for doc in db.collection("searchHistory").stream():
        total_searches += 1
        d = doc.to_dict() or {}
        cat = d.get("category") or "all"
        cat_counts[cat] = cat_counts.get(cat, 0) + 1
        if len(recent_searches) < 10:
            recent_searches.append(d)

    popular = [
        {"category": k, "count": v}
        for k, v in sorted(cat_counts.items(), key=lambda x: x[1], reverse=True)[:8]
    ]
    return {
        "firebaseConfigured": True,
        "totalUsers": users_count,
        "totalBusinesses": businesses_count,
        "totalSearches": total_searches,
        "totalReviews": reviews_count,
        "openReports": reports_count,
        "popularCategories": popular,
        "recentSearches": recent_searches,
    }

"""Protected user-action routes: reviews, favourites, and reports stored in Firestore."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query

from app.database.firebase import AuthenticatedUser, get_firestore, require_auth
from app.schemas.common import (
    FavouriteCreateRequest,
    ReportCreateRequest,
    ReviewCreateRequest,
    ReviewUpdateRequest,
)

router = APIRouter(prefix="/api", tags=["User Actions"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _recalc_business_rating(db, place_id: str) -> None:
    if not place_id.startswith("fs:"):
        return
    clean_id = place_id.removeprefix("fs:")
    docs = db.collection("reviews").where("placeId", "==", place_id).stream()
    ratings = [int((d.to_dict() or {}).get("rating", 0)) for d in docs if (d.to_dict() or {}).get("status") != "removed"]
    avg = round(sum(ratings) / len(ratings), 2) if ratings else None
    db.collection("businesses").document(clean_id).set(
        {"avgRating": avg, "reviewCount": len(ratings)},
        merge=True,
    )


@router.post("/reviews")
async def create_review(
    payload: ReviewCreateRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    now = _now_iso()
    data = {
        "placeId": payload.placeId,
        "placeName": payload.placeName,
        "category": payload.category,
        "rating": payload.rating,
        "comment": payload.comment.strip(),
        "imageUrls": payload.imageUrls,
        "userId": user.uid,
        "userName": user.name or (user.email.split("@")[0] if user.email else "NearNest User"),
        "userEmail": user.email,
        "status": "active",
        "createdAt": now,
        "updatedAt": now,
    }
    doc_ref = db.collection("reviews").document()
    doc_ref.set(data)
    _recalc_business_rating(db, payload.placeId)
    data["id"] = doc_ref.id
    return {"review": data}


@router.patch("/reviews/{review_id}")
async def update_review(
    review_id: str,
    payload: ReviewUpdateRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    ref = db.collection("reviews").document(review_id)
    doc = ref.get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Review not found.")
    existing = doc.to_dict() or {}
    if existing.get("userId") != user.uid and not user.is_admin:
        raise HTTPException(status_code=403, detail="You can only edit your own reviews.")
    updates = {"updatedAt": _now_iso()}
    if payload.rating is not None:
        updates["rating"] = payload.rating
    if payload.comment is not None:
        updates["comment"] = payload.comment.strip()
    ref.update(updates)
    _recalc_business_rating(db, existing.get("placeId", ""))
    return {"id": review_id, "updated": updates}


@router.delete("/reviews/{review_id}")
async def delete_review(
    review_id: str,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    ref = db.collection("reviews").document(review_id)
    doc = ref.get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Review not found.")
    existing = doc.to_dict() or {}
    if existing.get("userId") != user.uid and not user.is_admin:
        raise HTTPException(status_code=403, detail="You can only delete your own reviews.")
    ref.delete()
    _recalc_business_rating(db, existing.get("placeId", ""))
    return {"deleted": True, "id": review_id}


@router.get("/favourites")
async def list_favourites(
    collection: Optional[str] = Query(default=None),
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    docs = db.collection("favourites").where("userId", "==", user.uid).stream()
    items = []
    for d in docs:
        row = d.to_dict() or {}
        if collection and row.get("collection") != collection:
            continue
        row["id"] = d.id
        items.append(row)
    items.sort(key=lambda x: x.get("createdAt", ""), reverse=True)
    return {"favourites": items, "total": len(items)}


@router.post("/favourites")
async def add_favourite(
    payload: FavouriteCreateRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    safe_place_key = payload.placeId.replace(":", "_").replace("/", "_")
    doc_id = f"{user.uid}__{safe_place_key}"
    data = {
        "userId": user.uid,
        "placeId": payload.placeId,
        "name": payload.name,
        "category": payload.category,
        "subcategory": payload.subcategory,
        "address": payload.address,
        "lat": payload.lat,
        "lon": payload.lon,
        "collection": payload.collection,
        "source": payload.source,
        "createdAt": _now_iso(),
    }
    db.collection("favourites").document(doc_id).set(data, merge=True)
    data["id"] = doc_id
    return {"favourite": data}


@router.delete("/favourites/{fav_id}")
async def remove_favourite(
    fav_id: str,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    ref = db.collection("favourites").document(fav_id)
    doc = ref.get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Favourite not found.")
    if (doc.to_dict() or {}).get("userId") != user.uid:
        raise HTTPException(status_code=403, detail="Forbidden.")
    ref.delete()
    return {"deleted": True, "id": fav_id}


@router.post("/reports")
async def submit_report(
    payload: ReportCreateRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    data = {
        "targetType": payload.targetType,
        "targetId": payload.targetId,
        "targetName": payload.targetName,
        "reason": payload.reason,
        "details": payload.details,
        "reportedBy": user.uid,
        "reporterEmail": user.email,
        "status": "open",
        "createdAt": _now_iso(),
    }
    ref = db.collection("reports").document()
    ref.set(data)
    data["id"] = ref.id
    return {"report": data}

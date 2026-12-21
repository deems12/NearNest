"""Admin dashboard API routes protected by Firebase Admin verification."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException

from app.database.firebase import AuthenticatedUser, get_firestore, is_firebase_configured, require_admin
from app.schemas.common import AdminBusinessRequest, AdminCategoryUpdateRequest, AdminSettingsRequest
from app.services.firestore_service import compute_admin_analytics
from app.services.geo import encode_geohash

router = APIRouter(prefix="/api/admin", tags=["Admin"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _require_db():
    db = get_firestore()
    if db is None:
        raise HTTPException(
            status_code=503,
            detail="Firestore is not configured on this server. Check backend/.env.",
        )
    return db


@router.get("/analytics")
async def admin_analytics(admin: AuthenticatedUser = Depends(require_admin)):
    return compute_admin_analytics()


@router.get("/users")
async def list_users(admin: AuthenticatedUser = Depends(require_admin)):
    db = _require_db()
    by_uid = {}
    for doc in db.collection("users").stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        by_uid[doc.id] = d
    # Also include any Firebase Auth user not yet mirrored into Firestore users collection
    try:
        from firebase_admin import auth as fb_auth

        for u in fb_auth.list_users().iterate_all():
            if u.uid not in by_uid:
                by_uid[u.uid] = {
                    "id": u.uid,
                    "uid": u.uid,
                    "email": u.email or "",
                    "displayName": u.display_name or (u.email.split("@")[0] if u.email else "NearNest User"),
                    "phoneNumber": u.phone_number or "",
                    "role": "customer",
                }
    except Exception:
        pass
    rows = list(by_uid.values())
    rows.sort(key=lambda r: (r.get("email") or "").lower())
    return {"users": rows, "total": len(rows)}


@router.get("/businesses")
async def list_verified_businesses(admin: AuthenticatedUser = Depends(require_admin)):
    db = _require_db()
    rows = []
    for doc in db.collection("businesses").stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        rows.append(d)
    return {"businesses": rows, "total": len(rows)}


@router.post("/businesses")
async def create_verified_business(
    payload: AdminBusinessRequest,
    admin: AuthenticatedUser = Depends(require_admin),
):
    db = _require_db()
    data = payload.model_dump()
    data["geohash"] = encode_geohash(payload.lat, payload.lon, precision=7)
    data["status"] = "approved"
    data["approvalStatus"] = "approved"
    data["avgRating"] = None
    data["reviewCount"] = 0
    data["createdBy"] = admin.uid
    data["createdAt"] = _now_iso()
    data["updatedAt"] = _now_iso()
    ref = db.collection("businesses").document()
    ref.set(data)
    data["id"] = ref.id
    return {"business": data}


@router.put("/businesses/{business_id}")
async def update_verified_business(
    business_id: str,
    payload: AdminBusinessRequest,
    admin: AuthenticatedUser = Depends(require_admin),
):
    db = _require_db()
    ref = db.collection("businesses").document(business_id)
    if not ref.get().exists:
        raise HTTPException(status_code=404, detail="Business not found.")
    data = payload.model_dump()
    data["geohash"] = encode_geohash(payload.lat, payload.lon, precision=7)
    data["updatedAt"] = _now_iso()
    ref.set(data, merge=True)
    return {"id": business_id, "business": data}


@router.delete("/businesses/{business_id}")
async def delete_verified_business(
    business_id: str,
    admin: AuthenticatedUser = Depends(require_admin),
):
    db = _require_db()
    db.collection("businesses").document(business_id).delete()
    return {"deleted": True, "id": business_id}


@router.get("/reviews")
async def list_reviews_admin(admin: AuthenticatedUser = Depends(require_admin)):
    db = _require_db()
    rows = []
    for doc in db.collection("reviews").stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        rows.append(d)
    rows.sort(key=lambda r: r.get("createdAt", ""), reverse=True)
    return {"reviews": rows, "total": len(rows)}


@router.patch("/reviews/{review_id}/status")
async def moderate_review(
    review_id: str,
    status: str,
    admin: AuthenticatedUser = Depends(require_admin),
):
    if status not in {"active", "flagged", "removed"}:
        raise HTTPException(status_code=400, detail="Invalid status.")
    db = _require_db()
    db.collection("reviews").document(review_id).set(
        {"status": status, "moderatedBy": admin.uid, "moderatedAt": _now_iso()},
        merge=True,
    )
    return {"id": review_id, "status": status}


@router.get("/reports")
async def list_reports(admin: AuthenticatedUser = Depends(require_admin)):
    db = _require_db()
    rows = []
    for doc in db.collection("reports").stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        rows.append(d)
    rows.sort(key=lambda r: r.get("createdAt", ""), reverse=True)
    return {"reports": rows, "total": len(rows)}


@router.patch("/reports/{report_id}/resolve")
async def resolve_report(
    report_id: str,
    admin: AuthenticatedUser = Depends(require_admin),
):
    db = _require_db()
    db.collection("reports").document(report_id).set(
        {"status": "resolved", "resolvedBy": admin.uid, "resolvedAt": _now_iso()},
        merge=True,
    )
    return {"id": report_id, "status": "resolved"}


@router.put("/categories/{category_id}")
async def update_category(
    category_id: str,
    payload: AdminCategoryUpdateRequest,
    admin: AuthenticatedUser = Depends(require_admin),
):
    db = _require_db()
    db.collection("categories").document(category_id).set(
        {**payload.model_dump(), "updatedAt": _now_iso(), "updatedBy": admin.uid},
        merge=True,
    )
    return {"id": category_id, "category": payload.model_dump()}


@router.get("/settings")
async def get_admin_settings(admin: AuthenticatedUser = Depends(require_admin)):
    db = get_firestore()
    if not is_firebase_configured() or db is None:
        return {"settings": {}}
    doc = db.collection("appSettings").document("global").get()
    return {"settings": doc.to_dict() if doc.exists else {}}


@router.put("/settings")
async def update_admin_settings(
    payload: AdminSettingsRequest,
    admin: AuthenticatedUser = Depends(require_admin),
):
    db = _require_db()
    data = {**payload.model_dump(exclude_none=True), "updatedAt": _now_iso(), "updatedBy": admin.uid}
    db.collection("appSettings").document("global").set(data, merge=True)
    return {"settings": data}

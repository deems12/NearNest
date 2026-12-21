"""Additive routes for automatic nearby shop discovery, Claim This Business, and owner management."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.database.firebase import AuthenticatedUser, get_firestore, require_admin, require_auth
from app.services.cache_and_limits import enforce_rate_limit
from app.services.geo import encode_geohash
from app.services.shop_discovery_service import discover_nearby_shops

router = APIRouter(prefix="/api", tags=["Nearby Shops & Claims"])


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class BusinessClaimCreateRequest(BaseModel):
    osmId: str = Field(..., min_length=1, max_length=160)
    shopName: str = Field(..., min_length=2, max_length=200)
    category: str
    subcategory: Optional[str] = None
    address: Optional[str] = None
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    phone: Optional[str] = None
    website: Optional[str] = None
    openingHours: Optional[str] = None
    ownerPhone: str = Field(..., min_length=6, max_length=30)
    verificationMethod: Literal["phone_verification", "business_license", "domain_email", "storefront_photo"] = "phone_verification"
    verificationProof: str = Field(..., min_length=3, max_length=500)
    notes: Optional[str] = Field(default=None, max_length=800)


class ClaimReviewRequest(BaseModel):
    decision: Literal["approved", "rejected"]
    adminNote: Optional[str] = Field(default=None, max_length=500)


class OwnerBusinessUpdateRequest(BaseModel):
    phone: Optional[str] = None
    website: Optional[str] = None
    openingHours: Optional[str] = None
    address: Optional[str] = None
    description: Optional[str] = None


class BusinessStatusRequest(BaseModel):
    status: Literal["active", "pending", "suspended"]


@router.get("/shops/discover", dependencies=[Depends(enforce_rate_limit)])
async def discover_shops(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius: float = Query(default=5.0, ge=0.5, le=20.0),
    category: Optional[str] = Query(default="all"),
    subcategory: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    sort: str = Query(default="nearest", pattern="^(nearest|name|registered)$"),
    listing_type: str = Query(default="all", pattern="^(all|discovered|registered)$"),
    refresh: bool = Query(default=False, description="Bypass Overpass cache for manual refresh"),
    limit: int = Query(default=80, ge=1, le=120),
):
    return await discover_nearby_shops(
        lat=lat,
        lon=lon,
        radius_km=radius,
        category=category,
        subcategory=subcategory,
        query=q,
        sort=sort,
        listing_type=listing_type,
        force_refresh=refresh,
        limit=limit,
    )


@router.post("/shops/claims")
async def create_business_claim(
    payload: BusinessClaimCreateRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    """Submit an ownership claim for a discovered OpenStreetMap shop (awaits admin verification)."""
    db = get_firestore()

    # Prevent duplicate active claims for the exact same OSM shop by the same owner
    existing = db.collection("businessClaims").where("osmId", "==", payload.osmId).stream()
    for doc in existing:
        d = doc.to_dict() or {}
        if d.get("ownerUid") == user.uid and d.get("status") in {"pending", "approved"}:
            raise HTTPException(
                status_code=409,
                detail="You have already submitted an active claim for this business.",
            )
        if d.get("status") == "approved":
            raise HTTPException(
                status_code=409,
                detail="This business has already been claimed and verified by an owner.",
            )

    now = _now_iso()
    claim_data = {
        **payload.model_dump(),
        "ownerUid": user.uid,
        "ownerEmail": user.email,
        "ownerName": user.name or (user.email.split("@")[0] if user.email else "Shop Owner"),
        "status": "pending",
        "adminNote": None,
        "createdAt": now,
        "updatedAt": now,
    }
    ref = db.collection("businessClaims").document()
    ref.set(claim_data)
    claim_data["id"] = ref.id
    return {"claim": claim_data}


@router.get("/shops/claims/mine")
async def my_business_claims(user: AuthenticatedUser = Depends(require_auth)):
    db = get_firestore()
    docs = db.collection("businessClaims").where("ownerUid", "==", user.uid).stream()
    items = []
    for d in docs:
        row = d.to_dict() or {}
        row["id"] = d.id
        items.append(row)
    items.sort(key=lambda x: x.get("createdAt", ""), reverse=True)
    return {"claims": items, "total": len(items)}


@router.get("/shops/owner/businesses")
async def my_owned_businesses(user: AuthenticatedUser = Depends(require_auth)):
    db = get_firestore()
    docs = db.collection("businesses").where("ownerUid", "==", user.uid).stream()
    items = []
    for d in docs:
        row = d.to_dict() or {}
        row["id"] = d.id
        items.append(row)
    return {"businesses": items, "total": len(items)}


@router.put("/shops/owner/businesses/{business_id}")
async def update_owned_business(
    business_id: str,
    payload: OwnerBusinessUpdateRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    ref = db.collection("businesses").document(business_id)
    doc = ref.get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Business not found.")
    data = doc.to_dict() or {}
    if data.get("ownerUid") != user.uid:
        raise HTTPException(status_code=403, detail="You can only manage businesses claimed by your account.")
    if data.get("status") == "suspended":
        raise HTTPException(status_code=403, detail="Suspended businesses cannot be edited until reinstated by admin.")

    updates = {**payload.model_dump(exclude_none=True), "updatedAt": _now_iso()}
    ref.set(updates, merge=True)
    return {"id": business_id, "updated": updates}


@router.get("/admin/claims")
async def admin_list_claims(admin: AuthenticatedUser = Depends(require_admin)):
    db = get_firestore()
    items = []
    for doc in db.collection("businessClaims").stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        items.append(d)
    items.sort(key=lambda x: (x.get("status") != "pending", x.get("createdAt", "")), reverse=False)
    return {"claims": items, "total": len(items)}


@router.patch("/admin/claims/{claim_id}/review")
async def admin_review_claim(
    claim_id: str,
    payload: ClaimReviewRequest,
    admin: AuthenticatedUser = Depends(require_admin),
):
    """Approve or reject a shop ownership claim. Approval links it as a Registered NearNest Shop."""
    db = get_firestore()
    claim_ref = db.collection("businessClaims").document(claim_id)
    claim_doc = claim_ref.get()
    if not claim_doc.exists:
        raise HTTPException(status_code=404, detail="Claim not found.")

    claim = claim_doc.to_dict() or {}
    now = _now_iso()
    claim_ref.set(
        {
            "status": payload.decision,
            "adminNote": payload.adminNote,
            "reviewedBy": admin.uid,
            "reviewedAt": now,
            "updatedAt": now,
        },
        merge=True,
    )

    business_id = None
    if payload.decision == "approved":
        # Create/link the approved registered shop so it replaces the duplicate OSM listing
        biz_data = {
            "name": claim.get("shopName"),
            "category": claim.get("category", "local_services"),
            "subcategory": claim.get("subcategory"),
            "address": claim.get("address") or "",
            "lat": float(claim.get("lat", 0.0)),
            "lon": float(claim.get("lon", 0.0)),
            "geohash": encode_geohash(float(claim.get("lat", 0.0)), float(claim.get("lon", 0.0)), precision=7),
            "phone": claim.get("phone"),
            "website": claim.get("website"),
            "openingHours": claim.get("openingHours"),
            "ownerUid": claim.get("ownerUid"),
            "ownerEmail": claim.get("ownerEmail"),
            "claimedOsmId": claim.get("osmId"),
            "verified": True,
            "status": "active",
            "approvalStatus": "approved",
            "avgRating": None,
            "reviewCount": 0,
            "createdAt": now,
            "updatedAt": now,
        }
        biz_ref = db.collection("businesses").document()
        biz_ref.set(biz_data)
        business_id = biz_ref.id

        db.collection("businessOwners").document(claim.get("ownerUid", claim_id)).set(
            {
                "uid": claim.get("ownerUid"),
                "email": claim.get("ownerEmail"),
                "businessIds": [business_id],
                "verifiedAt": now,
            },
            merge=True,
        )

    return {"id": claim_id, "decision": payload.decision, "businessId": business_id}


@router.patch("/admin/businesses/{business_id}/status")
async def admin_set_business_status(
    business_id: str,
    payload: BusinessStatusRequest,
    admin: AuthenticatedUser = Depends(require_admin),
):
    db = get_firestore()
    ref = db.collection("businesses").document(business_id)
    if not ref.get().exists:
        raise HTTPException(status_code=404, detail="Business not found.")
    approval = "approved" if payload.status == "active" else payload.status
    ref.set(
        {
            "status": payload.status,
            "approvalStatus": approval,
            "updatedAt": _now_iso(),
            "moderatedBy": admin.uid,
        },
        merge=True,
    )
    return {"id": business_id, "status": payload.status, "approvalStatus": approval}

"""Additive FastAPI routes for NearNest multi-vendor marketplace, shop registration, and approvals."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from app.database.firebase import AuthenticatedUser, get_firestore, require_admin, require_auth
from app.services.geo import encode_geohash
from app.services.marketplace_service import (
    apply_decision_fields,
    build_diff_revision,
    create_approval_request,
    get_user_role,
    is_business_approved,
    list_public_approved_items,
    log_admin_action,
    now_iso,
    push_notification,
)

router = APIRouter(prefix="/api", tags=["Marketplace"])


# ---------------------------------------------------------------------------
# Pydantic Schemas
# ---------------------------------------------------------------------------

class ShopOwnerRegisterRequest(BaseModel):
    ownerName: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=3, max_length=200)
    phone: str = Field(..., min_length=6, max_length=30)
    businessName: str = Field(..., min_length=2, max_length=200)
    category: str = Field(..., min_length=2, max_length=80)
    description: Optional[str] = Field(default="", max_length=2000)
    address: str = Field(..., min_length=4, max_length=300)
    city: str = Field(..., min_length=2, max_length=120)
    postalCode: str = Field(..., min_length=3, max_length=20)
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    openingHours: Optional[str] = None
    logoUrl: Optional[str] = None
    coverImageUrl: Optional[str] = None
    photos: List[str] = Field(default_factory=list)
    verificationDocs: List[str] = Field(default_factory=list)


class ShopUpdateRequest(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    postalCode: Optional[str] = None
    phone: Optional[str] = None
    website: Optional[str] = None
    openingHours: Optional[str] = None
    lat: Optional[float] = Field(default=None, ge=-90, le=90)
    lon: Optional[float] = Field(default=None, ge=-180, le=180)
    logoUrl: Optional[str] = None
    coverImageUrl: Optional[str] = None
    photos: Optional[List[str]] = None
    temporarilyClosed: Optional[bool] = None
    resubmit: Optional[bool] = False


class ProductCreateRequest(BaseModel):
    businessId: str
    name: str = Field(..., min_length=2, max_length=200)
    category: str = Field(..., min_length=2, max_length=80)
    description: Optional[str] = ""
    brand: Optional[str] = None
    originalPrice: float = Field(..., ge=0)
    sellingPrice: float = Field(..., ge=0)
    discountPercent: Optional[float] = Field(default=0, ge=0, le=100)
    stock: int = Field(default=0, ge=0)
    available: bool = True
    images: List[str] = Field(default_factory=list)
    specifications: Dict[str, str] = Field(default_factory=dict)
    variants: List[str] = Field(default_factory=list)
    saveAsDraft: bool = False


class ProductUpdateRequest(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    brand: Optional[str] = None
    originalPrice: Optional[float] = Field(default=None, ge=0)
    sellingPrice: Optional[float] = Field(default=None, ge=0)
    discountPercent: Optional[float] = Field(default=None, ge=0, le=100)
    stock: Optional[int] = Field(default=None, ge=0)
    available: Optional[bool] = None
    images: Optional[List[str]] = None
    specifications: Optional[Dict[str, str]] = None
    variants: Optional[List[str]] = None
    resubmit: Optional[bool] = False


class ServiceCreateRequest(BaseModel):
    businessId: str
    name: str = Field(..., min_length=2, max_length=200)
    category: str = Field(..., min_length=2, max_length=80)
    description: Optional[str] = ""
    pricing: str = Field(..., min_length=1, max_length=120)
    location: Optional[str] = None
    contactPhone: Optional[str] = None
    availability: Optional[str] = "Mon-Sat 09:00-18:00"
    photos: List[str] = Field(default_factory=list)
    saveAsDraft: bool = False


class ServiceUpdateRequest(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    pricing: Optional[str] = None
    location: Optional[str] = None
    contactPhone: Optional[str] = None
    availability: Optional[str] = None
    photos: Optional[List[str]] = None
    resubmit: Optional[bool] = False


class CustomerEnquiryRequest(BaseModel):
    businessId: str
    businessName: str
    ownerUid: str
    message: str = Field(..., min_length=3, max_length=1000)
    contactPhone: Optional[str] = None


class AdminDecisionRequest(BaseModel):
    decision: Literal["approve", "reject", "request_info", "suspend", "restore"]
    reason: Optional[str] = Field(default=None, max_length=600)


def _require_owner_or_admin(db, user: AuthenticatedUser) -> str:
    role = get_user_role(db, user.uid, user.is_admin)
    if role not in {"shop_owner", "admin"}:
        raise HTTPException(
            status_code=403,
            detail="Shop owner privileges required. Register your shop first.",
        )
    return role


# ---------------------------------------------------------------------------
# Public Marketplace Endpoints (strictly approved-only)
# ---------------------------------------------------------------------------

@router.get("/marketplace/shops")
async def public_marketplace_shops(
    category: Optional[str] = Query(default="all"),
    q: Optional[str] = Query(default=None),
    limit: int = Query(default=60, ge=1, le=120),
):
    db = get_firestore()
    if db is None:
        return {"shops": [], "total": 0}
    q_lower = (q or "").strip().lower()
    shops = []
    for doc in db.collection("businesses").stream():
        d = doc.to_dict() or {}
        if not is_business_approved(d):
            continue
        if category and category != "all" and str(d.get("category", "")).lower() != category.lower():
            continue
        if q_lower and q_lower not in f"{d.get('name', '')} {d.get('description', '')} {d.get('city', '')}".lower():
            continue
        d["id"] = doc.id
        shops.append(d)
    return {"shops": shops[:limit], "total": len(shops)}


@router.get("/marketplace/products")
async def public_marketplace_products(
    category: Optional[str] = Query(default="all"),
    business_id: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    limit: int = Query(default=80, ge=1, le=120),
):
    items = list_public_approved_items("products", category=category, business_id=business_id, query=q, limit=limit)
    return {"products": items, "total": len(items)}


@router.get("/marketplace/services")
async def public_marketplace_services(
    category: Optional[str] = Query(default="all"),
    business_id: Optional[str] = Query(default=None),
    q: Optional[str] = Query(default=None),
    limit: int = Query(default=80, ge=1, le=120),
):
    items = list_public_approved_items("services", category=category, business_id=business_id, query=q, limit=limit)
    return {"services": items, "total": len(items)}


@router.post("/marketplace/enquiries")
async def create_customer_enquiry(
    payload: CustomerEnquiryRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    data = {
        **payload.model_dump(),
        "customerUid": user.uid,
        "customerEmail": user.email,
        "customerName": user.name or (user.email.split("@")[0] if user.email else "Customer"),
        "status": "new",
        "createdAt": now_iso(),
    }
    ref = db.collection("enquiries").document()
    ref.set(data)
    push_notification(
        db,
        payload.ownerUid,
        title="New customer enquiry",
        body=f"{data['customerName']} enquired about {payload.businessName}.",
        notif_type="enquiry",
        entity_id=payload.businessId,
    )
    data["id"] = ref.id
    return {"enquiry": data}


# ---------------------------------------------------------------------------
# Shop Owner Registration & Role Endpoint
# ---------------------------------------------------------------------------

@router.get("/marketplace/me/role")
async def get_my_role(user: AuthenticatedUser = Depends(require_auth)):
    db = get_firestore()
    return {"uid": user.uid, "role": get_user_role(db, user.uid, user.is_admin)}


@router.post("/marketplace/register-shop-owner")
async def register_shop_owner(
    payload: ShopOwnerRegisterRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    """Assign shop_owner role (never admin!) and create a pending business awaiting admin approval."""
    db = get_firestore()
    ts = now_iso()

    # Preserve admin role if an admin tests registering a shop; otherwise assign shop_owner
    current_role = get_user_role(db, user.uid, user.is_admin)
    new_role = "admin" if current_role == "admin" else "shop_owner"

    db.collection("users").document(user.uid).set(
        {
            "uid": user.uid,
            "displayName": payload.ownerName,
            "email": payload.email,
            "phoneNumber": payload.phone,
            "role": new_role,
            "updatedAt": ts,
        },
        merge=True,
    )

    biz_data = {
        "name": payload.businessName,
        "category": payload.category,
        "description": payload.description or "",
        "address": payload.address,
        "city": payload.city,
        "postalCode": payload.postalCode,
        "lat": payload.lat,
        "lon": payload.lon,
        "geohash": encode_geohash(payload.lat, payload.lon, precision=7),
        "phone": payload.phone,
        "openingHours": payload.openingHours,
        "logoUrl": payload.logoUrl,
        "coverImageUrl": payload.coverImageUrl,
        "photos": payload.photos,
        "verificationDocs": payload.verificationDocs,
        "ownerUid": user.uid,
        "ownerName": payload.ownerName,
        "ownerEmail": payload.email,
        "status": "pending",
        "approvalStatus": "pending",
        "verified": False,
        "temporarilyClosed": False,
        "viewCount": 0,
        "favouriteCount": 0,
        "avgRating": None,
        "reviewCount": 0,
        "reviewerId": None,
        "rejectionReason": None,
        "approvedAt": None,
        "createdAt": ts,
        "updatedAt": ts,
    }
    biz_ref = db.collection("businesses").document()
    biz_ref.set(biz_data)
    biz_id = biz_ref.id

    db.collection("businessOwners").document(user.uid).set(
        {
            "uid": user.uid,
            "ownerName": payload.ownerName,
            "email": payload.email,
            "phone": payload.phone,
            "businessIds": [biz_id],
            "updatedAt": ts,
        },
        merge=True,
    )

    create_approval_request(
        db,
        entity_type="business",
        entity_id=biz_id,
        entity_name=payload.businessName,
        owner_uid=user.uid,
        owner_email=payload.email,
        summary=f"New shop registration: {payload.businessName} ({payload.city})",
    )
    push_notification(
        db,
        user.uid,
        title="Shop registration received",
        body=f"{payload.businessName} is pending admin approval. You can already manage products and profile in your Seller Dashboard.",
        notif_type="shop_registration",
        entity_id=biz_id,
    )

    biz_data["id"] = biz_id
    return {"role": new_role, "business": biz_data}


# ---------------------------------------------------------------------------
# Shop Owner Dashboard Endpoints
# ---------------------------------------------------------------------------

@router.get("/marketplace/owner/overview")
async def owner_overview(user: AuthenticatedUser = Depends(require_auth)):
    db = get_firestore()
    _require_owner_or_admin(db, user)

    shops = []
    total_views = 0
    total_favs = 0
    for doc in db.collection("businesses").where("ownerUid", "==", user.uid).stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        shops.append(d)
        total_views += int(d.get("viewCount", 0))
        total_favs += int(d.get("favouriteCount", 0))

    products = [doc.to_dict() or {} for doc in db.collection("products").where("ownerUid", "==", user.uid).stream()]
    services = [doc.to_dict() or {} for doc in db.collection("services").where("ownerUid", "==", user.uid).stream()]
    enquiries = sum(1 for _ in db.collection("enquiries").where("ownerUid", "==", user.uid).stream())

    return {
        "stats": {
            "totalShops": len(shops),
            "totalProducts": len(products),
            "approvedProducts": sum(1 for p in products if p.get("status") == "approved"),
            "pendingProducts": sum(1 for p in products if p.get("status") == "pending"),
            "rejectedProducts": sum(1 for p in products if p.get("status") == "rejected"),
            "totalServices": len(services),
            "approvedServices": sum(1 for s in services if s.get("status") == "approved"),
            "totalShopViews": total_views,
            "customerEnquiries": enquiries,
            "favouriteCount": total_favs,
        },
        "shops": shops,
    }


@router.get("/marketplace/owner/shops")
async def owner_list_shops(user: AuthenticatedUser = Depends(require_auth)):
    db = get_firestore()
    _require_owner_or_admin(db, user)
    rows = []
    for doc in db.collection("businesses").where("ownerUid", "==", user.uid).stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        rows.append(d)
    return {"shops": rows}


@router.put("/marketplace/owner/shops/{business_id}")
async def owner_update_shop(
    business_id: str,
    payload: ShopUpdateRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    _require_owner_or_admin(db, user)
    ref = db.collection("businesses").document(business_id)
    doc = ref.get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Shop not found.")
    existing = doc.to_dict() or {}
    if existing.get("ownerUid") != user.uid and not user.is_admin:
        raise HTTPException(status_code=403, detail="You can only manage your own shop.")
    if existing.get("status") == "suspended":
        raise HTTPException(status_code=403, detail="Suspended shops cannot be modified until restored by admin.")

    updates = payload.model_dump(exclude_none=True, exclude={"resubmit"})
    if "lat" in updates and "lon" in updates:
        updates["geohash"] = encode_geohash(float(updates["lat"]), float(updates["lon"]), precision=7)

    # Approved shop edits create a pending revision so approved info stays visible
    if is_business_approved(existing) and any(k != "temporarilyClosed" for k in updates):
        revision = build_diff_revision(
            "business",
            business_id,
            existing.get("name", "Shop"),
            user.uid,
            existing,
            updates,
        )
        rev_ref = db.collection("businessUpdates").document()
        rev_ref.set(revision)
        create_approval_request(
            db,
            entity_type="business_update",
            entity_id=rev_ref.id,
            entity_name=existing.get("name", "Shop"),
            owner_uid=user.uid,
            owner_email=user.email,
            summary=f"Profile update request for {existing.get('name')}",
        )
        revision["id"] = rev_ref.id
        return {"mode": "pending_revision", "revision": revision}

    # Pending / rejected / temporarilyClosed toggle updates directly
    updates["updatedAt"] = now_iso()
    if payload.resubmit and existing.get("status") == "rejected":
        updates["status"] = "pending"
        updates["approvalStatus"] = "pending"
        updates["rejectionReason"] = None
    ref.set(updates, merge=True)
    return {"mode": "updated", "updated": updates}


@router.get("/marketplace/owner/products")
async def owner_list_products(user: AuthenticatedUser = Depends(require_auth)):
    db = get_firestore()
    _require_owner_or_admin(db, user)
    rows = []
    for doc in db.collection("products").where("ownerUid", "==", user.uid).stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        rows.append(d)
    rows.sort(key=lambda r: r.get("updatedAt", ""), reverse=True)
    return {"products": rows}


@router.post("/marketplace/owner/products")
async def owner_create_product(
    payload: ProductCreateRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    _require_owner_or_admin(db, user)
    biz_doc = db.collection("businesses").document(payload.businessId).get()
    if not biz_doc.exists:
        raise HTTPException(status_code=404, detail="Business not found.")
    if (biz_doc.to_dict() or {}).get("ownerUid") != user.uid and not user.is_admin:
        raise HTTPException(status_code=403, detail="Forbidden.")

    ts = now_iso()
    status = "draft" if payload.saveAsDraft else "pending"
    data = {
        **payload.model_dump(exclude={"saveAsDraft"}),
        "ownerUid": user.uid,
        "status": status,
        "approvalStatus": status,
        "reviewerId": None,
        "rejectionReason": None,
        "approvedAt": None,
        "createdAt": ts,
        "updatedAt": ts,
    }
    ref = db.collection("products").document()
    ref.set(data)
    if status == "pending":
        create_approval_request(db, "product", ref.id, payload.name, user.uid, user.email, f"New product: {payload.name}")
        push_notification(db, user.uid, "Product submitted", f"{payload.name} is awaiting admin approval.", "product_submission", ref.id)
    data["id"] = ref.id
    return {"product": data}


@router.put("/marketplace/owner/products/{product_id}")
async def owner_update_product(
    product_id: str,
    payload: ProductUpdateRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    _require_owner_or_admin(db, user)
    ref = db.collection("products").document(product_id)
    doc = ref.get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Product not found.")
    existing = doc.to_dict() or {}
    if existing.get("ownerUid") != user.uid and not user.is_admin:
        raise HTTPException(status_code=403, detail="Forbidden.")

    updates = payload.model_dump(exclude_none=True, exclude={"resubmit"})
    if existing.get("status") == "approved":
        # Non-destructive pending revision — keep approved version live!
        revision = build_diff_revision("product", product_id, existing.get("name", "Product"), user.uid, existing, updates)
        rev_ref = db.collection("productUpdates").document()
        rev_ref.set(revision)
        create_approval_request(db, "product_update", rev_ref.id, existing.get("name", "Product"), user.uid, user.email, f"Product update: {existing.get('name')}")
        revision["id"] = rev_ref.id
        return {"mode": "pending_revision", "revision": revision}

    updates["updatedAt"] = now_iso()
    if payload.resubmit or existing.get("status") == "rejected":
        updates["status"] = "pending"
        updates["approvalStatus"] = "pending"
        updates["rejectionReason"] = None
    ref.set(updates, merge=True)
    return {"mode": "updated", "updated": updates}


@router.delete("/marketplace/owner/products/{product_id}")
async def owner_delete_product(product_id: str, user: AuthenticatedUser = Depends(require_auth)):
    db = get_firestore()
    _require_owner_or_admin(db, user)
    ref = db.collection("products").document(product_id)
    doc = ref.get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Product not found.")
    if (doc.to_dict() or {}).get("ownerUid") != user.uid and not user.is_admin:
        raise HTTPException(status_code=403, detail="Forbidden.")
    ref.delete()
    return {"deleted": True, "id": product_id}


@router.get("/marketplace/owner/services")
async def owner_list_services(user: AuthenticatedUser = Depends(require_auth)):
    db = get_firestore()
    _require_owner_or_admin(db, user)
    rows = []
    for doc in db.collection("services").where("ownerUid", "==", user.uid).stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        rows.append(d)
    rows.sort(key=lambda r: r.get("updatedAt", ""), reverse=True)
    return {"services": rows}


@router.post("/marketplace/owner/services")
async def owner_create_service(
    payload: ServiceCreateRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    _require_owner_or_admin(db, user)
    biz_doc = db.collection("businesses").document(payload.businessId).get()
    if not biz_doc.exists:
        raise HTTPException(status_code=404, detail="Business not found.")
    if (biz_doc.to_dict() or {}).get("ownerUid") != user.uid and not user.is_admin:
        raise HTTPException(status_code=403, detail="Forbidden.")

    ts = now_iso()
    status = "draft" if payload.saveAsDraft else "pending"
    data = {
        **payload.model_dump(exclude={"saveAsDraft"}),
        "ownerUid": user.uid,
        "status": status,
        "approvalStatus": status,
        "reviewerId": None,
        "rejectionReason": None,
        "approvedAt": None,
        "createdAt": ts,
        "updatedAt": ts,
    }
    ref = db.collection("services").document()
    ref.set(data)
    if status == "pending":
        create_approval_request(db, "service", ref.id, payload.name, user.uid, user.email, f"New service: {payload.name}")
        push_notification(db, user.uid, "Service submitted", f"{payload.name} is awaiting admin approval.", "service_submission", ref.id)
    data["id"] = ref.id
    return {"service": data}


@router.put("/marketplace/owner/services/{service_id}")
async def owner_update_service(
    service_id: str,
    payload: ServiceUpdateRequest,
    user: AuthenticatedUser = Depends(require_auth),
):
    db = get_firestore()
    _require_owner_or_admin(db, user)
    ref = db.collection("services").document(service_id)
    doc = ref.get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Service not found.")
    existing = doc.to_dict() or {}
    if existing.get("ownerUid") != user.uid and not user.is_admin:
        raise HTTPException(status_code=403, detail="Forbidden.")

    updates = payload.model_dump(exclude_none=True, exclude={"resubmit"})
    if existing.get("status") == "approved":
        revision = build_diff_revision("service", service_id, existing.get("name", "Service"), user.uid, existing, updates)
        rev_ref = db.collection("serviceUpdates").document()
        rev_ref.set(revision)
        create_approval_request(db, "service_update", rev_ref.id, existing.get("name", "Service"), user.uid, user.email, f"Service update: {existing.get('name')}")
        revision["id"] = rev_ref.id
        return {"mode": "pending_revision", "revision": revision}

    updates["updatedAt"] = now_iso()
    if payload.resubmit or existing.get("status") == "rejected":
        updates["status"] = "pending"
        updates["approvalStatus"] = "pending"
        updates["rejectionReason"] = None
    ref.set(updates, merge=True)
    return {"mode": "updated", "updated": updates}


@router.delete("/marketplace/owner/services/{service_id}")
async def owner_delete_service(service_id: str, user: AuthenticatedUser = Depends(require_auth)):
    db = get_firestore()
    _require_owner_or_admin(db, user)
    ref = db.collection("services").document(service_id)
    doc = ref.get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Service not found.")
    if (doc.to_dict() or {}).get("ownerUid") != user.uid and not user.is_admin:
        raise HTTPException(status_code=403, detail="Forbidden.")
    ref.delete()
    return {"deleted": True, "id": service_id}


@router.get("/marketplace/owner/enquiries")
async def owner_list_enquiries(user: AuthenticatedUser = Depends(require_auth)):
    db = get_firestore()
    _require_owner_or_admin(db, user)
    rows = []
    for doc in db.collection("enquiries").where("ownerUid", "==", user.uid).stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        rows.append(d)
    rows.sort(key=lambda r: r.get("createdAt", ""), reverse=True)
    return {"enquiries": rows}


@router.get("/marketplace/owner/notifications")
async def my_notifications(user: AuthenticatedUser = Depends(require_auth)):
    db = get_firestore()
    rows = []
    for doc in db.collection("notifications").where("userId", "==", user.uid).stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        rows.append(d)
    rows.sort(key=lambda r: r.get("createdAt", ""), reverse=True)
    return {"notifications": rows}


@router.patch("/marketplace/owner/notifications/{notif_id}/read")
async def mark_notification_read(notif_id: str, user: AuthenticatedUser = Depends(require_auth)):
    db = get_firestore()
    ref = db.collection("notifications").document(notif_id)
    doc = ref.get()
    if not doc.exists or (doc.to_dict() or {}).get("userId") != user.uid:
        raise HTTPException(status_code=404, detail="Notification not found.")
    ref.set({"read": True}, merge=True)
    return {"id": notif_id, "read": True}


# ---------------------------------------------------------------------------
# Admin Marketplace Approval & Audit Endpoints
# ---------------------------------------------------------------------------

def _stream_all(db, col: str) -> List[Dict[str, Any]]:
    rows = []
    for doc in db.collection(col).stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        rows.append(d)
    rows.sort(key=lambda r: (r.get("status") != "pending", r.get("updatedAt") or r.get("createdAt") or ""))
    return rows


@router.get("/admin/marketplace/overview")
async def admin_marketplace_overview(admin: AuthenticatedUser = Depends(require_admin)):
    db = get_firestore()
    biz = _stream_all(db, "businesses")
    prods = _stream_all(db, "products")
    svcs = _stream_all(db, "services")
    bu = _stream_all(db, "businessUpdates")
    pu = _stream_all(db, "productUpdates")
    su = _stream_all(db, "serviceUpdates")
    return {
        "pendingShops": sum(1 for b in biz if b.get("status") == "pending"),
        "approvedShops": sum(1 for b in biz if is_business_approved(b)),
        "suspendedShops": sum(1 for b in biz if b.get("status") == "suspended"),
        "pendingProducts": sum(1 for p in prods if p.get("status") == "pending"),
        "pendingServices": sum(1 for s in svcs if s.get("status") == "pending"),
        "pendingUpdates": sum(1 for x in (bu + pu + su) if x.get("status") == "pending"),
    }


@router.get("/admin/marketplace/businesses")
async def admin_list_marketplace_businesses(admin: AuthenticatedUser = Depends(require_admin)):
    return {"businesses": _stream_all(get_firestore(), "businesses")}


@router.patch("/admin/marketplace/businesses/{business_id}/decision")
async def admin_decide_business(
    business_id: str,
    payload: AdminDecisionRequest,
    admin: AuthenticatedUser = Depends(require_admin),
):
    db = get_firestore()
    ref = db.collection("businesses").document(business_id)
    doc = ref.get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Business not found.")
    biz = doc.to_dict() or {}
    updates = apply_decision_fields(payload.decision, admin.uid, payload.reason)
    ref.set(updates, merge=True)

    log_admin_action(db, admin.uid, admin.email, payload.decision, "business", business_id, biz.get("name"), payload.reason)
    if biz.get("ownerUid"):
        new_status = updates["status"]
        push_notification(
            db,
            biz["ownerUid"],
            title=f"Shop {payload.decision.replace('_', ' ')}",
            body=f"{biz.get('name')} — {payload.reason or f'status updated to {new_status}.'}",
            notif_type=f"shop_{payload.decision}",
            entity_id=business_id,
            reason=payload.reason,
        )
    return {"id": business_id, "updated": updates}


@router.get("/admin/marketplace/products")
async def admin_list_marketplace_products(admin: AuthenticatedUser = Depends(require_admin)):
    return {"products": _stream_all(get_firestore(), "products")}


@router.patch("/admin/marketplace/products/{product_id}/decision")
async def admin_decide_product(
    product_id: str,
    payload: AdminDecisionRequest,
    admin: AuthenticatedUser = Depends(require_admin),
):
    db = get_firestore()
    ref = db.collection("products").document(product_id)
    doc = ref.get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Product not found.")
    item = doc.to_dict() or {}
    updates = apply_decision_fields(payload.decision, admin.uid, payload.reason)
    ref.set(updates, merge=True)
    log_admin_action(db, admin.uid, admin.email, payload.decision, "product", product_id, item.get("name"), payload.reason)
    if item.get("ownerUid"):
        push_notification(db, item["ownerUid"], f"Product {payload.decision}", f"{item.get('name')} — {payload.reason or updates['status']}", f"product_{payload.decision}", product_id, payload.reason)
    return {"id": product_id, "updated": updates}


@router.get("/admin/marketplace/services")
async def admin_list_marketplace_services(admin: AuthenticatedUser = Depends(require_admin)):
    return {"services": _stream_all(get_firestore(), "services")}


@router.patch("/admin/marketplace/services/{service_id}/decision")
async def admin_decide_service(
    service_id: str,
    payload: AdminDecisionRequest,
    admin: AuthenticatedUser = Depends(require_admin),
):
    db = get_firestore()
    ref = db.collection("services").document(service_id)
    doc = ref.get()
    if not doc.exists:
        raise HTTPException(status_code=404, detail="Service not found.")
    item = doc.to_dict() or {}
    updates = apply_decision_fields(payload.decision, admin.uid, payload.reason)
    ref.set(updates, merge=True)
    log_admin_action(db, admin.uid, admin.email, payload.decision, "service", service_id, item.get("name"), payload.reason)
    if item.get("ownerUid"):
        push_notification(db, item["ownerUid"], f"Service {payload.decision}", f"{item.get('name')} — {payload.reason or updates['status']}", f"service_{payload.decision}", service_id, payload.reason)
    return {"id": service_id, "updated": updates}


_UPDATE_COLLECTIONS = {
    "business": ("businessUpdates", "businesses"),
    "product": ("productUpdates", "products"),
    "service": ("serviceUpdates", "services"),
}


@router.get("/admin/marketplace/updates/{kind}")
async def admin_list_updates(
    kind: Literal["business", "product", "service"],
    admin: AuthenticatedUser = Depends(require_admin),
):
    update_col, _target = _UPDATE_COLLECTIONS[kind]
    return {"updates": _stream_all(get_firestore(), update_col)}


@router.patch("/admin/marketplace/updates/{kind}/{update_id}/decision")
async def admin_decide_update(
    kind: Literal["business", "product", "service"],
    update_id: str,
    payload: AdminDecisionRequest,
    admin: AuthenticatedUser = Depends(require_admin),
):
    db = get_firestore()
    update_col, target_col = _UPDATE_COLLECTIONS[kind]
    rev_ref = db.collection(update_col).document(update_id)
    rev_doc = rev_ref.get()
    if not rev_doc.exists:
        raise HTTPException(status_code=404, detail="Update request not found.")
    rev = rev_doc.to_dict() or {}
    ts = now_iso()

    if payload.decision == "approve":
        target_id = rev.get("entityId")
        proposed = rev.get("proposedData") or {}
        if target_id and proposed:
            db.collection(target_col).document(target_id).set(
                {**proposed, "updatedAt": ts, "approvedAt": ts, "reviewerId": admin.uid},
                merge=True,
            )
        rev_ref.set({"status": "approved", "approvedAt": ts, "reviewerId": admin.uid, "updatedAt": ts}, merge=True)
    else:
        rev_ref.set({"status": "rejected", "rejectionReason": payload.reason or "Rejected by administrator.", "reviewerId": admin.uid, "updatedAt": ts}, merge=True)

    log_admin_action(db, admin.uid, admin.email, f"update_{payload.decision}", f"{kind}_update", update_id, rev.get("entityName"), payload.reason)
    if rev.get("ownerUid"):
        push_notification(
            db,
            rev["ownerUid"],
            f"{kind.capitalize()} update {payload.decision}d",
            f"{rev.get('entityName')} — {payload.reason or ('Changes are now live!' if payload.decision == 'approve' else 'Previous approved version remains live.')}",
            f"{kind}_update_{payload.decision}",
            rev.get("entityId"),
            payload.reason,
        )
    return {"id": update_id, "decision": payload.decision}


@router.get("/admin/marketplace/logs")
async def admin_activity_logs(admin: AuthenticatedUser = Depends(require_admin)):
    db = get_firestore()
    rows = []
    for doc in db.collection("adminActivityLogs").stream():
        d = doc.to_dict() or {}
        d["id"] = doc.id
        rows.append(d)
    rows.sort(key=lambda r: r.get("createdAt", ""), reverse=True)
    return {"logs": rows[:100]}

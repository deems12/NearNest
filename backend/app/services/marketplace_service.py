"""Multi-vendor marketplace business logic, visibility rules, revisions, and audit logging.

Exact visibility rules:
- Business public iff: status == "approved" (or legacy "active" with approvalStatus == "approved")
- Product public iff: business is approved AND product.status == "approved"
- Service public iff: business is approved AND service.status == "approved"
- Suspended, pending, and rejected records NEVER appear in public endpoints.
- Editing an approved business/product/service creates a pending revision without
  overwriting the previously approved version until an admin approves it.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from app.database.firebase import get_firestore


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def is_business_approved(data: Dict[str, Any]) -> bool:
    status = str(data.get("status", "")).lower()
    approval = str(data.get("approvalStatus", "")).lower()
    if status in {"suspended", "pending", "rejected", "archived", "deleted", "draft"}:
        return False
    if approval in {"pending", "rejected", "suspended", "draft"}:
        return False
    return status == "approved" or (status == "active" and approval in {"approved", ""})


def is_item_publicly_visible(item: Dict[str, Any], business: Optional[Dict[str, Any]]) -> bool:
    if not business or not is_business_approved(business):
        return False
    return str(item.get("status", "")).lower() == "approved"


def log_admin_action(
    db,
    admin_uid: str,
    admin_email: Optional[str],
    action: str,
    entity_type: str,
    entity_id: str,
    entity_name: Optional[str] = None,
    reason: Optional[str] = None,
    metadata: Optional[Dict[str, Any]] = None,
) -> None:
    if db is None:
        return
    db.collection("adminActivityLogs").add({
        "adminUid": admin_uid,
        "adminEmail": admin_email,
        "action": action,
        "entityType": entity_type,
        "entityId": entity_id,
        "entityName": entity_name,
        "reason": reason,
        "metadata": metadata or {},
        "createdAt": now_iso(),
    })


def push_notification(
    db,
    user_uid: str,
    title: str,
    body: str,
    notif_type: str = "marketplace",
    entity_id: Optional[str] = None,
    reason: Optional[str] = None,
) -> None:
    if db is None or not user_uid:
        return
    db.collection("notifications").add({
        "userId": user_uid,
        "title": title,
        "body": body,
        "type": notif_type,
        "entityId": entity_id,
        "reason": reason,
        "read": False,
        "createdAt": now_iso(),
    })


def create_approval_request(
    db,
    entity_type: str,
    entity_id: str,
    entity_name: str,
    owner_uid: str,
    owner_email: Optional[str] = None,
    summary: Optional[str] = None,
) -> None:
    if db is None:
        return
    db.collection("approvalRequests").add({
        "entityType": entity_type,
        "entityId": entity_id,
        "entityName": entity_name,
        "ownerUid": owner_uid,
        "ownerEmail": owner_email,
        "summary": summary or f"New {entity_type} submitted for admin review",
        "status": "pending",
        "createdAt": now_iso(),
        "updatedAt": now_iso(),
    })


def get_user_role(db, uid: str, is_admin_flag: bool = False) -> str:
    if is_admin_flag:
        return "admin"
    if db is None:
        return "customer"
    doc = db.collection("users").document(uid).get()
    if doc.exists:
        role = str((doc.to_dict() or {}).get("role", "customer")).lower()
        if role in {"customer", "shop_owner", "admin"}:
            return role
    owner_doc = db.collection("businessOwners").document(uid).get()
    if owner_doc.exists:
        return "shop_owner"
    return "customer"


def build_diff_revision(
    collection_name: str,
    entity_id: str,
    entity_name: str,
    owner_uid: str,
    previous_data: Dict[str, Any],
    proposed_updates: Dict[str, Any],
) -> Dict[str, Any]:
    """Build a pending revision record comparing previously approved vs newly submitted fields."""
    changed_prev: Dict[str, Any] = {}
    changed_next: Dict[str, Any] = {}
    for k, v in proposed_updates.items():
        if previous_data.get(k) != v:
            changed_prev[k] = previous_data.get(k)
            changed_next[k] = v
    return {
        "entityType": collection_name,
        "entityId": entity_id,
        "entityName": entity_name,
        "ownerUid": owner_uid,
        "previousData": changed_prev,
        "proposedData": changed_next,
        "status": "pending",
        "rejectionReason": None,
        "reviewerId": None,
        "createdAt": now_iso(),
        "updatedAt": now_iso(),
        "approvedAt": None,
    }


def apply_decision_fields(
    decision: str,
    reviewer_uid: str,
    reason: Optional[str] = None,
) -> Dict[str, Any]:
    """Compute standardized approval metadata fields for businesses/products/services."""
    ts = now_iso()
    if decision == "approve" or decision == "restore":
        return {
            "status": "approved",
            "approvalStatus": "approved",
            "verified": True,
            "approvedAt": ts,
            "reviewerId": reviewer_uid,
            "rejectionReason": None,
            "updatedAt": ts,
        }
    if decision == "reject":
        return {
            "status": "rejected",
            "approvalStatus": "rejected",
            "reviewerId": reviewer_uid,
            "rejectionReason": reason or "Rejected by administrator.",
            "updatedAt": ts,
        }
    if decision == "request_info":
        return {
            "status": "pending",
            "approvalStatus": "needs_info",
            "reviewerId": reviewer_uid,
            "rejectionReason": reason or "Additional information requested by administrator.",
            "updatedAt": ts,
        }
    if decision == "suspend":
        return {
            "status": "suspended",
            "approvalStatus": "suspended",
            "reviewerId": reviewer_uid,
            "rejectionReason": reason or "Suspended by administrator.",
            "updatedAt": ts,
        }
    raise ValueError(f"Unsupported decision: {decision}")


def list_public_approved_items(
    item_collection: str,
    category: Optional[str] = None,
    business_id: Optional[str] = None,
    query: Optional[str] = None,
    limit: int = 80,
) -> List[Dict[str, Any]]:
    """Return only products/services whose own status AND parent business status are approved."""
    db = get_firestore()
    if db is None:
        return []

    biz_cache: Dict[str, Dict[str, Any]] = {}
    for bdoc in db.collection("businesses").stream():
        bdata = bdoc.to_dict() or {}
        if is_business_approved(bdata):
            bdata["id"] = bdoc.id
            biz_cache[bdoc.id] = bdata

    q_lower = (query or "").strip().lower()
    results: List[Dict[str, Any]] = []
    for doc in db.collection(item_collection).stream():
        item = doc.to_dict() or {}
        bid = item.get("businessId")
        if business_id and bid != business_id:
            continue
        parent = biz_cache.get(bid)
        if not is_item_publicly_visible(item, parent):
            continue
        if category and category != "all" and str(item.get("category", "")).lower() != category.lower():
            continue
        if q_lower:
            haystack = f"{item.get('name', '')} {item.get('description', '')} {item.get('brand', '')} {parent.get('name', '')}".lower()
            if q_lower not in haystack:
                continue
        item["id"] = doc.id
        item["businessName"] = parent.get("name")
        item["businessAddress"] = parent.get("address")
        item["businessLat"] = parent.get("lat")
        item["businessLon"] = parent.get("lon")
        results.append(item)
        if len(results) >= limit:
            break
    return results

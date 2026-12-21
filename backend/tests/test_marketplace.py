"""Tests covering the full 14-step multi-vendor marketplace approval, revision, and visibility rules."""

from fastapi.testclient import TestClient

from app.main import app
from app.services.marketplace_service import (
    apply_decision_fields,
    build_diff_revision,
    is_business_approved,
    is_item_publicly_visible,
)

client = TestClient(app)


def test_marketplace_visibility_lifecycle():
    # Step 3: Newly registered shop is pending -> NOT publicly visible
    pending_shop = {"name": "Green Mart", "status": "pending", "approvalStatus": "pending"}
    assert is_business_approved(pending_shop) is False

    # Step 4-5: Admin approves shop -> publicly visible
    approved_updates = apply_decision_fields("approve", reviewer_uid="admin_1")
    approved_shop = {**pending_shop, **approved_updates}
    assert is_business_approved(approved_shop) is True

    # Step 6: Product submitted as pending -> NOT publicly visible even though shop is approved
    pending_prod = {"name": "Fresh Apples", "status": "pending", "sellingPrice": 120}
    assert is_item_publicly_visible(pending_prod, approved_shop) is False

    # Step 7-8: Admin approves product -> publicly visible
    approved_prod = {**pending_prod, **apply_decision_fields("approve", reviewer_uid="admin_1")}
    assert is_item_publicly_visible(approved_prod, approved_shop) is True

    # Step 9-10: Shop owner edits approved product -> creates non-destructive pending revision
    revision = build_diff_revision(
        "product",
        "prod_1",
        approved_prod["name"],
        "owner_1",
        approved_prod,
        {"sellingPrice": 150, "name": "Fresh Apples"},
    )
    assert revision["status"] == "pending"
    assert revision["previousData"] == {"sellingPrice": 120}
    assert revision["proposedData"] == {"sellingPrice": 150}
    # Original approved product stays unchanged while revision is pending
    assert approved_prod["sellingPrice"] == 120

    # Step 11-12: Admin rejects with reason
    rejected = {**pending_prod, **apply_decision_fields("reject", reviewer_uid="admin_1", reason="Add clear photo")}
    assert rejected["status"] == "rejected"
    assert rejected["rejectionReason"] == "Add clear photo"
    assert is_item_publicly_visible(rejected, approved_shop) is False

    # Step 13-14: Admin suspends business -> business AND its approved products disappear publicly
    suspended_shop = {**approved_shop, **apply_decision_fields("suspend", reviewer_uid="admin_1", reason="Policy check")}
    assert is_business_approved(suspended_shop) is False
    assert is_item_publicly_visible(approved_prod, suspended_shop) is False

    # Restoring brings them back
    restored_shop = {**suspended_shop, **apply_decision_fields("restore", reviewer_uid="admin_1")}
    assert is_business_approved(restored_shop) is True
    assert is_item_publicly_visible(approved_prod, restored_shop) is True


def test_marketplace_routes_require_auth():
    assert client.post("/api/marketplace/register-shop-owner", json={
        "ownerName": "Test",
        "email": "a@b.com",
        "phone": "9999999999",
        "businessName": "Shop",
        "category": "shopping",
        "address": "Main St 1",
        "city": "City",
        "postalCode": "560001",
        "lat": 12.9,
        "lon": 77.5,
    }).status_code == 401
    assert client.get("/api/marketplace/owner/overview").status_code == 401
    assert client.get("/api/marketplace/owner/products").status_code == 401
    assert client.get("/api/marketplace/owner/services").status_code == 401
    assert client.get("/api/admin/marketplace/overview").status_code == 401
    assert client.get("/api/admin/marketplace/logs").status_code == 401

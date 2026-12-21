"""Backend unit and route tests for NearNest API."""

from fastapi.testclient import TestClient

from app.ai.assistant import parse_natural_language_query
from app.main import app
from app.services.geo import encode_geohash, haversine_km

client = TestClient(app)


def test_health_endpoint():
    resp = client.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["mapProvider"]["type"] == "openstreetmap"
    assert data["mapProvider"]["googleMapsApiKeyRequired"] is False


def test_categories_endpoint():
    resp = client.get("/api/categories")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 8
    ids = {c["id"] for c in data["categories"]}
    assert ids == {
        "healthcare",
        "food",
        "shopping",
        "banking",
        "transportation",
        "education",
        "government",
        "local_services",
    }


def test_protected_endpoints_require_token():
    assert client.get("/api/favourites").status_code == 401
    assert client.post("/api/reviews", json={"placeId": "osm:node:1", "placeName": "X", "rating": 5, "comment": "Good"}).status_code == 401
    assert client.get("/api/admin/analytics").status_code == 401


def test_ai_query_parser():
    p1 = parse_natural_language_query("Find the nearest hospital")
    assert p1["category"] == "healthcare"
    assert p1["subcategory"] == "hospitals"
    assert p1["intent"] == "nearest"

    p2 = parse_natural_language_query("Show restaurants within 3 km")
    assert p2["category"] == "food"
    assert p2["subcategory"] == "restaurants"
    assert p2["radiusKm"] == 3.0

    p3 = parse_natural_language_query("Compare nearby pharmacies")
    assert p3["subcategory"] == "pharmacies"
    assert p3["intent"] == "compare"


def test_geo_helpers():
    d = haversine_km(12.9716, 77.5946, 12.9716, 77.5946)
    assert d == 0.0
    d2 = haversine_km(28.6139, 77.2090, 28.5355, 77.3910)
    assert 15.0 < d2 < 25.0
    gh = encode_geohash(12.9716, 77.5946, precision=6)
    assert len(gh) == 6


def test_shop_visibility_and_deduplication():
    from app.schemas.common import PlaceItem
    from app.services.shop_discovery_service import deduplicate_shops, is_business_publicly_visible

    # Visibility rules
    assert is_business_publicly_visible({"status": "active", "approvalStatus": "approved"}) is True
    assert is_business_publicly_visible({"status": "pending", "approvalStatus": "pending"}) is False
    assert is_business_publicly_visible({"status": "active", "approvalStatus": "pending"}) is False
    assert is_business_publicly_visible({"status": "suspended", "approvalStatus": "approved"}) is False

    # Deduplication by claimedOsmId and by proximity + name
    osm = [
        PlaceItem(
            id="osm:node:101",
            source="openstreetmap",
            name="Apollo Pharmacy",
            category="healthcare",
            categoryLabel="Healthcare",
            lat=12.9716,
            lon=77.5946,
            distanceKm=0.1,
        ),
        PlaceItem(
            id="osm:node:102",
            source="openstreetmap",
            name="City Fresh Mart",
            category="shopping",
            categoryLabel="Shopping",
            lat=12.9720,
            lon=77.5950,
            distanceKm=0.2,
        ),
        PlaceItem(
            id="osm:node:103",
            source="openstreetmap",
            name="Corner Bakery",
            category="food",
            categoryLabel="Food",
            lat=12.9800,
            lon=77.6000,
            distanceKm=1.1,
        ),
    ]
    registered = [
        {
            "id": "fs:reg1",
            "claimedOsmId": "osm:node:101",
            "registrationStatus": "registered",
            "name": "Apollo Pharmacy Official",
            "lat": 12.9716,
            "lon": 77.5946,
            "distanceKm": 0.1,
        },
        {
            "id": "fs:reg2",
            "claimedOsmId": None,
            "registrationStatus": "registered",
            "name": "City Fresh Mart",
            "lat": 12.9721,
            "lon": 77.5951,
            "distanceKm": 0.2,
        },
    ]
    merged, dupes = deduplicate_shops(osm, registered)
    assert dupes == 2
    assert len(merged) == 3  # 2 registered + 1 unregistered OSM (Corner Bakery)
    names = {s["name"] for s in merged}
    assert "Apollo Pharmacy Official" in names
    assert "Corner Bakery" in names
    assert "Apollo Pharmacy" not in names


def test_claim_routes_require_auth():
    assert client.post("/api/shops/claims", json={
        "osmId": "osm:node:1",
        "shopName": "Test Shop",
        "category": "shopping",
        "lat": 12.9,
        "lon": 77.5,
        "ownerPhone": "9876543210",
        "verificationMethod": "phone_verification",
        "verificationProof": "9876543210",
    }).status_code == 401
    assert client.get("/api/shops/claims/mine").status_code == 401
    assert client.get("/api/shops/owner/businesses").status_code == 401
    assert client.get("/api/admin/claims").status_code == 401

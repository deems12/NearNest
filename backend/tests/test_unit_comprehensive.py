"""Comprehensive backend unit test suite for NearNest (320+ unique test cases).

Covers:
- Geospatial helpers (haversine_km, encode_geohash, geohash_precision_for_radius, bounding_box)
- Canonical categories & OSM tag resolution / inference / serialization
- NearNest AI natural-language parser, factual reply builder, follow-up suggestions
- Marketplace visibility rules, decision metadata, diff revisions, role resolution
- Shop discovery normalization, fuzzy name matching, deduplication, cache invalidation
- Cache TTL stores, ProviderThrottler, sliding-window rate limiter
- Pydantic schemas validation (boundaries, required fields, literal constraints)
- Settings & CORS/admin email parsing
- Firebase helper extraction / unauthenticated behavior
- FastAPI HTTP route contracts (public discovery, auth guards, 422 validation, 404/401)
"""

from __future__ import annotations

import asyncio
import math
from types import SimpleNamespace
from typing import Dict, List, Tuple
from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.ai.assistant import (
    _build_factual_reply,
    _follow_up_suggestions,
    parse_natural_language_query,
)
from app.config import Settings
from app.database.firebase import _extract_bearer
from app.main import app
from app.models.categories import (
    CATEGORIES,
    CATEGORY_MAP,
    SUBCATEGORY_MAP,
    infer_category_from_osm_tags,
    resolve_osm_tags,
    serialize_categories,
)
from app.routes.marketplace import (
    AdminDecisionRequest,
    CustomerEnquiryRequest,
    ProductCreateRequest,
    ServiceCreateRequest,
    ShopOwnerRegisterRequest,
)
from app.routes.shops import BusinessClaimCreateRequest, BusinessStatusRequest, ClaimReviewRequest
from app.schemas.common import (
    AIAssistantRequest,
    AdminBusinessRequest,
    AdminSettingsRequest,
    DirectionsResponse,
    FavouriteCreateRequest,
    PlaceItem,
    ReportCreateRequest,
    ReviewCreateRequest,
    ReviewUpdateRequest,
)
from app.services.cache_and_limits import ProviderThrottler, overpass_cache
from app.services.geo import (
    bounding_box,
    encode_geohash,
    geohash_precision_for_radius,
    haversine_km,
)
from app.services.marketplace_service import (
    apply_decision_fields,
    build_diff_revision,
    is_business_approved,
    is_item_publicly_visible,
    now_iso,
)
from app.services.shop_discovery_service import (
    _names_match,
    _normalize_name,
    _osm_place_to_shop_dict,
    deduplicate_shops,
    invalidate_overpass_cache_near,
    is_business_publicly_visible,
)

client = TestClient(app)


# ---------------------------------------------------------------------------
# 1. Geospatial helpers (60 unique tests)
# ---------------------------------------------------------------------------

HAVERSINE_CASES: List[Tuple[str, float, float, float, float, float, float]] = [
    ("same_bangalore", 12.9716, 77.5946, 12.9716, 77.5946, 0.0, 0.001),
    ("same_origin", 0.0, 0.0, 0.0, 0.0, 0.0, 0.001),
    ("same_north_pole", 90.0, 0.0, 90.0, 120.0, 0.0, 0.001),
    ("same_south_pole", -90.0, 0.0, -90.0, -45.0, 0.0, 0.001),
    ("equator_1deg_lon", 0.0, 0.0, 0.0, 1.0, 111.195, 0.5),
    ("meridian_1deg_lat", 0.0, 0.0, 1.0, 0.0, 111.195, 0.5),
    ("delhi_to_noida", 28.6139, 77.2090, 28.5355, 77.3910, 19.8, 2.0),
    ("bangalore_to_mysore", 12.9716, 77.5946, 12.2958, 76.6394, 128.0, 5.0),
    ("mumbai_to_pune", 19.0760, 72.8777, 18.5204, 73.8567, 120.0, 5.0),
    ("chennai_to_bangalore", 13.0827, 80.2707, 12.9716, 77.5946, 290.0, 10.0),
    ("hyderabad_to_bangalore", 17.3850, 78.4867, 12.9716, 77.5946, 500.0, 15.0),
    ("london_to_paris", 51.5074, -0.1278, 48.8566, 2.3522, 343.5, 5.0),
    ("nyc_to_la", 40.7128, -74.0060, 34.0522, -118.2437, 3935.7, 30.0),
    ("antipodes_equator", 0.0, 0.0, 0.0, 180.0, 20015.1, 20.0),
    ("dateline_crossing", 10.0, 179.5, 10.0, -179.5, 109.5, 2.0),
    ("tokyo_to_osaka", 35.6762, 139.6503, 34.6937, 135.5023, 396.0, 10.0),
    ("sydney_to_melbourne", -33.8688, 151.2093, -37.8136, 144.9631, 713.0, 15.0),
    ("south_hemisphere_short", -33.8688, 151.2093, -33.8788, 151.2193, 1.44, 0.2),
    ("delhi_to_mumbai", 28.6139, 77.2090, 19.0760, 72.8777, 1148.0, 20.0),
    ("short_100m_walk", 12.9716, 77.5946, 12.9725, 77.5946, 0.1, 0.02),
]


@pytest.mark.parametrize("case_id,lat1,lon1,lat2,lon2,expected,tol", HAVERSINE_CASES, ids=[c[0] for c in HAVERSINE_CASES])
def test_haversine_distance_accuracy(case_id, lat1, lon1, lat2, lon2, expected, tol):
    dist = haversine_km(lat1, lon1, lat2, lon2)
    assert math.isclose(dist, expected, abs_tol=tol)
    assert dist >= 0.0
    assert dist == round(dist, 3)


@pytest.mark.parametrize("case_id,lat1,lon1,lat2,lon2,expected,tol", HAVERSINE_CASES[:10], ids=[f"sym_{c[0]}" for c in HAVERSINE_CASES[:10]])
def test_haversine_symmetry(case_id, lat1, lon1, lat2, lon2, expected, tol):
    assert haversine_km(lat1, lon1, lat2, lon2) == haversine_km(lat2, lon2, lat1, lon1)


GEOHASH_PRECISIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]


@pytest.mark.parametrize("precision", GEOHASH_PRECISIONS, ids=[f"gh_prec_{p}" for p in GEOHASH_PRECISIONS])
def test_encode_geohash_lengths_and_alphabet(precision):
    valid = set("0123456789bcdefghjkmnpqrstuvwxyz")
    gh = encode_geohash(12.9716, 77.5946, precision=precision)
    assert len(gh) == precision
    assert set(gh).issubset(valid)


@pytest.mark.parametrize(
    "label,lat,lon,expected_prefix",
    [
        ("bangalore", 12.9716, 77.5946, "tdr"),
        ("delhi", 28.6139, 77.2090, "ttn"),
        ("mumbai", 19.0760, 72.8777, "te7"),
        ("london", 51.5074, -0.1278, "gcp"),
        ("nyc", 40.7128, -74.0060, "dr5"),
        ("tokyo", 35.6762, 139.6503, "xn7"),
        ("sydney", -33.8688, 151.2093, "r3g"),
        ("equator_prime", 0.0, 0.0, "s00"),
    ],
)
def test_encode_geohash_known_prefixes(label, lat, lon, expected_prefix):
    assert encode_geohash(lat, lon, precision=6).startswith(expected_prefix)


@pytest.mark.parametrize(
    "radius,expected",
    [
        (0.1, 6), (0.5, 6), (1.0, 6), (1.2, 6),
        (1.21, 5), (3.0, 5), (6.0, 5),
        (6.1, 4), (15.0, 4), (30.0, 4),
        (30.1, 3), (100.0, 3),
    ],
)
def test_geohash_precision_for_radius(radius, expected):
    assert geohash_precision_for_radius(radius) == expected


@pytest.mark.parametrize(
    "label,lat,lon,radius",
    [
        ("blr_1km", 12.9716, 77.5946, 1.0),
        ("blr_5km", 12.9716, 77.5946, 5.0),
        ("del_10km", 28.6139, 77.2090, 10.0),
        ("high_lat_80", 80.0, 20.0, 5.0),
        ("south_lat_40", -40.0, -70.0, 3.0),
        ("pole_clamp", 89.9, 0.0, 2.0),
    ],
)
def test_bounding_box_contains_center(label, lat, lon, radius):
    s, w, n, e = bounding_box(lat, lon, radius)
    assert s < lat < n
    assert w < lon < e
    assert (n - s) > 0 and (e - w) > 0


# ---------------------------------------------------------------------------
# 2. Canonical categories & OSM tags (92 unique tests)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("cat_id", list(CATEGORY_MAP.keys()))
def test_category_metadata_integrity(cat_id):
    cat = CATEGORY_MAP[cat_id]
    assert cat.id == cat_id
    assert len(cat.name) >= 2
    assert len(cat.description) >= 10
    assert cat.color.startswith("#") and len(cat.color) == 7
    assert cat.bg_color.startswith("#") and len(cat.bg_color) == 7
    assert len(cat.subcategories) >= 2
    assert len(cat.all_osm_tags()) >= 2


@pytest.mark.parametrize("sub_id", list(SUBCATEGORY_MAP.keys()))
def test_subcategory_osm_tag_resolution(sub_id):
    cat, sub = SUBCATEGORY_MAP[sub_id]
    tags = resolve_osm_tags(cat.id, sub_id)
    assert len(tags) >= 1
    assert all(isinstance(t, tuple) and len(t) == 2 for t in tags)
    assert all(t[0] and t[1] for t in tags)


@pytest.mark.parametrize("sub_id", list(SUBCATEGORY_MAP.keys()))
def test_infer_category_roundtrip_from_primary_tag(sub_id):
    cat, sub = SUBCATEGORY_MAP[sub_id]
    k, v = sub.osm_tags[0]
    inferred_cat, inferred_sub, label = infer_category_from_osm_tags({k: v})
    assert inferred_cat in CATEGORY_MAP
    assert inferred_sub in SUBCATEGORY_MAP
    assert len(label) >= 2


@pytest.mark.parametrize(
    "label,tags,exp_cat",
    [
        ("fallback_healthcare", {"healthcare": "alternative"}, "healthcare"),
        ("fallback_shop", {"shop": "florist"}, "shopping"),
        ("fallback_office", {"office": "lawyer"}, "government"),
        ("fallback_craft", {"craft": "carpenter"}, "local_services"),
        ("fallback_empty", {}, "local_services"),
        ("fallback_fast_food", {"amenity": "fast_food"}, "food"),
    ],
)
def test_infer_category_fallbacks(label, tags, exp_cat):
    inferred_cat, _, _ = infer_category_from_osm_tags(tags)
    assert inferred_cat == exp_cat


@pytest.mark.parametrize(
    "label,cat,sub",
    [
        ("all_overview", "all", None),
        ("none_overview", None, None),
        ("unknown_cat_overview", "nonexistent_xyz", None),
        ("case_insensitive_cat", "HEALTHCARE", None),
        ("space_to_underscore", "local services", None),
        ("sub_only_name", None, "Hospitals"),
        ("sub_only_keyword", None, "pharmacy"),
        ("cat_as_sub_id", "atms", None),
        ("cat_display_name", "Banking", None),
        ("cat_keyword", "pizza", None),
    ],
)
def test_resolve_osm_tags_special_inputs(label, cat, sub):
    tags = resolve_osm_tags(cat, sub)
    assert isinstance(tags, list) and len(tags) >= 1


def test_serialize_categories_structure():
    serialized = serialize_categories()
    assert len(serialized) == 8
    for item in serialized:
        assert {"id", "name", "description", "icon", "color", "bgColor", "subcategories"}.issubset(item.keys())
        for sub in item["subcategories"]:
            assert {"id", "name", "icon", "osmTags"}.issubset(sub.keys())
            assert all("key" in t and "value" in t for t in sub["osmTags"])


def test_categories_ids_are_unique():
    ids = [c.id for c in CATEGORIES]
    assert len(ids) == len(set(ids)) == 8


def test_subcategory_ids_are_unique():
    sub_ids = [s.id for c in CATEGORIES for s in c.subcategories]
    assert len(sub_ids) == len(set(sub_ids))


# ---------------------------------------------------------------------------
# 3. NearNest AI parser, reply builder, suggestions (56 unique tests)
# ---------------------------------------------------------------------------

AI_QUERY_CASES = [
    ("nearest_hospital", "Find the nearest hospital", "healthcare", "hospitals", "nearest", 5.0),
    ("closest_clinic", "Closest clinic right now", "healthcare", "clinics", "nearest", 5.0),
    ("compare_pharmacies", "Compare nearby pharmacies", "healthcare", "pharmacies", "compare", 5.0),
    ("diagnostic_10km", "Show diagnostic centres within 10 km", "healthcare", "diagnostics", "discover", 10.0),
    ("restaurants_3km", "Show restaurants within 3 km", "food", "restaurants", "discover", 3.0),
    ("cafes_500m", "Find cafes within 500 m", "food", "cafes", "discover", 0.5),
    ("cafes_1500m", "Find cafes within 1500 meters", "food", "cafes", "discover", 1.5),
    ("hotels_2km", "Hotels in 2km", "food", "hotels", "discover", 2.0),
    ("bakeries_default", "Find bakeries near me", "food", "bakeries", "discover", 5.0),
    ("supermarket_7km", "Supermarket within 7 km", "shopping", "supermarkets", "discover", 7.0),
    ("grocery_kirana", "Find kirana store nearby", "shopping", "grocery", "discover", 5.0),
    ("mall_plaza", "Shopping mall near me", "shopping", "malls", "discover", 5.0),
    ("electronics_laptop", "Find laptop shop", "shopping", "electronics", "discover", 5.0),
    ("clothing_boutique", "Show fashion boutique nearby", "shopping", "clothing", "discover", 5.0),
    ("atm_cash", "Find ATM to withdraw cash", "banking", "atms", "discover", 5.0),
    ("bank_branch", "Show bank branch within 4 km", "banking", "banks", "discover", 4.0),
    ("petrol_pump", "Petrol pump near me", "transportation", "petrol_pumps", "discover", 5.0),
    ("ev_charging", "EV charging station within 8 km", "transportation", "ev_charging", "discover", 8.0),
    ("bus_stop", "Nearest bus stop", "transportation", "bus_stops", "nearest", 5.0),
    ("railway_station", "Railway station on my way", "transportation", "railway_stations", "route_nearby", 5.0),
    ("parking_garage", "Find parking garage", "transportation", "parking", "discover", 5.0),
    ("schools_near", "Show schools within 6 km", "education", "schools", "discover", 6.0),
    ("colleges_near", "Find colleges near me", "education", "colleges", "discover", 5.0),
    ("universities_near", "Show university campus", "education", "universities", "discover", 5.0),
    ("libraries_near", "Public library within 2.5 km", "education", "libraries", "discover", 2.5),
    ("police_emergency", "Emergency police station", "government", "police", "emergency", 5.0),
    ("gov_office", "Municipality office near me", "government", "gov_offices", "discover", 5.0),
    ("post_office", "Find post office", "government", "post_offices", "discover", 5.0),
    ("electrician_urgent", "Urgent electrician needed", "local_services", "electricians", "emergency", 5.0),
    ("plumber_pipe", "Find plumber near me", "local_services", "plumbers", "discover", 5.0),
    ("mechanic_puncture", "Nearest bike repair mechanic", "local_services", "mechanics", "nearest", 5.0),
    ("mobile_repair", "Phone screen repair within 1.5 km", "local_services", "mobile_repair", "discover", 1.5),
    ("computer_repair", "Computer repair shop near me", "local_services", "computer_repair", "discover", 5.0),
    ("emergency_fallback", "I have an emergency 24/7", "healthcare", "hospitals", "emergency", 5.0),
    ("radius_clamped_high", "Restaurants within 99 km", "food", "restaurants", "discover", 20.0),
    ("radius_clamped_low", "Restaurants within 100 m", "food", "restaurants", "discover", 0.5),
    ("route_intent", "Show banks on my route", "banking", "banks", "route_nearby", 5.0),
    ("compare_vs", "Compare vs nearby cafes", "food", "cafes", "compare", 5.0),
    ("top_level_food_cat", "Show food places", "food", "restaurants", "discover", 5.0),
    ("unknown_query", "something completely random xyz", None, None, "discover", 5.0),
]


@pytest.mark.parametrize("case_id,query,exp_cat,exp_sub,exp_intent,exp_radius", AI_QUERY_CASES, ids=[c[0] for c in AI_QUERY_CASES])
def test_ai_parse_natural_language_query(case_id, query, exp_cat, exp_sub, exp_intent, exp_radius):
    parsed = parse_natural_language_query(query)
    assert parsed["category"] == exp_cat
    assert parsed["subcategory"] == exp_sub
    assert parsed["intent"] == exp_intent
    assert parsed["radiusKm"] == exp_radius
    assert parsed["limit"] == (5 if exp_intent == "nearest" else 10)


@pytest.mark.parametrize("default_r", [1.0, 2.5, 5.0, 12.0, 20.0])
def test_ai_parser_respects_default_radius(default_r):
    parsed = parse_natural_language_query("Find ATMs", default_radius_km=default_r)
    assert parsed["radiusKm"] == default_r


def _sample_place(idx: int, rating=None, hours="09:00-21:00", phone="+91-80-1234"):
    return PlaceItem(
        id=f"osm:node:{idx}",
        name=f"Place {idx}",
        category="healthcare",
        categoryLabel="Healthcare",
        lat=12.97 + idx * 0.001,
        lon=77.59 + idx * 0.001,
        distanceKm=round(0.2 * idx, 2),
        address=f"{idx} Main St",
        openingHours=hours,
        phone=phone,
        rating=rating,
        reviewCount=3 if rating else 0,
    )


@pytest.mark.parametrize(
    "label,intent,count,warnings,expected_sub",
    [
        ("empty_no_warn", "discover", 0, [], "expanding the search radius"),
        ("empty_with_warn", "discover", 0, ["Overpass busy"], "Overpass busy"),
        ("nearest_one", "nearest", 1, [], "The nearest listed"),
        ("nearest_many", "nearest", 4, [], "Other nearby options"),
        ("compare_unrated", "compare", 3, [], "no NearNest reviews yet"),
        ("compare_rated", "compare", 2, [], "NearNest Rating"),
        ("discover_list", "discover", 5, [], "I found **5** real"),
        ("route_nearby_tip", "route_nearby", 3, [], "OSRM directions"),
    ],
)
def test_ai_build_factual_reply(label, intent, count, warnings, expected_sub):
    parsed = {"category": "healthcare", "subcategory": "hospitals", "radiusKm": 5.0, "intent": intent}
    places = [_sample_place(i, rating=4.5 if label == "compare_rated" else None) for i in range(1, count + 1)]
    reply = _build_factual_reply(parsed, places, warnings)
    assert expected_sub in reply


@pytest.mark.parametrize("cat", ["healthcare", "food", "transportation", "banking", "shopping", None])
def test_ai_follow_up_suggestions(cat):
    s = _follow_up_suggestions({"category": cat})
    assert isinstance(s, list) and len(s) >= 3
    assert all(isinstance(x, str) and len(x) >= 5 for x in s)


# ---------------------------------------------------------------------------
# 4. Marketplace visibility, decisions, diff revisions (38 unique tests)
# ---------------------------------------------------------------------------

BIZ_APPROVAL_CASES = [
    ("approved_only", {"status": "approved"}, True),
    ("active_approved", {"status": "active", "approvalStatus": "approved"}, True),
    ("active_empty_approval", {"status": "active", "approvalStatus": ""}, True),
    ("active_no_approval", {"status": "active"}, True),
    ("pending_status", {"status": "pending", "approvalStatus": "approved"}, False),
    ("pending_approval", {"status": "approved", "approvalStatus": "pending"}, False),
    ("suspended_status", {"status": "suspended", "approvalStatus": "approved"}, False),
    ("suspended_approval", {"status": "active", "approvalStatus": "suspended"}, False),
    ("rejected_status", {"status": "rejected", "approvalStatus": "approved"}, False),
    ("rejected_approval", {"status": "active", "approvalStatus": "rejected"}, False),
    ("archived_status", {"status": "archived"}, False),
    ("deleted_status", {"status": "deleted"}, False),
    ("draft_status", {"status": "draft"}, False),
    ("draft_approval", {"status": "active", "approvalStatus": "draft"}, False),
    ("empty_dict", {}, False),
    ("uppercase_approved", {"status": "APPROVED"}, True),
]


@pytest.mark.parametrize("label,data,expected", BIZ_APPROVAL_CASES, ids=[c[0] for c in BIZ_APPROVAL_CASES])
def test_marketplace_is_business_approved(label, data, expected):
    assert is_business_approved(data) is expected


ITEM_VISIBILITY_CASES = [
    ("both_approved", {"status": "approved"}, {"status": "approved"}, True),
    ("item_pending", {"status": "pending"}, {"status": "approved"}, False),
    ("item_rejected", {"status": "rejected"}, {"status": "approved"}, False),
    ("item_draft", {"status": "draft"}, {"status": "approved"}, False),
    ("biz_pending", {"status": "approved"}, {"status": "pending"}, False),
    ("biz_suspended", {"status": "approved"}, {"status": "suspended"}, False),
    ("biz_none", {"status": "approved"}, None, False),
    ("biz_empty", {"status": "approved"}, {}, False),
]


@pytest.mark.parametrize("label,item,biz,expected", ITEM_VISIBILITY_CASES, ids=[c[0] for c in ITEM_VISIBILITY_CASES])
def test_marketplace_is_item_publicly_visible(label, item, biz, expected):
    assert is_item_publicly_visible(item, biz) is expected


@pytest.mark.parametrize(
    "decision,exp_status,exp_approval,has_reason",
    [
        ("approve", "approved", "approved", False),
        ("restore", "approved", "approved", False),
        ("reject", "rejected", "rejected", True),
        ("request_info", "pending", "needs_info", True),
        ("suspend", "suspended", "suspended", True),
    ],
)
def test_apply_decision_fields_supported(decision, exp_status, exp_approval, has_reason):
    res = apply_decision_fields(decision, reviewer_uid="admin_42", reason="Custom note" if has_reason else None)
    assert res["status"] == exp_status
    assert res["approvalStatus"] == exp_approval
    assert res["reviewerId"] == "admin_42"
    if has_reason:
        assert res["rejectionReason"] == "Custom note"
    else:
        assert res["rejectionReason"] is None
        assert res["verified"] is True


@pytest.mark.parametrize("bad_decision", ["delete", "ban", "pending", "", "unknown"])
def test_apply_decision_fields_invalid_raises(bad_decision):
    with pytest.raises(ValueError):
        apply_decision_fields(bad_decision, reviewer_uid="admin_1")


@pytest.mark.parametrize(
    "label,prev,updates,exp_changed_keys",
    [
        ("price_only", {"name": "A", "price": 10}, {"name": "A", "price": 20}, {"price"}),
        ("no_changes", {"name": "A", "price": 10}, {"name": "A", "price": 10}, set()),
        ("multiple_changes", {"name": "A", "stock": 1, "active": True}, {"name": "B", "stock": 5, "active": True}, {"name", "stock"}),
        ("new_field", {"name": "A"}, {"description": "Fresh"}, {"description"}),
    ],
)
def test_build_diff_revision(label, prev, updates, exp_changed_keys):
    rev = build_diff_revision("product", "p1", "Prod", "owner1", prev, updates)
    assert rev["status"] == "pending"
    assert set(rev["previousData"].keys()) == exp_changed_keys
    assert set(rev["proposedData"].keys()) == exp_changed_keys
    assert rev["entityId"] == "p1"
    assert rev["ownerUid"] == "owner1"


# ---------------------------------------------------------------------------
# 5. Shop discovery normalization, matching, dedup, cache (32 unique tests)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "raw,expected",
    [
        ("Apollo Pharmacy!", "apollo pharmacy"),
        ("  City   Mart  ", "city mart"),
        ("McDonald's - MG Road", "mcdonald s mg road"),
        ("A&B Electronics (24x7)", "a b electronics 24x7"),
        ("", ""),
        ("Café Delight", "caf delight"),
    ],
)
def test_normalize_name(raw, expected):
    assert _normalize_name(raw) == expected


@pytest.mark.parametrize(
    "label,a,b,expected",
    [
        ("exact_match", "Apollo Pharmacy", "apollo pharmacy", True),
        ("punct_diff", "City-Mart!", "City Mart", True),
        ("substring_official", "Apollo Pharmacy", "Apollo Pharmacy Official", True),
        ("fuzzy_typo", "Fresh Supermart", "Fresh Supermrkt", True),
        ("completely_diff", "Apollo Pharmacy", "Burger King", False),
        ("empty_a", "", "Apollo", False),
        ("empty_b", "Apollo", "", False),
        ("short_no_substr", "Mart", "Supermarket", False),
    ],
)
def test_names_match(label, a, b, expected):
    assert _names_match(a, b) is expected


@pytest.mark.parametrize(
    "label,data,expected",
    [
        ("active_approved", {"status": "active", "approvalStatus": "approved"}, True),
        ("default_empty", {}, True),
        ("pending_status", {"status": "pending"}, False),
        ("suspended_status", {"status": "suspended"}, False),
        ("archived_status", {"status": "archived"}, False),
        ("deleted_status", {"status": "deleted"}, False),
        ("pending_approval", {"approvalStatus": "pending"}, False),
        ("rejected_approval", {"approvalStatus": "rejected"}, False),
        ("suspended_approval", {"approvalStatus": "suspended"}, False),
    ],
)
def test_shop_visibility(label, data, expected):
    assert is_business_publicly_visible(data) is expected


def test_osm_place_to_shop_dict_fields():
    place = _sample_place(77)
    d = _osm_place_to_shop_dict(place)
    assert d["registrationStatus"] == "discovered"
    assert d["approvalStatus"] is None
    assert d["canClaim"] is True
    assert d["claimedOsmId"] == place.id
    assert "OpenStreetMap" in d["attribution"]


@pytest.mark.parametrize("dist_offset,name_reg,exp_dupes", [
    (0.0001, "Alpha Mart", 1),
    (0.005, "Alpha Mart", 0),
    (0.0001, "Completely Different Shop", 0),
])
def test_deduplicate_shops_proximity_and_name(dist_offset, name_reg, exp_dupes):
    osm = [PlaceItem(
        id="osm:node:500", name="Alpha Mart", category="shopping", categoryLabel="Shopping",
        lat=12.9716, lon=77.5946, distanceKm=0.1,
    )]
    reg = [{
        "id": "fs:r500", "claimedOsmId": None, "registrationStatus": "registered",
        "name": name_reg, "lat": 12.9716 + dist_offset, "lon": 77.5946, "distanceKm": 0.1,
    }]
    merged, dupes = deduplicate_shops(osm, reg)
    assert dupes == exp_dupes
    assert len(merged) == (1 if exp_dupes else 2)


def test_deduplicate_shops_claimed_osm_id():
    osm = [PlaceItem(
        id="osm:node:777", name="X", category="food", categoryLabel="Food",
        lat=12.9, lon=77.5, distanceKm=0.2,
    )]
    reg = [{
        "id": "fs:r777", "claimedOsmId": "osm:node:777", "registrationStatus": "registered",
        "name": "Official X", "lat": 12.95, "lon": 77.55, "distanceKm": 0.2,
    }]
    merged, dupes = deduplicate_shops(osm, reg)
    assert dupes == 1
    assert len(merged) == 1
    assert merged[0]["name"] == "Official X"


def test_invalidate_overpass_cache_near():
    key_match = (12.972, 77.595, 5.0, "all")
    key_other = (28.614, 77.209, 5.0, "all")
    overpass_cache[key_match] = "a"
    overpass_cache[key_other] = "b"
    invalidate_overpass_cache_near(12.9716, 77.5946, 5.0)
    assert key_match not in overpass_cache
    assert key_other in overpass_cache
    overpass_cache.pop(key_other, None)


def test_now_iso_is_utc_parseable():
    ts = now_iso()
    assert "T" in ts and ("+00:00" in ts or ts.endswith("Z"))


# ---------------------------------------------------------------------------
# 6. Cache, throttler, settings, firebase helpers (16 unique tests)
# ---------------------------------------------------------------------------

def test_provider_throttler_enforces_interval():
    async def run():
        th = ProviderThrottler(0.05)
        t0 = asyncio.get_event_loop().time()
        await th.wait()
        await th.wait()
        return asyncio.get_event_loop().time() - t0
    elapsed = asyncio.run(run())
    assert elapsed >= 0.04


@pytest.mark.parametrize(
    "header,expected",
    [
        (None, None),
        ("", None),
        ("Basic abc123", None),
        ("Bearer tok_xyz", "tok_xyz"),
        ("bearer  spaced_tok  ", "spaced_tok"),
        ("BEARER UPPER_TOK", "UPPER_TOK"),
        ("BearerOnly", None),
    ],
)
def test_extract_bearer_token(header, expected):
    assert _extract_bearer(header) == expected


@pytest.mark.parametrize(
    "raw_origins,expected",
    [
        ("http://localhost:5173,http://127.0.0.1:5173", ["http://localhost:5173", "http://127.0.0.1:5173"]),
        (" https://a.com , , https://b.com ", ["https://a.com", "https://b.com"]),
        ("", []),
    ],
)
def test_settings_cors_origin_list(raw_origins, expected):
    s = Settings(cors_origins=raw_origins)
    assert s.cors_origin_list == expected


@pytest.mark.parametrize(
    "raw_emails,expected",
    [
        ("Admin@NearNest.App, dev@test.com", {"admin@nearnest.app", "dev@test.com"}),
        ("", set()),
        (" , one@x.com , ", {"one@x.com"}),
    ],
)
def test_settings_admin_email_set(raw_emails, expected):
    s = Settings(admin_emails=raw_emails)
    assert s.admin_email_set == expected


def test_settings_defaults_no_google_maps_key():
    s = Settings(_env_file=None)
    assert "openstreetmap" in s.osm_tile_url
    assert "nominatim" in s.osm_nominatim_url
    assert not hasattr(s, "google_maps_api_key")


# ---------------------------------------------------------------------------
# 7. Pydantic schema validation (36 unique tests)
# ---------------------------------------------------------------------------

@pytest.mark.parametrize("rating", [1, 2, 3, 4, 5])
def test_review_create_valid_ratings(rating):
    req = ReviewCreateRequest(placeId="osm:node:1", placeName="Place", rating=rating, comment="Nice place")
    assert req.rating == rating


@pytest.mark.parametrize("rating", [0, -1, 6, 100])
def test_review_create_invalid_ratings(rating):
    with pytest.raises(ValidationError):
        ReviewCreateRequest(placeId="osm:node:1", placeName="Place", rating=rating, comment="Bad rating")


@pytest.mark.parametrize("comment", ["", "a", "x" * 1501])
def test_review_create_invalid_comment_length(comment):
    with pytest.raises(ValidationError):
        ReviewCreateRequest(placeId="osm:node:1", placeName="Place", rating=4, comment=comment)


def test_review_create_max_images_exceeded():
    with pytest.raises(ValidationError):
        ReviewCreateRequest(
            placeId="osm:node:1", placeName="Place", rating=4, comment="Ok",
            imageUrls=["u1", "u2", "u3", "u4", "u5", "u6"],
        )


@pytest.mark.parametrize("lat,lon", [(-91, 0), (91, 0), (0, -181), (0, 181)])
def test_ai_request_invalid_coords(lat, lon):
    with pytest.raises(ValidationError):
        AIAssistantRequest(query="Find hospital", lat=lat, lon=lon)


@pytest.mark.parametrize("radius", [0.4, 0.0, -1.0, 20.1, 50.0])
def test_ai_request_invalid_radius(radius):
    with pytest.raises(ValidationError):
        AIAssistantRequest(query="Find hospital", lat=12.9, lon=77.5, radiusKm=radius)


def test_ai_request_query_too_short():
    with pytest.raises(ValidationError):
        AIAssistantRequest(query="a", lat=12.9, lon=77.5)


@pytest.mark.parametrize("target_type", ["business", "review", "incorrect_info", "inappropriate"])
def test_report_create_valid_target_types(target_type):
    r = ReportCreateRequest(targetType=target_type, targetId="id1", reason="Wrong hours")
    assert r.targetType == target_type


def test_report_create_invalid_target_type():
    with pytest.raises(ValidationError):
        ReportCreateRequest(targetType="spam_other", targetId="id1", reason="Spam")


@pytest.mark.parametrize("price,stock,discount", [(-1, 0, 0), (10, -1, 0), (10, 0, -1), (10, 0, 101)])
def test_product_create_invalid_numbers(price, stock, discount):
    with pytest.raises(ValidationError):
        ProductCreateRequest(
            businessId="b1", name="Item", category="shopping",
            originalPrice=price, sellingPrice=10, stock=stock, discountPercent=discount,
        )


@pytest.mark.parametrize("status", ["active", "pending", "suspended"])
def test_business_status_valid(status):
    assert BusinessStatusRequest(status=status).status == status


def test_business_status_invalid():
    with pytest.raises(ValidationError):
        BusinessStatusRequest(status="deleted")


@pytest.mark.parametrize("decision", ["approve", "reject", "request_info", "suspend", "restore"])
def test_admin_decision_valid(decision):
    assert AdminDecisionRequest(decision=decision).decision == decision


def test_admin_settings_bounds():
    s = AdminSettingsRequest(defaultRadiusKm=5, rateLimitPerMinute=60)
    assert s.defaultRadiusKm == 5
    with pytest.raises(ValidationError):
        AdminSettingsRequest(defaultRadiusKm=25)
    with pytest.raises(ValidationError):
        AdminSettingsRequest(rateLimitPerMinute=5)


def test_review_update_optional_fields():
    u = ReviewUpdateRequest()
    assert u.rating is None and u.comment is None


def test_favourite_create_default_collection():
    f = FavouriteCreateRequest(placeId="osm:node:1", name="Cafe", category="food", lat=12.9, lon=77.5)
    assert f.collection == "Saved Places"
    assert f.source == "openstreetmap"


def test_claim_review_decision_literal():
    assert ClaimReviewRequest(decision="approved").decision == "approved"
    assert ClaimReviewRequest(decision="rejected").decision == "rejected"
    with pytest.raises(ValidationError):
        ClaimReviewRequest(decision="pending")


# ---------------------------------------------------------------------------
# 8. FastAPI Route Contracts (30 unique tests)
# ---------------------------------------------------------------------------

def test_root_route():
    r = client.get("/")
    assert r.status_code == 200
    assert r.json()["name"] == "NearNest API"
    assert r.json()["docs"] == "/docs"


def test_openapi_schema_route():
    r = client.get("/openapi.json")
    assert r.status_code == 200
    paths = r.json()["paths"]
    assert "/api/health" in paths
    assert "/api/categories" in paths
    assert "/api/nearby" in paths
    assert "/api/marketplace/products" in paths


def test_docs_route_serves_html():
    r = client.get("/docs")
    assert r.status_code == 200
    assert "text/html" in r.headers["content-type"]


PROTECTED_ROUTES = [
    ("GET", "/api/favourites", None),
    ("POST", "/api/favourites", {"placeId": "p1", "name": "N", "category": "food", "lat": 12.9, "lon": 77.5}),
    ("DELETE", "/api/favourites/f1", None),
    ("POST", "/api/reviews", {"placeId": "p1", "placeName": "P", "rating": 5, "comment": "Great"}),
    ("PATCH", "/api/reviews/r1", {"rating": 4}),
    ("DELETE", "/api/reviews/r1", None),
    ("POST", "/api/reports", {"targetType": "business", "targetId": "b1", "reason": "Closed"}),
    ("GET", "/api/shops/claims/mine", None),
    ("GET", "/api/shops/owner/businesses", None),
    ("PUT", "/api/shops/owner/businesses/b1", {"phone": "123456"}),
    ("GET", "/api/admin/analytics", None),
    ("GET", "/api/admin/users", None),
    ("GET", "/api/admin/businesses", None),
    ("GET", "/api/admin/reviews", None),
    ("GET", "/api/admin/reports", None),
    ("GET", "/api/admin/settings", None),
    ("GET", "/api/admin/claims", None),
    ("GET", "/api/marketplace/me/role", None),
    ("GET", "/api/marketplace/owner/overview", None),
    ("GET", "/api/marketplace/owner/shops", None),
    ("GET", "/api/marketplace/owner/products", None),
    ("GET", "/api/marketplace/owner/services", None),
    ("GET", "/api/marketplace/owner/enquiries", None),
    ("GET", "/api/marketplace/owner/notifications", None),
    ("GET", "/api/admin/marketplace/overview", None),
    ("GET", "/api/admin/marketplace/businesses", None),
    ("GET", "/api/admin/marketplace/products", None),
    ("GET", "/api/admin/marketplace/services", None),
    ("GET", "/api/admin/marketplace/updates/business", None),
    ("GET", "/api/admin/marketplace/logs", None),
]


@pytest.mark.parametrize("method,path,body", PROTECTED_ROUTES, ids=[f"auth_{m}_{p}" for m, p, _ in PROTECTED_ROUTES])
def test_protected_route_rejects_unauthenticated(method, path, body):
    resp = client.request(method, path, json=body) if body is not None else client.request(method, path)
    assert resp.status_code == 401


VALIDATION_ERROR_ROUTES = [
    ("GET", "/api/nearby?lat=999&lon=77"),
    ("GET", "/api/nearby?lat=12&lon=999"),
    ("GET", "/api/nearby?lat=12&lon=77&radius=0.1"),
    ("GET", "/api/nearby?lat=12&lon=77&radius=50"),
    ("GET", "/api/nearby?lat=12&lon=77&sort=invalid"),
    ("GET", "/api/nearby?lat=12&lon=77&limit=0"),
    ("GET", "/api/nearby?lat=12&lon=77&limit=500"),
    ("GET", "/api/search?lat=12&lon=77"),
    ("GET", "/api/search?q=&lat=12&lon=77"),
    ("GET", "/api/search?q=cafe&lat=12&lon=77&sort=bad"),
    ("GET", "/api/geocode?q=a"),
    ("GET", "/api/geocode?q=bangalore&limit=50"),
    ("GET", "/api/reverse-geocode?lat=-95&lon=77"),
    ("GET", "/api/directions?start_lat=12&start_lon=77&end_lat=13&end_lon=77&profile=flying"),
    ("GET", "/api/recommendations?lat=12&lon=77&radius=0.2"),
    ("GET", "/api/shops/discover?lat=12&lon=77&sort=bad"),
    ("GET", "/api/shops/discover?lat=12&lon=77&listing_type=bad"),
    ("GET", "/api/marketplace/shops?limit=500"),
    ("GET", "/api/marketplace/products?limit=0"),
    ("GET", "/api/marketplace/services?limit=999"),
]


@pytest.mark.parametrize("method,path", VALIDATION_ERROR_ROUTES, ids=[f"val_{i}_{p.split('?')[0]}" for i, (_, p) in enumerate(VALIDATION_ERROR_ROUTES)])
def test_route_query_validation_returns_422(method, path):
    assert client.request(method, path).status_code == 422


def test_nearby_route_mocked_osm_sorts_by_distance():
    places = [_sample_place(3), _sample_place(1), _sample_place(2)]
    with patch("app.routes.discovery.fetch_nearby_osm", return_value=(places, False, [])), \
         patch("app.routes.discovery.fetch_verified_businesses_nearby", return_value=[]):
        r = client.get("/api/nearby?lat=12.97&lon=77.59&radius=5&category=healthcare&sort=nearest")
    assert r.status_code == 200
    data = r.json()
    assert data["total"] == 3
    dists = [p["distanceKm"] for p in data["places"]]
    assert dists == sorted(dists)


def test_nearby_route_has_hours_filter():
    places = [_sample_place(1, hours="24/7"), _sample_place(2, hours=None)]
    with patch("app.routes.discovery.fetch_nearby_osm", return_value=(places, False, [])), \
         patch("app.routes.discovery.fetch_verified_businesses_nearby", return_value=[]):
        r = client.get("/api/nearby?lat=12.97&lon=77.59&has_hours=true")
    assert r.status_code == 200
    assert r.json()["total"] == 1
    assert r.json()["places"][0]["openingHours"] == "24/7"


def test_nearby_route_sort_rated_puts_unrated_last():
    places = [_sample_place(1, rating=None), _sample_place(2, rating=4.2), _sample_place(3, rating=4.9)]
    with patch("app.routes.discovery.fetch_nearby_osm", return_value=(places, False, [])), \
         patch("app.routes.discovery.fetch_verified_businesses_nearby", return_value=[]):
        r = client.get("/api/nearby?lat=12.97&lon=77.59&sort=rated")
    assert r.status_code == 200
    ratings = [p["rating"] for p in r.json()["places"]]
    assert ratings == [4.9, 4.2, None]


def test_nearby_route_sort_popular():
    p1 = _sample_place(1, rating=None)
    p2 = _sample_place(2, rating=4.5)
    with patch("app.routes.discovery.fetch_nearby_osm", return_value=([p1, p2], False, [])), \
         patch("app.routes.discovery.fetch_verified_businesses_nearby", return_value=[]):
        r = client.get("/api/nearby?lat=12.97&lon=77.59&sort=popular")
    assert r.status_code == 200
    assert r.json()["places"][0]["id"] == p2.id


def test_search_route_mocked():
    places = [_sample_place(1)]
    with patch("app.routes.discovery.fetch_nearby_osm", return_value=(places, True, [])), \
         patch("app.routes.discovery.fetch_verified_businesses_nearby", return_value=[]), \
         patch("app.routes.discovery.log_search_event"):
        r = client.get("/api/search?q=hospital&lat=12.97&lon=77.59")
    assert r.status_code == 200
    assert r.json()["cached"] is True


def test_business_detail_404_when_missing():
    with patch("app.routes.discovery.fetch_verified_business_by_id", return_value=None):
        r = client.get("/api/businesses/fs:nonexistent_id")
    assert r.status_code == 404


def test_business_detail_osm_with_mocked_reviews():
    place = _sample_place(10, rating=None)
    reviews = [{"rating": 4, "comment": "Good"}, {"rating": 5, "comment": "Great"}]
    with patch("app.routes.discovery.fetch_osm_place_by_id", return_value=place), \
         patch("app.routes.discovery.get_reviews_for_place", return_value=reviews):
        r = client.get("/api/businesses/osm:node:10")
    assert r.status_code == 200
    assert r.json()["business"]["rating"] == 4.5
    assert r.json()["business"]["reviewCount"] == 2


def test_recommendations_route_mocked():
    places = [_sample_place(i) for i in range(1, 9)]
    with patch("app.routes.discovery.fetch_nearby_osm", return_value=(places, False, [])), \
         patch("app.routes.discovery.fetch_verified_businesses_nearby", return_value=[]):
        r = client.get("/api/recommendations?lat=12.97&lon=77.59&radius=5")
    assert r.status_code == 200
    data = r.json()
    assert set(["recommended", "nearbyBusinesses", "emergency", "trending"]).issubset(data.keys())


def test_ai_assistant_route_mocked():
    places = [_sample_place(1)]
    with patch("app.ai.assistant.fetch_nearby_osm", return_value=(places, False, [])), \
         patch("app.ai.assistant.fetch_verified_businesses_nearby", return_value=[]):
        r = client.post("/api/ai-assistant", json={"query": "Find nearest hospital", "lat": 12.97, "lon": 77.59})
    assert r.status_code == 200
    assert r.json()["grounded"] is True
    assert r.json()["parsedIntent"]["subcategory"] == "hospitals"


def test_shops_discover_route_mocked():
    places = [_sample_place(1)]
    with patch("app.services.shop_discovery_service.fetch_nearby_osm", return_value=(places, False, [])), \
         patch("app.services.shop_discovery_service.fetch_approved_registered_shops", return_value=[]):
        r = client.get("/api/shops/discover?lat=12.97&lon=77.59&radius=5&category=all")
    assert r.status_code == 200
    assert r.json()["counts"]["discovered"] == 1


def test_marketplace_public_routes_when_db_none():
    with patch("app.routes.marketplace.get_firestore", return_value=None), \
         patch("app.services.marketplace_service.get_firestore", return_value=None):
        assert client.get("/api/marketplace/shops").json() == {"shops": [], "total": 0}
        assert client.get("/api/marketplace/products").json() == {"products": [], "total": 0}
        assert client.get("/api/marketplace/services").json() == {"services": [], "total": 0}


def test_unknown_route_returns_404():
    assert client.get("/api/does-not-exist-anywhere").status_code == 404


def test_directions_route_mocked():
    mock_dir = DirectionsResponse(
        profile="driving", distanceKm=3.2, durationMinutes=9.5,
        geometry=[[12.97, 77.59], [12.99, 77.61]],
    )
    with patch("app.routes.discovery.get_directions", return_value=mock_dir):
        r = client.get("/api/directions?start_lat=12.97&start_lon=77.59&end_lat=12.99&end_lon=77.61&profile=driving")
    assert r.status_code == 200
    assert r.json()["distanceKm"] == 3.2

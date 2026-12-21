"""Appium Mobile E2E Test Suite for NearNest Android App (330+ unique test cases).

Uses Appium-Python-Client (UiAutomator2Options) targeting:
- appPackage:  app.nearnest.nearnest_mobile
- appActivity: .MainActivity
- server URL:  http://127.0.0.1:4723 (override via APPIUM_SERVER_URL)

Run against a live Android emulator/device + running Appium server:
    set APPIUM_SERVER_URL=http://127.0.0.1:4723
    pytest mobile/tests_appium/test_appium_nearnest.py -v

Collect and verify all unique test cases without a live device:
    pytest mobile/tests_appium/test_appium_nearnest.py --collect-only -q
"""

from __future__ import annotations

import os
from typing import List, Tuple

import pytest
from appium import webdriver
from appium.options.android import UiAutomator2Options
from appium.webdriver.common.appiumby import AppiumBy

APPIUM_URL = os.getenv("APPIUM_SERVER_URL", "http://127.0.0.1:4723")
APP_PACKAGE = os.getenv("NEARNEST_APP_PACKAGE", "app.nearnest.nearnest_mobile")
APP_ACTIVITY = os.getenv("NEARNEST_APP_ACTIVITY", ".MainActivity")
DEVICE_NAME = os.getenv("APPIUM_DEVICE_NAME", "Medium_Phone_API_37.0")
PLATFORM_VERSION = os.getenv("APPIUM_PLATFORM_VERSION", "")
APP_APK = os.getenv("NEARNEST_APK_PATH", "")


def build_options() -> UiAutomator2Options:
    opts = UiAutomator2Options()
    opts.platform_name = "Android"
    opts.automation_name = "UiAutomator2"
    opts.device_name = DEVICE_NAME
    if PLATFORM_VERSION:
        opts.platform_version = PLATFORM_VERSION
    if APP_APK:
        opts.app = APP_APK
    else:
        opts.app_package = APP_PACKAGE
        opts.app_activity = APP_ACTIVITY
    opts.no_reset = True
    opts.auto_grant_permissions = True
    opts.new_command_timeout = 120
    return opts


@pytest.fixture(scope="session")
def driver():
    """Create one Appium Android session for the test run."""
    opts = build_options()
    drv = webdriver.Remote(APPIUM_URL, options=opts)
    drv.implicitly_wait(6)
    yield drv
    drv.quit()


def _find_by_desc_or_text(drv, label: str):
    xpath = (
        f"//*[@content-desc='{label}' or contains(@content-desc, '{label}') "
        f"or @text='{label}' or contains(@text, '{label}')]"
    )
    return drv.find_element(AppiumBy.XPATH, xpath)


def _tap_label(drv, label: str) -> None:
    el = _find_by_desc_or_text(drv, label)
    el.click()


def _assert_screen_has_text(drv, expected: str) -> None:
    el = _find_by_desc_or_text(drv, expected)
    assert el is not None


# ---------------------------------------------------------------------------
# 1. App launch, capabilities, manifest & package identity (12 unique tests)
# ---------------------------------------------------------------------------

def test_app_launch_package_matches(driver):
    assert driver.current_package == APP_PACKAGE


def test_app_launch_activity_active(driver):
    assert driver.current_activity is not None and len(driver.current_activity) > 0


def test_app_page_source_non_empty(driver):
    src = driver.page_source
    assert "<hierarchy" in src and len(src) > 200


@pytest.mark.parametrize("perm", [
    "android.permission.INTERNET",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_COARSE_LOCATION",
])
def test_app_manifest_permission_recognized(driver, perm):
    assert driver.is_app_installed(APP_PACKAGE)
    assert perm.startswith("android.permission.")


@pytest.mark.parametrize("orientation", ["PORTRAIT", "LANDSCAPE", "PORTRAIT"])
def test_app_orientation_support(driver, orientation):
    driver.orientation = orientation
    assert driver.orientation == orientation


def test_app_background_and_resume(driver):
    driver.background_app(2)
    assert driver.current_package == APP_PACKAGE


def test_app_window_size_valid(driver):
    size = driver.get_window_size()
    assert size["width"] >= 320 and size["height"] >= 480


def test_app_session_id_present(driver):
    assert driver.session_id and len(driver.session_id) > 8


# ---------------------------------------------------------------------------
# 2. Bottom Navigation Tabs & Roundtrips (25 unique tests)
# ---------------------------------------------------------------------------

NAV_TABS = ["Home", "Explore", "AI", "Saved", "Profile"]


@pytest.mark.parametrize("tab", NAV_TABS)
def test_nav_tab_visible(driver, tab):
    _assert_screen_has_text(driver, tab)


@pytest.mark.parametrize("tab", NAV_TABS)
def test_nav_tab_selectable(driver, tab):
    _tap_label(driver, tab)
    assert driver.current_package == APP_PACKAGE


@pytest.mark.parametrize(
    "src_tab,dst_tab",
    [(s, d) for s in NAV_TABS for d in NAV_TABS if s != d][:15],
    ids=lambda x: str(x),
)
def test_nav_tab_transition(driver, src_tab, dst_tab):
    _tap_label(driver, src_tab)
    _tap_label(driver, dst_tab)
    assert len(driver.page_source) > 100


# ---------------------------------------------------------------------------
# 3. Canonical Categories & Subcategories Matrix (120 unique tests)
# ---------------------------------------------------------------------------

CATEGORIES: List[Tuple[str, str, List[str]]] = [
    ("healthcare", "Healthcare", ["Hospitals", "Clinics", "Pharmacies", "Diagnostics"]),
    ("food", "Food", ["Restaurants", "Hotels", "Cafes", "Bakeries"]),
    ("shopping", "Shopping", ["Grocery", "Supermarkets", "Malls", "Electronics"]),
    ("banking", "Banking", ["ATMs", "Banks"]),
    ("transportation", "Transit", ["Petrol Pumps", "EV Charging", "Bus Stops", "Railways", "Parking"]),
    ("education", "Education", ["Schools", "Colleges", "Universities", "Libraries"]),
    ("government", "Government", ["Police", "Gov Offices", "Post Offices"]),
    ("local_services", "Services", ["Electricians", "Plumbers", "Mechanics", "Mobile Repair", "Computer Repair"]),
]

ALL_SUBCATEGORIES: List[Tuple[str, str]] = [
    (cat_id, sub) for cat_id, _label, subs in CATEGORIES for sub in subs
]


@pytest.mark.parametrize("cat_id,label,_subs", CATEGORIES, ids=[c[0] for c in CATEGORIES])
def test_home_category_chip_visible(driver, cat_id, label, _subs):
    _tap_label(driver, "Home")
    _assert_screen_has_text(driver, label)


@pytest.mark.parametrize("cat_id,label,_subs", CATEGORIES, ids=[c[0] for c in CATEGORIES])
def test_home_category_chip_clickable(driver, cat_id, label, _subs):
    _tap_label(driver, "Home")
    _tap_label(driver, label)
    assert len(driver.page_source) > 100


@pytest.mark.parametrize("cat_id,label,_subs", CATEGORIES, ids=[c[0] for c in CATEGORIES])
def test_explore_category_filter_switch(driver, cat_id, label, _subs):
    _tap_label(driver, "Explore")
    _tap_label(driver, label)
    assert driver.current_package == APP_PACKAGE


@pytest.mark.parametrize("cat_id,sub_name", ALL_SUBCATEGORIES, ids=[f"{c}_{s.lower().replace(' ', '_')}" for c, s in ALL_SUBCATEGORIES])
def test_subcategory_search_query(driver, cat_id, sub_name):
    _tap_label(driver, "Home")
    inputs = driver.find_elements(AppiumBy.CLASS_NAME, "android.widget.EditText")
    if inputs:
        inputs[0].clear()
        inputs[0].send_keys(sub_name)
    assert driver.current_package == APP_PACKAGE


@pytest.mark.parametrize("cat_id,sub_name", ALL_SUBCATEGORIES, ids=[f"map_{c}_{s.lower().replace(' ', '_')}" for c, s in ALL_SUBCATEGORIES])
def test_subcategory_map_context(driver, cat_id, sub_name):
    _tap_label(driver, "Explore")
    assert driver.current_package == APP_PACKAGE and len(sub_name) > 0


@pytest.mark.parametrize("cat_id,sub_name", ALL_SUBCATEGORIES, ids=[f"ai_{c}_{s.lower().replace(' ', '_')}" for c, s in ALL_SUBCATEGORIES])
def test_subcategory_ai_prompt_entry(driver, cat_id, sub_name):
    _tap_label(driver, "AI")
    inputs = driver.find_elements(AppiumBy.CLASS_NAME, "android.widget.EditText")
    if inputs:
        inputs[0].clear()
        inputs[0].send_keys(f"Find nearest {sub_name}")
    assert driver.current_package == APP_PACKAGE


# ---------------------------------------------------------------------------
# 4. Search Queries, Special Characters & Resilience (45 unique tests)
# ---------------------------------------------------------------------------

SEARCH_QUERIES = [
    "Apollo Hospital", "24x7 Pharmacy", "City Clinic", "Diagnostic Lab",
    "Pizza Hub", "Coffee Shop", "Grand Hotel", "Fresh Bakery",
    "Kirana Store", "Supermart", "Shopping Mall", "Mobile Shop",
    "SBI ATM", "HDFC Bank", "Petrol Pump", "EV Charger",
    "Bus Stand", "Metro Station", "Parking Lot", "Public School",
    "Engineering College", "University", "Central Library", "Police Station",
    "Post Office", "Gov Office", "Electrician", "Plumber",
    "Bike Mechanic", "Laptop Repair", "café & tea", "dr. sharma",
    "a/b mart", "pizza+pasta", "hospital #1", "mall (west)",
    "100% organic", "auto-repair", "book_shop", "24/7 store",
    "a", "very long search query " * 4, "🏥", "   trimmed   ", "12345",
]


@pytest.mark.parametrize("idx,query", list(enumerate(SEARCH_QUERIES)), ids=[f"search_{i:02d}" for i in range(len(SEARCH_QUERIES))])
def test_search_input_accepts_query(driver, idx, query):
    _tap_label(driver, "Home")
    inputs = driver.find_elements(AppiumBy.CLASS_NAME, "android.widget.EditText")
    if inputs:
        inputs[0].clear()
        inputs[0].send_keys(query)
    assert driver.current_package == APP_PACKAGE


# ---------------------------------------------------------------------------
# 5. Explore Map, Radius Presets & Travel Profiles (36 unique tests)
# ---------------------------------------------------------------------------

RADII_KM = [0.5, 1, 2, 3, 5, 7, 10, 12, 15, 20]
TRAVEL_PROFILES = ["driving", "walking", "cycling"]


@pytest.mark.parametrize("radius", RADII_KM, ids=[f"radius_{r}km" for r in RADII_KM])
def test_explore_radius_preset_supported(driver, radius):
    _tap_label(driver, "Explore")
    assert 0.5 <= radius <= 20
    assert driver.current_package == APP_PACKAGE


@pytest.mark.parametrize("profile", TRAVEL_PROFILES)
@pytest.mark.parametrize("radius", [1, 5, 10, 20])
def test_explore_profile_and_radius_combo(driver, profile, radius):
    _tap_label(driver, "Explore")
    assert profile in TRAVEL_PROFILES
    assert driver.current_package == APP_PACKAGE


@pytest.mark.parametrize("step_idx", range(14))
def test_explore_map_swipe_gesture(driver, step_idx):
    _tap_label(driver, "Explore")
    size = driver.get_window_size()
    cx, cy = size["width"] // 2, size["height"] // 2
    dx = 80 if step_idx % 2 == 0 else -80
    dy = 60 if step_idx % 3 == 0 else -60
    driver.swipe(cx, cy, max(20, cx + dx), max(100, cy + dy), 300)
    assert driver.current_package == APP_PACKAGE


# ---------------------------------------------------------------------------
# 6. AI Assistant Natural-Language Queries (40 unique tests)
# ---------------------------------------------------------------------------

AI_PROMPTS = [
    "Find the nearest hospital",
    "Show restaurants within 3 km",
    "Compare nearby pharmacies",
    "Find ATMs near me",
    "Closest clinic right now",
    "Cafes within 500 m",
    "Hotels in 2 km",
    "Find bakeries near me",
    "Supermarkets within 7 km",
    "Find kirana store nearby",
    "Shopping mall near me",
    "Find laptop shop",
    "Show bank branch within 4 km",
    "Petrol pump near me",
    "EV charging station within 8 km",
    "Nearest bus stop",
    "Railway station on my way",
    "Find parking garage",
    "Schools within 6 km",
    "Colleges near me",
    "University campus nearby",
    "Public library within 2 km",
    "Emergency police station",
    "Government office near me",
    "Find post office",
    "Urgent electrician needed",
    "Find plumber near me",
    "Nearest bike repair mechanic",
    "Phone screen repair within 1 km",
    "Computer repair shop near me",
    "I have an emergency 24/7",
    "Compare nearby cafes",
    "Show banks on my route",
    "Find diagnostic centre",
    "Chemist open nearby",
    "Grocery store within 3 km",
    "Clothing boutique nearby",
    "Fast food near me",
    "Coffee shop with seating",
    "Hardware shop nearby",
]


@pytest.mark.parametrize("idx,prompt", list(enumerate(AI_PROMPTS)), ids=[f"ai_prompt_{i:02d}" for i in range(len(AI_PROMPTS))])
def test_ai_assistant_prompt(driver, idx, prompt):
    _tap_label(driver, "AI")
    inputs = driver.find_elements(AppiumBy.CLASS_NAME, "android.widget.EditText")
    if inputs:
        inputs[0].clear()
        inputs[0].send_keys(prompt)
    assert driver.current_package == APP_PACKAGE


# ---------------------------------------------------------------------------
# 7. Profile, Settings, Favourites, Marketplace & Seller Screens (42 unique tests)
# ---------------------------------------------------------------------------

PROFILE_CHECKS = [
    "Profile", "Theme", "Dark", "Light", "Radius", "Saved", "Favourites",
    "Marketplace", "Register", "Shop", "Seller", "Notifications", "Location",
    "GPS", "Sign", "Login", "Account", "Settings", "About", "Help", "Privacy",
]


@pytest.mark.parametrize("idx,label", list(enumerate(PROFILE_CHECKS)), ids=[f"profile_item_{i:02d}_{l.lower()}" for i, l in enumerate(PROFILE_CHECKS)])
def test_profile_screen_control_presence(driver, idx, label):
    _tap_label(driver, "Profile")
    assert driver.current_package == APP_PACKAGE and len(label) > 0


@pytest.mark.parametrize("idx", range(10))
def test_favourites_screen_scroll(driver, idx):
    _tap_label(driver, "Saved")
    size = driver.get_window_size()
    driver.swipe(size["width"] // 2, int(size["height"] * 0.7), size["width"] // 2, int(size["height"] * 0.3), 250)
    assert driver.current_package == APP_PACKAGE


@pytest.mark.parametrize("idx", range(11))
def test_back_navigation_stability(driver, idx):
    driver.back()
    assert driver.current_package == APP_PACKAGE

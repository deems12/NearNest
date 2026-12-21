"""Canonical resource categories and OpenStreetMap tag mappings for NearNest."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple


@dataclass(frozen=True)
class SubCategory:
    id: str
    name: str
    icon: str
    # List of (osm_key, osm_value) tuples queried in Overpass API
    osm_tags: Tuple[Tuple[str, str], ...]
    keywords: Tuple[str, ...] = ()


@dataclass(frozen=True)
class Category:
    id: str
    name: str
    description: str
    icon: str
    color: str
    bg_color: str
    subcategories: Tuple[SubCategory, ...] = field(default_factory=tuple)

    def all_osm_tags(self) -> List[Tuple[str, str]]:
        seen: set[Tuple[str, str]] = set()
        result: List[Tuple[str, str]] = []
        for sub in self.subcategories:
            for tag in sub.osm_tags:
                if tag not in seen:
                    seen.add(tag)
                    result.append(tag)
        return result


CATEGORIES: Tuple[Category, ...] = (
    Category(
        id="healthcare",
        name="Healthcare",
        description="Hospitals, clinics, pharmacies, and diagnostic centres nearby.",
        icon="HeartPulse",
        color="#EF4444",
        bg_color="#FEE2E2",
        subcategories=(
            SubCategory("hospitals", "Hospitals", "Hospital", (("amenity", "hospital"),), ("hospital", "emergency", "er", "medical center", "medical centre")),
            SubCategory("clinics", "Clinics", "Stethoscope", (("amenity", "clinic"), ("amenity", "doctors")), ("clinic", "doctor", "doctors", "physician", "health center")),
            SubCategory("pharmacies", "Pharmacies", "Pill", (("amenity", "pharmacy"), ("shop", "chemist")), ("pharmacy", "pharmacies", "chemist", "medicine", "drugstore", "medical store")),
            SubCategory("diagnostics", "Diagnostic Centres", "Microscope", (("healthcare", "laboratory"), ("healthcare", "centre"), ("healthcare", "diagnostic_radiology")), ("diagnostic", "diagnostics", "lab", "laboratory", "pathology", "scan", "blood test")),
        ),
    ),
    Category(
        id="food",
        name="Food",
        description="Restaurants, hotels, cafes, and bakeries around your location.",
        icon="Utensils",
        color="#F97316",
        bg_color="#FFEDD5",
        subcategories=(
            SubCategory("restaurants", "Restaurants", "UtensilsCrossed", (("amenity", "restaurant"), ("amenity", "fast_food")), ("restaurant", "restaurants", "food", "dining", "eat", "dinner", "lunch", "fast food", "biryani", "pizza")),
            SubCategory("hotels", "Hotels", "BedDouble", (("tourism", "hotel"), ("tourism", "guest_house"), ("tourism", "motel")), ("hotel", "hotels", "stay", "lodge", "motel", "guest house")),
            SubCategory("cafes", "Cafes", "Coffee", (("amenity", "cafe"),), ("cafe", "cafes", "coffee", "tea", "bakery cafe")),
            SubCategory("bakeries", "Bakeries", "Croissant", (("shop", "bakery"), ("shop", "pastry")), ("bakery", "bakeries", "bread", "cake", "pastry")),
        ),
    ),
    Category(
        id="shopping",
        name="Shopping",
        description="Grocery stores, supermarkets, malls, and electronics shops.",
        icon="ShoppingBag",
        color="#8B5CF6",
        bg_color="#EDE9FE",
        subcategories=(
            SubCategory("grocery", "Grocery Stores", "ShoppingBasket", (("shop", "convenience"), ("shop", "greengrocer"), ("shop", "general")), ("grocery", "groceries", "kirana", "convenience store", "provisions")),
            SubCategory("supermarkets", "Supermarkets", "ShoppingCart", (("shop", "supermarket"),), ("supermarket", "supermarkets", "mart", "hypermarket")),
            SubCategory("malls", "Shopping Malls", "Store", (("shop", "mall"), ("shop", "department_store")), ("mall", "malls", "shopping mall", "shopping center", "shopping centre", "plaza")),
            SubCategory("electronics", "Electronics Shops", "Smartphone", (("shop", "electronics"), ("shop", "mobile_phone"), ("shop", "computer")), ("electronics", "gadget", "mobile shop", "laptop shop", "tv")),
            SubCategory("clothing", "Clothing Stores", "ShoppingBag", (("shop", "clothes"), ("shop", "boutique"), ("shop", "shoes"), ("shop", "tailor")), ("clothing", "clothes", "apparel", "fashion", "boutique", "garments", "shoes", "tailor")),
        ),
    ),
    Category(
        id="banking",
        name="Banking",
        description="ATMs and bank branches close to where you are.",
        icon="Landmark",
        color="#2563EB",
        bg_color="#DBEAFE",
        subcategories=(
            SubCategory("atms", "ATMs", "Banknote", (("amenity", "atm"),), ("atm", "atms", "cash", "withdraw")),
            SubCategory("banks", "Banks", "Landmark", (("amenity", "bank"),), ("bank", "banks", "branch", "credit union")),
        ),
    ),
    Category(
        id="transportation",
        name="Transportation",
        description="Fuel, EV charging, bus stops, railway stations, and parking.",
        icon="Car",
        color="#14B8A6",
        bg_color="#CCFBF1",
        subcategories=(
            SubCategory("petrol_pumps", "Petrol Pumps", "Fuel", (("amenity", "fuel"),), ("petrol", "petrol pump", "petrol pumps", "fuel", "gas station", "diesel")),
            SubCategory("ev_charging", "EV Charging Stations", "Zap", (("amenity", "charging_station"),), ("ev", "ev charging", "charging station", "electric vehicle", "charger")),
            SubCategory("bus_stops", "Bus Stops", "Bus", (("highway", "bus_stop"), ("amenity", "bus_station")), ("bus", "bus stop", "bus station", "transit")),
            SubCategory("railway_stations", "Railway Stations", "TrainFront", (("railway", "station"), ("railway", "halt")), ("train", "railway", "railway station", "metro", "subway")),
            SubCategory("parking", "Parking Facilities", "CircleParking", (("amenity", "parking"),), ("parking", "car park", "garage")),
        ),
    ),
    Category(
        id="education",
        name="Education",
        description="Schools, colleges, universities, and public libraries.",
        icon="GraduationCap",
        color="#0EA5E9",
        bg_color="#E0F2FE",
        subcategories=(
            SubCategory("schools", "Schools", "School", (("amenity", "school"),), ("school", "schools", "high school", "primary school")),
            SubCategory("colleges", "Colleges", "Building2", (("amenity", "college"),), ("college", "colleges", "institute")),
            SubCategory("universities", "Universities", "GraduationCap", (("amenity", "university"),), ("university", "universities", "campus")),
            SubCategory("libraries", "Libraries", "BookOpen", (("amenity", "library"),), ("library", "libraries", "books", "reading room")),
        ),
    ),
    Category(
        id="government",
        name="Government",
        description="Police stations, government offices, and post offices.",
        icon="Shield",
        color="#1E40AF",
        bg_color="#DBEAFE",
        subcategories=(
            SubCategory("police", "Police Stations", "ShieldAlert", (("amenity", "police"),), ("police", "police station", "cop", "security")),
            SubCategory("gov_offices", "Government Offices", "Building", (("office", "government"), ("amenity", "townhall"), ("amenity", "courthouse")), ("government", "government office", "townhall", "courthouse", "municipality", "civic")),
            SubCategory("post_offices", "Post Offices", "Mail", (("amenity", "post_office"),), ("post office", "post", "mail", "courier")),
        ),
    ),
    Category(
        id="local_services",
        name="Local Services",
        description="Electricians, plumbers, mechanics, mobile and computer repair.",
        icon="Wrench",
        color="#D97706",
        bg_color="#FEF3C7",
        subcategories=(
            SubCategory("electricians", "Electricians", "PlugZap", (("craft", "electrician"), ("shop", "electrical")), ("electrician", "electricians", "wiring", "electrical repair")),
            SubCategory("plumbers", "Plumbers", "Droplets", (("craft", "plumber"), ("shop", "hardware")), ("plumber", "plumbers", "plumbing", "pipe")),
            SubCategory("mechanics", "Mechanics", "CarFront", (("shop", "car_repair"), ("craft", "car_repair"), ("shop", "motorcycle_repair"), ("amenity", "car_wash")), ("mechanic", "mechanics", "car repair", "auto repair", "bike repair", "garage", "puncture")),
            SubCategory("mobile_repair", "Mobile Repair", "Smartphone", (("shop", "mobile_phone"), ("craft", "electronics_repair")), ("mobile repair", "phone repair", "screen repair", "smartphone repair")),
            SubCategory("computer_repair", "Computer Repair", "Laptop", (("shop", "computer"), ("craft", "electronics_repair"), ("shop", "electronics_repair")), ("computer repair", "laptop repair", "pc repair", "it repair")),
            SubCategory("other_shops", "Other Local Businesses", "Store", (("shop", "hardware"), ("shop", "stationery"), ("shop", "hairdresser"), ("shop", "beauty"), ("shop", "books"), ("shop", "gift"), ("shop", "optician"), ("shop", "furniture"), ("shop", "jewelry")), ("hardware", "stationery", "salon", "hairdresser", "books", "gift", "optician", "furniture", "jewelry", "shop", "store")),
        ),
    ),
)

CATEGORY_MAP: Dict[str, Category] = {c.id: c for c in CATEGORIES}
SUBCATEGORY_MAP: Dict[str, Tuple[Category, SubCategory]] = {
    sub.id: (cat, sub) for cat in CATEGORIES for sub in cat.subcategories
}


def resolve_osm_tags(category: Optional[str], subcategory: Optional[str] = None) -> List[Tuple[str, str]]:
    """Return list of (key, value) OSM tags for a category/subcategory id or name."""
    if subcategory:
        key = subcategory.strip().lower().replace(" ", "_")
        if key in SUBCATEGORY_MAP:
            return list(SUBCATEGORY_MAP[key][1].osm_tags)
        for cat, sub in SUBCATEGORY_MAP.values():
            if key in sub.name.lower() or any(key == kw for kw in sub.keywords):
                return list(sub.osm_tags)

    if category:
        key = category.strip().lower().replace(" ", "_")
        if key == "all":
            return _popular_overview_tags()
        if key in CATEGORY_MAP:
            return CATEGORY_MAP[key].all_osm_tags()
        if key in SUBCATEGORY_MAP:
            return list(SUBCATEGORY_MAP[key][1].osm_tags)
        for cat in CATEGORIES:
            if key == cat.name.lower():
                return cat.all_osm_tags()
            for sub in cat.subcategories:
                if key in sub.keywords or key in sub.name.lower():
                    return list(sub.osm_tags)

    return _popular_overview_tags()


def _popular_overview_tags() -> List[Tuple[str, str]]:
    return [
        ("amenity", "hospital"),
        ("amenity", "pharmacy"),
        ("amenity", "restaurant"),
        ("amenity", "cafe"),
        ("amenity", "atm"),
        ("amenity", "bank"),
        ("amenity", "fuel"),
        ("amenity", "police"),
        ("shop", "supermarket"),
        ("shop", "convenience"),
        ("shop", "clothes"),
        ("amenity", "school"),
    ]


def infer_category_from_osm_tags(tags: Dict[str, str]) -> Tuple[str, str, str]:
    """Return (category_id, subcategory_id, display_label) from OSM element tags."""
    for cat in CATEGORIES:
        for sub in cat.subcategories:
            for k, v in sub.osm_tags:
                if tags.get(k) == v:
                    return cat.id, sub.id, sub.name
    # Fallback heuristics
    if tags.get("amenity") == "fast_food":
        return "food", "restaurants", "Restaurant"
    if tags.get("healthcare"):
        return "healthcare", "clinics", "Healthcare"
    if tags.get("shop"):
        return "shopping", "grocery", tags["shop"].replace("_", " ").title()
    if tags.get("office"):
        return "government", "gov_offices", tags["office"].replace("_", " ").title()
    if tags.get("craft"):
        return "local_services", "mechanics", tags["craft"].replace("_", " ").title()
    return "local_services", "local_services", "Local Service"


def serialize_categories() -> List[dict]:
    return [
        {
            "id": cat.id,
            "name": cat.name,
            "description": cat.description,
            "icon": cat.icon,
            "color": cat.color,
            "bgColor": cat.bg_color,
            "subcategories": [
                {
                    "id": sub.id,
                    "name": sub.name,
                    "icon": sub.icon,
                    "osmTags": [{"key": k, "value": v} for k, v in sub.osm_tags],
                }
                for sub in cat.subcategories
            ],
        }
        for cat in CATEGORIES
    ]

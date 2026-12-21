"""NearNest AI — Grounded natural-language nearby discovery assistant.

Converts natural language into structured search parameters, fetches real
OpenStreetMap (Overpass) and Firestore-verified places, and returns strictly
factual responses. Never fabricates business names, ratings, or hours.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

from app.models.categories import CATEGORIES, CATEGORY_MAP, SUBCATEGORY_MAP
from app.schemas.common import AIAssistantResponse, PlaceItem
from app.services.firestore_service import fetch_verified_businesses_nearby
from app.services.osm_service import fetch_nearby_osm


def parse_natural_language_query(query: str, default_radius_km: Optional[float] = None) -> Dict[str, Any]:
    """Extract category, subcategory, radius_km, intent, and search keywords."""
    text = query.lower().strip()

    # Radius extraction: "within 3 km", "in 5km", "within 500 m"
    radius_km = default_radius_km or 5.0
    m_km = re.search(r"(\d+(?:\.\d+)?)\s*(?:km|kilometer|kilometers|kilometre|kilometres)\b", text)
    m_m = re.search(r"(\d+)\s*(?:m|meter|meters|metre|metres)\b", text)
    if m_km:
        radius_km = max(0.5, min(float(m_km.group(1)), 20.0))
    elif m_m:
        radius_km = max(0.5, min(float(m_m.group(1)) / 1000.0, 20.0))
    elif any(w in text for w in ("nearest", "closest", "emergency", "right now")):
        radius_km = default_radius_km or 5.0

    # Intent detection
    intent = "discover"
    if any(w in text for w in ("compare", "comparison", "difference", "vs")):
        intent = "compare"
    elif any(w in text for w in ("nearest", "closest")):
        intent = "nearest"
    elif "route" in text or "on my way" in text:
        intent = "route_nearby"
    elif any(w in text for w in ("emergency", "urgent", "24/7", "24 hour")):
        intent = "emergency"

    # Match subcategory keywords first (more specific)
    matched_cat: Optional[str] = None
    matched_sub: Optional[str] = None
    best_len = 0

    for cat in CATEGORIES:
        for sub in cat.subcategories:
            candidates = list(sub.keywords) + [sub.name.lower(), sub.id.replace("_", " ")]
            for kw in candidates:
                if re.search(rf"\b{re.escape(kw)}\b", text) and len(kw) > best_len:
                    matched_cat = cat.id
                    matched_sub = sub.id
                    best_len = len(kw)

    # Fallback to top-level category match
    if not matched_cat:
        for cat in CATEGORIES:
            if cat.name.lower() in text or cat.id.replace("_", " ") in text:
                matched_cat = cat.id
                break

    if not matched_cat and intent == "emergency":
        matched_cat = "healthcare"
        matched_sub = "hospitals"

    return {
        "originalQuery": query,
        "category": matched_cat,
        "subcategory": matched_sub,
        "radiusKm": radius_km,
        "intent": intent,
        "limit": 10 if intent != "nearest" else 5,
    }


def _build_factual_reply(parsed: Dict[str, Any], places: List[PlaceItem], warnings: List[str]) -> str:
    label = "places"
    if parsed.get("subcategory") and parsed["subcategory"] in SUBCATEGORY_MAP:
        label = SUBCATEGORY_MAP[parsed["subcategory"]][1].name.lower()
    elif parsed.get("category") and parsed["category"] in CATEGORY_MAP:
        label = CATEGORY_MAP[parsed["category"]].name.lower()

    radius = parsed["radiusKm"]
    if not places:
        base = f"I searched OpenStreetMap within {radius:g} km for {label}, but didn't find any matching listings right now."
        if warnings:
            base += f" Note: {warnings[0]}"
        else:
            base += " Try expanding the search radius or picking a different category."
        return base

    intent = parsed["intent"]
    if intent == "nearest":
        p = places[0]
        parts = [f"The nearest listed {label[:-1] if label.endswith('s') and len(label) > 3 else label} is **{p.name}**"]
        if p.distanceKm is not None:
            parts.append(f"({p.distanceKm:.2f} km away)")
        if p.address:
            parts.append(f"— {p.address}")
        if p.openingHours:
            parts.append(f"· Hours: {p.openingHours}")
        reply = " ".join(parts) + "."
        if len(places) > 1:
            others = ", ".join(
                f"{x.name} ({x.distanceKm:.2f} km)" if x.distanceKm is not None else x.name
                for x in places[1:4]
            )
            reply += f"\n\nOther nearby options: {others}."
        return reply

    if intent == "compare":
        lines = [f"Here is a factual comparison of the top {min(len(places), 4)} nearby {label} within {radius:g} km (based only on available OpenStreetMap & verified data):"]
        for i, p in enumerate(places[:4], 1):
            details = []
            if p.distanceKm is not None:
                details.append(f"{p.distanceKm:.2f} km away")
            details.append(f"Hours: {p.openingHours}" if p.openingHours else "Hours: not listed")
            details.append(f"Phone: {p.phone}" if p.phone else "Phone: not listed")
            if p.rating is not None:
                details.append(f"NearNest Rating: {p.rating:.1f}/5 ({p.reviewCount} reviews)")
            else:
                details.append("Rating: no NearNest reviews yet")
            lines.append(f"{i}. **{p.name}** — " + " · ".join(details))
        return "\n".join(lines)

    top_names = ", ".join(
        f"**{p.name}** ({p.distanceKm:.2f} km)" if p.distanceKm is not None else f"**{p.name}**"
        for p in places[:5]
    )
    reply = (
        f"I found **{len(places)}** real {label} within {radius:g} km of your location. "
        f"Closest matches include: {top_names}."
    )
    if intent == "route_nearby":
        reply += " Select any place below to calculate live OSRM directions and travel time from your current position."
    return reply


def _follow_up_suggestions(parsed: Dict[str, Any]) -> List[str]:
    cat = parsed.get("category")
    base = [
        "Find the nearest hospital",
        "Show restaurants within 3 km",
        "Find ATMs near me",
        "Compare nearby pharmacies",
    ]
    if cat == "healthcare":
        return ["Find pharmacies near me", "Find the nearest diagnostic centre", "Show hospitals within 10 km"]
    if cat == "food":
        return ["Compare nearby restaurants", "Find cafes within 2 km", "Show bakeries near me"]
    if cat == "transportation":
        return ["Find EV charging stations near me", "Find petrol pumps within 5 km", "Nearest parking facility"]
    return base


async def run_ai_assistant(
    query: str,
    lat: float,
    lon: float,
    radius_km: Optional[float] = None,
) -> AIAssistantResponse:
    parsed = parse_natural_language_query(query, default_radius_km=radius_km)

    osm_places, _cached, warnings = await fetch_nearby_osm(
        lat=lat,
        lon=lon,
        radius_km=parsed["radiusKm"],
        category=parsed["category"],
        subcategory=parsed["subcategory"],
        limit=20,
    )
    verified_places = fetch_verified_businesses_nearby(
        lat=lat,
        lon=lon,
        radius_km=parsed["radiusKm"],
        category=parsed["category"],
    )

    combined = verified_places + osm_places
    combined.sort(key=lambda p: p.distanceKm if p.distanceKm is not None else 9999)
    top_places = combined[: parsed["limit"]]

    reply = _build_factual_reply(parsed, top_places, warnings)
    return AIAssistantResponse(
        reply=reply,
        parsedIntent=parsed,
        places=top_places,
        suggestions=_follow_up_suggestions(parsed),
        grounded=True,
    )

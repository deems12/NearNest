"""Pydantic request and response schemas for NearNest API."""

from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field


class PlaceItem(BaseModel):
    id: str
    osmType: Optional[str] = None
    osmId: Optional[int] = None
    source: Literal["openstreetmap", "verified_firestore"] = "openstreetmap"
    verified: bool = False
    name: str
    category: str
    categoryLabel: str
    subcategory: Optional[str] = None
    subcategoryLabel: Optional[str] = None
    lat: float
    lon: float
    distanceKm: Optional[float] = None
    address: Optional[str] = None
    phone: Optional[str] = None
    website: Optional[str] = None
    openingHours: Optional[str] = None
    cuisine: Optional[str] = None
    operator: Optional[str] = None
    wheelchair: Optional[str] = None
    emergency: Optional[str] = None
    description: Optional[str] = None
    priceRange: Optional[str] = None
    rating: Optional[float] = None  # Never invented for OSM places
    reviewCount: int = 0
    photos: List[str] = Field(default_factory=list)
    tags: Dict[str, str] = Field(default_factory=dict)
    attribution: str = "© OpenStreetMap contributors"


class NearbyResponse(BaseModel):
    places: List[PlaceItem]
    total: int
    lat: float
    lon: float
    radiusKm: float
    category: Optional[str] = None
    source: str
    attribution: str = "© OpenStreetMap contributors"
    cached: bool = False
    warnings: List[str] = Field(default_factory=list)


class GeocodeResult(BaseModel):
    displayName: str
    lat: float
    lon: float
    type: Optional[str] = None
    category: Optional[str] = None
    address: Dict[str, Any] = Field(default_factory=dict)
    boundingBox: Optional[List[float]] = None
    attribution: str = "© OpenStreetMap contributors (Nominatim)"


class ReverseGeocodeResponse(BaseModel):
    displayName: str
    lat: float
    lon: float
    shortAddress: str
    address: Dict[str, Any] = Field(default_factory=dict)
    attribution: str = "© OpenStreetMap contributors (Nominatim)"


class RouteStep(BaseModel):
    instruction: str
    distanceMeters: float
    durationSeconds: float
    name: Optional[str] = None


class DirectionsResponse(BaseModel):
    profile: Literal["driving", "walking", "cycling"]
    distanceKm: float
    durationMinutes: float
    geometry: List[List[float]]  # [[lat, lon], ...]
    steps: List[RouteStep] = Field(default_factory=list)
    attribution: str = "Route via OSRM · © OpenStreetMap contributors"
    warnings: List[str] = Field(default_factory=list)


class AIAssistantRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=500)
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    radiusKm: Optional[float] = Field(default=None, ge=0.5, le=20)
    history: List[Dict[str, str]] = Field(default_factory=list)


class AIAssistantResponse(BaseModel):
    reply: str
    parsedIntent: Dict[str, Any]
    places: List[PlaceItem]
    suggestions: List[str] = Field(default_factory=list)
    attribution: str = "© OpenStreetMap contributors"
    grounded: bool = True


class ReviewCreateRequest(BaseModel):
    placeId: str = Field(..., min_length=1, max_length=160)
    placeName: str = Field(..., min_length=1, max_length=200)
    category: Optional[str] = None
    rating: int = Field(..., ge=1, le=5)
    comment: str = Field(..., min_length=2, max_length=1500)
    imageUrls: List[str] = Field(default_factory=list, max_length=5)


class ReviewUpdateRequest(BaseModel):
    rating: Optional[int] = Field(default=None, ge=1, le=5)
    comment: Optional[str] = Field(default=None, min_length=2, max_length=1500)


class FavouriteCreateRequest(BaseModel):
    placeId: str = Field(..., min_length=1, max_length=160)
    name: str = Field(..., min_length=1, max_length=200)
    category: str
    subcategory: Optional[str] = None
    address: Optional[str] = None
    lat: float
    lon: float
    collection: str = Field(default="Saved Places", max_length=80)
    source: str = "openstreetmap"


class ReportCreateRequest(BaseModel):
    targetType: Literal["business", "review", "incorrect_info", "inappropriate"] = "incorrect_info"
    targetId: str = Field(..., min_length=1, max_length=160)
    targetName: Optional[str] = None
    reason: str = Field(..., min_length=3, max_length=120)
    details: Optional[str] = Field(default=None, max_length=1000)


class AdminBusinessRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=200)
    category: str
    subcategory: Optional[str] = None
    address: str = Field(..., min_length=4, max_length=300)
    lat: float = Field(..., ge=-90, le=90)
    lon: float = Field(..., ge=-180, le=180)
    phone: Optional[str] = None
    website: Optional[str] = None
    openingHours: Optional[str] = None
    description: Optional[str] = None
    priceRange: Optional[str] = None
    verified: bool = True
    featured: bool = False
    photos: List[str] = Field(default_factory=list)


class AdminCategoryUpdateRequest(BaseModel):
    id: str
    name: str
    description: str
    active: bool = True
    color: Optional[str] = None


class AdminSettingsRequest(BaseModel):
    tileProviderUrl: Optional[str] = None
    nominatimUrl: Optional[str] = None
    overpassUrl: Optional[str] = None
    osrmUrl: Optional[str] = None
    defaultRadiusKm: Optional[int] = Field(default=5, ge=1, le=20)
    rateLimitPerMinute: Optional[int] = Field(default=60, ge=10, le=600)
    maintenanceMode: Optional[bool] = False

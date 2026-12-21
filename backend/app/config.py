"""Environment-based configuration for NearNest FastAPI backend."""

from functools import lru_cache
from typing import List

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "NearNest API"
    app_env: str = "development"
    host: str = "0.0.0.0"
    port: int = 8000
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # Configurable OpenStreetMap-compatible service endpoints (zero Google Maps keys)
    osm_tile_url: str = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
    osm_nominatim_url: str = "https://nominatim.openstreetmap.org"
    osm_overpass_url: str = "https://overpass-api.de/api/interpreter"
    osm_overpass_fallback_url: str = "https://overpass.kumi.systems/api/interpreter"
    osm_osrm_url: str = "https://router.project-osrm.org"
    osm_user_agent: str = "NearNest/1.0 (https://nearnest.app; contact@nearnest.app)"
    osm_contact_email: str = "contact@nearnest.app"

    # Caching and rate limiting
    geocode_cache_ttl_seconds: int = 86400
    overpass_cache_ttl_seconds: int = 300
    directions_cache_ttl_seconds: int = 600
    rate_limit_requests_per_minute: int = 60
    outbound_nominatim_min_interval_sec: float = 1.05
    outbound_overpass_min_interval_sec: float = 1.0
    http_timeout_seconds: float = 20.0

    # Firebase Admin SDK
    firebase_project_id: str = ""
    firebase_service_account_path: str = ""
    firebase_service_account_json: str = ""
    firebase_storage_bucket: str = ""
    admin_emails: str = ""

    # Optional AI key (deterministic NLP engine works out of the box)
    gemini_api_key: str = ""

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def admin_email_set(self) -> set[str]:
        return {e.strip().lower() for e in self.admin_emails.split(",") if e.strip()}


@lru_cache
def get_settings() -> Settings:
    return Settings()

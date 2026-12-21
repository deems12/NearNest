"""In-memory TTL caching, outbound provider throttling, and per-client API rate limiting."""

from __future__ import annotations

import asyncio
import time
from collections import defaultdict, deque
from typing import Deque, Dict

from cachetools import TTLCache
from fastapi import HTTPException, Request

from app.config import get_settings


class ProviderThrottler:
    """Enforces a minimum interval between outbound requests to public OSM services."""

    def __init__(self, min_interval_seconds: float) -> None:
        self.min_interval = min_interval_seconds
        self._last_call = 0.0
        self._lock = asyncio.Lock()

    async def wait(self) -> None:
        async with self._lock:
            now = time.monotonic()
            elapsed = now - self._last_call
            if elapsed < self.min_interval:
                await asyncio.sleep(self.min_interval - elapsed)
            self._last_call = time.monotonic()


settings = get_settings()

geocode_cache: TTLCache = TTLCache(maxsize=2048, ttl=settings.geocode_cache_ttl_seconds)
reverse_geocode_cache: TTLCache = TTLCache(maxsize=2048, ttl=settings.geocode_cache_ttl_seconds)
overpass_cache: TTLCache = TTLCache(maxsize=1024, ttl=settings.overpass_cache_ttl_seconds)
directions_cache: TTLCache = TTLCache(maxsize=1024, ttl=settings.directions_cache_ttl_seconds)
place_detail_cache: TTLCache = TTLCache(maxsize=2048, ttl=settings.overpass_cache_ttl_seconds)

nominatim_throttler = ProviderThrottler(settings.outbound_nominatim_min_interval_sec)
overpass_throttler = ProviderThrottler(settings.outbound_overpass_min_interval_sec)
osrm_throttler = ProviderThrottler(0.25)

# Simple sliding-window in-memory rate limiter per client IP
_client_requests: Dict[str, Deque[float]] = defaultdict(deque)


async def enforce_rate_limit(request: Request) -> None:
    max_rpm = get_settings().rate_limit_requests_per_minute
    client_ip = request.client.host if request.client else "unknown"
    now = time.monotonic()
    window = _client_requests[client_ip]
    cutoff = now - 60.0
    while window and window[0] < cutoff:
        window.popleft()
    if len(window) >= max_rpm:
        raise HTTPException(
            status_code=429,
            detail="Rate limit exceeded. Please wait a moment before sending more requests.",
        )
    window.append(now)

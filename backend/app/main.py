"""NearNest FastAPI Application Entrypoint."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database.firebase import init_firebase
from app.routes import admin, discovery, marketplace, shops, user_actions

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [%(name)s] %(message)s",
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_firebase()
    yield


settings = get_settings()

app = FastAPI(
    title=settings.app_name,
    description=(
        "Location-based resource discovery API powered by OpenStreetMap "
        "(Nominatim, Overpass API, OSRM) and Firebase. No Google Maps API keys required."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(discovery.router)
app.include_router(shops.router)
app.include_router(marketplace.router)
app.include_router(user_actions.router)
app.include_router(admin.router)


@app.get("/")
async def root():
    return {
        "name": "NearNest API",
        "tagline": "Discover Everything Around You.",
        "docs": "/docs",
        "health": "/api/health",
    }

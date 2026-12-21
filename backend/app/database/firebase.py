"""Firebase Admin SDK initialization and auth verification helpers."""

from __future__ import annotations

import json
import logging
import os
from dataclasses import dataclass
from typing import Any, Dict, Optional

from fastapi import Depends, HTTPException, Header

from app.config import get_settings

logger = logging.getLogger(__name__)

_firebase_app = None
_firestore_client = None
_initialized = False


def init_firebase() -> None:
    """Initialize Firebase Admin SDK if credentials are provided."""
    global _firebase_app, _firestore_client, _initialized
    if _initialized:
        return
    _initialized = True

    settings = get_settings()
    try:
        import firebase_admin
        from firebase_admin import credentials, firestore

        cred = None
        if settings.firebase_service_account_json:
            cred_dict = json.loads(settings.firebase_service_account_json)
            cred = credentials.Certificate(cred_dict)
        elif settings.firebase_service_account_path and os.path.exists(
            settings.firebase_service_account_path
        ):
            cred = credentials.Certificate(settings.firebase_service_account_path)

        if cred is not None:
            options: Dict[str, Any] = {}
            if settings.firebase_project_id:
                options["projectId"] = settings.firebase_project_id
            if settings.firebase_storage_bucket:
                options["storageBucket"] = settings.firebase_storage_bucket
            _firebase_app = firebase_admin.initialize_app(cred, options or None)
            _firestore_client = firestore.client()
            logger.info("Firebase Admin SDK initialized successfully.")
        else:
            logger.warning(
                "Firebase Admin credentials not configured. "
                "Public OpenStreetMap discovery endpoints work normally; "
                "authenticated Firestore writes require FIREBASE_SERVICE_ACCOUNT_PATH or JSON."
            )
    except Exception as exc:
        logger.warning("Firebase Admin SDK initialization skipped: %s", exc)
        _firebase_app = None
        _firestore_client = None


def is_firebase_configured() -> bool:
    return _firestore_client is not None


def get_firestore():
    if _firestore_client is None:
        return None
    return _firestore_client


@dataclass
class AuthenticatedUser:
    uid: str
    email: Optional[str] = None
    name: Optional[str] = None
    is_admin: bool = False
    claims: Dict[str, Any] | None = None


def _extract_bearer(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


async def verify_token_optional(
    authorization: Optional[str] = Header(default=None),
) -> Optional[AuthenticatedUser]:
    token = _extract_bearer(authorization)
    if not token or _firebase_app is None:
        return None
    try:
        from firebase_admin import auth

        decoded = auth.verify_id_token(token)
        email = (decoded.get("email") or "").lower()
        is_admin = bool(decoded.get("admin")) or (
            email in get_settings().admin_email_set
        )
        if not is_admin and _firestore_client is not None:
            doc = _firestore_client.collection("adminUsers").document(decoded["uid"]).get()
            if doc.exists:
                is_admin = bool(doc.to_dict().get("active", True))
        return AuthenticatedUser(
            uid=decoded["uid"],
            email=decoded.get("email"),
            name=decoded.get("name"),
            is_admin=is_admin,
            claims=decoded,
        )
    except Exception:
        return None


async def require_auth(
    authorization: Optional[str] = Header(default=None),
) -> AuthenticatedUser:
    token = _extract_bearer(authorization)
    if not token:
        raise HTTPException(status_code=401, detail="Missing Firebase Bearer ID token.")
    if _firebase_app is None:
        raise HTTPException(
            status_code=503,
            detail="Firebase Admin SDK is not configured on this server. "
            "Set FIREBASE_SERVICE_ACCOUNT_PATH or FIREBASE_SERVICE_ACCOUNT_JSON in backend/.env.",
        )
    user = await verify_token_optional(authorization)
    if user is None:
        raise HTTPException(status_code=401, detail="Invalid or expired Firebase ID token.")
    return user


async def require_admin(
    user: AuthenticatedUser = Depends(require_auth),
) -> AuthenticatedUser:
    if not user.is_admin:
        raise HTTPException(status_code=403, detail="Admin privileges required.")
    return user

import base64
import hashlib
import logging
import os
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode

import httpx
import jwt
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

try:
    from google.auth.transport.requests import Request as GoogleAuthRequest
    from google.oauth2.credentials import Credentials
    from google_auth_oauthlib.flow import Flow

    _HAS_GOOGLE_AUTH = True
except ImportError:
    GoogleAuthRequest = None  # type: ignore[assignment]
    Credentials = None  # type: ignore[assignment]
    Flow = None  # type: ignore[assignment]
    _HAS_GOOGLE_AUTH = False

from .config import get_settings
from .models import ConnectedEmailAccount, GoogleOAuthToken, User

GMAIL_READONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly"

GOOGLE_SCOPES = [
    "openid",
    "https://www.googleapis.com/auth/userinfo.email",
    "https://www.googleapis.com/auth/userinfo.profile",
    GMAIL_READONLY_SCOPE,
]

GOOGLE_AUTH_URI = "https://accounts.google.com/o/oauth2/auth"
GOOGLE_TOKEN_URI = "https://oauth2.googleapis.com/token"
GOOGLE_USERINFO_URI = "https://www.googleapis.com/oauth2/v3/userinfo"


class OAuthRefreshError(RuntimeError):
    """Raised when refreshing an expired Google OAuth access token fails."""


def has_gmail_scope(scopes: str | list[str] | None) -> bool:
    if not scopes:
        return False
    if isinstance(scopes, str):
        scope_set = {s.strip() for s in scopes.split() if s.strip()}
    else:
        scope_set = {str(s).strip() for s in scopes if str(s).strip()}
    return GMAIL_READONLY_SCOPE in scope_set or "https://mail.google.com/" in scope_set


def normalize_expiry_utc_naive(expiry: datetime | str | None) -> datetime | None:
    """Normalize ISO strings or aware/naive datetimes into naive UTC datetime for google-auth."""
    if expiry is None:
        return None
    if isinstance(expiry, str):
        raw = expiry.strip()
        if not raw:
            return None
        if raw.endswith("Z"):
            raw = raw[:-1] + "+00:00"
        dt = datetime.fromisoformat(raw)
    else:
        dt = expiry
    if dt.tzinfo is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def configure_local_oauth_env() -> None:
    settings = get_settings()
    if settings.google_redirect_uri.startswith(("http://127.0.0.1", "http://localhost")):
        os.environ["OAUTHLIB_INSECURE_TRANSPORT"] = "1"
    os.environ["OAUTHLIB_RELAX_TOKEN_SCOPE"] = "1"


class _HttpCredentials:
    """Lightweight OAuth 2.0 credentials when google-auth SDK is not installed."""

    def __init__(
        self,
        token: str,
        refresh_token: str | None = None,
        token_uri: str = GOOGLE_TOKEN_URI,
        client_id: str | None = None,
        client_secret: str | None = None,
        scopes: list[str] | None = None,
        expiry: datetime | None = None,
    ) -> None:
        self.token = token
        self.refresh_token = refresh_token
        self.token_uri = token_uri
        self.client_id = client_id
        self.client_secret = client_secret
        self.scopes = scopes or list(GOOGLE_SCOPES)
        self.expiry = normalize_expiry_utc_naive(expiry)

    @property
    def expired(self) -> bool:
        if self.expiry is None:
            return False
        now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
        return self.expiry <= now_naive + timedelta(seconds=60)

    def refresh(self, _request=None) -> None:
        if not self.refresh_token or not self.client_id or not self.client_secret:
            raise RuntimeError("Yenileme için refresh_token veya istemci bilgisi eksik.")
        resp = httpx.post(
            self.token_uri,
            data={
                "client_id": self.client_id,
                "client_secret": self.client_secret,
                "refresh_token": self.refresh_token,
                "grant_type": "refresh_token",
            },
            timeout=15.0,
        )
        resp.raise_for_status()
        payload = resp.json()
        self.token = payload["access_token"]
        if payload.get("expires_in"):
            now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
            self.expiry = now_naive + timedelta(seconds=int(payload["expires_in"]))


class _HttpGoogleFlow:
    """Lightweight Google OAuth 2.0 Authorization Code + PKCE flow via httpx."""

    def __init__(
        self,
        client_id: str,
        client_secret: str,
        redirect_uri: str,
        scopes: list[str],
        state: str | None = None,
    ) -> None:
        self.client_id = client_id
        self.client_secret = client_secret
        self.redirect_uri = redirect_uri
        self.scopes = scopes
        self.state = state
        self.code_verifier: str | None = None
        self.credentials: _HttpCredentials | None = None

    def authorization_url(
        self,
        access_type: str = "offline",
        prompt: str = "consent",
        include_granted_scopes: str = "true",
        state: str | None = None,
    ) -> tuple[str, str | None]:
        verifier = secrets.token_urlsafe(48)
        self.code_verifier = verifier
        digest = hashlib.sha256(verifier.encode("ascii")).digest()
        challenge = base64.urlsafe_b64encode(digest).rstrip(b"=").decode("ascii")
        effective_state = state or self.state
        params: dict[str, str] = {
            "client_id": self.client_id,
            "redirect_uri": self.redirect_uri,
            "response_type": "code",
            "scope": " ".join(self.scopes),
            "access_type": access_type,
            "prompt": prompt,
            "include_granted_scopes": include_granted_scopes,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
        }
        if effective_state:
            params["state"] = effective_state
        return f"{GOOGLE_AUTH_URI}?{urlencode(params)}", effective_state

    def fetch_token(self, code: str) -> dict:
        data: dict[str, str] = {
            "code": code,
            "client_id": self.client_id,
            "client_secret": self.client_secret,
            "redirect_uri": self.redirect_uri,
            "grant_type": "authorization_code",
        }
        if self.code_verifier:
            data["code_verifier"] = self.code_verifier
        resp = httpx.post(GOOGLE_TOKEN_URI, data=data, timeout=15.0)
        resp.raise_for_status()
        payload = resp.json()
        expiry = None
        if payload.get("expires_in"):
            now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
            expiry = now_naive + timedelta(seconds=int(payload["expires_in"]))
        if "scope" in payload:
            scope_str = payload.get("scope") or ""
            scopes = [s for s in scope_str.split() if s]
        else:
            scopes = list(self.scopes)
        self.credentials = _HttpCredentials(
            token=payload["access_token"],
            refresh_token=payload.get("refresh_token"),
            token_uri=GOOGLE_TOKEN_URI,
            client_id=self.client_id,
            client_secret=self.client_secret,
            scopes=scopes,
            expiry=expiry,
        )
        return payload


def build_google_flow(state: str | None = None):
    configure_local_oauth_env()
    settings = get_settings()
    if _HAS_GOOGLE_AUTH and Flow is not None:
        client_config = {
            "web": {
                "client_id": settings.google_client_id,
                "client_secret": settings.google_client_secret,
                "auth_uri": GOOGLE_AUTH_URI,
                "token_uri": GOOGLE_TOKEN_URI,
                "redirect_uris": [settings.google_redirect_uri],
            }
        }
        flow = Flow.from_client_config(
            client_config=client_config,
            scopes=GOOGLE_SCOPES,
            state=state,
        )
        flow.redirect_uri = settings.google_redirect_uri
        return flow

    return _HttpGoogleFlow(
        client_id=settings.google_client_id,
        client_secret=settings.google_client_secret,
        redirect_uri=settings.google_redirect_uri,
        scopes=GOOGLE_SCOPES,
        state=state,
    )


def create_oauth_state(
    return_to: str,
    open_import: bool = False,
    code_verifier: str | None = None,
    *,
    mode: str = "login",
    user_id: str | None = None,
) -> str:
    settings = get_settings()
    now = datetime.now(timezone.utc)
    payload = {
        "purpose": "google_oauth",
        "return_to": return_to,
        "open_import": open_import,
        "cv": code_verifier,
        "mode": mode,
        "user_id": user_id,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=10)).timestamp()),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_oauth_state(state: str) -> dict:
    settings = get_settings()
    data = jwt.decode(state, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
    if data.get("purpose") != "google_oauth":
        raise ValueError("Geçersiz OAuth state parametresi.")
    return data


def fetch_google_userinfo(access_token: str) -> dict:
    resp = httpx.get(
        GOOGLE_USERINFO_URI,
        headers={"Authorization": f"Bearer {access_token}"},
        timeout=10.0,
    )
    resp.raise_for_status()
    return resp.json()


def _extract_refresh_error_reason(exc: Exception) -> str:
    if isinstance(exc, httpx.HTTPStatusError):
        try:
            body = exc.response.json()
            desc = body.get("error_description") or body.get("error")
            if desc:
                return f"HTTP {exc.response.status_code}: {desc}"
        except Exception:
            pass
        text = (exc.response.text or "").strip()
        if text:
            return f"HTTP {exc.response.status_code}: {text[:200]}"
        return f"HTTP {exc.response.status_code}"
    return str(exc) or exc.__class__.__name__


def sync_legacy_oauth_to_connected_accounts(
    db: Session, user: User
) -> list[ConnectedEmailAccount]:
    """Ensure any legacy GoogleOAuthToken row is mirrored into connected_email_accounts."""
    legacy = db.get(GoogleOAuthToken, user.id)
    if legacy is not None and legacy.access_token:
        norm_email = (user.email or "").strip().lower()
        if norm_email:
            existing = db.scalar(
                select(ConnectedEmailAccount).where(
                    ConnectedEmailAccount.user_id == user.id,
                    ConnectedEmailAccount.email == norm_email,
                )
            )
            if existing is None:
                db.add(
                    ConnectedEmailAccount(
                        user_id=user.id,
                        provider="gmail",
                        email=norm_email,
                        access_token=legacy.access_token,
                        refresh_token=legacy.refresh_token,
                        token_expiry=legacy.token_expiry,
                        scopes=legacy.scopes or "",
                    )
                )
                try:
                    db.commit()
                except IntegrityError:
                    db.rollback()
            elif existing.access_token == legacy.access_token and existing.scopes != (legacy.scopes or ""):
                existing.scopes = legacy.scopes or ""
                db.add(existing)
                db.commit()
    return list(
        db.scalars(
            select(ConnectedEmailAccount)
            .where(ConnectedEmailAccount.user_id == user.id)
            .order_by(ConnectedEmailAccount.created_at.asc())
        ).all()
    )


def build_gmail_credentials(token_row: GoogleOAuthToken | ConnectedEmailAccount, db: Session):
    settings = get_settings()
    scopes = [s for s in token_row.scopes.split() if s] or GOOGLE_SCOPES
    expiry = normalize_expiry_utc_naive(token_row.token_expiry)

    if _HAS_GOOGLE_AUTH and Credentials is not None and GoogleAuthRequest is not None:
        creds = Credentials(
            token=token_row.access_token,
            refresh_token=token_row.refresh_token,
            token_uri=GOOGLE_TOKEN_URI,
            client_id=settings.google_client_id or None,
            client_secret=settings.google_client_secret or None,
            scopes=scopes,
            expiry=expiry,
        )
        refresh_arg = GoogleAuthRequest()
    else:
        creds = _HttpCredentials(
            token=token_row.access_token,
            refresh_token=token_row.refresh_token,
            token_uri=GOOGLE_TOKEN_URI,
            client_id=settings.google_client_id or None,
            client_secret=settings.google_client_secret or None,
            scopes=scopes,
            expiry=expiry,
        )
        refresh_arg = None

    if creds.expired and creds.refresh_token:
        try:
            creds.refresh(refresh_arg)
        except Exception as exc:
            logger.exception("Google OAuth token refresh failed for user %s", token_row.user_id)
            raise OAuthRefreshError(_extract_refresh_error_reason(exc)) from exc

        token_row.access_token = creds.token
        # Preserve existing refresh_token if Google does not issue a new one during refresh.
        new_refresh = getattr(creds, "refresh_token", None)
        if new_refresh:
            token_row.refresh_token = new_refresh
        normalized_new_expiry = normalize_expiry_utc_naive(getattr(creds, "expiry", None))
        if normalized_new_expiry is not None:
            token_row.token_expiry = normalized_new_expiry.replace(tzinfo=timezone.utc)
        db.add(token_row)
        db.commit()

    return creds

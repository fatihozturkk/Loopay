import secrets
from datetime import timezone
from urllib.parse import parse_qsl, urlencode, urlparse, urlsplit, urlunsplit

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import RedirectResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..google_oauth import (
    GOOGLE_SCOPES,
    build_google_flow,
    create_oauth_state,
    decode_oauth_state,
    fetch_google_userinfo,
    has_gmail_scope,
    normalize_expiry_utc_naive,
)
from ..models import GoogleOAuthToken, User
from ..schemas import AuthResponse, GoogleAuthStatusOut, LoginRequest, RegisterRequest, UserOut
from ..security import create_access_token, get_current_user, hash_password, verify_password
from ..seed import create_default_workspaces, seed_demo_data

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _serialize_user(user: User) -> UserOut:
    oauth = user.google_oauth
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        picture=oauth.picture if oauth else None,
        gmail_connected=bool(oauth and oauth.access_token and has_gmail_scope(oauth.scopes)),
        last_gmail_sync_at=oauth.last_gmail_sync_at if oauth else None,
        created_at=user.created_at,
    )


def _safe_return_to(raw_url: str | None) -> str:
    settings = get_settings()
    if not raw_url:
        return settings.frontend_url
    try:
        parsed = urlparse(raw_url)
        if parsed.scheme in ("http", "https") and parsed.netloc:
            origin = f"{parsed.scheme}://{parsed.netloc}"
            if parsed.hostname in ("localhost", "127.0.0.1"):
                return origin
            if origin == settings.frontend_url.rstrip("/"):
                return origin
            if "*" not in settings.cors_origins and origin in settings.cors_origins:
                return origin
    except Exception:
        pass
    return settings.frontend_url


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)) -> AuthResponse:
    existing = db.scalar(select(User).where(User.email == payload.email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu e-posta adresi zaten kayıtlı.",
        )

    user = User(
        email=payload.email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    db.flush()
    create_default_workspaces(db, user)
    db.commit()
    db.refresh(user)

    token = create_access_token(user.id, user.email)
    return AuthResponse(access_token=token, user=_serialize_user(user))


@router.post("/login", response_model=AuthResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> AuthResponse:
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="E-posta veya şifre hatalı.",
        )
    token = create_access_token(user.id, user.email)
    return AuthResponse(access_token=token, user=_serialize_user(user))


@router.post("/demo", response_model=AuthResponse)
def demo_login(db: Session = Depends(get_db)) -> AuthResponse:
    demo_user = seed_demo_data(db)
    token = create_access_token(demo_user.id, demo_user.email)
    return AuthResponse(access_token=token, user=_serialize_user(demo_user))


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)) -> UserOut:
    return _serialize_user(current_user)


@router.post("/logout")
def logout() -> dict[str, bool]:
    return {"ok": True}


@router.get("/google/status", response_model=GoogleAuthStatusOut)
def google_auth_status() -> GoogleAuthStatusOut:
    settings = get_settings()
    return GoogleAuthStatusOut(
        configured=settings.google_oauth_configured,
        redirect_uri=settings.google_redirect_uri,
    )


def _ensure_oauth_consent_params(auth_url: str) -> str:
    parts = urlsplit(auth_url)
    query_pairs = [
        (k, v)
        for k, v in parse_qsl(parts.query, keep_blank_values=True)
        if k not in ("prompt", "access_type")
    ]
    query_pairs.append(("access_type", "offline"))
    query_pairs.append(("prompt", "consent"))
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query_pairs), parts.fragment))


def _extract_granted_scopes(token_payload: object, creds: object) -> str:
    if isinstance(token_payload, dict) and "scope" in token_payload:
        raw_scope = token_payload.get("scope")
        if isinstance(raw_scope, str):
            return " ".join(s for s in raw_scope.split() if s)
        if isinstance(raw_scope, (list, tuple, set)):
            return " ".join(str(s).strip() for s in raw_scope if str(s).strip())
        return ""
    for attr in ("granted_scopes", "scopes"):
        val = getattr(creds, attr, None)
        if isinstance(val, str) and val.strip():
            return " ".join(s for s in val.split() if s)
        if isinstance(val, (list, tuple, set)) and val:
            return " ".join(str(s).strip() for s in val if str(s).strip())
    return ""


@router.get("/google/login")
def google_login(
    return_to: str | None = Query(default=None),
    open_import: bool = Query(default=False),
):
    settings = get_settings()
    safe_target = _safe_return_to(return_to)

    if not settings.google_oauth_configured:
        fragment = urlencode({"oauth_error": "google_not_configured"})
        return RedirectResponse(url=f"{safe_target}#{fragment}", status_code=status.HTTP_302_FOUND)

    flow = build_google_flow()
    # Pre-generate URL once so code_verifier (if PKCE enabled) is captured in signed state
    temp_state = create_oauth_state(return_to=safe_target, open_import=open_import)
    auth_url, _ = flow.authorization_url(
        access_type="offline",
        prompt="consent",
        include_granted_scopes="true",
        state=temp_state,
    )
    if getattr(flow, "code_verifier", None):
        signed_state = create_oauth_state(
            return_to=safe_target,
            open_import=open_import,
            code_verifier=flow.code_verifier,
        )
        auth_url = auth_url.replace(temp_state, signed_state)

    auth_url = _ensure_oauth_consent_params(auth_url)
    return RedirectResponse(url=auth_url, status_code=status.HTTP_302_FOUND)


@router.get("/google/callback")
def google_callback(
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    safe_target = settings.frontend_url
    open_import = False
    code_verifier: str | None = None

    if state:
        try:
            state_data = decode_oauth_state(state)
            safe_target = _safe_return_to(state_data.get("return_to"))
            open_import = bool(state_data.get("open_import"))
            code_verifier = state_data.get("cv")
        except Exception:
            fragment = urlencode({"oauth_error": "invalid_state"})
            return RedirectResponse(url=f"{safe_target}#{fragment}", status_code=status.HTTP_302_FOUND)

    if error or not code:
        fragment = urlencode({"oauth_error": error or "missing_code"})
        return RedirectResponse(url=f"{safe_target}#{fragment}", status_code=status.HTTP_302_FOUND)

    try:
        flow = build_google_flow(state=state)
        if code_verifier:
            flow.code_verifier = code_verifier
        token_payload = flow.fetch_token(code=code)
        creds = flow.credentials
        info = fetch_google_userinfo(creds.token)
    except Exception:
        fragment = urlencode({"oauth_error": "token_exchange_failed"})
        return RedirectResponse(url=f"{safe_target}#{fragment}", status_code=status.HTTP_302_FOUND)

    email = (info.get("email") or "").strip().lower()
    if not email:
        fragment = urlencode({"oauth_error": "email_missing"})
        return RedirectResponse(url=f"{safe_target}#{fragment}", status_code=status.HTTP_302_FOUND)

    full_name = (info.get("name") or email.split("@")[0]).strip()[:120]
    google_sub = str(info.get("sub") or email)
    picture = info.get("picture")

    user = db.scalar(select(User).where(User.email == email))
    if user is None:
        user = User(
            email=email,
            full_name=full_name,
            password_hash=hash_password(secrets.token_urlsafe(32)),
        )
        db.add(user)
        db.flush()
        create_default_workspaces(db, user)
    elif full_name and user.full_name != full_name:
        user.full_name = full_name

    normalized_expiry = normalize_expiry_utc_naive(getattr(creds, "expiry", None))
    expiry = normalized_expiry.replace(tzinfo=timezone.utc) if normalized_expiry is not None else None

    scopes_str = _extract_granted_scopes(token_payload, creds)
    oauth_row = db.get(GoogleOAuthToken, user.id)
    new_refresh_token = getattr(creds, "refresh_token", None) or (
        token_payload.get("refresh_token") if isinstance(token_payload, dict) else None
    )
    if oauth_row is None:
        oauth_row = GoogleOAuthToken(
            user_id=user.id,
            google_sub=google_sub,
            picture=picture,
            access_token=creds.token,
            refresh_token=new_refresh_token,
            token_expiry=expiry,
            scopes=scopes_str,
        )
        db.add(oauth_row)
    else:
        oauth_row.google_sub = google_sub
        oauth_row.picture = picture
        oauth_row.access_token = creds.token
        # Google omits refresh_token on subsequent logins; preserve any previously stored value.
        if new_refresh_token:
            oauth_row.refresh_token = new_refresh_token
        oauth_row.token_expiry = expiry
        oauth_row.scopes = scopes_str
        db.add(oauth_row)

    db.commit()
    db.refresh(oauth_row)
    db.refresh(user)

    gmail_granted = has_gmail_scope(scopes_str)
    app_token = create_access_token(user.id, user.email)
    params: dict[str, str] = {"oauth_token": app_token}
    if open_import:
        params["open_import"] = "1"
    if not gmail_granted:
        params["gmail_scope_missing"] = "1"
        params["oauth_error"] = "gmail_scope_missing"
    fragment = urlencode(params)
    return RedirectResponse(url=f"{safe_target}#{fragment}", status_code=status.HTTP_302_FOUND)

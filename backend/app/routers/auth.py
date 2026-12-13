import secrets
from datetime import timezone
from typing import Literal
from urllib.parse import parse_qsl, urlencode, urlparse, urlsplit, urlunsplit

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import RedirectResponse
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..google_oauth import (
    build_google_flow,
    create_oauth_state,
    decode_oauth_state,
    fetch_google_userinfo,
    has_gmail_scope,
    normalize_expiry_utc_naive,
    sync_legacy_oauth_to_connected_accounts,
)
from ..models import ConnectedEmailAccount, GoogleOAuthToken, Subscription, User, Workspace
from ..schemas import (
    AuthResponse,
    ConnectedEmailAccountOut,
    GoogleAccountDeleteOut,
    GoogleAuthStatusOut,
    GoogleLinkUrlOut,
    LoginRequest,
    RegisterRequest,
    UserOut,
)
from ..security import (
    bearer_scheme,
    create_access_token,
    get_current_user,
    hash_password,
    verify_password,
)
from ..seed import create_default_workspaces, seed_demo_data

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _serialize_user(user: User) -> UserOut:
    oauth = user.google_oauth
    accounts = list(getattr(user, "connected_email_accounts", None) or [])
    has_account_gmail = any(a.access_token and has_gmail_scope(a.scopes) for a in accounts)
    has_legacy_gmail = bool(oauth and oauth.access_token and has_gmail_scope(oauth.scopes))
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        picture=oauth.picture if oauth else None,
        gmail_connected=has_account_gmail or has_legacy_gmail,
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


def _ensure_oauth_consent_params(auth_url: str, *, prompt: str = "consent") -> str:
    parts = urlsplit(auth_url)
    query_pairs = [
        (k, v)
        for k, v in parse_qsl(parts.query, keep_blank_values=True)
        if k not in ("prompt", "access_type")
    ]
    query_pairs.append(("access_type", "offline"))
    query_pairs.append(("prompt", prompt))
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query_pairs), parts.fragment))


def _start_google_oauth_url(
    *,
    safe_target: str,
    open_import: bool,
    mode: Literal["login", "link"],
    user_id: str | None,
    prompt: str,
) -> str:
    flow = build_google_flow()
    # Pre-generate URL once so code_verifier (if PKCE enabled) is captured in signed state
    temp_state = create_oauth_state(
        return_to=safe_target,
        open_import=open_import,
        mode=mode,
        user_id=user_id,
    )
    auth_url, _ = flow.authorization_url(
        access_type="offline",
        prompt=prompt,
        include_granted_scopes="true",
        state=temp_state,
    )
    if getattr(flow, "code_verifier", None):
        signed_state = create_oauth_state(
            return_to=safe_target,
            open_import=open_import,
            code_verifier=flow.code_verifier,
            mode=mode,
            user_id=user_id,
        )
        auth_url = auth_url.replace(temp_state, signed_state)

    return _ensure_oauth_consent_params(auth_url, prompt=prompt)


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
    mode: Literal["login", "link"] = Query(default="login"),
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    safe_target = _safe_return_to(return_to)

    if mode == "link":
        current_user = get_current_user(credentials=credentials, db=db)
        if not settings.google_oauth_configured:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Google OAuth henüz yapılandırılmamış.",
            )
        auth_url = _start_google_oauth_url(
            safe_target=safe_target,
            open_import=open_import,
            mode="link",
            user_id=current_user.id,
            prompt="select_account consent",
        )
        return RedirectResponse(url=auth_url, status_code=status.HTTP_302_FOUND)

    if not settings.google_oauth_configured:
        fragment = urlencode({"oauth_error": "google_not_configured"})
        return RedirectResponse(url=f"{safe_target}#{fragment}", status_code=status.HTTP_302_FOUND)

    auth_url = _start_google_oauth_url(
        safe_target=safe_target,
        open_import=open_import,
        mode="login",
        user_id=None,
        prompt="consent",
    )
    return RedirectResponse(url=auth_url, status_code=status.HTTP_302_FOUND)


@router.get("/google/link")
def google_link(
    return_to: str | None = Query(default=None),
    open_import: bool = Query(default=False),
    format: Literal["redirect", "json"] = Query(default="redirect"),
    current_user: User = Depends(get_current_user),
):
    settings = get_settings()
    safe_target = _safe_return_to(return_to)

    if not settings.google_oauth_configured:
        if format == "json":
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Google OAuth henüz yapılandırılmamış.",
            )
        fragment = urlencode({"oauth_error": "google_not_configured"})
        return RedirectResponse(url=f"{safe_target}#{fragment}", status_code=status.HTTP_302_FOUND)

    auth_url = _start_google_oauth_url(
        safe_target=safe_target,
        open_import=open_import,
        mode="link",
        user_id=current_user.id,
        prompt="select_account consent",
    )
    if format == "json":
        return GoogleLinkUrlOut(auth_url=auth_url)
    return RedirectResponse(url=auth_url, status_code=status.HTTP_302_FOUND)


def _get_account_subscriptions(
    db: Session, user: User, account_email: str
) -> list[Subscription]:
    norm_email = (account_email or "").strip().lower()
    if not norm_email:
        return []
    primary_email = (user.email or "").strip().lower()
    email_cond = func.lower(func.trim(Subscription.source_email)) == norm_email
    if norm_email == primary_email:
        email_cond = or_(email_cond, Subscription.source_email.is_(None))
    return list(
        db.scalars(
            select(Subscription)
            .join(Workspace, Subscription.workspace_id == Workspace.id)
            .where(
                Workspace.user_id == user.id,
                Subscription.status != "cancelled",
                email_cond,
            )
        ).all()
    )


@router.get("/google/accounts", response_model=list[ConnectedEmailAccountOut])
def list_connected_google_accounts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ConnectedEmailAccountOut]:
    accounts = sync_legacy_oauth_to_connected_accounts(db, current_user)
    return [
        ConnectedEmailAccountOut(
            id=acct.id,
            provider=acct.provider,
            email=acct.email,
            gmail_connected=bool(acct.access_token and has_gmail_scope(acct.scopes)),
            subscription_count=len(_get_account_subscriptions(db, current_user, acct.email)),
            created_at=acct.created_at,
            updated_at=acct.updated_at,
        )
        for acct in accounts
    ]


@router.delete("/google/accounts/{account_id}", response_model=GoogleAccountDeleteOut)
def delete_connected_google_account(
    account_id: str,
    delete_subscriptions: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GoogleAccountDeleteOut:
    acct = db.get(ConnectedEmailAccount, account_id)
    if acct is None or acct.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bağlı Gmail hesabı bulunamadı.",
        )

    deleted_email = (acct.email or "").strip().lower()
    deleted_subs_count = 0
    if delete_subscriptions:
        matched_subs = _get_account_subscriptions(db, current_user, deleted_email)
        for sub in matched_subs:
            db.delete(sub)
        deleted_subs_count = len(matched_subs)

    db.delete(acct)
    if deleted_email == (current_user.email or "").strip().lower():
        legacy = db.get(GoogleOAuthToken, current_user.id)
        if legacy is not None:
            db.delete(legacy)
    db.commit()
    return GoogleAccountDeleteOut(
        ok=True,
        deleted_id=account_id,
        deleted_subscriptions_count=deleted_subs_count,
    )


def _upsert_connected_email_account(
    db: Session,
    *,
    user_id: str,
    email: str,
    access_token: str,
    new_refresh_token: str | None,
    expiry,
    scopes_str: str,
) -> ConnectedEmailAccount:
    row = db.scalar(
        select(ConnectedEmailAccount).where(
            ConnectedEmailAccount.user_id == user_id,
            ConnectedEmailAccount.email == email,
        )
    )
    if row is None:
        row = ConnectedEmailAccount(
            user_id=user_id,
            provider="gmail",
            email=email,
            access_token=access_token,
            refresh_token=new_refresh_token,
            token_expiry=expiry,
            scopes=scopes_str,
        )
    else:
        row.access_token = access_token
        if new_refresh_token:
            row.refresh_token = new_refresh_token
        row.token_expiry = expiry
        row.scopes = scopes_str
    db.add(row)
    return row


def _upsert_legacy_oauth_token(
    db: Session,
    *,
    user_id: str,
    google_sub: str,
    picture: str | None,
    access_token: str,
    new_refresh_token: str | None,
    expiry,
    scopes_str: str,
) -> GoogleOAuthToken:
    oauth_row = db.get(GoogleOAuthToken, user_id)
    if oauth_row is None:
        oauth_row = GoogleOAuthToken(
            user_id=user_id,
            google_sub=google_sub,
            picture=picture,
            access_token=access_token,
            refresh_token=new_refresh_token,
            token_expiry=expiry,
            scopes=scopes_str,
        )
    else:
        oauth_row.google_sub = google_sub
        oauth_row.picture = picture
        oauth_row.access_token = access_token
        if new_refresh_token:
            oauth_row.refresh_token = new_refresh_token
        oauth_row.token_expiry = expiry
        oauth_row.scopes = scopes_str
    db.add(oauth_row)
    return oauth_row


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
    mode = "login"
    link_user_id: str | None = None

    if state:
        try:
            state_data = decode_oauth_state(state)
            safe_target = _safe_return_to(state_data.get("return_to"))
            open_import = bool(state_data.get("open_import"))
            code_verifier = state_data.get("cv")
            mode = str(state_data.get("mode") or "login")
            raw_uid = state_data.get("user_id")
            link_user_id = str(raw_uid) if raw_uid else None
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

    normalized_expiry = normalize_expiry_utc_naive(getattr(creds, "expiry", None))
    expiry = normalized_expiry.replace(tzinfo=timezone.utc) if normalized_expiry is not None else None
    scopes_str = _extract_granted_scopes(token_payload, creds)
    new_refresh_token = getattr(creds, "refresh_token", None) or (
        token_payload.get("refresh_token") if isinstance(token_payload, dict) else None
    )
    gmail_granted = has_gmail_scope(scopes_str)

    if mode == "link":
        target_user = db.get(User, link_user_id) if link_user_id else None
        if target_user is None:
            fragment = urlencode({"oauth_error": "invalid_state"})
            return RedirectResponse(url=f"{safe_target}#{fragment}", status_code=status.HTTP_302_FOUND)

        _upsert_connected_email_account(
            db,
            user_id=target_user.id,
            email=email,
            access_token=creds.token,
            new_refresh_token=new_refresh_token,
            expiry=expiry,
            scopes_str=scopes_str,
        )
        if email == (target_user.email or "").strip().lower():
            _upsert_legacy_oauth_token(
                db,
                user_id=target_user.id,
                google_sub=str(info.get("sub") or email),
                picture=info.get("picture"),
                access_token=creds.token,
                new_refresh_token=new_refresh_token,
                expiry=expiry,
                scopes_str=scopes_str,
            )
        db.commit()

        params: dict[str, str] = {"oauth_linked": "1"}
        if open_import:
            params["open_import"] = "1"
        if not gmail_granted:
            params["gmail_scope_missing"] = "1"
            params["oauth_error"] = "gmail_scope_missing"
        fragment = urlencode(params)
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

    oauth_row = _upsert_legacy_oauth_token(
        db,
        user_id=user.id,
        google_sub=google_sub,
        picture=picture,
        access_token=creds.token,
        new_refresh_token=new_refresh_token,
        expiry=expiry,
        scopes_str=scopes_str,
    )
    _upsert_connected_email_account(
        db,
        user_id=user.id,
        email=email,
        access_token=creds.token,
        new_refresh_token=new_refresh_token,
        expiry=expiry,
        scopes_str=scopes_str,
    )

    db.commit()
    db.refresh(oauth_row)
    db.refresh(user)

    app_token = create_access_token(user.id, user.email)
    params = {"oauth_token": app_token}
    if open_import:
        params["open_import"] = "1"
    if not gmail_granted:
        params["gmail_scope_missing"] = "1"
        params["oauth_error"] = "gmail_scope_missing"
    fragment = urlencode(params)
    return RedirectResponse(url=f"{safe_target}#{fragment}", status_code=status.HTTP_302_FOUND)

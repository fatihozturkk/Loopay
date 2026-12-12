import json
import logging

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

try:
    from googleapiclient.errors import HttpError
except ImportError:
    class HttpError(Exception):  # type: ignore[no-redef]
        pass

from ..database import get_db
from ..gmail_pipeline import GMAIL_SCAN_MAX_RESULTS, is_gmail_rate_limit_reason
from ..gmail_sync import sync_user_gmail_for_hikes
from ..google_oauth import (
    OAuthRefreshError,
    build_gmail_credentials,
    has_gmail_scope,
    sync_legacy_oauth_to_connected_accounts,
)
from ..models import ConnectedEmailAccount, Subscription, User, Workspace
from ..schemas import (
    GmailSyncResponseOut,
    ParseTextRequest,
    ParsedSubscriptionCandidateOut,
    SmartImportParseResponseOut,
)
from ..security import get_current_user
from ..smart_import import (
    fetch_and_scan_gmail,
    parse_csv_bytes,
    parse_pdf_bytes,
    parse_raw_text,
)

router = APIRouter(prefix="/api/import", tags=["smart-import"])
logger = logging.getLogger(__name__)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB


def _extract_google_api_reason(exc: Exception) -> str:
    raw_bytes: bytes | str | None = None
    if isinstance(exc, httpx.HTTPStatusError):
        raw_bytes = exc.response.text
    elif hasattr(exc, "content"):
        raw_bytes = getattr(exc, "content")

    if isinstance(raw_bytes, bytes):
        raw_text = raw_bytes.decode("utf-8", errors="ignore")
    else:
        raw_text = str(raw_bytes or "")

    if raw_text:
        try:
            payload = json.loads(raw_text)
            err = payload.get("error") if isinstance(payload, dict) else None
            if isinstance(err, dict):
                msg = err.get("message") or ""
                reasons = [
                    item.get("reason")
                    for item in (err.get("errors") or [])
                    if isinstance(item, dict) and item.get("reason")
                ]
                detail_status = err.get("status")
                tag = ", ".join(reasons) if reasons else (detail_status or "")
                if tag and msg:
                    return f"{tag}: {msg}"
                if msg or tag:
                    return msg or tag
        except Exception:
            return exc.__class__.__name__
    return exc.__class__.__name__


def _raise_for_gmail_http_error(user_id: str, status_code: int | None, reason: str, exc: Exception) -> None:
    logger.error("Gmail API error for user %s (status=%s): %s", user_id, status_code, reason)
    lower = reason.lower()
    if is_gmail_rate_limit_reason(status_code, reason):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Gmail tarama hız sınırına takıldı, 1 dakika sonra tekrar deneyin.",
        ) from exc

    if status_code == 403:
        if "insufficient" in lower or "scope" in lower:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Gmail okuma izni eksik (missing gmail.readonly scope — {reason}). "
                    "Lütfen Google ile tekrar bağlanıp izin ekranında Gmail okuma kutucuğunu işaretleyin."
                ),
            ) from exc
        if "accessnotconfigured" in lower or "has not been used" in lower or "disabled" in lower:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Google Cloud projesinde Gmail API etkin değil ({reason}). "
                    "APIs & Services > Library üzerinden Gmail API'yi aktifleştirin."
                ),
            ) from exc
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Gmail erişimi reddedildi (403: {reason}). Lütfen Google izinlerinizi kontrol edip tekrar bağlanın.",
        ) from exc

    if status_code == 401:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Gmail erişim belirteci geçersiz veya süresi dolmuş (401: {reason}). Lütfen Google ile tekrar bağlanın.",
        ) from exc

    raise HTTPException(
        status_code=status.HTTP_502_BAD_GATEWAY,
        detail=f"Gmail API isteği başarısız oldu ({status_code}: {reason}).",
    ) from exc


@router.post("/parse-text", response_model=SmartImportParseResponseOut)
def parse_import_text(
    payload: ParseTextRequest,
    _: User = Depends(get_current_user),
) -> SmartImportParseResponseOut:
    # Strictly processed in memory; raw text is never stored.
    scanned, candidates = parse_raw_text(payload.text)
    return SmartImportParseResponseOut(
        source_type="text",
        filename=None,
        total_lines_scanned=scanned,
        candidates=candidates,
    )


@router.post("/parse-file", response_model=SmartImportParseResponseOut)
async def parse_import_file(
    file: UploadFile = File(...),
    _: User = Depends(get_current_user),
) -> SmartImportParseResponseOut:
    filename = (file.filename or "ekstre").strip()
    lower = filename.lower()
    if not (lower.endswith(".csv") or lower.endswith(".pdf")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Yalnızca .pdf veya .csv formatındaki ekstre dosyaları desteklenir.",
        )

    raw_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Dosya boyutu 10 MB sınırını aşamaz.",
        )
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Yüklenen dosya boş.",
        )

    # Strictly processed in memory; uploaded files are never persisted to disk or DB.
    try:
        if lower.endswith(".pdf"):
            scanned, candidates = parse_pdf_bytes(raw_bytes)
            source_type = "pdf"
        else:
            scanned, candidates = parse_csv_bytes(raw_bytes)
            source_type = "csv"
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Dosya çözümlenemedi: {exc}",
        ) from exc

    return SmartImportParseResponseOut(
        source_type=source_type,  # type: ignore[arg-type]
        filename=filename,
        total_lines_scanned=scanned,
        candidates=candidates,
    )


def _candidate_identity_key(cand: ParsedSubscriptionCandidateOut) -> tuple[str, str, str]:
    key_name = (cand.catalog_id or cand.service_name).strip().lower()
    return (key_name, cand.currency, cand.billing_cycle)


def _deduplicate_candidates_and_existing(
    candidates: list[ParsedSubscriptionCandidateOut],
    db: Session,
    user_id: str,
    *,
    primary_user_email: str = "",
) -> list[ParsedSubscriptionCandidateOut]:
    existing_rows = list(
        db.scalars(
            select(Subscription)
            .join(Workspace, Subscription.workspace_id == Workspace.id)
            .where(Workspace.user_id == user_id, Subscription.status != "cancelled")
        ).all()
    )

    best_by_key: dict[tuple[str, str, str, str, str], ParsedSubscriptionCandidateOut] = {}
    ordered_unique: list[ParsedSubscriptionCandidateOut] = []

    for cand in candidates:
        base_key = _candidate_identity_key(cand)
        src_email = (cand.source_email or "").strip().lower()
        status_key = (cand.status or "active").lower()
        dedup_key = (*base_key, status_key, src_email)
        prev = best_by_key.get(dedup_key)
        if prev is not None:
            if cand.confidence_score > prev.confidence_score:
                idx = ordered_unique.index(prev)
                ordered_unique[idx] = cand
                best_by_key[dedup_key] = cand
            continue
        best_by_key[dedup_key] = cand
        ordered_unique.append(cand)

    primary_norm = primary_user_email.strip().lower()
    filtered: list[ParsedSubscriptionCandidateOut] = []
    for cand in ordered_unique:
        cand_key = _candidate_identity_key(cand)
        cand_src = (cand.source_email or "").strip().lower()
        cand_amt = float(cand.amount)
        already_tracked = False
        for row in existing_rows:
            row_key = ((row.catalog_id or row.service_name).strip().lower(), row.currency, row.billing_cycle)
            if row_key != cand_key:
                continue
            row_src = (row.source_email or "").strip().lower()
            if cand_src and row_src:
                if row_src == cand_src:
                    already_tracked = True
                    break
            elif not row_src and cand_src and primary_norm and cand_src == primary_norm:
                if abs(float(row.amount) - cand_amt) < 0.01:
                    already_tracked = True
                    break
            elif not cand_src and not row_src and abs(float(row.amount) - cand_amt) < 0.01:
                already_tracked = True
                break
        if not already_tracked:
            filtered.append(cand)

    return filtered


@router.post("/scan-gmail", response_model=SmartImportParseResponseOut)
def scan_gmail_subscriptions(
    account_id: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SmartImportParseResponseOut:
    accounts = sync_legacy_oauth_to_connected_accounts(db, current_user)
    if account_id is not None:
        target = next((a for a in accounts if a.id == account_id), None)
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Bağlı Gmail hesabı bulunamadı.",
            )
        if not target.access_token or not has_gmail_scope(target.scopes):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    "Gmail okuma izni eksik (missing gmail.readonly scope). "
                    "Lütfen Google ile tekrar bağlanıp izin ekranında Gmail okuma kutucuğunu işaretleyin."
                ),
            )
        target_accounts: list[ConnectedEmailAccount] = [target]
    else:
        if not accounts:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Gmail taraması için önce Google hesabınızla giriş yapmalısınız.",
            )
        target_accounts = [
            a for a in accounts if a.access_token and has_gmail_scope(a.scopes)
        ]
        if not target_accounts:
            logger.warning(
                "User %s attempted Gmail scan without gmail.readonly scope",
                current_user.id,
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    "Gmail okuma izni eksik (missing gmail.readonly scope). "
                    "Lütfen Google ile tekrar bağlanıp izin ekranında Gmail okuma kutucuğunu işaretleyin."
                ),
            )

    total_scanned = 0
    all_candidates: list[ParsedSubscriptionCandidateOut] = []
    succeeded_accounts = 0
    last_exc: Exception | None = None

    # Strictly processed sequentially in memory; raw email bodies and addresses are never persisted or logged.
    for acct in target_accounts:
        try:
            creds = build_gmail_credentials(acct, db)
            scanned, candidates = fetch_and_scan_gmail(creds, max_results=GMAIL_SCAN_MAX_RESULTS)
            for cand in candidates:
                cand.source_email = acct.email
            total_scanned += scanned
            all_candidates.extend(candidates)
            succeeded_accounts += 1
        except Exception as exc:
            last_exc = exc
            if len(target_accounts) == 1:
                break
            logger.warning(
                "Gmail scan skipped an account for user %s (%s)",
                current_user.id,
                type(exc).__name__,
            )

    if succeeded_accounts == 0 and last_exc is not None:
        exc = last_exc
        if isinstance(exc, OAuthRefreshError):
            logger.error("Gmail token refresh error for user %s (%s)", current_user.id, type(exc).__name__)
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Google erişim belirteci yenilenemedi. Lütfen Google ile tekrar bağlanın.",
            ) from exc
        if isinstance(exc, HttpError):
            resp_obj = getattr(exc, "resp", None)
            status_code = getattr(resp_obj, "status", None)
            _raise_for_gmail_http_error(current_user.id, status_code, _extract_google_api_reason(exc), exc)
        if isinstance(exc, httpx.HTTPStatusError):
            _raise_for_gmail_http_error(
                current_user.id,
                exc.response.status_code,
                _extract_google_api_reason(exc),
                exc,
            )
        logger.error("Unexpected Gmail scan error for user %s (%s)", current_user.id, type(exc).__name__)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Gmail taraması tamamlanamadı. Lütfen daha sonra tekrar deneyin.",
        ) from exc

    deduped = _deduplicate_candidates_and_existing(
        all_candidates,
        db,
        current_user.id,
        primary_user_email=(current_user.email or "").strip().lower(),
    )

    return SmartImportParseResponseOut(
        source_type="gmail",
        filename=None,
        total_lines_scanned=total_scanned,
        candidates=deduped,
    )


@router.post("/sync-if-stale", response_model=GmailSyncResponseOut)
def sync_gmail_if_stale(
    force: bool = Query(default=False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GmailSyncResponseOut:
    accounts = sync_legacy_oauth_to_connected_accounts(db, current_user)
    token_row = current_user.google_oauth
    if force and not accounts and (token_row is None or not token_row.access_token):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Gmail kontrolü için önce Google hesabınızla bağlanmalısınız.",
        )
    has_any_gmail = any(a.access_token and has_gmail_scope(a.scopes) for a in accounts) or bool(
        token_row and has_gmail_scope(token_row.scopes)
    )
    if force and not has_any_gmail:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Gmail okuma izni eksik (missing gmail.readonly scope). "
                "Lütfen Google ile tekrar bağlanıp izin ekranında Gmail okuma kutucuğunu işaretleyin."
            ),
        )

    try:
        return sync_user_gmail_for_hikes(current_user.id, db, force=force)
    except OAuthRefreshError as exc:
        logger.warning("Gmail stale sync refresh failed for user %s: %s", current_user.id, exc)
        if not force:
            return GmailSyncResponseOut(synced=False, skipped=True, reason="refresh_error")
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Google erişim belirteci yenilenemedi (token refresh error: {exc}). Lütfen Google ile tekrar bağlanın.",
        ) from exc
    except HttpError as exc:
        resp_obj = getattr(exc, "resp", None)
        status_code = getattr(resp_obj, "status", None)
        reason = _extract_google_api_reason(exc)
        if not force:
            logger.warning("Silent Gmail sync HTTP error for user %s: %s", current_user.id, reason)
            return GmailSyncResponseOut(
                synced=False,
                skipped=True,
                reason="rate_limited" if is_gmail_rate_limit_reason(status_code, reason) else "api_error",
            )
        _raise_for_gmail_http_error(current_user.id, status_code, reason, exc)
    except httpx.HTTPStatusError as exc:
        reason = _extract_google_api_reason(exc)
        if not force:
            logger.warning("Silent Gmail sync HTTP error for user %s: %s", current_user.id, reason)
            return GmailSyncResponseOut(
                synced=False,
                skipped=True,
                reason=(
                    "rate_limited"
                    if is_gmail_rate_limit_reason(exc.response.status_code, reason)
                    else "api_error"
                ),
            )
        _raise_for_gmail_http_error(current_user.id, exc.response.status_code, reason, exc)
    except Exception as exc:
        logger.error("Gmail stale sync error for user %s (%s)", current_user.id, type(exc).__name__)
        if not force:
            return GmailSyncResponseOut(synced=False, skipped=True, reason="sync_error")
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Gmail kontrolü tamamlanamadı. Lütfen daha sonra tekrar deneyin.",
        ) from exc

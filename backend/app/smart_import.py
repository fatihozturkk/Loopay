import csv
import io
import re
from datetime import date

from pypdf import PdfReader

from .catalog import CATALOG_ALIASES, CATALOG_BY_ID
from .gmail_pipeline import (
    AMOUNT_PATTERNS,
    DMY_DATE_RE,
    GMAIL_MAX_CONCURRENCY,
    GMAIL_RECENT_SYNC_QUERY,
    GMAIL_SCAN_MAX_RESULTS,
    GMAIL_SUBSCRIPTION_QUERY,
    ISO_DATE_RE,
    MONTHS_MAP,
    PAN_REDACT_RE,
    RECURRING_KEYWORDS,
    _STRICT_GAIN_CASE_RE,
    _STRICT_GAIN_DOMAIN_RE,
    _add_months,
    _decode_text_bytes,
    _extract_all_amounts,
    _extract_amount,
    _extract_date,
    _infer_cycle,
    _redact_excerpt,
    _suggest_next_renewal,
    build,
    extract_gmail_message_fields,
    fetch_and_scan_gmail,
    is_gmail_rate_limit_reason,
    parse_gmail_messages,
    stage1_filter_noise,
    stage2_classify_intent,
    stage3_extract_event,
    stage4_aggregate_candidates,
)
from .schemas import CatalogServiceOut, ParsedSubscriptionCandidateOut


def _match_catalog_service(text: str) -> CatalogServiceOut | None:
    lower = text.lower()
    # Sort aliases longest-first so "google one" matches before "google"
    ordered: list[tuple[str, str]] = []
    for cid, aliases in CATALOG_ALIASES.items():
        for alias in aliases:
            ordered.append((alias, cid))
    ordered.sort(key=lambda pair: len(pair[0]), reverse=True)

    for alias, cid in ordered:
        if alias == "gain":
            if _STRICT_GAIN_DOMAIN_RE.search(text) or _STRICT_GAIN_CASE_RE.search(text):
                return CATALOG_BY_ID.get(cid)
            continue
        pattern = rf"(?<![A-Za-z0-9]){re.escape(alias)}(?![A-Za-z0-9])"
        if re.search(pattern, lower):
            return CATALOG_BY_ID.get(cid)
    return None


def _infer_generic_merchant(line: str) -> str | None:
    lower = line.lower()
    if not any(kw in lower for kw in RECURRING_KEYWORDS):
        return None
    cleaned = PAN_REDACT_RE.sub("", line)
    cleaned = ISO_DATE_RE.sub("", cleaned)
    cleaned = DMY_DATE_RE.sub("", cleaned)
    for pattern, _ in AMOUNT_PATTERNS:
        cleaned = pattern.sub("", cleaned)
    tokens = [
        tok.strip(" ,.;:-_*|/()[]")
        for tok in cleaned.split()
        if len(tok.strip(" ,.;:-_*|/()[]")) >= 2
    ]
    noise = {
        "kartınızdan",
        "kartinizdan",
        "kart",
        "ile",
        "harcama",
        "odeme",
        "ödeme",
        "otomatik",
        "tutar",
        "tutari",
        "tutarı",
        "pos",
        "isl",
        "işlem",
        "islem",
        "tarih",
        "sayin",
        "sayın",
        "nolu",
        "no",
        "sonu",
        "biten",
    }
    useful = [t for t in tokens if t.lower() not in noise and not t.isdigit()]
    if not useful:
        return None
    return " ".join(useful[:3]).title()


def parse_lines_to_candidates(
    lines: list[str], ref_today: date | None = None
) -> tuple[int, list[ParsedSubscriptionCandidateOut]]:
    today = ref_today or date.today()
    non_empty = [line.strip() for line in lines if line and line.strip()]
    candidates: list[ParsedSubscriptionCandidateOut] = []
    seen_keys: set[tuple[str, float, str]] = set()

    for line in non_empty:
        matched_service = _match_catalog_service(line)
        amount_info = _extract_amount(line)

        if matched_service is None and amount_info is None:
            continue

        if matched_service is not None:
            service_name = matched_service.name
            category = matched_service.category
            cancel_url = matched_service.cancel_url
            icon_key = matched_service.icon_key
            brand_color = matched_service.brand_color
            logo_slug = matched_service.logo_slug
            domain = matched_service.domain
            catalog_id = matched_service.id
            if amount_info is not None:
                amount, currency = amount_info
                confidence = "high"
                score = 90
            else:
                amount = matched_service.default_amount
                currency = matched_service.default_currency
                confidence = "medium"
                score = 70
        else:
            if amount_info is None:
                continue
            generic_name = _infer_generic_merchant(line)
            if not generic_name:
                continue
            service_name = generic_name
            category = "Diğer"
            cancel_url = None
            icon_key = None
            brand_color = "#0F294A"
            logo_slug = None
            domain = None
            catalog_id = None
            amount, currency = amount_info
            confidence = "low"
            score = 45

        detected_date = _extract_date(line, today)
        cycle = _infer_cycle(line, matched_service)
        next_date = _suggest_next_renewal(detected_date, cycle, today)

        dedup_key = (service_name.lower(), round(amount, 2), currency)
        if dedup_key in seen_keys:
            continue
        seen_keys.add(dedup_key)

        candidates.append(
            ParsedSubscriptionCandidateOut(
                service_name=service_name,
                amount=amount,
                currency=currency,
                detected_date=detected_date,
                suggested_next_renewal_date=next_date,
                billing_cycle=cycle,
                confidence=confidence,  # type: ignore[arg-type]
                confidence_score=score,
                catalog_id=catalog_id,
                category=category,
                cancel_url=cancel_url,
                icon_key=icon_key,
                brand_color=brand_color,
                logo_slug=logo_slug,
                domain=domain,
                source_excerpt=_redact_excerpt(line),
            )
        )

    return len(non_empty), candidates


def parse_raw_text(text: str) -> tuple[int, list[ParsedSubscriptionCandidateOut]]:
    lines = text.splitlines()
    if len(lines) <= 2 and len(text) > 120:
        chunks = re.split(r"(?:\r?\n|;\s+|(?<=\.)\s+(?=[A-ZÇĞİÖŞÜ0-9]))", text)
        lines = [c for c in chunks if c.strip()]
    return parse_lines_to_candidates(lines)


def parse_csv_bytes(raw_bytes: bytes) -> tuple[int, list[ParsedSubscriptionCandidateOut]]:
    text = _decode_text_bytes(raw_bytes)
    sample = text[:2048]
    delimiter = ";" if sample.count(";") > sample.count(",") else ","
    reader = csv.reader(io.StringIO(text), delimiter=delimiter)
    lines = [" ".join(cell.strip() for cell in row if cell and cell.strip()) for row in reader]
    return parse_lines_to_candidates(lines)


def parse_pdf_bytes(raw_bytes: bytes) -> tuple[int, list[ParsedSubscriptionCandidateOut]]:
    reader = PdfReader(io.BytesIO(raw_bytes))
    all_lines: list[str] = []
    for page in reader.pages:
        extracted = page.extract_text() or ""
        all_lines.extend(extracted.splitlines())
    return parse_lines_to_candidates(all_lines)


__all__ = [
    "GMAIL_MAX_CONCURRENCY",
    "GMAIL_RECENT_SYNC_QUERY",
    "GMAIL_SCAN_MAX_RESULTS",
    "GMAIL_SUBSCRIPTION_QUERY",
    "MONTHS_MAP",
    "_add_months",
    "_extract_all_amounts",
    "_extract_amount",
    "_suggest_next_renewal",
    "build",
    "extract_gmail_message_fields",
    "fetch_and_scan_gmail",
    "is_gmail_rate_limit_reason",
    "parse_csv_bytes",
    "parse_gmail_messages",
    "parse_lines_to_candidates",
    "parse_pdf_bytes",
    "parse_raw_text",
    "stage1_filter_noise",
    "stage2_classify_intent",
    "stage3_extract_event",
    "stage4_aggregate_candidates",
]

import logging
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Literal

import httpx

logger = logging.getLogger(__name__)

FX_CACHE_TTL_SECONDS = 6 * 3600  # 6 hours
FX_FALLBACK_RETRY_SECONDS = 5 * 60  # Retry after 5m when running on fallback
FX_HTTP_TIMEOUT_SECONDS = 5.0

PRIMARY_FX_URL = "https://open.er-api.com/v6/latest/USD"
SECONDARY_FX_URL = "https://api.frankfurter.app/latest?from=USD&to=TRY,EUR,GBP"

DEFAULT_FALLBACK_RATES: dict[str, float] = {
    "TRY": 1.0,
    "USD": 43.50,
    "EUR": 47.20,
    "GBP": 55.40,
}


@dataclass(frozen=True)
class FxRatesSnapshot:
    rates: dict[str, float]
    updated_at: datetime
    source: Literal["live", "fallback"]
    fetched_monotonic: float


_cache_lock = threading.Lock()
_cached_snapshot: FxRatesSnapshot | None = None
_last_live_rates: dict[str, float] | None = None


def _compute_try_rates(raw_rates: dict) -> dict[str, float] | None:
    try:
        usd_to_try = float(raw_rates["TRY"])
        usd_to_eur = float(raw_rates["EUR"])
        usd_to_gbp = float(raw_rates["GBP"])
        if usd_to_try <= 0 or usd_to_eur <= 0 or usd_to_gbp <= 0:
            return None
        return {
            "TRY": 1.0,
            "USD": round(usd_to_try, 4),
            "EUR": round(usd_to_try / usd_to_eur, 4),
            "GBP": round(usd_to_try / usd_to_gbp, 4),
        }
    except (KeyError, TypeError, ValueError, ZeroDivisionError):
        return None


def _fetch_live_rates() -> dict[str, float] | None:
    for url in (PRIMARY_FX_URL, SECONDARY_FX_URL):
        try:
            resp = httpx.get(
                url,
                timeout=FX_HTTP_TIMEOUT_SECONDS,
                headers={"User-Agent": "Loopay/1.0"},
            )
            resp.raise_for_status()
            payload = resp.json()
            rates_map = payload.get("rates") if isinstance(payload, dict) else None
            if isinstance(rates_map, dict):
                parsed = _compute_try_rates(rates_map)
                if parsed is not None:
                    return parsed
        except Exception as exc:
            logger.warning("FX rate fetch failed from %s: %s", url, exc)
    return None


def get_fx_snapshot(force_refresh: bool = False) -> FxRatesSnapshot:
    global _cached_snapshot, _last_live_rates
    now_mono = time.monotonic()

    with _cache_lock:
        if not force_refresh and _cached_snapshot is not None:
            ttl = (
                FX_CACHE_TTL_SECONDS
                if _cached_snapshot.source == "live"
                else FX_FALLBACK_RETRY_SECONDS
            )
            if (now_mono - _cached_snapshot.fetched_monotonic) < ttl:
                return _cached_snapshot

    live = _fetch_live_rates()
    now_utc = datetime.now(timezone.utc)
    now_mono = time.monotonic()

    with _cache_lock:
        if live is not None:
            _last_live_rates = dict(live)
            _cached_snapshot = FxRatesSnapshot(
                rates=dict(live),
                updated_at=now_utc,
                source="live",
                fetched_monotonic=now_mono,
            )
            return _cached_snapshot

        fallback_rates = (
            dict(_last_live_rates)
            if _last_live_rates is not None
            else dict(DEFAULT_FALLBACK_RATES)
        )
        _cached_snapshot = FxRatesSnapshot(
            rates=fallback_rates,
            updated_at=now_utc,
            source="fallback",
            fetched_monotonic=now_mono,
        )
        return _cached_snapshot


def reset_fx_cache() -> None:
    global _cached_snapshot, _last_live_rates
    with _cache_lock:
        _cached_snapshot = None
        _last_live_rates = None

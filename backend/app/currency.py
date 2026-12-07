from .fx_service import FxRatesSnapshot, get_fx_snapshot


def get_exchange_rates() -> dict[str, float]:
    return dict(get_fx_snapshot().rates)


def get_live_fx_snapshot() -> FxRatesSnapshot:
    return get_fx_snapshot()


def convert_to_try(amount: float, currency: str) -> float:
    rates = get_exchange_rates()
    rate = rates.get(currency.upper(), 1.0)
    return round(float(amount) * rate, 2)


def monthly_equivalent_try(amount: float, currency: str, billing_cycle: str) -> float:
    amount_in_try = convert_to_try(amount, currency)
    if billing_cycle == "yearly":
        return round(amount_in_try / 12.0, 2)
    if billing_cycle == "trial":
        return 0.0
    return amount_in_try

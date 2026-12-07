from fastapi import APIRouter

from ..fx_service import get_fx_snapshot
from ..schemas import FxRatesOut

router = APIRouter(prefix="/api/fx", tags=["fx"])


@router.get("/rates", response_model=FxRatesOut)
def get_fx_rates() -> FxRatesOut:
    snapshot = get_fx_snapshot()
    return FxRatesOut(
        TRY=1.0,
        USD=round(snapshot.rates["USD"], 4),
        EUR=round(snapshot.rates["EUR"], 4),
        GBP=round(snapshot.rates["GBP"], 4),
        updated_at=snapshot.updated_at,
        source=snapshot.source,
    )

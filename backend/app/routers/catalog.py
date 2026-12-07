from fastapi import APIRouter, Query

from ..catalog import CATALOG_SERVICES
from ..schemas import CatalogServiceOut, WorkspaceType

router = APIRouter(prefix="/api/catalog", tags=["catalog"])


@router.get("", response_model=list[CatalogServiceOut])
def list_catalog(
    q: str | None = Query(default=None),
    workspace_type: WorkspaceType | None = Query(default=None),
) -> list[CatalogServiceOut]:
    items = CATALOG_SERVICES

    if workspace_type:
        items = sorted(
            items,
            key=lambda s: (0 if s.recommended_for in (workspace_type, "both") else 1, s.name),
        )

    if q:
        needle = q.strip().lower()
        items = [
            s
            for s in items
            if needle in s.name.lower()
            or needle in s.category.lower()
            or needle in s.id.lower()
            or any(needle in p.label.lower() for p in s.plans)
        ]

    return items

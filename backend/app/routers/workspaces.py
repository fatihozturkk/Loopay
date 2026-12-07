from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User, Workspace
from ..schemas import WorkspaceOut, WorkspaceUpdate
from ..security import get_current_user

router = APIRouter(prefix="/api/workspaces", tags=["workspaces"])


def get_owned_workspace(db: Session, workspace_id: str, user: User) -> Workspace:
    ws = db.get(Workspace, workspace_id)
    if ws is None or ws.user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Çalışma alanı bulunamadı.",
        )
    return ws


@router.get("", response_model=list[WorkspaceOut])
def list_workspaces(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WorkspaceOut]:
    rows = db.scalars(
        select(Workspace)
        .where(Workspace.user_id == current_user.id)
        .order_by(Workspace.type.desc(), Workspace.created_at.asc())
    ).all()
    return [WorkspaceOut.model_validate(row) for row in rows]


@router.patch("/{workspace_id}", response_model=WorkspaceOut)
def update_workspace(
    workspace_id: str,
    payload: WorkspaceUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WorkspaceOut:
    ws = get_owned_workspace(db, workspace_id, current_user)
    updates = payload.model_dump(exclude_unset=True)

    # Keep ads_enabled & ad_tier_mode consistent when either changes
    if "ad_tier_mode" in updates and "ads_enabled" not in updates:
        updates["ads_enabled"] = updates["ad_tier_mode"] != "none"
    elif "ads_enabled" in updates and "ad_tier_mode" not in updates:
        if not updates["ads_enabled"]:
            updates["ad_tier_mode"] = "none"
        elif ws.ad_tier_mode == "none":
            updates["ad_tier_mode"] = "minimal" if ws.type == "business" else "standard"

    for key, value in updates.items():
        setattr(ws, key, value)

    db.add(ws)
    db.commit()
    db.refresh(ws)
    return WorkspaceOut.model_validate(ws)

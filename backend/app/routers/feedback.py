from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import Feedback, User
from ..schemas import FeedbackCreate, FeedbackOut
from ..security import get_current_user

router = APIRouter(prefix="/api/feedback", tags=["feedback"])


@router.get("", response_model=list[FeedbackOut])
def list_feedback(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[FeedbackOut]:
    rows = db.scalars(
        select(Feedback)
        .where(Feedback.user_id == current_user.id)
        .order_by(Feedback.created_at.desc())
    ).all()
    return [FeedbackOut.model_validate(r) for r in rows]


@router.post("", response_model=FeedbackOut, status_code=status.HTTP_201_CREATED)
def submit_feedback(
    payload: FeedbackCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FeedbackOut:
    item = Feedback(
        user_id=current_user.id,
        workspace_type=payload.workspace_type,
        category=payload.category,
        rating=payload.rating,
        message=payload.message.strip(),
        platform=payload.platform,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return FeedbackOut.model_validate(item)

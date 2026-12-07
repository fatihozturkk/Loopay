from fastapi import APIRouter, Body, Depends, HTTPException, Query, status
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import DevicePushToken, Notification, User
from ..notifications_engine import (
    evaluate_user_notifications,
    get_or_create_preferences,
    serialize_notification,
)
from ..schemas import (
    DevicePushTokenDeleteRequest,
    DevicePushTokenOut,
    DevicePushTokenRegisterRequest,
    MarkAllReadResponseOut,
    NotificationOut,
    NotificationPreferencesOut,
    NotificationPreferencesUpdate,
    NotificationsListOut,
)
from ..security import get_current_user

router = APIRouter(prefix="/api/notifications", tags=["notifications"])


@router.get("", response_model=NotificationsListOut)
def list_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationsListOut:
    evaluate_user_notifications(current_user.id, db)

    items = db.scalars(
        select(Notification)
        .where(Notification.user_id == current_user.id)
        .order_by(Notification.created_at.desc())
        .limit(20)
    ).all()

    unread_count = (
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == current_user.id,
                Notification.is_read.is_(False),
            )
        )
        or 0
    )

    return NotificationsListOut(
        unread_count=int(unread_count),
        items=[serialize_notification(item) for item in items],
    )


@router.patch("/{notification_id}/read", response_model=NotificationOut)
@router.post("/{notification_id}/read", response_model=NotificationOut)
def mark_notification_read(
    notification_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationOut:
    notif = db.get(Notification, notification_id)
    if notif is None or notif.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Bildirim bulunamadı.",
        )

    if not notif.is_read:
        notif.is_read = True
        db.add(notif)
        db.commit()
        db.refresh(notif)

    return serialize_notification(notif)


@router.patch("/read-all", response_model=MarkAllReadResponseOut)
@router.post("/read-all", response_model=MarkAllReadResponseOut)
def mark_all_notifications_read(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MarkAllReadResponseOut:
    result = db.execute(
        update(Notification)
        .where(
            Notification.user_id == current_user.id,
            Notification.is_read.is_(False),
        )
        .values(is_read=True)
    )
    db.commit()
    return MarkAllReadResponseOut(updated_count=int(result.rowcount or 0))


@router.get("/preferences", response_model=NotificationPreferencesOut)
def get_notification_preferences(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationPreferencesOut:
    prefs = get_or_create_preferences(db, current_user.id)
    return NotificationPreferencesOut.model_validate(prefs)


@router.patch("/preferences", response_model=NotificationPreferencesOut)
def update_notification_preferences(
    payload: NotificationPreferencesUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> NotificationPreferencesOut:
    prefs = get_or_create_preferences(db, current_user.id)
    updates = payload.model_dump(exclude_unset=True)
    for key, value in updates.items():
        setattr(prefs, key, value)
    db.add(prefs)
    db.commit()
    db.refresh(prefs)
    return NotificationPreferencesOut.model_validate(prefs)


@router.post("/register-device", response_model=DevicePushTokenOut, status_code=status.HTTP_201_CREATED)
def register_device_push_token(
    payload: DevicePushTokenRegisterRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DevicePushTokenOut:
    cleaned_token = payload.token.strip()
    existing = db.scalar(
        select(DevicePushToken).where(DevicePushToken.token == cleaned_token)
    )
    if existing is not None:
        existing.user_id = current_user.id
        existing.platform = payload.platform
        existing.is_active = True
        db.add(existing)
        db.commit()
        db.refresh(existing)
        return DevicePushTokenOut.model_validate(existing)

    row = DevicePushToken(
        user_id=current_user.id,
        token=cleaned_token,
        platform=payload.platform,
        is_active=True,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return DevicePushTokenOut.model_validate(row)


@router.delete("/register-device")
def unregister_device_push_token(
    token: str | None = Query(default=None),
    payload: DevicePushTokenDeleteRequest | None = Body(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, bool]:
    target_token = (token or (payload.token if payload else None) or "").strip()
    if not target_token:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cihaz token değeri gereklidir.",
        )

    existing = db.scalar(
        select(DevicePushToken).where(
            DevicePushToken.user_id == current_user.id,
            DevicePushToken.token == target_token,
        )
    )
    if existing is None:
        return {"removed": False}

    db.delete(existing)
    db.commit()
    return {"removed": True}

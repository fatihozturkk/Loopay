import asyncio
import logging
from contextlib import asynccontextmanager

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

if not logging.getLogger().handlers:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s:%(name)s:%(message)s")
logging.getLogger("app").setLevel(logging.INFO)

from .config import get_settings
from .database import Base, SessionLocal, engine
from .gmail_sync import run_daily_gmail_hike_sync
from .models import ConnectedEmailAccount, GoogleOAuthToken, User
from .routers import (
    analytics,
    auth,
    catalog,
    feedback,
    fx,
    notifications,
    smart_import,
    subscriptions,
    workspaces,
)
from .seed import seed_demo_data

settings = get_settings()


def _ensure_schema_columns() -> None:
    inspector = inspect(engine)
    table_names = set(inspector.get_table_names())
    stmts: list[str] = []

    if "subscriptions" in table_names:
        sub_cols = {col["name"] for col in inspector.get_columns("subscriptions")}
        if "previous_amount" not in sub_cols:
            stmts.append("ALTER TABLE subscriptions ADD COLUMN previous_amount FLOAT")
        if "price_changed_at" not in sub_cols:
            stmts.append("ALTER TABLE subscriptions ADD COLUMN price_changed_at DATE")
        if "price_history" not in sub_cols:
            stmts.append("ALTER TABLE subscriptions ADD COLUMN price_history TEXT")
        if "shared_count" not in sub_cols:
            stmts.append(
                "ALTER TABLE subscriptions ADD COLUMN shared_count INTEGER NOT NULL DEFAULT 1"
            )
        if "trial_end_date" not in sub_cols:
            stmts.append("ALTER TABLE subscriptions ADD COLUMN trial_end_date DATE")
        if "source_email" not in sub_cols:
            stmts.append("ALTER TABLE subscriptions ADD COLUMN source_email VARCHAR(255)")

    if "google_oauth_tokens" in table_names:
        oauth_cols = {col["name"] for col in inspector.get_columns("google_oauth_tokens")}
        if "last_gmail_sync_at" not in oauth_cols:
            ts_type = (
                "TIMESTAMP WITH TIME ZONE"
                if engine.dialect.name == "postgresql"
                else "TIMESTAMP"
            )
            stmts.append(
                f"ALTER TABLE google_oauth_tokens ADD COLUMN last_gmail_sync_at {ts_type}"
            )

    if "notifications" in table_names:
        notif_cols = {col["name"] for col in inspector.get_columns("notifications")}
        if "workspace" not in notif_cols:
            stmts.append("ALTER TABLE notifications ADD COLUMN workspace VARCHAR(20)")
        if "body" not in notif_cols:
            stmts.append("ALTER TABLE notifications ADD COLUMN body TEXT")
        if "target_route" not in notif_cols:
            stmts.append("ALTER TABLE notifications ADD COLUMN target_route VARCHAR(120)")
        if "dedup_key" not in notif_cols:
            stmts.append("ALTER TABLE notifications ADD COLUMN dedup_key VARCHAR(160)")
            stmts.append(
                "CREATE INDEX IF NOT EXISTS ix_notifications_dedup_key ON notifications (dedup_key)"
            )

    if stmts:
        with engine.begin() as conn:
            for sql in stmts:
                conn.execute(text(sql))


def _backfill_connected_email_accounts(db: Session) -> int:
    rows = db.execute(
        select(GoogleOAuthToken, User)
        .join(User, GoogleOAuthToken.user_id == User.id)
    ).all()
    migrated = 0
    for token_row, user_row in rows:
        if not token_row.access_token:
            continue
        norm_email = (user_row.email or "").strip().lower()
        if not norm_email:
            continue
        existing = db.scalar(
            select(ConnectedEmailAccount).where(
                ConnectedEmailAccount.user_id == user_row.id,
                ConnectedEmailAccount.email == norm_email,
            )
        )
        if existing is not None:
            continue
        db.add(
            ConnectedEmailAccount(
                user_id=user_row.id,
                provider="gmail",
                email=norm_email,
                access_token=token_row.access_token,
                refresh_token=token_row.refresh_token,
                token_expiry=token_row.token_expiry,
                scopes=token_row.scopes or "",
            )
        )
        try:
            db.commit()
            migrated += 1
        except IntegrityError:
            db.rollback()
    return migrated


async def _scheduled_gmail_hike_job() -> None:
    await asyncio.to_thread(run_daily_gmail_hike_sync)


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    _ensure_schema_columns()
    db = SessionLocal()
    try:
        _backfill_connected_email_accounts(db)
        seed_demo_data(db)
    finally:
        db.close()

    scheduler = AsyncIOScheduler(timezone="UTC")
    scheduler.add_job(
        _scheduled_gmail_hike_job,
        trigger="interval",
        hours=24,
        id="daily_gmail_hike_sync",
        replace_existing=True,
    )
    scheduler.start()
    try:
        yield
    finally:
        scheduler.shutdown(wait=False)


app = FastAPI(
    title="Loopay API",
    description="Şahsi ve Kurumsal Abonelik & Tekrarlayan Ödeme Yönetimi API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(workspaces.router)
app.include_router(catalog.router)
app.include_router(subscriptions.router)
app.include_router(smart_import.router)
app.include_router(analytics.router)
app.include_router(fx.router)
app.include_router(feedback.router)
app.include_router(notifications.router)


@app.get("/health")
def root_health_check():
    return {"status": "ok"}


@app.get("/api/health")
def health_check():
    return {"status": "ok", "service": "loopay-api", "version": "1.0.0"}

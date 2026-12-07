import os
from functools import lru_cache
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173,http://127.0.0.1:5173,"
    "http://localhost:5174,http://127.0.0.1:5174,"
    "http://localhost:8081,http://127.0.0.1:8081,"
    "http://localhost:19006"
)


def normalize_database_url(raw_url: str | None) -> str:
    """Normalize local SQLite paths and Neon/Supabase/Render postgres:// URLs."""
    url = (raw_url or "").strip()
    if not url:
        url = "sqlite:///./loopay.db"
    if url.startswith("sqlite:///./"):
        rel_path = url[len("sqlite:///./"):]
        return f"sqlite:///{(BASE_DIR / rel_path).as_posix()}"
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://"):]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://"):]
    return url


def parse_cors_origins(raw_origins: str | None) -> list[str]:
    """Parse comma-separated CORS origins, trimming whitespace and trailing slashes."""
    raw = (raw_origins or "").strip()
    if not raw:
        raw = DEFAULT_CORS_ORIGINS
    if raw == "*":
        return ["*"]
    seen: list[str] = []
    for item in raw.split(","):
        origin = item.strip().rstrip("/")
        if origin and origin not in seen:
            seen.append(origin)
    return seen or ["http://localhost:5173"]


class Settings:
    def __init__(self) -> None:
        self.port: int = int(os.getenv("PORT", "8001"))
        self.database_url: str = normalize_database_url(os.getenv("DATABASE_URL"))
        self.jwt_secret: str = os.getenv("JWT_SECRET", "loopay-dev-secret-change-in-production")
        self.jwt_algorithm: str = "HS256"
        self.jwt_expire_minutes: int = int(os.getenv("JWT_EXPIRE_MINUTES", "10080"))
        self.rate_usd_try: float = float(os.getenv("RATE_USD_TRY", "35.50"))
        self.rate_eur_try: float = float(os.getenv("RATE_EUR_TRY", "38.20"))
        self.cors_origins: list[str] = parse_cors_origins(os.getenv("CORS_ORIGINS"))
        self.google_client_id: str = os.getenv("GOOGLE_CLIENT_ID", "").strip()
        self.google_client_secret: str = os.getenv("GOOGLE_CLIENT_SECRET", "").strip()
        self.google_redirect_uri: str = os.getenv(
            "GOOGLE_REDIRECT_URI", "http://127.0.0.1:8001/api/auth/google/callback"
        ).strip()
        self.frontend_url: str = os.getenv("FRONTEND_URL", "http://localhost:5174").strip().rstrip("/")

    @property
    def google_oauth_configured(self) -> bool:
        return bool(
            self.google_client_id
            and self.google_client_secret
            and "your-google-client-id" not in self.google_client_id
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()

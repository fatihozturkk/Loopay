from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .models import Subscription, User, Workspace
from .security import hash_password

DEMO_EMAIL = "demo@loopay.app"
DEMO_PASSWORD = "loopay123"


def create_default_workspaces(db: Session, user: User) -> tuple[Workspace, Workspace]:
    personal = Workspace(
        user_id=user.id,
        name="Şahsi Hesabım",
        type="personal",
        ad_tier_mode="standard",
        ads_enabled=True,
        default_currency="TRY",
        renewal_reminders_enabled=True,
        trial_reminders_enabled=True,
        email_notifications_enabled=False,
    )
    business = Workspace(
        user_id=user.id,
        name="Kurumsal Ekip",
        type="business",
        ad_tier_mode="none",
        ads_enabled=False,
        default_currency="TRY",
        renewal_reminders_enabled=True,
        trial_reminders_enabled=True,
        email_notifications_enabled=True,
    )
    db.add_all([personal, business])
    db.flush()
    return personal, business


def deduplicate_demo_subscriptions(db: Session, demo_user: User) -> int:
    workspaces = db.scalars(select(Workspace).where(Workspace.user_id == demo_user.id)).all()
    removed = 0
    for ws in workspaces:
        subs = db.scalars(
            select(Subscription)
            .where(Subscription.workspace_id == ws.id)
            .order_by(Subscription.created_at.asc(), Subscription.id.asc())
        ).all()
        seen: set[tuple[str, float, str, str, str]] = set()
        for sub in subs:
            key = (
                sub.service_name.strip().lower(),
                round(float(sub.amount), 2),
                sub.currency,
                sub.billing_cycle,
                sub.status,
            )
            if key in seen:
                db.delete(sub)
                removed += 1
            else:
                seen.add(key)
    if removed > 0:
        db.commit()
    return removed


def seed_demo_data(db: Session) -> User:
    existing = db.scalar(select(User).where(User.email == DEMO_EMAIL))
    if existing is not None:
        deduplicate_demo_subscriptions(db, existing)
        return existing

    demo_user = User(
        email=DEMO_EMAIL,
        full_name="Ahmet Yılmaz",
        password_hash=hash_password(DEMO_PASSWORD),
    )
    db.add(demo_user)
    db.flush()

    personal, business = create_default_workspaces(db, demo_user)
    today = date.today()

    personal_subs = [
        Subscription(
            workspace_id=personal.id,
            service_name="Netflix",
            catalog_id="netflix",
            category="Yayın & Medya",
            amount=229.99,
            currency="TRY",
            billing_cycle="monthly",
            status="active",
            next_renewal_date=today + timedelta(days=3),
            payment_label="Sanal Kart",
            cancel_url="https://www.netflix.com/account",
            icon_key="netflix",
            brand_color="#E50914",
            notes="Aile Ultra HD planı",
        ),
        Subscription(
            workspace_id=personal.id,
            service_name="Spotify",
            catalog_id="spotify",
            category="Müzik",
            amount=59.99,
            currency="TRY",
            billing_cycle="monthly",
            status="active",
            next_renewal_date=today + timedelta(days=6),
            payment_label="App Store",
            cancel_url="https://www.spotify.com/account/overview/",
            icon_key="spotify",
            brand_color="#1DB954",
            notes="Bireysel Premium",
        ),
        Subscription(
            workspace_id=personal.id,
            service_name="ChatGPT Plus",
            catalog_id="chatgpt_plus",
            category="Yazılım & AI",
            amount=20.00,
            currency="USD",
            billing_cycle="monthly",
            status="active",
            next_renewal_date=today + timedelta(days=5),
            payment_label="Ana Kart",
            cancel_url="https://chatgpt.com/#settings/Subscription",
            icon_key="openai",
            brand_color="#10A37F",
            notes="Kişisel üretkenlik",
        ),
        Subscription(
            workspace_id=personal.id,
            service_name="YouTube Premium",
            catalog_id="youtube_premium",
            category="Yayın & Medya",
            amount=79.99,
            currency="TRY",
            billing_cycle="monthly",
            status="active",
            next_renewal_date=today + timedelta(days=11),
            payment_label="Google Play",
            cancel_url="https://www.youtube.com/paid_memberships",
            icon_key="youtube",
            brand_color="#FF0000",
        ),
        Subscription(
            workspace_id=personal.id,
            service_name="iCloud+",
            catalog_id="icloud_plus",
            category="Depolama",
            amount=129.99,
            currency="TRY",
            billing_cycle="monthly",
            status="active",
            next_renewal_date=today + timedelta(days=15),
            payment_label="App Store",
            cancel_url="https://account.apple.com/account/manage",
            icon_key="icloud",
            brand_color="#0EA5E9",
            notes="200 GB yedekleme",
        ),
        Subscription(
            workspace_id=personal.id,
            service_name="Microsoft 365",
            catalog_id="microsoft_365",
            category="Verimlilik",
            amount=2499.00,
            currency="TRY",
            billing_cycle="yearly",
            status="active",
            next_renewal_date=today + timedelta(days=24),
            payment_label="Ana Kart",
            cancel_url="https://account.microsoft.com/services/",
            icon_key="microsoft",
            brand_color="#0078D4",
            notes="Yıllık bireysel lisans",
        ),
        Subscription(
            workspace_id=personal.id,
            service_name="Canva Pro",
            catalog_id="canva_pro",
            category="Tasarım",
            amount=199.99,
            currency="TRY",
            billing_cycle="trial",
            status="trial",
            trial_start_date=today - timedelta(days=25),
            next_renewal_date=today + timedelta(days=4),
            payment_label="Sanal Kart",
            cancel_url="https://www.canva.com/settings/billing-and-plans",
            icon_key="canva",
            brand_color="#00C4CC",
            notes="30 günlük ücretsiz deneme — bitmeden kontrol et",
        ),
        Subscription(
            workspace_id=personal.id,
            service_name="Claude Pro",
            catalog_id="claude_pro",
            category="Yazılım & AI",
            amount=20.00,
            currency="USD",
            billing_cycle="trial",
            status="trial",
            trial_start_date=today - timedelta(days=5),
            next_renewal_date=today + timedelta(days=9),
            payment_label="Sanal Kart",
            cancel_url="https://claude.ai/settings/billing",
            icon_key="anthropic",
            brand_color="#D97757",
            notes="Deneme süresi sonunda $20/ay",
        ),
        Subscription(
            workspace_id=personal.id,
            service_name="BluTV",
            catalog_id="blutv",
            category="Yayın & Medya",
            amount=199.90,
            currency="TRY",
            billing_cycle="monthly",
            status="paused",
            next_renewal_date=today + timedelta(days=28),
            payment_label="Sanal Kart",
            cancel_url="https://www.blutv.com/hesabim",
            icon_key="blutv",
            brand_color="#0F294A",
            notes="Sezon arası duraklatıldı",
        ),
        Subscription(
            workspace_id=personal.id,
            service_name="Disney+",
            catalog_id="disney_plus",
            category="Yayın & Medya",
            amount=164.90,
            currency="TRY",
            billing_cycle="monthly",
            status="cancelled",
            next_renewal_date=today + timedelta(days=2),
            payment_label="Sanal Kart",
            cancel_url="https://www.disneyplus.com/account",
            icon_key="disney",
            brand_color="#113CCF",
        ),
    ]

    business_subs = [
        Subscription(
            workspace_id=business.id,
            service_name="AWS",
            catalog_id="aws",
            category="Bulut & Altyapı",
            amount=145.00,
            currency="USD",
            billing_cycle="monthly",
            status="active",
            next_renewal_date=today + timedelta(days=4),
            payment_label="Şirket Kartı",
            cancel_url="https://console.aws.amazon.com/billing/home",
            icon_key="aws",
            brand_color="#FF9900",
            notes="Production & RDS sunucuları",
        ),
        Subscription(
            workspace_id=business.id,
            service_name="Google Workspace",
            catalog_id="google_workspace",
            category="Verimlilik",
            amount=41.40,
            currency="EUR",
            billing_cycle="monthly",
            status="active",
            next_renewal_date=today + timedelta(days=6),
            payment_label="Şirket Faturalama",
            cancel_url="https://admin.google.com/ac/billing/subscriptions",
            icon_key="google",
            brand_color="#4285F4",
            notes="3 kurumsal e-posta koltuğu",
        ),
        Subscription(
            workspace_id=business.id,
            service_name="Figma Professional",
            catalog_id="figma",
            category="Tasarım",
            amount=30.00,
            currency="USD",
            billing_cycle="monthly",
            status="active",
            next_renewal_date=today + timedelta(days=10),
            payment_label="Kurumsal Sanal Kart",
            cancel_url="https://www.figma.com/settings",
            icon_key="figma",
            brand_color="#A259FF",
            notes="2 tasarım editörü",
        ),
        Subscription(
            workspace_id=business.id,
            service_name="GitHub Copilot",
            catalog_id="github_copilot",
            category="Yazılım & AI",
            amount=38.00,
            currency="USD",
            billing_cycle="monthly",
            status="active",
            next_renewal_date=today + timedelta(days=14),
            payment_label="Şirket Kartı",
            cancel_url="https://github.com/settings/billing",
            icon_key="github",
            brand_color="#1F2937",
            notes="Geliştirici ekibi (2 lisans)",
        ),
        Subscription(
            workspace_id=business.id,
            service_name="Hetzner Cloud",
            catalog_id="hetzner",
            category="Bulut & Altyapı",
            amount=18.50,
            currency="EUR",
            billing_cycle="monthly",
            status="active",
            next_renewal_date=today + timedelta(days=19),
            payment_label="Şirket Kartı",
            cancel_url="https://console.hetzner.cloud/",
            icon_key="hetzner",
            brand_color="#D50C2D",
            notes="Staging ve CI runner",
        ),
        Subscription(
            workspace_id=business.id,
            service_name="Notion Plus",
            catalog_id="notion",
            category="Verimlilik",
            amount=288.00,
            currency="USD",
            billing_cycle="yearly",
            status="active",
            next_renewal_date=today + timedelta(days=27),
            payment_label="Şirket Faturalama",
            cancel_url="https://www.notion.so/my-account",
            icon_key="notion",
            brand_color="#0F172A",
            notes="Yıllık şirket bilgi tabanı",
        ),
        Subscription(
            workspace_id=business.id,
            service_name="Slack Pro",
            catalog_id="slack",
            category="İletişim",
            amount=26.25,
            currency="USD",
            billing_cycle="trial",
            status="trial",
            trial_start_date=today - timedelta(days=8),
            next_renewal_date=today + timedelta(days=6),
            payment_label="Kurumsal Sanal Kart",
            cancel_url="https://slack.com/help/articles/218915077",
            icon_key="slack",
            brand_color="#4A154B",
            notes="14 günlük ekip denemesi",
        ),
        Subscription(
            workspace_id=business.id,
            service_name="Linear Standard",
            catalog_id="linear",
            category="Verimlilik",
            amount=20.00,
            currency="USD",
            billing_cycle="trial",
            status="trial",
            trial_start_date=today - timedelta(days=3),
            next_renewal_date=today + timedelta(days=11),
            payment_label="Kurumsal Sanal Kart",
            cancel_url="https://linear.app/settings/billing",
            icon_key="linear",
            brand_color="#5E6AD2",
            notes="Sprint planlama denemesi",
        ),
    ]

    db.add_all(personal_subs + business_subs)
    try:
        db.commit()
    except IntegrityError:
        # Handle concurrent cold-start workers racing to insert the demo user.
        db.rollback()
        existing_after_race = db.scalar(select(User).where(User.email == DEMO_EMAIL))
        if existing_after_race is not None:
            return existing_after_race
        raise
    return demo_user

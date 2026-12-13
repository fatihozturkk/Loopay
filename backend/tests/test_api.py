from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture()
def client():
    with TestClient(app) as test_client:
        yield test_client


def test_health(client: TestClient):
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.json()["status"] == "ok"


def test_demo_login_and_workspaces(client: TestClient):
    resp = client.post("/api/auth/demo")
    assert resp.status_code == 200
    data = resp.json()
    assert "access_token" in data
    assert data["user"]["email"] == "demo@loopay.app"

    headers = {"Authorization": f"Bearer {data['access_token']}"}
    ws_resp = client.get("/api/workspaces", headers=headers)
    assert ws_resp.status_code == 200
    workspaces = ws_resp.json()
    assert len(workspaces) == 2

    by_type = {w["type"]: w for w in workspaces}
    assert by_type["personal"]["ads_enabled"] is True
    assert by_type["personal"]["ad_tier_mode"] == "standard"
    assert by_type["business"]["ads_enabled"] is False
    assert by_type["business"]["ad_tier_mode"] == "none"

    # Toggle business workspace ad_tier_mode -> minimal
    patch_resp = client.patch(
        f"/api/workspaces/{by_type['business']['id']}",
        headers=headers,
        json={"ad_tier_mode": "minimal"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["ads_enabled"] is True

    # Reset back to none
    reset_resp = client.patch(
        f"/api/workspaces/{by_type['business']['id']}",
        headers=headers,
        json={"ad_tier_mode": "none"},
    )
    assert reset_resp.status_code == 200
    assert reset_resp.json()["ads_enabled"] is False


def test_register_and_login_isolation(client: TestClient):
    unique_email = f"beta_{date.today().isoformat()}_{id(client)}@loopay.app"
    reg = client.post(
        "/api/auth/register",
        json={
            "email": unique_email,
            "full_name": "Zeynep Kaya",
            "password": "securepassword123",
        },
    )
    assert reg.status_code == 201
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    ws_resp = client.get("/api/workspaces", headers=headers)
    assert ws_resp.status_code == 200
    workspaces = ws_resp.json()
    assert len(workspaces) == 2

    login_resp = client.post(
        "/api/auth/login",
        json={"email": unique_email, "password": "securepassword123"},
    )
    assert login_resp.status_code == 200


def test_catalog_and_security_card_rejection(client: TestClient):
    cat_resp = client.get("/api/catalog?q=netflix")
    assert cat_resp.status_code == 200
    items = cat_resp.json()
    assert len(items) >= 1
    assert items[0]["id"] == "netflix"

    demo = client.post("/api/auth/demo").json()
    headers = {"Authorization": f"Bearer {demo['access_token']}"}
    ws_id = client.get("/api/workspaces", headers=headers).json()[0]["id"]

    # Reject extra sensitive card fields
    bad_extra = client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "service_name": "Test Service",
            "category": "Yazılım & AI",
            "amount": 100.0,
            "currency": "TRY",
            "billing_cycle": "monthly",
            "status": "active",
            "next_renewal_date": (date.today() + timedelta(days=5)).isoformat(),
            "payment_label": "Sanal Kart",
            "card_number": "4111111111111111",
            "cvv": "123",
        },
    )
    assert bad_extra.status_code == 422

    # Reject PAN-like string inside payment_label
    bad_pan_label = client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "service_name": "Test Service",
            "category": "Yazılım & AI",
            "amount": 100.0,
            "currency": "TRY",
            "billing_cycle": "monthly",
            "status": "active",
            "next_renewal_date": (date.today() + timedelta(days=5)).isoformat(),
            "payment_label": "4532 1234 5678 9012",
        },
    )
    assert bad_pan_label.status_code == 422


def test_subscription_crud_analytics_export_import_and_feedback(client: TestClient):
    demo = client.post("/api/auth/demo").json()
    headers = {"Authorization": f"Bearer {demo['access_token']}"}
    workspaces = client.get("/api/workspaces", headers=headers).json()
    personal_ws = next(w for w in workspaces if w["type"] == "personal")

    # Analytics summary
    summary = client.get(
        f"/api/analytics/summary?workspace_id={personal_ws['id']}", headers=headers
    )
    assert summary.status_code == 200
    s_data = summary.json()
    assert s_data["monthly_total_try"] > 0
    assert s_data["annual_total_try"] == pytest.approx(s_data["monthly_total_try"] * 12, rel=1e-3)
    assert s_data["active_count"] >= 1
    assert s_data["trial_count"] >= 1
    assert len(s_data["by_category"]) >= 1
    assert len(s_data["monthly_trend"]) == 6

    # Create trial subscription
    create_resp = client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "workspace_id": personal_ws["id"],
            "service_name": "Cursor Pro",
            "category": "Yazılım & AI",
            "amount": 20.0,
            "currency": "USD",
            "billing_cycle": "trial",
            "status": "trial",
            "next_renewal_date": (date.today() + timedelta(days=7)).isoformat(),
            "payment_label": "Sanal Kart",
            "cancel_url": "https://cursor.com/settings",
        },
    )
    assert create_resp.status_code == 201
    created = create_resp.json()
    assert created["amount_try"] == pytest.approx(20.0 * s_data["exchange_rates"]["USD"], rel=1e-2)
    assert created["monthly_equivalent_try"] == 0.0

    # Convert trial to active
    convert_resp = client.post(
        f"/api/subscriptions/{created['id']}/convert-trial",
        headers=headers,
        json={"billing_cycle": "monthly"},
    )
    assert convert_resp.status_code == 200
    assert convert_resp.json()["status"] == "active"
    assert convert_resp.json()["monthly_equivalent_try"] > 0

    # Export CSV & JSON
    csv_resp = client.get(
        f"/api/subscriptions/export?workspace_id={personal_ws['id']}&format=csv",
        headers=headers,
    )
    assert csv_resp.status_code == 200
    assert "Cursor Pro" in csv_resp.text

    json_resp = client.get(
        f"/api/subscriptions/export?workspace_id={personal_ws['id']}&format=json",
        headers=headers,
    )
    assert json_resp.status_code == 200
    assert "Cursor Pro" in json_resp.text

    # Delete test subscription
    del_resp = client.delete(f"/api/subscriptions/{created['id']}", headers=headers)
    assert del_resp.status_code == 204

    # Import CSV
    import_resp = client.post(
        f"/api/subscriptions/import?workspace_id={personal_ws['id']}",
        headers=headers,
        json={
            "csv_content": (
                "service_name,category,amount,currency,billing_cycle,status,next_renewal_date,payment_label\n"
                f"Mubi,Yayın & Medya,129.0,TRY,monthly,active,{(date.today() + timedelta(days=12)).isoformat()},Sanal Kart\n"
            )
        },
    )
    assert import_resp.status_code == 200
    assert import_resp.json()["imported_count"] == 1

    # Clean up imported sub
    subs = client.get(
        f"/api/subscriptions?workspace_id={personal_ws['id']}&q=Mubi", headers=headers
    ).json()
    for sub in subs:
        client.delete(f"/api/subscriptions/{sub['id']}", headers=headers)

    # Submit feedback
    fb_resp = client.post(
        "/api/feedback",
        headers=headers,
        json={
            "workspace_type": "personal",
            "category": "feature",
            "rating": 5,
            "message": "Kurumsal ve Şahsi ayrımı çok net olmuş.",
            "platform": "web",
        },
    )
    assert fb_resp.status_code == 201
    assert fb_resp.json()["rating"] == 5


def _build_minimal_pdf(text_lines: list[str]) -> bytes:
    stream_cmds = ["BT", "/F1 12 Tf", "50 750 Td"]
    for idx, line in enumerate(text_lines):
        escaped = line.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        if idx > 0:
            stream_cmds.append("0 -18 Td")
        stream_cmds.append(f"({escaped}) Tj")
    stream_cmds.append("ET")
    stream_data = "\n".join(stream_cmds).encode("latin-1")

    objs = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        f"5 0 obj\n<< /Length {len(stream_data)} >>\nstream\n".encode("latin-1")
        + stream_data
        + b"\nendstream\nendobj\n",
    ]

    buf = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objs:
        offsets.append(len(buf))
        buf.extend(obj)
    xref_pos = len(buf)
    buf.extend(f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode("latin-1"))
    for off in offsets[1:]:
        buf.extend(f"{off:010d} 00000 n \n".encode("latin-1"))
    buf.extend(
        f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref_pos}\n%%EOF\n".encode(
            "latin-1"
        )
    )
    return bytes(buf)


def test_catalog_plans_and_bulk_create(client: TestClient):
    cat = client.get("/api/catalog").json()
    by_id = {item["id"]: item for item in cat}
    assert "google_one" in by_id
    assert "exxen" in by_id
    assert len(by_id["netflix"]["plans"]) >= 3

    demo = client.post("/api/auth/demo").json()
    headers = {"Authorization": f"Bearer {demo['access_token']}"}
    workspaces = client.get("/api/workspaces", headers=headers).json()
    business_ws = next(w for w in workspaces if w["type"] == "business")

    # Reject forbidden card fields inside bulk payload
    bad_bulk = client.post(
        "/api/subscriptions/bulk",
        headers=headers,
        json={
            "workspace_id": business_ws["id"],
            "items": [
                {
                    "service_name": "Exxen",
                    "category": "Yayın & Medya",
                    "amount": 160.90,
                    "currency": "TRY",
                    "billing_cycle": "monthly",
                    "status": "active",
                    "next_renewal_date": (date.today() + timedelta(days=10)).isoformat(),
                    "payment_label": "Şirket Kartı",
                    "cvv": "999",
                }
            ],
        },
    )
    assert bad_bulk.status_code == 422

    # Valid bulk create
    bulk_resp = client.post(
        "/api/subscriptions/bulk",
        headers=headers,
        json={
            "workspace_id": business_ws["id"],
            "items": [
                {
                    "service_name": "Exxen",
                    "catalog_id": "exxen",
                    "category": "Yayın & Medya",
                    "amount": 224.90,
                    "currency": "TRY",
                    "billing_cycle": "monthly",
                    "status": "active",
                    "next_renewal_date": (date.today() + timedelta(days=8)).isoformat(),
                    "payment_label": "Şirket Kartı",
                    "cancel_url": "https://www.exxen.com/hesabim",
                },
                {
                    "service_name": "Google One",
                    "catalog_id": "google_one",
                    "category": "Depolama",
                    "amount": 69.99,
                    "currency": "TRY",
                    "billing_cycle": "monthly",
                    "status": "active",
                    "next_renewal_date": (date.today() + timedelta(days=14)).isoformat(),
                    "payment_label": "Kurumsal Sanal Kart",
                    "cancel_url": "https://one.google.com/settings",
                },
            ],
        },
    )
    assert bulk_resp.status_code == 201
    b_data = bulk_resp.json()
    assert b_data["created_count"] == 2
    assert len(b_data["subscriptions"]) == 2

    for sub in b_data["subscriptions"]:
        client.delete(f"/api/subscriptions/{sub['id']}", headers=headers)


def test_smart_import_parse_text_and_files(client: TestClient):
    demo = client.post("/api/auth/demo").json()
    headers = {"Authorization": f"Bearer {demo['access_token']}"}

    sms_text = (
        "4532 1234 5678 9012 nolu kartınızdan 02.11.2026 tarihinde NETFLIX.COM için 229,99 TL harcama yapılmıştır.\n"
        "Your OpenAI ChatGPT Plus subscription of $20.00 was charged on 2026-11-10.\n"
        "APPLE.COM/BILL iCloud+ 129,99 TL 15.11.2026\n"
        "Spor Salonu Üyelik Abonelik 950,00 TL 20.11.2026"
    )
    text_resp = client.post(
        "/api/import/parse-text",
        headers=headers,
        json={"text": sms_text},
    )
    assert text_resp.status_code == 200
    t_data = text_resp.json()
    assert t_data["source_type"] == "text"
    names = {c["service_name"]: c for c in t_data["candidates"]}
    assert "Netflix" in names
    assert names["Netflix"]["amount"] == pytest.approx(229.99)
    assert names["Netflix"]["currency"] == "TRY"
    assert names["Netflix"]["cancel_url"] == "https://www.netflix.com/account"
    assert "4532 1234 5678 9012" not in names["Netflix"]["source_excerpt"]
    assert "ChatGPT" in names
    assert names["ChatGPT"]["currency"] == "USD"
    assert "Apple iCloud+" in names

    # CSV upload
    csv_bytes = (
        "Tarih;Açıklama;Tutar\n"
        "12.11.2026;SPOTIFY AB;59,99 TL\n"
        "15.11.2026;AWS AMAZON WEB SERVICES;$49.00\n"
    ).encode("utf-8")
    csv_resp = client.post(
        "/api/import/parse-file",
        headers=headers,
        files={"file": ("ekstre.csv", csv_bytes, "text/csv")},
    )
    assert csv_resp.status_code == 200
    c_data = csv_resp.json()
    assert c_data["source_type"] == "csv"
    csv_names = {c["service_name"] for c in c_data["candidates"]}
    assert "Spotify" in csv_names
    assert "AWS" in csv_names

    # PDF upload (generated in-memory)
    pdf_bytes = _build_minimal_pdf(
        [
            "KREDI KARTI EKSTRESI",
            "05.11.2026 NETFLIX.COM 229,99 TL",
            "09.11.2026 EXZEN EXXEN.COM 160,90 TL",
        ]
    )
    pdf_resp = client.post(
        "/api/import/parse-file",
        headers=headers,
        files={"file": ("ekstre.pdf", pdf_bytes, "application/pdf")},
    )
    assert pdf_resp.status_code == 200
    p_data = pdf_resp.json()
    assert p_data["source_type"] == "pdf"
    pdf_names = {c["service_name"] for c in p_data["candidates"]}
    assert "Netflix" in pdf_names
    assert "Exxen" in pdf_names

    # Unsupported extension rejected
    bad_file = client.post(
        "/api/import/parse-file",
        headers=headers,
        files={"file": ("ekstre.exe", b"hello", "application/octet-stream")},
    )
    assert bad_file.status_code == 400


def test_comprehensive_catalog_plan_search_and_yearly_bulk(client: TestClient):
    cat = client.get("/api/catalog").json()
    by_id = {item["id"]: item for item in cat}

    expected_ids = {
        "netflix",
        "youtube_premium",
        "disney_plus",
        "amazon_prime",
        "exxen",
        "blutv",
        "gain",
        "mubi",
        "tod",
        "spotify",
        "apple_music",
        "icloud_plus",
        "google_one",
        "microsoft_365",
        "dropbox",
        "chatgpt_plus",
        "claude_pro",
        "github_copilot",
        "cursor",
        "midjourney",
        "adobe_cc",
        "canva_pro",
        "notion",
        "figma",
        "xbox_game_pass",
        "playstation_plus",
        "discord_nitro",
        "telegram_premium",
        "linkedin_premium",
        "vercel",
        "supabase",
        "digitalocean",
        "aws",
    }
    assert expected_ids.issubset(set(by_id.keys()))
    assert len(by_id["icloud_plus"]["plans"]) == 5
    assert len(by_id["xbox_game_pass"]["plans"]) == 3
    assert len(by_id["playstation_plus"]["plans"]) == 4
    assert by_id["netflix"]["logo_slug"] == "netflix"
    assert by_id["netflix"]["domain"] == "netflix.com"
    assert by_id["exxen"]["domain"] == "exxen.com"

    # Search by plan names
    q_ult = client.get("/api/catalog?q=Ultimate").json()
    assert any(s["id"] == "xbox_game_pass" for s in q_ult)

    q_12tb = client.get("/api/catalog?q=12 TB").json()
    assert any(s["id"] == "icloud_plus" for s in q_12tb)

    q_exxen = client.get("/api/catalog?q=Exxenspor").json()
    assert any(s["id"] == "exxen" for s in q_exxen)

    # Bulk create mixed monthly + yearly and verify monthly_total_try adds yearly / 12
    demo = client.post("/api/auth/demo").json()
    headers = {"Authorization": f"Bearer {demo['access_token']}"}
    workspaces = client.get("/api/workspaces", headers=headers).json()
    personal_ws = next(w for w in workspaces if w["type"] == "personal")

    before = client.get(
        f"/api/analytics/summary?workspace_id={personal_ws['id']}", headers=headers
    ).json()["monthly_total_try"]

    subs_list = client.get(
        f"/api/subscriptions?workspace_id={personal_ws['id']}", headers=headers
    ).json()
    netflix_sub = next(s for s in subs_list if s["service_name"] == "Netflix")
    assert netflix_sub["logo_slug"] == "netflix"
    assert netflix_sub["domain"] == "netflix.com"

    bulk_resp = client.post(
        "/api/subscriptions/bulk",
        headers=headers,
        json={
            "workspace_id": personal_ws["id"],
            "items": [
                {
                    "service_name": "GAIN",
                    "catalog_id": "gain",
                    "category": "Yayın & Medya",
                    "amount": 1188.00,
                    "currency": "TRY",
                    "billing_cycle": "yearly",
                    "status": "active",
                    "next_renewal_date": (date.today() + timedelta(days=20)).isoformat(),
                    "payment_label": "Sanal Kart",
                },
                {
                    "service_name": "Xbox Game Pass",
                    "catalog_id": "xbox_game_pass",
                    "category": "Oyun & İletişim",
                    "amount": 309.00,
                    "currency": "TRY",
                    "billing_cycle": "monthly",
                    "status": "active",
                    "next_renewal_date": (date.today() + timedelta(days=15)).isoformat(),
                    "payment_label": "Ana Kart",
                },
            ],
        },
    )
    assert bulk_resp.status_code == 201
    created = bulk_resp.json()["subscriptions"]
    assert created[0]["monthly_equivalent_try"] == pytest.approx(99.0, rel=1e-3)
    assert created[1]["monthly_equivalent_try"] == pytest.approx(309.0, rel=1e-3)

    after = client.get(
        f"/api/analytics/summary?workspace_id={personal_ws['id']}", headers=headers
    ).json()["monthly_total_try"]
    assert after == pytest.approx(before + 99.0 + 309.0, rel=1e-3)

    for sub in created:
        client.delete(f"/api/subscriptions/{sub['id']}", headers=headers)


def test_google_status_me_logout_and_unconnected_gmail(client: TestClient, monkeypatch):
    from app.config import get_settings

    settings = get_settings()
    monkeypatch.setattr(settings, "google_client_id", "")
    monkeypatch.setattr(settings, "google_client_secret", "")

    status_resp = client.get("/api/auth/google/status")
    assert status_resp.status_code == 200
    status_data = status_resp.json()
    assert status_data["configured"] is False
    assert "redirect_uri" in status_data

    unconfigured_login = client.get(
        "/api/auth/google/login?return_to=http://localhost:5174",
        follow_redirects=False,
    )
    assert unconfigured_login.status_code == 302
    assert "oauth_error=google_not_configured" in unconfigured_login.headers["location"]

    monkeypatch.setattr(settings, "google_client_id", "test-client-id")
    monkeypatch.setattr(settings, "google_client_secret", "test-client-secret")

    configured_login = client.get(
        "/api/auth/google/login?return_to=http://localhost:5174&open_import=1",
        follow_redirects=False,
    )
    assert configured_login.status_code == 302
    loc = configured_login.headers["location"]
    assert loc.startswith("https://accounts.google.com/o/oauth2/auth")
    assert "access_type=offline" in loc
    assert "prompt=consent" in loc
    assert "gmail.readonly" in loc

    demo = client.post("/api/auth/demo").json()
    headers = {"Authorization": f"Bearer {demo['access_token']}"}

    me_resp = client.get("/api/auth/me", headers=headers)
    assert me_resp.status_code == 200
    me_data = me_resp.json()
    assert me_data["gmail_connected"] is False
    assert "picture" in me_data

    scan_resp = client.post("/api/import/scan-gmail", headers=headers)
    assert scan_resp.status_code == 400

    logout_resp = client.post("/api/auth/logout", headers=headers)
    assert logout_resp.status_code == 200
    assert logout_resp.json()["ok"] is True


def test_scan_gmail_mocked_dedup_and_privacy(client: TestClient, monkeypatch):
    import base64
    from uuid import uuid4
    from app.database import SessionLocal
    from app.models import GoogleOAuthToken, Subscription, User

    reg = client.post(
        "/api/auth/register",
        json={
            "email": f"gmail_tester_{uuid4().hex[:8]}@loopay.app",
            "full_name": "Gmail Tester",
            "password": "TestPassword123!",
        },
    )
    assert reg.status_code in (200, 201)
    token = reg.json()["access_token"]
    user_id = reg.json()["user"]["id"]
    auth_headers = {"Authorization": f"Bearer {token}"}

    db = SessionLocal()
    try:
        user_row = db.query(User).filter(User.id == user_id).first()
        assert user_row is not None
        db.merge(
            GoogleOAuthToken(
                user_id=user_id,
                google_sub=f"google-sub-{user_id}",
                picture="https://lh3.googleusercontent.com/a/test-avatar",
                access_token="fake-access-token",
                refresh_token="fake-refresh-token",
                scopes="openid https://www.googleapis.com/auth/gmail.readonly",
            )
        )
        db.commit()
        sub_count_before = db.query(Subscription).count()
    finally:
        db.close()

    me_resp = client.get("/api/auth/me", headers=auth_headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["gmail_connected"] is True
    assert me_resp.json()["picture"] == "https://lh3.googleusercontent.com/a/test-avatar"

    def _b64(text: str) -> str:
        return base64.urlsafe_b64encode(text.encode("utf-8")).decode("ascii")

    fake_messages = {
        "msg-netflix-old": {
            "id": "msg-netflix-old",
            "snippet": "Netflix aylık üyelik ödemeniz 149,99 TL alındı.",
            "payload": {
                "headers": [
                    {"name": "Subject", "value": "Netflix Faturanız - Ekim"},
                    {"name": "From", "value": "Netflix <info@mailer.netflix.com>"},
                    {"name": "Date", "value": "Mon, 12 Oct 2026 10:00:00 +0000"},
                ],
                "mimeType": "text/plain",
                "body": {
                    "data": _b64(
                        "Sayın üyemiz, 12.10.2026 tarihinde Netflix ödemeniz 149,99 TL olarak tahsil edildi."
                    )
                },
            },
        },
        "msg-netflix-new": {
            "id": "msg-netflix-new",
            "snippet": "Netflix aylık üyelik ödemeniz 229,99 TL alındı.",
            "payload": {
                "headers": [
                    {"name": "Subject", "value": "Netflix Faturanız - Kasım"},
                    {"name": "From", "value": "Netflix <info@mailer.netflix.com>"},
                    {"name": "Date", "value": "Thu, 12 Nov 2026 10:00:00 +0000"},
                ],
                "mimeType": "text/plain",
                "body": {
                    "data": _b64(
                        "12.11.2026 tarihinde Netflix standart plan yenileme tutarı 229,99 TL tahsil edildi."
                    )
                },
            },
        },
        "msg-openai": {
            "id": "msg-openai",
            "snippet": "Your OpenAI ChatGPT Plus receipt for $20.00",
            "payload": {
                "headers": [
                    {"name": "Subject", "value": "Your receipt from OpenAI (#1234-5678)"},
                    {"name": "From", "value": "OpenAI <receipts@openai.com>"},
                    {"name": "Date", "value": "Sun, 15 Nov 2026 12:00:00 +0000"},
                ],
                "mimeType": "text/plain",
                "body": {
                    "data": _b64(
                        "Receipt for ChatGPT Plus monthly subscription: $20.00 paid on 2026-11-15."
                    )
                },
            },
        },
    }

    class _FakeExec:
        def __init__(self, payload):
            self._payload = payload

        def execute(self):
            return self._payload

    class _FakeMessagesResource:
        def list(self, userId, q, maxResults, pageToken=None):
            assert userId == "me"
            assert maxResults <= 100
            assert "category:purchases" in q
            assert "makbuzun" in q
            assert "from:spotify.com" in q
            assert "newer_than:120d" in q
            assert pageToken is None
            return _FakeExec({"messages": [{"id": k} for k in fake_messages]})

        def get(self, userId, id, format):
            assert format == "full"
            return _FakeExec(fake_messages[id])

    class _FakeUsersResource:
        def messages(self):
            return _FakeMessagesResource()

    class _FakeGmailService:
        def users(self):
            return _FakeUsersResource()

    monkeypatch.setattr(
        "app.routers.smart_import.build_gmail_credentials",
        lambda row, session: object(),
    )
    monkeypatch.setattr(
        "app.smart_import.build",
        lambda api_name, version, credentials, cache_discovery=False: _FakeGmailService(),
    )

    scan_resp = client.post("/api/import/scan-gmail", headers=auth_headers)
    assert scan_resp.status_code == 200
    body = scan_resp.json()
    assert body["source_type"] == "gmail"
    assert body["total_lines_scanned"] == 3

    by_name = {c["service_name"]: c for c in body["candidates"]}
    assert "Netflix" in by_name
    assert "ChatGPT" in by_name
    assert by_name["Netflix"]["amount"] == pytest.approx(229.99, rel=1e-3)
    assert by_name["Netflix"]["currency"] == "TRY"
    assert by_name["Netflix"]["from_address"] == "info@mailer.netflix.com"
    assert by_name["Netflix"]["source_subject"] == "Netflix Faturanız - Kasım"
    assert by_name["Netflix"]["occurrences_count"] == 2
    assert by_name["Netflix"]["detection_reason"] == "recurring"
    assert by_name["Netflix"]["last_paid_date"] == "2026-11-12"
    from app.gmail_pipeline import _suggest_next_renewal

    expected_nf_renewal = _suggest_next_renewal(
        date(2026, 11, 12), "monthly", date.today()
    ).isoformat()
    assert by_name["Netflix"]["suggested_next_renewal_date"] == expected_nf_renewal
    assert by_name["ChatGPT"]["amount"] == pytest.approx(20.0, rel=1e-3)
    assert by_name["ChatGPT"]["currency"] == "USD"
    assert by_name["ChatGPT"]["from_address"] == "receipts@openai.com"
    assert by_name["ChatGPT"]["occurrences_count"] == 1
    assert by_name["ChatGPT"]["detection_reason"] == "explicit_subscription"
    assert "OpenAI" in (by_name["ChatGPT"]["source_subject"] or "")

    db = SessionLocal()
    try:
        assert db.query(Subscription).count() == sub_count_before
    finally:
        db.close()


def test_oauth_expiry_normalization_and_conditional_refresh(monkeypatch):
    from datetime import datetime, timezone
    from types import SimpleNamespace
    from uuid import uuid4
    from app.database import SessionLocal
    from app.google_oauth import build_gmail_credentials, normalize_expiry_utc_naive
    from app.models import GoogleOAuthToken, User

    # 1. Expiry normalization (None, naive UTC, aware UTC, +03:00 offset, ISO Z string)
    assert normalize_expiry_utc_naive(None) is None
    naive_dt = datetime(2026, 12, 4, 12, 0, 0)
    assert normalize_expiry_utc_naive(naive_dt) == naive_dt
    aware_utc = datetime(2026, 12, 4, 12, 0, 0, tzinfo=timezone.utc)
    assert normalize_expiry_utc_naive(aware_utc) == naive_dt
    plus3 = timezone(timedelta(hours=3))
    aware_plus3 = datetime(2026, 12, 4, 15, 0, 0, tzinfo=plus3)
    assert normalize_expiry_utc_naive(aware_plus3) == naive_dt
    assert normalize_expiry_utc_naive("2026-12-04T12:00:00Z") == naive_dt

    db = SessionLocal()
    try:
        uid = str(uuid4())
        user = User(
            id=uid,
            email=f"refresh_test_{uid[:8]}@loopay.app",
            full_name="Refresh Test",
            password_hash="not-used",
        )
        db.add(user)
        db.flush()

        # 2. Fresh token (+50 min UTC) must NOT trigger refresh
        fresh_expiry = datetime.now(timezone.utc) + timedelta(minutes=50)
        token_row = GoogleOAuthToken(
            user_id=uid,
            google_sub=f"sub-{uid}",
            access_token="fresh-access-token",
            refresh_token="kept-refresh-token",
            token_expiry=fresh_expiry,
            scopes="openid https://www.googleapis.com/auth/gmail.readonly",
        )
        db.add(token_row)
        db.commit()

        refresh_calls = {"count": 0}

        def _fail_if_called(*args, **kwargs):
            refresh_calls["count"] += 1
            raise AssertionError("Refresh should not be called for a fresh token")

        monkeypatch.setattr("app.google_oauth.httpx.post", _fail_if_called)
        creds = build_gmail_credentials(token_row, db)
        assert creds.expired is False
        assert creds.token == "fresh-access-token"
        assert refresh_calls["count"] == 0

        # 3. Expired token + refresh_token refreshes once and preserves refresh_token
        token_row.token_expiry = datetime.now(timezone.utc) - timedelta(minutes=10)
        db.commit()

        def _fake_refresh_post(url, data=None, timeout=15.0):
            refresh_calls["count"] += 1
            assert data["grant_type"] == "refresh_token"
            assert data["refresh_token"] == "kept-refresh-token"
            return SimpleNamespace(
                status_code=200,
                raise_for_status=lambda: None,
                json=lambda: {"access_token": "refreshed-access-token", "expires_in": 3600},
            )

        monkeypatch.setattr("app.google_oauth.httpx.post", _fake_refresh_post)
        refreshed = build_gmail_credentials(token_row, db)
        assert refresh_calls["count"] == 1
        assert refreshed.token == "refreshed-access-token"
        assert token_row.access_token == "refreshed-access-token"
        assert token_row.refresh_token == "kept-refresh-token"
    finally:
        db.close()


def test_missing_gmail_scope_and_api_disabled_diagnostics_and_refresh_preservation(
    client: TestClient, monkeypatch
):
    from datetime import datetime, timezone
    from types import SimpleNamespace
    from uuid import uuid4
    import httpx
    from app.database import SessionLocal
    from app.google_oauth import create_oauth_state
    from app.models import GoogleOAuthToken, User

    email = f"diag_tester_{uuid4().hex[:8]}@loopay.app"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": "Diag Tester", "password": "TestPassword123!"},
    )
    assert reg.status_code == 201
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    # 1. Missing gmail.readonly scope -> me.gmail_connected is False & scan-gmail returns 403 diagnostic
    db = SessionLocal()
    try:
        db.merge(
            GoogleOAuthToken(
                user_id=user_id,
                google_sub=f"sub-{user_id}",
                access_token="profile-only-token",
                refresh_token="orig-refresh-token",
                token_expiry=datetime.now(timezone.utc) + timedelta(minutes=45),
                scopes="openid https://www.googleapis.com/auth/userinfo.email",
            )
        )
        db.commit()
    finally:
        db.close()

    me_resp = client.get("/api/auth/me", headers=headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["gmail_connected"] is False

    missing_scope_resp = client.post("/api/import/scan-gmail", headers=headers)
    assert missing_scope_resp.status_code == 403
    assert "gmail.readonly" in missing_scope_resp.json()["detail"]

    # 2. Gmail API disabled (403 accessNotConfigured) -> explicit Gmail API message
    db = SessionLocal()
    try:
        row = db.get(GoogleOAuthToken, user_id)
        assert row is not None
        row.scopes = "openid https://www.googleapis.com/auth/gmail.readonly"
        db.commit()
    finally:
        db.close()

    def _raise_api_disabled(*args, **kwargs):
        req = httpx.Request("GET", "https://gmail.googleapis.com/gmail/v1/users/me/messages")
        resp = httpx.Response(
            403,
            request=req,
            json={
                "error": {
                    "code": 403,
                    "message": "Gmail API has not been used in project 123 before or it is disabled.",
                    "errors": [{"reason": "accessNotConfigured"}],
                }
            },
        )
        raise httpx.HTTPStatusError("403 Forbidden", request=req, response=resp)

    monkeypatch.setattr("app.routers.smart_import.fetch_and_scan_gmail", _raise_api_disabled)
    disabled_resp = client.post("/api/import/scan-gmail", headers=headers)
    assert disabled_resp.status_code == 403
    assert "Gmail API" in disabled_resp.json()["detail"]

    # 3. Subsequent OAuth callback without refresh_token preserves stored refresh_token
    class _FakeCallbackFlow:
        def __init__(self):
            self.code_verifier = None
            self.credentials = SimpleNamespace(
                token="newer-access-token",
                refresh_token=None,
                expiry=datetime.now(timezone.utc) + timedelta(hours=1),
                scopes=["openid", "https://www.googleapis.com/auth/gmail.readonly"],
            )

        def fetch_token(self, code):
            assert code == "auth-code-123"

    monkeypatch.setattr("app.routers.auth.build_google_flow", lambda state=None: _FakeCallbackFlow())
    monkeypatch.setattr(
        "app.routers.auth.fetch_google_userinfo",
        lambda token: {
            "email": email,
            "name": "Diag Tester",
            "sub": f"sub-{user_id}",
            "picture": "https://lh3.googleusercontent.com/a/updated",
        },
    )

    state = create_oauth_state(return_to="http://localhost:5174")
    cb = client.get(
        f"/api/auth/google/callback?code=auth-code-123&state={state}",
        follow_redirects=False,
    )
    assert cb.status_code == 302
    assert "oauth_token=" in cb.headers["location"]

    db = SessionLocal()
    try:
        updated_row = db.get(GoogleOAuthToken, user_id)
        assert updated_row is not None
        assert updated_row.access_token == "newer-access-token"
        assert updated_row.refresh_token == "orig-refresh-token"
    finally:
        db.close()


def test_gmail_strict_sender_domain_and_aggregator_matching():
    import base64
    from app.catalog import CATALOG_BY_ID
    from app.smart_import import parse_gmail_messages, parse_raw_text

    assert "netflix.com" in CATALOG_BY_ID["netflix"].sender_domains
    assert "gain.tv" in CATALOG_BY_ID["gain"].sender_domains

    def _b64(text: str) -> str:
        return base64.urlsafe_b64encode(text.encode("utf-8")).decode("ascii")

    def _msg(msg_id: str, sender: str, subject: str, body: str, date_hdr: str) -> dict:
        return {
            "id": msg_id,
            "snippet": body[:120],
            "payload": {
                "headers": [
                    {"name": "From", "value": sender},
                    {"name": "Subject", "value": subject},
                    {"name": "Date", "value": date_hdr},
                ],
                "mimeType": "text/plain",
                "body": {"data": _b64(body)},
            },
        }

    messages = [
        # Non-catalog sender containing "again" / "gain" -> MUST be ignored
        _msg(
            "m-spam-gain",
            "Newsletter <promo@randomshop.example>",
            "Try again to gain 500 bonus points",
            "Please try again to gain points on your $19.99 order.",
            "Mon, 16 Nov 2026 10:00:00 +0000",
        ),
        # Official sender without any payment amount -> MUST be ignored
        _msg(
            "m-netflix-promo",
            "Netflix <info@mailer.netflix.com>",
            "Yeni diziler seni bekliyor",
            "Bu hafta sonu izlemen gereken yeni filmler burada!",
            "Tue, 17 Nov 2026 10:00:00 +0000",
        ),
        # Official Apple aggregator receipt for iCloud+ -> Step B strict match
        _msg(
            "m-apple-icloud",
            "Apple <no_reply@email.apple.com>",
            "Apple'dan makbuzunuz",
            "iCloud+ 200 GB Depolama Alanı (Aylık) Yenileme Tutarı: 39,99 TL",
            "Wed, 18 Nov 2026 10:00:00 +0000",
        ),
        # Aggregator email with false-positive words ("again", "gain", "Max", "One") -> MUST be ignored
        _msg(
            "m-apple-noise",
            "Apple <no_reply@email.apple.com>",
            "App Store özeti",
            "Please try again to gain rewards. Max 24 saat içinde One time payment: 9,99 TL",
            "Thu, 19 Nov 2026 10:00:00 +0000",
        ),
        # Aggregator receipt explicitly for Turkish GAİN -> Step B unambiguous match
        _msg(
            "m-iyzico-gain",
            "iyzico <billing@iyzico.com>",
            "Ödeme Makbuzunuz - GAİN",
            "GAİN Aylık Üyelik ödemeniz 149,00 TL olarak tahsil edildi.",
            "Fri, 20 Nov 2026 10:00:00 +0000",
        ),
    ]

    scanned, candidates = parse_gmail_messages(messages)
    assert scanned == 5
    by_id = {c.catalog_id: c for c in candidates}

    assert set(by_id.keys()) == {"icloud_plus", "gain"}
    assert by_id["icloud_plus"].service_name == "Apple iCloud+"
    assert by_id["icloud_plus"].amount == pytest.approx(39.99, rel=1e-3)
    assert by_id["icloud_plus"].from_address == "no_reply@email.apple.com"
    assert by_id["icloud_plus"].source_subject == "Apple'dan makbuzunuz"

    assert by_id["gain"].service_name == "GAIN"
    assert by_id["gain"].amount == pytest.approx(149.00, rel=1e-3)
    assert by_id["gain"].from_address == "billing@iyzico.com"

    # Also ensure loose "again" / "gain" in raw SMS text never matches GAIN
    _, sms_candidates = parse_raw_text("Please try again to gain reward points 19,99 TL")
    assert all(c.catalog_id != "gain" for c in sms_candidates)


def test_gmail_purchases_dynamic_items_recurrence_and_exclusions():
    import base64
    from app.smart_import import parse_gmail_messages

    def _b64(text: str) -> str:
        return base64.urlsafe_b64encode(text.encode("utf-8")).decode("ascii")

    def _html_msg(msg_id: str, sender: str, subject: str, html_body: str, date_hdr: str) -> dict:
        return {
            "id": msg_id,
            "snippet": "",
            "payload": {
                "headers": [
                    {"name": "From", "value": sender},
                    {"name": "Subject", "value": subject},
                    {"name": "Date", "value": date_hdr},
                ],
                "mimeType": "text/html",
                "body": {"data": _b64(html_body)},
            },
        }

    messages = [
        # 1. Google Payments HTML receipt for Google One / Gemini (explicit + suffix ₺)
        _html_msg(
            "m-gemini",
            "Google Payments <payments-noreply@google.com>",
            "Google Play Sipariş Makbuzunuz",
            "<div><table><tr><td>Ürün: Google AI Pro (2 TB) - Gemini Advanced</td></tr><tr><td>Toplam: 719,99 ₺</td></tr></table></div>",
            "Thu, 19 Nov 2026 09:00:00 +0000",
        ),
        # 2. Dynamic non-catalog Google Play app ("Duolingo Super") across 3 monthly charges
        _html_msg(
            "m-duo-1",
            "Google Play <googleplay-noreply@google.com>",
            "Google Play Sipariş Makbuzunuz",
            "<p>Ürün: Duolingo Super (Aylık)<br/>Toplam: 189,99 ₺</p>",
            "Mon, 14 Sep 2026 09:00:00 +0000",
        ),
        _html_msg(
            "m-duo-2",
            "Google Play <googleplay-noreply@google.com>",
            "Google Play Sipariş Makbuzunuz",
            "<p>Ürün: Duolingo Super (Aylık)<br/>Toplam: 189,99 ₺</p>",
            "Wed, 14 Oct 2026 09:00:00 +0000",
        ),
        _html_msg(
            "m-duo-3",
            "Google Play <googleplay-noreply@google.com>",
            "Google Play Sipariş Makbuzunuz",
            "<p>Ürün: Duolingo Super (Aylık)<br/>Toplam: 199,99 ₺</p>",
            "Sat, 14 Nov 2026 09:00:00 +0000",
        ),
        # 3. Dynamic non-catalog direct merchant (Raycast) recurring 2 months ~30 days apart
        _html_msg(
            "m-ray-1",
            "Raycast Billing <billing@raycast.com>",
            "Your receipt from Raycast",
            "<p>Thanks for your payment. Total: $10.00</p>",
            "Thu, 15 Oct 2026 11:00:00 +0000",
        ),
        _html_msg(
            "m-ray-2",
            "Raycast Billing <billing@raycast.com>",
            "Your receipt from Raycast",
            "<p>Thanks for your payment. Total: $10.00</p>",
            "Sun, 15 Nov 2026 11:00:00 +0000",
        ),
        # 4. Excluded one-off retail / food orders (must NOT appear even if repeated)
        _html_msg(
            "m-trendyol-1",
            "Trendyol <siparis@trendyol.com>",
            "Siparişiniz alındı",
            "<p>Toplam: 849,90 TL</p>",
            "Mon, 12 Oct 2026 12:00:00 +0000",
        ),
        _html_msg(
            "m-trendyol-2",
            "Trendyol <siparis@trendyol.com>",
            "Siparişiniz alındı",
            "<p>Toplam: 420,00 TL</p>",
            "Thu, 12 Nov 2026 12:00:00 +0000",
        ),
        _html_msg(
            "m-amazon-cargo",
            "Amazon.com.tr <siparis@amazon.com.tr>",
            "Siparişiniz kargoya verildi",
            "<p>Toplam: 650,00 TL</p>",
            "Mon, 16 Nov 2026 12:00:00 +0000",
        ),
        # 5. Amazon Prime explicit membership MUST still be included
        _html_msg(
            "m-amazon-prime",
            "Amazon.com.tr <prime@amazon.com.tr>",
            "Amazon Prime üyelik ödemeniz",
            "<p>Amazon Prime aylık abonelik yenileme tutarı: 49,90 ₺</p>",
            "Wed, 18 Nov 2026 12:00:00 +0000",
        ),
        # 6. Failed / refunded / canceled notices MUST be skipped
        _html_msg(
            "m-failed",
            "Netflix <info@mailer.netflix.com>",
            "Ödemeniz alınamadı",
            "<p>229,99 TL tutarındaki ödemeniz başarısız oldu.</p>",
            "Fri, 20 Nov 2026 12:00:00 +0000",
        ),
        _html_msg(
            "m-refund",
            "Google Play <googleplay-noreply@google.com>",
            "Google Play İade Onayı",
            "<p>Ürün: Duolingo Super - 199,99 TL tutarı iade edildi (refund).</p>",
            "Sat, 21 Nov 2026 12:00:00 +0000",
        ),
    ]

    scanned, candidates = parse_gmail_messages(messages)
    assert scanned == len(messages)
    by_name = {c.service_name: c for c in candidates}

    assert "Trendyol" not in by_name
    assert "Amazon" not in by_name
    assert "Google One / Gemini" in by_name
    assert by_name["Google One / Gemini"].amount == pytest.approx(719.99, rel=1e-3)
    assert by_name["Google One / Gemini"].currency == "TRY"
    assert by_name["Google One / Gemini"].detection_reason == "explicit_subscription"

    assert "Duolingo Super" in by_name
    duo = by_name["Duolingo Super"]
    assert duo.occurrences_count == 3
    assert duo.detection_reason == "recurring"
    assert duo.billing_cycle == "monthly"
    assert duo.amount == pytest.approx(199.99, rel=1e-3)
    assert duo.last_paid_date.isoformat() == "2026-11-14"
    assert duo.from_address == "googleplay-noreply@google.com"

    assert "Raycast" in by_name
    ray = by_name["Raycast"]
    assert ray.domain == "raycast.com"
    assert ray.occurrences_count == 2
    assert ray.detection_reason == "recurring"
    assert ray.billing_cycle == "monthly"
    assert ray.amount == pytest.approx(10.0, rel=1e-3)
    assert ray.currency == "USD"

    assert "Amazon Prime" in by_name
    assert by_name["Amazon Prime"].amount == pytest.approx(49.90, rel=1e-3)
    assert by_name["Amazon Prime"].currency == "TRY"


def test_gmail_filters_physical_orders_wallets_welcomes_stale_and_next_dates():
    import base64
    from app.smart_import import _suggest_next_renewal, parse_gmail_messages

    def _b64(text: str) -> str:
        return base64.urlsafe_b64encode(text.encode("utf-8")).decode("ascii")

    def _html_msg(msg_id: str, sender: str, subject: str, html_body: str, date_hdr: str) -> dict:
        return {
            "id": msg_id,
            "snippet": "",
            "payload": {
                "headers": [
                    {"name": "From", "value": sender},
                    {"name": "Subject", "value": subject},
                    {"name": "Date", "value": date_hdr},
                ],
                "mimeType": "text/html",
                "body": {"data": _b64(html_body)},
            },
        }

    ref_today = date(2026, 12, 5)
    messages = [
        # 1. Amazon physical order with "Prime ile ücretsiz kargo" -> EXCLUDED
        _html_msg(
            "amz-phys",
            "Amazon.com.tr <otomatik-onay@amazon.com.tr>",
            "Sipariş edildi: 'Anker USB-C Kablo'",
            "<p>Sipariş özeti Toplam: 349,90 TL. Amazon Prime ile ücretsiz kargo!</p>",
            "Wed, 18 Nov 2026 10:00:00 +0000",
        ),
        # 2. Real Amazon Prime billing receipt -> INCLUDED
        _html_msg(
            "amz-prime",
            "Amazon.com.tr <prime@amazon.com.tr>",
            "Amazon Prime üyeliği makbuzunuz",
            "<p>Amazon Prime aylık üyeliğiniz için 49,90 ₺ ödeme alındı. Yenileme makbuzu.</p>",
            "Thu, 19 Nov 2026 10:00:00 +0000",
        ),
        # 3. Steam wallet top-up repeated twice -> EXCLUDED
        _html_msg(
            "steam-1",
            "Steam <noreply@steampowered.com>",
            "Steam satın alımınız için teşekkürler",
            "<p>Steam cüzdanınıza 200,00 TL bakiye eklediniz. Toplam: 200,00 TL</p>",
            "Tue, 13 Oct 2026 10:00:00 +0000",
        ),
        _html_msg(
            "steam-2",
            "Steam <noreply@steampowered.com>",
            "Steam satın alımınız için teşekkürler",
            "<p>Steam cüzdanınıza 200,00 TL bakiye eklediniz. Toplam: 200,00 TL</p>",
            "Thu, 12 Nov 2026 10:00:00 +0000",
        ),
        # 4. Welcome / onboarding email with English "Try 30 days" -> EXCLUDED
        _html_msg(
            "welcome-g1",
            "Google Payments <payments-noreply@google.com>",
            "Tebrikler! Artık bir Google One üyesisiniz",
            "<p>Hoş geldiniz. Try 30 days free with your Pixel device. Google One.</p>",
            "Fri, 20 Nov 2026 10:00:00 +0000",
        ),
        # 5. Stale monthly receipts from Feb/Mar 2026 (> 65 days old) -> EXCLUDED
        _html_msg(
            "stale-1",
            "Linear Billing <billing@linear.app>",
            "Your receipt from Linear",
            "<p>Invoice #101 paid. Total: $10.00</p>",
            "Sun, 15 Feb 2026 10:00:00 +0000",
        ),
        _html_msg(
            "stale-2",
            "Linear Billing <billing@linear.app>",
            "Your receipt from Linear",
            "<p>Invoice #102 paid. Total: $10.00</p>",
            "Sun, 15 Mar 2026 10:00:00 +0000",
        ),
        # 6. Scattered non-periodic one-off purchases without subscription keywords -> EXCLUDED
        _html_msg(
            "scat-1",
            "FastTools <receipts@fasttools.dev>",
            "Your receipt from FastTools",
            "<p>Order receipt paid. Total: $15.00</p>",
            "Thu, 05 Nov 2026 10:00:00 +0000",
        ),
        _html_msg(
            "scat-2",
            "FastTools <receipts@fasttools.dev>",
            "Your receipt from FastTools",
            "<p>Order receipt paid. Total: $15.00</p>",
            "Mon, 09 Nov 2026 10:00:00 +0000",
        ),
    ]

    scanned, candidates = parse_gmail_messages(messages, ref_today=ref_today)
    assert scanned == len(messages)
    assert [c.service_name for c in candidates] == ["Amazon Prime"]
    prime = candidates[0]
    assert prime.amount == pytest.approx(49.90, rel=1e-3)
    assert prime.last_paid_date == date(2026, 11, 19)
    assert prime.suggested_next_renewal_date == date(2026, 12, 19)

    # Dynamic next_billing_date calculation verification (no 28th-day clamping bug)
    assert _suggest_next_renewal(date(2026, 11, 12), "monthly", ref_today) == date(2026, 12, 12)
    assert _suggest_next_renewal(date(2026, 11, 19), "monthly", ref_today) == date(2026, 12, 19)
    assert _suggest_next_renewal(date(2026, 11, 1), "monthly", ref_today) == date(2027, 1, 1)
    assert _suggest_next_renewal(date(2026, 3, 15), "yearly", ref_today) == date(2027, 3, 15)


def test_price_hike_radar_gmail_manual_and_analytics(client: TestClient):
    import base64
    from app.smart_import import parse_gmail_messages

    def _b64(text: str) -> str:
        return base64.urlsafe_b64encode(text.encode("utf-8")).decode("ascii")

    def _msg(msg_id: str, sender: str, subject: str, html_body: str, date_hdr: str) -> dict:
        return {
            "id": msg_id,
            "snippet": "",
            "payload": {
                "headers": [
                    {"name": "From", "value": sender},
                    {"name": "Subject", "value": subject},
                    {"name": "Date", "value": date_hdr},
                ],
                "mimeType": "text/html",
                "body": {"data": _b64(html_body)},
            },
        }

    ref_today = date(2026, 12, 5)
    messages = [
        # Netflix jumped 149.99 -> 229.99 (+53%, +960 TRY/year)
        _msg(
            "h-nf-1",
            "Netflix <info@mailer.netflix.com>",
            "Netflix Faturanız",
            "<p>Netflix aylık üyelik ödemeniz alındı. Toplam: 149,99 TL</p>",
            "Mon, 12 Oct 2026 10:00:00 +0000",
        ),
        _msg(
            "h-nf-2",
            "Netflix <info@mailer.netflix.com>",
            "Netflix Faturanız",
            "<p>Netflix aylık üyelik ödemeniz alındı. Toplam: 229,99 TL</p>",
            "Thu, 12 Nov 2026 10:00:00 +0000",
        ),
        # < 1% change (100.00 -> 100.50) must NOT trigger a hike badge
        _msg(
            "h-sp-1",
            "Spotify <no-reply@spotify.com>",
            "Spotify Makbuzunuz",
            "<p>Spotify Premium abonelik makbuzu. Toplam: 100,00 TL</p>",
            "Thu, 15 Oct 2026 10:00:00 +0000",
        ),
        _msg(
            "h-sp-2",
            "Spotify <no-reply@spotify.com>",
            "Spotify Makbuzunuz",
            "<p>Spotify Premium abonelik makbuzu. Toplam: 100,50 TL</p>",
            "Sun, 15 Nov 2026 10:00:00 +0000",
        ),
    ]

    _, candidates = parse_gmail_messages(messages, ref_today=ref_today)
    by_name = {c.service_name: c for c in candidates}

    nf = by_name["Netflix"]
    assert nf.price_hike is not None
    assert nf.price_hike.previous_amount == pytest.approx(149.99)
    assert nf.price_hike.current_amount == pytest.approx(229.99)
    assert nf.price_hike.increase_amount == pytest.approx(80.0)
    assert nf.price_hike.increase_percent == 53
    assert nf.price_hike.annual_impact == pytest.approx(960.0)
    assert nf.price_hike.detected_at == date(2026, 11, 12)
    assert len(nf.price_history) == 2

    sp = by_name["Spotify"]
    assert sp.price_hike is None

    # Persist via bulk create & verify analytics/price-hikes + manual PATCH/PUT
    demo = client.post("/api/auth/demo").json()
    headers = {"Authorization": f"Bearer {demo['access_token']}"}
    workspaces = client.get("/api/workspaces", headers=headers).json()
    personal_ws = next(w for w in workspaces if w["type"] == "personal")

    bulk = client.post(
        "/api/subscriptions/bulk",
        headers=headers,
        json={
            "workspace_id": personal_ws["id"],
            "items": [
                {
                    "service_name": nf.service_name,
                    "catalog_id": nf.catalog_id,
                    "category": nf.category,
                    "amount": nf.amount,
                    "currency": nf.currency,
                    "billing_cycle": nf.billing_cycle,
                    "status": "active",
                    "next_renewal_date": nf.suggested_next_renewal_date.isoformat(),
                    "payment_label": "Sanal Kart",
                    "previous_amount": nf.price_hike.previous_amount,
                    "price_changed_at": nf.price_hike.detected_at.isoformat(),
                    "price_history": [p.model_dump(mode="json") for p in nf.price_history],
                }
            ],
        },
    )
    assert bulk.status_code == 201
    nf_sub = bulk.json()["subscriptions"][0]
    assert nf_sub["price_hike"]["increase_percent"] == 53

    # Manual create USD sub at $10 -> PATCH to $15 (+50%, +$60/yr) -> PUT to $12 (clears hike)
    created_usd = client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "workspace_id": personal_ws["id"],
            "service_name": "HikeProbe",
            "category": "Yazılım & AI",
            "amount": 10.0,
            "currency": "USD",
            "billing_cycle": "monthly",
            "status": "active",
            "next_renewal_date": (date.today() + timedelta(days=15)).isoformat(),
            "payment_label": "Sanal Kart",
        },
    ).json()

    patched = client.patch(
        f"/api/subscriptions/{created_usd['id']}",
        headers=headers,
        json={"amount": 15.0},
    )
    assert patched.status_code == 200
    p_data = patched.json()
    assert p_data["previous_amount"] == pytest.approx(10.0)
    assert p_data["price_changed_at"] == date.today().isoformat()
    assert p_data["price_hike"]["increase_percent"] == 50
    assert p_data["price_hike"]["annual_impact"] == pytest.approx(60.0)
    assert len(p_data["price_history"]) == 2

    hikes_resp = client.get(
        f"/api/analytics/price-hikes?workspace_id={personal_ws['id']}", headers=headers
    )
    assert hikes_resp.status_code == 200
    hikes_body = hikes_resp.json()
    assert hikes_body["count"] >= 2
    sub_ids = {item["subscription_id"] for item in hikes_body["items"]}
    assert nf_sub["id"] in sub_ids
    assert created_usd["id"] in sub_ids

    summary_resp = client.get(
        f"/api/analytics/summary?workspace_id={personal_ws['id']}", headers=headers
    )
    assert summary_resp.status_code == 200
    summary_body = summary_resp.json()
    assert summary_body["total_annual_hike_impact_try"] == pytest.approx(
        hikes_body["total_annual_impact_try"]
    )
    assert len(summary_body["price_hikes"]) == hikes_body["count"]

    # Lowering price via PUT clears active price hike while retaining history
    put_lower = client.put(
        f"/api/subscriptions/{created_usd['id']}",
        headers=headers,
        json={"amount": 12.0},
    )
    assert put_lower.status_code == 200
    assert put_lower.json()["price_hike"] is None
    assert put_lower.json()["previous_amount"] is None
    assert len(put_lower.json()["price_history"]) == 3

    client.delete(f"/api/subscriptions/{nf_sub['id']}", headers=headers)
    client.delete(f"/api/subscriptions/{created_usd['id']}", headers=headers)


def test_background_sync_if_stale_and_notifications_lifecycle(
    client: TestClient, monkeypatch
):
    from uuid import uuid4
    from app.database import SessionLocal
    from app.models import GoogleOAuthToken
    from app.schemas import ParsedSubscriptionCandidateOut

    reg = client.post(
        "/api/auth/register",
        json={
            "email": f"sync_notif_{uuid4().hex[:8]}@loopay.app",
            "full_name": "Sync Tester",
            "password": "TestPassword123!",
        },
    )
    assert reg.status_code == 201
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    workspaces = client.get("/api/workspaces", headers=headers).json()
    personal_ws = next(w for w in workspaces if w["type"] == "personal")

    # Seed existing active Google One / Gemini at 219.99 TRY and Spotify at 59.99 TRY
    sub_g1 = client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "workspace_id": personal_ws["id"],
            "service_name": "Google One / Gemini",
            "catalog_id": "google_one",
            "category": "Yapay Zeka",
            "amount": 219.99,
            "currency": "TRY",
            "billing_cycle": "monthly",
            "status": "active",
            "next_renewal_date": (date.today() + timedelta(days=10)).isoformat(),
            "payment_label": "Sanal Kart",
        },
    ).json()
    sub_sp = client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "workspace_id": personal_ws["id"],
            "service_name": "Spotify",
            "catalog_id": "spotify",
            "category": "Müzik",
            "amount": 59.99,
            "currency": "TRY",
            "billing_cycle": "monthly",
            "status": "active",
            "next_renewal_date": (date.today() + timedelta(days=12)).isoformat(),
            "payment_label": "Sanal Kart",
        },
    ).json()

    db = SessionLocal()
    try:
        db.merge(
            GoogleOAuthToken(
                user_id=user_id,
                google_sub=f"sub-{user_id}",
                access_token="valid-token",
                refresh_token="valid-refresh",
                scopes="openid https://www.googleapis.com/auth/gmail.readonly",
                last_gmail_sync_at=None,
            )
        )
        db.commit()
    finally:
        db.close()

    paid_dt = date.today() - timedelta(days=2)
    fake_candidates = [
        ParsedSubscriptionCandidateOut(
            service_name="Google One / Gemini",
            amount=299.99,
            currency="TRY",
            detected_date=paid_dt,
            suggested_next_renewal_date=paid_dt + timedelta(days=30),
            billing_cycle="monthly",
            confidence="high",
            catalog_id="google_one",
            category="Yapay Zeka",
            cancel_url="https://one.google.com/settings",
            icon_key="google",
            brand_color="#4285F4",
            logo_slug="google",
            domain="one.google.com",
            from_address="payments-noreply@google.com",
            source_subject="Google Play Sipariş Makbuzunuz",
            source_excerpt="Google AI Pro 299,99 TL",
            occurrences_count=1,
            detection_reason="explicit_subscription",
            last_paid_date=paid_dt,
        ),
        ParsedSubscriptionCandidateOut(
            service_name="Spotify",
            amount=59.99,
            currency="TRY",
            detected_date=paid_dt,
            suggested_next_renewal_date=paid_dt + timedelta(days=30),
            billing_cycle="monthly",
            confidence="high",
            catalog_id="spotify",
            category="Müzik",
            cancel_url="https://www.spotify.com/account/",
            icon_key="spotify",
            brand_color="#1DB954",
            logo_slug="spotify",
            domain="spotify.com",
            from_address="no-reply@spotify.com",
            source_subject="Spotify Makbuzunuz",
            source_excerpt="Spotify 59,99 TL",
            occurrences_count=1,
            detection_reason="explicit_subscription",
            last_paid_date=paid_dt,
        ),
    ]

    monkeypatch.setattr("app.gmail_sync.build_gmail_credentials", lambda row, session: object())
    monkeypatch.setattr(
        "app.gmail_sync.fetch_and_scan_gmail",
        lambda creds, max_results=30, query=None: (5, fake_candidates),
    )

    # 1. Initial stale sync detects hike on Google One / Gemini
    sync1 = client.post("/api/import/sync-if-stale", headers=headers)
    assert sync1.status_code == 200
    s1 = sync1.json()
    assert s1["synced"] is True
    assert s1["skipped"] is False
    assert s1["hikes_detected"] == 1
    assert s1["updated_subscription_ids"] == [sub_g1["id"]]
    assert s1["last_gmail_sync_at"] is not None

    # Verify subscription updated in DB
    updated_g1 = client.get(f"/api/subscriptions/{sub_g1['id']}", headers=headers).json()
    assert updated_g1["amount"] == pytest.approx(299.99)
    assert updated_g1["previous_amount"] == pytest.approx(219.99)
    assert updated_g1["price_hike"]["increase_percent"] == 36

    # Unchanged Spotify was not modified
    unchanged_sp = client.get(f"/api/subscriptions/{sub_sp['id']}", headers=headers).json()
    assert unchanged_sp["amount"] == pytest.approx(59.99)
    assert unchanged_sp["price_hike"] is None

    # 2. Immediate repeat sync-if-stale skips as fresh (< 24h)
    sync2 = client.post("/api/import/sync-if-stale", headers=headers)
    assert sync2.status_code == 200
    assert sync2.json()["synced"] is False
    assert sync2.json()["skipped"] is True
    assert sync2.json()["reason"] == "fresh"

    # 3. Forced sync runs without creating duplicate notifications
    sync3 = client.post("/api/import/sync-if-stale?force=true", headers=headers)
    assert sync3.status_code == 200
    assert sync3.json()["synced"] is True
    assert sync3.json()["hikes_detected"] == 0

    # 4. Notifications list & mark read / read-all
    notifs = client.get("/api/notifications", headers=headers)
    assert notifs.status_code == 200
    n_body = notifs.json()
    assert n_body["unread_count"] == 1
    assert len(n_body["items"]) == 1
    item = n_body["items"][0]
    assert item["type"] == "price_hike"
    assert item["title"] == "Zam Tespit Edildi: Google One / Gemini"
    assert "₺219,99 → ₺299,99" in item["message"]
    assert "+%36" in item["message"]
    assert "+₺960" in item["message"]
    assert item["subscription_id"] == sub_g1["id"]
    assert item["is_read"] is False

    read_one = client.post(f"/api/notifications/{item['id']}/read", headers=headers)
    assert read_one.status_code == 200
    assert read_one.json()["is_read"] is True

    read_all = client.post("/api/notifications/read-all", headers=headers)
    assert read_all.status_code == 200
    assert read_all.json()["updated_count"] == 0

    final_notifs = client.get("/api/notifications", headers=headers).json()
    assert final_notifs["unread_count"] == 0


def test_live_fx_rates_caching_and_fallback(client: TestClient, monkeypatch):
    from types import SimpleNamespace
    import httpx
    from app.fx_service import DEFAULT_FALLBACK_RATES, get_fx_snapshot, reset_fx_cache

    reset_fx_cache()
    fetch_calls = {"count": 0}

    def _fake_fx_get(url, timeout=3.0):
        assert timeout == 3.0
        fetch_calls["count"] += 1
        return SimpleNamespace(
            status_code=200,
            raise_for_status=lambda: None,
            json=lambda: {"rates": {"TRY": 42.0, "EUR": 0.90, "GBP": 0.78}},
        )

    monkeypatch.setattr("app.fx_service.httpx.get", _fake_fx_get)

    try:
        r1 = client.get("/api/fx/rates")
        assert r1.status_code == 200
        d1 = r1.json()
        assert d1["TRY"] == 1.0
        assert d1["USD"] == pytest.approx(42.0)
        assert d1["EUR"] == pytest.approx(46.6667, rel=1e-3)
        assert d1["GBP"] == pytest.approx(53.8462, rel=1e-3)
        assert d1["source"] == "live"
        assert d1["updated_at"] is not None

        # Second call hits 6h in-memory cache (no second HTTP call)
        r2 = client.get("/api/fx/rates")
        assert r2.status_code == 200
        assert fetch_calls["count"] == 1

        # Backend subscription + analytics calculations use the live FX rates
        demo = client.post("/api/auth/demo").json()
        headers = {"Authorization": f"Bearer {demo['access_token']}"}
        ws_list = client.get("/api/workspaces", headers=headers).json()
        personal_ws = next(w for w in ws_list if w["type"] == "personal")

        sub = client.post(
            "/api/subscriptions",
            headers=headers,
            json={
                "workspace_id": personal_ws["id"],
                "service_name": "FX Probe",
                "category": "Yazılım & AI",
                "amount": 10.0,
                "currency": "USD",
                "billing_cycle": "monthly",
                "status": "active",
                "next_renewal_date": (date.today() + timedelta(days=10)).isoformat(),
                "payment_label": "Sanal Kart",
            },
        ).json()
        assert sub["amount_try"] == pytest.approx(420.0)
        client.delete(f"/api/subscriptions/{sub['id']}", headers=headers)

        summary = client.get(
            f"/api/analytics/summary?workspace_id={personal_ws['id']}", headers=headers
        ).json()
        assert summary["exchange_rates"]["USD"] == pytest.approx(42.0)
        assert summary["exchange_rates"]["source"] == "live"
        assert summary["exchange_rates"]["GBP"] == pytest.approx(53.8462, rel=1e-3)

        # Timeout/network outage falls back to last cached live rates cleanly
        def _failing_fx_get(url, timeout=3.0):
            raise httpx.ConnectTimeout("timeout")

        monkeypatch.setattr("app.fx_service.httpx.get", _failing_fx_get)
        snap_cached_fb = get_fx_snapshot(force_refresh=True)
        assert snap_cached_fb.source == "fallback"
        assert snap_cached_fb.rates["USD"] == pytest.approx(42.0)

        # Cold start outage falls back to DEFAULT_FALLBACK_RATES without crashing
        reset_fx_cache()
        r_cold_fb = client.get("/api/fx/rates")
        assert r_cold_fb.status_code == 200
        d_fb = r_cold_fb.json()
        assert d_fb["source"] == "fallback"
        assert d_fb["USD"] == pytest.approx(DEFAULT_FALLBACK_RATES["USD"])
        assert d_fb["EUR"] == pytest.approx(DEFAULT_FALLBACK_RATES["EUR"])
        assert d_fb["GBP"] == pytest.approx(DEFAULT_FALLBACK_RATES["GBP"])
    finally:
        reset_fx_cache()


def test_gmail_turkish_receipts_html_pagination_and_diagnostic_logging(monkeypatch, caplog):
    import base64
    import logging
    from types import SimpleNamespace
    from app.smart_import import (
        _extract_amount,
        fetch_and_scan_gmail,
        parse_gmail_messages,
    )

    # 1. Currency regex matrix (Turkish + international + negative guards)
    assert _extract_amount("Toplam: ₺32,99") == pytest.approx((32.99, "TRY"))
    assert _extract_amount("Ödenen tutar: 32,99 ₺") == pytest.approx((32.99, "TRY"))
    assert _extract_amount("32,99 TL ödendi") == pytest.approx((32.99, "TRY"))
    assert _extract_amount("TL 32,99 tahsil edildi") == pytest.approx((32.99, "TRY"))
    assert _extract_amount("TRY 32.99") == pytest.approx((32.99, "TRY"))
    assert _extract_amount("32.99 TRY") == pytest.approx((32.99, "TRY"))
    assert _extract_amount("Price: $5.99/mo") == pytest.approx((5.99, "USD"))
    assert _extract_amount("Total €9.99") == pytest.approx((9.99, "EUR"))
    assert _extract_amount("Charged USD 20.00") == pytest.approx((20.00, "USD"))
    assert _extract_amount("HTML 5 specification banner") is None
    assert _extract_amount("Try 30 days free with your device") is None

    def _b64(text: str) -> str:
        return base64.urlsafe_b64encode(text.encode("utf-8")).decode("ascii")

    # 2. Turkish HTML receipts + body-merchant resolution + skip diagnostics
    secret_body_marker = "CONFIDENTIAL_SECRET_BODY_LINE_SHOULD_NOT_LOG"
    ref_today = date(2026, 12, 6)

    messages = [
        # Spotify Premium Öğrenci (empty text/plain + multipart text/html only)
        {
            "id": "m-spotify-student",
            "snippet": "",
            "payload": {
                "headers": [
                    {"name": "From", "value": "Spotify <no-reply@spotify.com>"},
                    {"name": "Subject", "value": "Spotify makbuzun"},
                    {"name": "Date", "value": "Tue, 24 Nov 2026 10:00:00 +0000"},
                ],
                "mimeType": "multipart/alternative",
                "parts": [
                    {"mimeType": "text/plain", "body": {"data": _b64("   ")}},
                    {
                        "mimeType": "text/html",
                        "body": {
                            "data": _b64(
                                "<html><head><style>.p{color:#000}</style></head><body>"
                                "<h1>Spotify Premium Öğrenci</h1>"
                                "<table><tr><td>Plan</td><td>Spotify Premium Öğrenci</td></tr>"
                                "<tr><td>Toplam (KDV dahil):</td><td>₺32,99</td></tr></table>"
                                "</body></html>"
                            )
                        },
                    },
                ],
            },
        },
        # Exact duplicate of Spotify Student on same date & amount (counted in skipped_reasons['duplicate'])
        {
            "id": "m-spotify-student-dup",
            "snippet": "",
            "payload": {
                "headers": [
                    {"name": "From", "value": "Spotify <no-reply@spotify.com>"},
                    {"name": "Subject", "value": "Spotify makbuzun"},
                    {"name": "Date", "value": "Tue, 24 Nov 2026 10:05:00 +0000"},
                ],
                "mimeType": "text/html",
                "body": {"data": _b64("<p>Spotify Premium Öğrenci Toplam: 32,99 TL</p>")},
            },
        },
        # Apple.com/bill receipt whose body contains YouTube Premium (NOT misclassified as iCloud+)
        {
            "id": "m-apple-yt",
            "snippet": "",
            "payload": {
                "headers": [
                    {"name": "From", "value": "Apple <no_reply@email.apple.com>"},
                    {"name": "Subject", "value": "Apple.com/bill Faturanız"},
                    {"name": "Date", "value": "Wed, 25 Nov 2026 12:00:00 +0000"},
                ],
                "mimeType": "text/html",
                "body": {
                    "data": _b64(
                        "<table><tr><td>Apple.com/bill</td><td>YouTube Premium Bireysel</td></tr>"
                        "<tr><td>Tutar</td><td>TRY 79.99</td></tr></table>"
                    )
                },
            },
        },
        # Google Play Turkish HTML receipt with Öğe: Netflix and prefix TL format
        {
            "id": "m-gplay-nf",
            "snippet": "",
            "payload": {
                "headers": [
                    {"name": "From", "value": "Google Play <googleplay-noreply@google.com>"},
                    {"name": "Subject", "value": "Google Play Sipariş Makbuzunuz"},
                    {"name": "Date", "value": "Thu, 26 Nov 2026 12:00:00 +0000"},
                ],
                "mimeType": "text/html",
                "body": {
                    "data": _b64(
                        "<p>Öğe: Netflix (Aylık abonelik)<br/>Toplam: TL 229,99</p>"
                    )
                },
            },
        },
        # Skipped: no_amount_found (contains secret body text that MUST NOT appear in logs)
        {
            "id": "m-no-amt",
            "snippet": "",
            "payload": {
                "headers": [
                    {"name": "From", "value": "Notion <notify@notion.so>"},
                    {"name": "Subject", "value": "Faturanız hazır"},
                    {"name": "Date", "value": "Fri, 27 Nov 2026 12:00:00 +0000"},
                ],
                "mimeType": "text/html",
                "body": {
                    "data": _b64(f"<p>Faturanız hesabınızda görüntülendi. {secret_body_marker}</p>")
                },
            },
        },
        # Skipped: unknown_merchant (generic consumer webmail with receipt & amount)
        {
            "id": "m-unknown",
            "snippet": "",
            "payload": {
                "headers": [
                    {"name": "From", "value": "Arkadaş <sender@gmail.com>"},
                    {"name": "Subject", "value": "Makbuz örneği"},
                    {"name": "Date", "value": "Sat, 28 Nov 2026 12:00:00 +0000"},
                ],
                "mimeType": "text/plain",
                "body": {"data": _b64("Ödeme makbuzu Toplam: 50,00 TL")},
            },
        },
    ]

    with caplog.at_level(logging.INFO, logger="app.smart_import"):
        fetched_count, candidates = parse_gmail_messages(messages, ref_today=ref_today)

    assert fetched_count == len(messages)
    by_id = {c.catalog_id: c for c in candidates}
    assert set(by_id.keys()) == {"spotify", "youtube_premium", "netflix"}
    assert by_id["spotify"].amount == pytest.approx(32.99)
    assert by_id["spotify"].currency == "TRY"
    assert by_id["youtube_premium"].amount == pytest.approx(79.99)
    assert by_id["youtube_premium"].currency == "TRY"
    assert by_id["netflix"].amount == pytest.approx(229.99)
    assert by_id["netflix"].currency == "TRY"

    summary_logs = [rec.message for rec in caplog.records if "Gmail scan summary:" in rec.message]
    assert len(summary_logs) == 1
    log_msg = summary_logs[0]
    assert "fetched_count=6" in log_msg
    assert "parsed_count=3" in log_msg
    assert "no_amount_found" in log_msg
    assert "unknown_merchant" in log_msg
    assert "duplicate" in log_msg
    assert "skipped_samples" not in log_msg
    assert "notion.so" not in log_msg
    assert "Faturanız hazır" not in log_msg
    assert "sender@gmail.com" not in log_msg
    assert "Makbuz örneği" not in log_msg
    assert secret_body_marker not in log_msg

    # 3. Verify multi-page nextPageToken pagination up to cap in fetch_and_scan_gmail
    msg_map = {m["id"]: m for m in messages[:4]}
    seen_page_tokens: list[str | None] = []

    class _PagedExec:
        def __init__(self, payload):
            self._payload = payload

        def execute(self):
            return self._payload

    class _PagedMessagesResource:
        def list(self, userId, q, maxResults, pageToken=None):
            seen_page_tokens.append(pageToken)
            assert maxResults <= 100
            if pageToken is None:
                return _PagedExec(
                    {"messages": [{"id": "m-spotify-student"}], "nextPageToken": "page-2"}
                )
            return _PagedExec(
                {
                    "messages": [
                        {"id": "m-apple-yt"},
                        {"id": "m-gplay-nf"},
                    ]
                }
            )

        def get(self, userId, id, format):
            assert format == "full"
            return _PagedExec(msg_map[id])

    class _PagedGmailService:
        def users(self):
            return SimpleNamespace(messages=lambda: _PagedMessagesResource())

    monkeypatch.setattr(
        "app.smart_import.build",
        lambda api_name, version, credentials, cache_discovery=False: _PagedGmailService(),
    )

    paged_fetched, paged_candidates = fetch_and_scan_gmail(object(), max_results=200)
    assert seen_page_tokens == [None, "page-2"]
    assert paged_fetched == 3
    assert {c.catalog_id for c in paged_candidates} == {"spotify", "youtube_premium", "netflix"}


def test_gmail_rejects_marketing_legal_upsell_and_unrealistic_amounts(caplog):
    import base64
    import logging
    from app.smart_import import GMAIL_SUBSCRIPTION_QUERY, parse_gmail_messages

    assert "-from:insideapple.apple.com" in GMAIL_SUBSCRIPTION_QUERY
    assert "-from:legal.spotify.com" not in GMAIL_SUBSCRIPTION_QUERY

    def _b64(text: str) -> str:
        return base64.urlsafe_b64encode(text.encode("utf-8")).decode("ascii")

    def _msg(msg_id: str, sender: str, subject: str, body: str, html_mode: bool = False) -> dict:
        return {
            "id": msg_id,
            "snippet": "",
            "payload": {
                "headers": [
                    {"name": "From", "value": sender},
                    {"name": "Subject", "value": subject},
                    {"name": "Date", "value": "Thu, 03 Dec 2026 10:00:00 +0000"},
                ],
                "mimeType": "text/html" if html_mode else "text/plain",
                "body": {"data": _b64(body)},
            },
        }

    ref_today = date(2026, 12, 6)
    messages = [
        # 1. Apple marketing newsletter (news@insideapple.apple.com) -> BLOCKED
        _msg(
            "fp-insideapple",
            "Apple <news@insideapple.apple.com>",
            "Karşınızda yeni seri iPhone",
            "Yeni cihazlar 89.999 TL fiyatla. Fatura benzeri sayı tuzakları içerse bile reddedilmeli.",
        ),
        # 2. Spotify legal update (no-reply@legal.spotify.com) -> BLOCKED
        _msg(
            "fp-legal-spotify",
            "Spotify <no-reply@legal.spotify.com>",
            "Kullanım Koşulları ve Gizlilik Politikası yapılacak değişiklikler",
            "Spotify abonelik planı 59,99 TL hakkında gizlilik politikası güncellemesi.",
        ),
        # 3. Apple storage upsell -> BLOCKED
        _msg(
            "fp-icloud-upsell",
            "Apple <no_reply@email.apple.com>",
            "iCloud saklama alanınız dolmak üzere",
            "Depolama alanınız doldu. 200 GB'a yükseltin — 129,99 TL ödeyin.",
        ),
        # 4. Prefix blocklist senders (marketing@, newsletter@, updates@, info@) -> BLOCKED
        _msg(
            "fp-marketing",
            "Spotify <marketing@spotify.com>",
            "Özel kampanya %50 indirim",
            "Makbuz örneği Toplam: 29,99 TL",
        ),
        _msg(
            "fp-newsletter",
            "Netflix <newsletter@netflix.com>",
            "Bu ayın öne çıkanları",
            "Fatura özeti 229,99 TL",
        ),
        _msg(
            "fp-updates",
            "Figma <updates@figma.com>",
            "Introducing Figma AI",
            "Subscription billing statement: $15.00",
        ),
        _msg(
            "fp-info-generic",
            "RandomSaaS <info@randomsaas.com>",
            "Monthly digest",
            "Invoice receipt Total: $19.00",
        ),
        # 5. English legal/upsell/promo notices from non-blocked sender -> BLOCKED
        _msg(
            "fp-en-legal",
            "Spotify <no-reply@spotify.com>",
            "Changes to our Terms of Service & Privacy Policy",
            "Review our privacy policy statement. 59.99 TRY",
        ),
        _msg(
            "fp-en-upsell",
            "Google One <googleplay-noreply@google.com>",
            "Storage is almost full — Upgrade now",
            "Upgrade now to 2 TB. Statement total: 69,99 TL",
        ),
        _msg(
            "fp-en-trial",
            "Spotify <no-reply@spotify.com>",
            "Introducing HiFi — Try free today",
            "Your payment option after trial: $9.99",
        ),
        # 6. Unrealistic standalone price for monthly consumer music service -> BLOCKED
        _msg(
            "fp-unrealistic-spotify",
            "Spotify <no-reply@spotify.com>",
            "Spotify makbuzun",
            "<p>Spotify Premium abonelik makbuzu<br/>Toplam: 9999 TL</p>",
            html_mode=True,
        ),
        # 7. Real Spotify Premium Öğrenci receipt -> ACCEPTED
        _msg(
            "ok-spotify-student",
            "Spotify <no-reply@spotify.com>",
            "Spotify makbuzun",
            "<table><tr><td>Spotify Premium Öğrenci</td><td>32,99 TL</td></tr>"
            "<tr><td>Toplam (KDV dahil):</td><td>₺32,99</td></tr></table>",
            html_mode=True,
        ),
        # 8. Real corporate AWS statement ($1,250.00) -> ACCEPTED
        _msg(
            "ok-aws-corp",
            "Amazon Web Services <aws-billing@amazon.com>",
            "AWS Billing Statement",
            "<p>Amazon Web Services Enterprise Billing Statement.<br/>Total: $1,250.00</p>",
            html_mode=True,
        ),
    ]

    with caplog.at_level(logging.INFO, logger="app.smart_import"):
        scanned, candidates = parse_gmail_messages(messages, ref_today=ref_today)

    assert scanned == len(messages)
    by_id = {c.catalog_id: c for c in candidates}
    assert set(by_id.keys()) == {"spotify", "aws"}
    assert by_id["spotify"].amount == pytest.approx(32.99)
    assert by_id["spotify"].currency == "TRY"
    assert by_id["aws"].amount == pytest.approx(1250.00)
    assert by_id["aws"].currency == "USD"

    summary_logs = [rec.message for rec in caplog.records if "Gmail scan summary:" in rec.message]
    assert len(summary_logs) == 1
    assert "blocked_sender" in summary_logs[0]
    assert "non_receipt_notice" in summary_logs[0]
    assert "unrealistic_amount" in summary_logs[0]


def test_gmail_price_change_notices_extract_new_and_previous_prices():
    import base64
    from app.smart_import import parse_gmail_messages

    def _b64(text: str) -> str:
        return base64.urlsafe_b64encode(text.encode("utf-8")).decode("ascii")

    def _msg(msg_id: str, sender: str, subject: str, body: str, date_hdr: str = "Thu, 03 Dec 2026 10:00:00 +0000") -> dict:
        return {
            "id": msg_id,
            "snippet": "",
            "payload": {
                "headers": [
                    {"name": "From", "value": sender},
                    {"name": "Subject", "value": subject},
                    {"name": "Date", "value": date_hdr},
                ],
                "mimeType": "text/plain",
                "body": {"data": _b64(body)},
            },
        }

    ref_today = date(2026, 12, 6)
    messages = [
        # 1. Real Spotify Turkish price-change notice from no-reply@legal.spotify.com -> ACCEPTED (60.0 TRY, prev 55.0)
        _msg(
            "pc-spotify-tr",
            "Spotify <no-reply@legal.spotify.com>",
            "Spotify Premium abonelik ücretinde yapılacak değişiklikler",
            "Merhaba, Aylık ₺55,00 olan üyelik fiyatın Kasım ayındaki fatura tarihinden itibaren aylık ₺60,00 olarak değişecek.",
            "Tue, 24 Nov 2026 10:00:00 +0000",
        ),
        # 2. English price-change notice from legal@netflix.com -> ACCEPTED (17.99 USD, prev 15.49)
        _msg(
            "pc-netflix-en",
            "Netflix <legal@netflix.com>",
            "Changes to your Netflix membership price",
            "Your monthly membership price will change from $15.49 to $17.99 starting on your next billing date.",
            "Wed, 25 Nov 2026 10:00:00 +0000",
        ),
        # 3. Single-price Turkish renewal notice -> ACCEPTED (79.99 TRY, no hike)
        _msg(
            "pc-yt-single",
            "YouTube <no-reply@youtube.com>",
            "YouTube Premium plan fiyatın güncellendi",
            "YouTube Premium plan fiyatın fatura tarihinden itibaren 79,99 TL olacak.",
            "Thu, 26 Nov 2026 10:00:00 +0000",
        ),
        # 4. Generic legal policy update without price-change notice -> BLOCKED
        _msg(
            "pc-legal-generic",
            "Spotify <no-reply@legal.spotify.com>",
            "Kullanım Koşulları ve Gizlilik Politikası yapılacak değişiklikler",
            "Gizlilik Politikası metnimizi güncelledik. Detaylar için sitemizi ziyaret edin.",
        ),
        # 5. Price-change wording with stray numbers without currency symbol/code -> BLOCKED
        _msg(
            "pc-no-currency",
            "Spotify <no-reply@legal.spotify.com>",
            "Üyelik fiyatın hakkında bilgilendirme",
            "Aylık 55 olan üyelik fiyatın Kasım ayındaki fatura tarihinden itibaren 60 olarak değişecek.",
        ),
    ]

    scanned, candidates = parse_gmail_messages(messages, ref_today=ref_today)
    assert scanned == len(messages)
    by_id = {c.catalog_id: c for c in candidates}
    assert set(by_id.keys()) == {"spotify", "netflix", "youtube_premium"}

    sp = by_id["spotify"]
    assert sp.amount == pytest.approx(60.0)
    assert sp.currency == "TRY"
    assert sp.price_hike is not None
    assert sp.price_hike.previous_amount == pytest.approx(55.0)
    assert sp.price_hike.current_amount == pytest.approx(60.0)
    assert sp.price_hike.increase_percent == 9
    assert len(sp.price_history) == 2
    assert sp.price_history[0].amount == pytest.approx(55.0)
    assert sp.price_history[1].amount == pytest.approx(60.0)

    nf = by_id["netflix"]
    assert nf.amount == pytest.approx(17.99)
    assert nf.currency == "USD"
    assert nf.price_hike is not None
    assert nf.price_hike.previous_amount == pytest.approx(15.49)
    assert nf.price_hike.current_amount == pytest.approx(17.99)

    yt = by_id["youtube_premium"]
    assert yt.amount == pytest.approx(79.99)
    assert yt.currency == "TRY"
    assert yt.price_hike is None


def test_shared_plan_splitting_crud_analytics_hikes_and_export_import(client: TestClient):
    from uuid import uuid4

    reg = client.post(
        "/api/auth/register",
        json={
            "email": f"shared_split_{uuid4().hex[:8]}@loopay.app",
            "full_name": "Shared Plan Tester",
            "password": "TestPassword123!",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    workspaces = client.get("/api/workspaces", headers=headers).json()
    personal_ws = next(w for w in workspaces if w["type"] == "personal")

    # 1. Validation bounds: shared_count must be between 1 and 20
    for bad_count in (0, 21):
        bad_resp = client.post(
            "/api/subscriptions",
            headers=headers,
            json={
                "workspace_id": personal_ws["id"],
                "service_name": "Spotify Aile",
                "category": "Müzik",
                "amount": 200.0,
                "currency": "TRY",
                "billing_cycle": "monthly",
                "shared_count": bad_count,
                "status": "active",
                "next_renewal_date": (date.today() + timedelta(days=3)).isoformat(),
                "payment_label": "Sanal Kart",
            },
        )
        assert bad_resp.status_code == 422

    # 2. Create a shared 4-person TRY subscription (original amount = 200.0, share = 50.0)
    create_resp = client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "workspace_id": personal_ws["id"],
            "service_name": "Netflix Aile",
            "category": "Yayın & Medya",
            "amount": 200.0,
            "currency": "TRY",
            "billing_cycle": "monthly",
            "shared_count": 4,
            "status": "active",
            "next_renewal_date": (date.today() + timedelta(days=3)).isoformat(),
            "payment_label": "Sanal Kart",
        },
    )
    assert create_resp.status_code == 201
    nf = create_resp.json()
    assert nf["amount"] == pytest.approx(200.0)
    assert nf["shared_count"] == 4
    assert nf["amount_try"] == pytest.approx(50.0)
    assert nf["monthly_equivalent_try"] == pytest.approx(50.0)

    # 3. Verify analytics totals use personal share (50 TRY/mo, 600 TRY/yr, 50 TRY upcoming 7d)
    summary = client.get(
        f"/api/analytics/summary?workspace_id={personal_ws['id']}", headers=headers
    ).json()
    assert summary["monthly_total_try"] == pytest.approx(50.0)
    assert summary["annual_total_try"] == pytest.approx(600.0)
    assert summary["upcoming_7_days_total_try"] == pytest.approx(50.0)
    assert summary["by_currency"][0]["original_monthly_total"] == pytest.approx(50.0)

    # 4. Manual price hike (200 -> 240 with shared_count=4 => user share goes 50 -> 60, +120 TRY/year)
    patch_resp = client.patch(
        f"/api/subscriptions/{nf['id']}",
        headers=headers,
        json={"amount": 240.0},
    )
    assert patch_resp.status_code == 200
    updated_nf = patch_resp.json()
    assert updated_nf["amount"] == pytest.approx(240.0)
    assert updated_nf["shared_count"] == 4
    assert updated_nf["monthly_equivalent_try"] == pytest.approx(60.0)
    assert updated_nf["price_hike"] is not None
    assert updated_nf["price_hike"]["previous_amount"] == pytest.approx(50.0)
    assert updated_nf["price_hike"]["current_amount"] == pytest.approx(60.0)
    assert updated_nf["price_hike"]["increase_amount"] == pytest.approx(10.0)
    assert updated_nf["price_hike"]["increase_percent"] == 20
    assert updated_nf["price_hike"]["annual_impact"] == pytest.approx(120.0)

    # 5. CSV & JSON export preserve original amount + shared_count
    csv_export = client.get(
        f"/api/subscriptions/export?workspace_id={personal_ws['id']}&format=csv",
        headers=headers,
    )
    assert csv_export.status_code == 200
    assert "shared_count" in csv_export.text
    assert ",4," in csv_export.text

    json_export = client.get(
        f"/api/subscriptions/export?workspace_id={personal_ws['id']}&format=json",
        headers=headers,
    )
    assert json_export.status_code == 200
    assert '"shared_count": 4' in json_export.text

    # 6. Import via CSV (both explicit shared_count=3 and omitted column defaulting to 1)
    imp_resp = client.post(
        f"/api/subscriptions/import?workspace_id={personal_ws['id']}",
        headers=headers,
        json={
            "csv_content": (
                "service_name,category,amount,currency,billing_cycle,shared_count,status,next_renewal_date,payment_label\n"
                f"YouTube Aile,Yayın & Medya,150.0,TRY,monthly,3,active,{(date.today() + timedelta(days=10)).isoformat()},Sanal Kart\n"
                f"Mubi,Yayın & Medya,90.0,TRY,monthly,,active,{(date.today() + timedelta(days=12)).isoformat()},Sanal Kart\n"
            )
        },
    )
    assert imp_resp.status_code == 200
    assert imp_resp.json()["imported_count"] == 2

    all_subs = client.get(
        f"/api/subscriptions?workspace_id={personal_ws['id']}", headers=headers
    ).json()
    by_name = {s["service_name"]: s for s in all_subs}
    assert by_name["YouTube Aile"]["shared_count"] == 3
    assert by_name["YouTube Aile"]["amount"] == pytest.approx(150.0)
    assert by_name["YouTube Aile"]["monthly_equivalent_try"] == pytest.approx(50.0)
    assert by_name["Mubi"]["shared_count"] == 1
    assert by_name["Mubi"]["monthly_equivalent_try"] == pytest.approx(90.0)


def test_bulk_create_preserves_trial_dates_and_excludes_from_monthly_total(client: TestClient):
    from uuid import uuid4

    email = f"trial_bulk_{uuid4().hex[:8]}@loopay.app"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": "Trial Bulk Tester", "password": "TestPassword123!"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    workspaces = client.get("/api/workspaces", headers=headers).json()
    personal_ws = next(w for w in workspaces if w["type"] == "personal")

    start_iso = (date.today() - timedelta(days=4)).isoformat()
    end_iso = (date.today() + timedelta(days=10)).isoformat()

    bulk_resp = client.post(
        "/api/subscriptions/bulk",
        headers=headers,
        json={
            "workspace_id": personal_ws["id"],
            "items": [
                {
                    "service_name": "Google One / Gemini",
                    "catalog_id": "google_one",
                    "category": "Yapay Zeka",
                    "amount": 219.99,
                    "currency": "TRY",
                    "billing_cycle": "monthly",
                    "status": "trial",
                    "next_renewal_date": end_iso,
                    "trial_start_date": start_iso,
                    "trial_end_date": end_iso,
                    "payment_label": "Sanal Kart",
                }
            ],
        },
    )
    assert bulk_resp.status_code == 201
    created = bulk_resp.json()["subscriptions"][0]
    assert created["status"] == "trial"
    assert created["billing_cycle"] == "monthly"
    assert created["trial_start_date"] == start_iso
    assert created["trial_end_date"] == end_iso
    assert created["next_renewal_date"] == end_iso
    assert created["monthly_equivalent_try"] == pytest.approx(0.0)

    summary = client.get(
        f"/api/analytics/summary?workspace_id={personal_ws['id']}", headers=headers
    ).json()
    assert summary["trial_count"] == 1
    assert summary["monthly_total_try"] == pytest.approx(0.0)
    assert summary["post_trial_monthly_exposure_try"] == pytest.approx(219.99)


def test_active_renewal_auto_rollover_clamping_and_status_isolation(client: TestClient):
    from uuid import uuid4
    from app.database import SessionLocal
    from app.models import Subscription
    from app.serializers import advance_renewal_date

    # 1. Pure helper edge cases (month-end clamping, Dec->Jan, multi-month, yearly, weekly, quarterly)
    assert advance_renewal_date(date(2026, 12, 5), "monthly", today=date(2026, 12, 6)) == date(2027, 1, 5)
    assert advance_renewal_date(date(2026, 1, 31), "monthly", today=date(2026, 2, 1)) == date(2026, 2, 28)
    assert advance_renewal_date(date(2024, 1, 31), "monthly", today=date(2024, 2, 1)) == date(2024, 2, 29)
    assert advance_renewal_date(date(2026, 1, 31), "monthly", today=date(2026, 3, 15)) == date(2026, 3, 31)
    assert advance_renewal_date(date(2025, 11, 10), "yearly", today=date(2026, 12, 6)) == date(2027, 11, 10)
    assert advance_renewal_date(date(2026, 11, 20), "weekly", today=date(2026, 12, 6)) == date(2026, 12, 11)
    assert advance_renewal_date(date(2026, 8, 31), "quarterly", today=date(2026, 12, 6)) == date(2027, 2, 28)
    assert advance_renewal_date(date(2026, 12, 6), "monthly", today=date(2026, 12, 6)) == date(2026, 12, 6)

    # 2. API persistence: overdue active rolls forward; trial, paused, cancelled stay untouched
    email = f"rollover_{uuid4().hex[:8]}@loopay.app"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": "Rollover Tester", "password": "TestPassword123!"},
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    workspaces = client.get("/api/workspaces", headers=headers).json()
    personal_ws = next(w for w in workspaces if w["type"] == "personal")

    yesterday = date.today() - timedelta(days=1)
    expected_monthly = advance_renewal_date(yesterday, "monthly", today=date.today())
    expected_yearly = advance_renewal_date(date.today() - timedelta(days=5), "yearly", today=date.today())

    created_ids: dict[str, str] = {}
    for name, cyc, st, dt in [
        ("Spotify", "monthly", "active", yesterday),
        ("Domain", "yearly", "active", date.today() - timedelta(days=5)),
        ("Figma Trial", "monthly", "trial", yesterday),
        ("Adobe Paused", "monthly", "paused", yesterday),
        ("Netflix Cancelled", "monthly", "cancelled", yesterday),
    ]:
        res = client.post(
            "/api/subscriptions",
            headers=headers,
            json={
                "workspace_id": personal_ws["id"],
                "service_name": name,
                "category": "Diğer",
                "amount": 100.0,
                "currency": "TRY",
                "billing_cycle": cyc,
                "status": st,
                "next_renewal_date": dt.isoformat(),
                "payment_label": "Sanal Kart",
            },
        )
        assert res.status_code == 201
        created_ids[name] = res.json()["id"]

    listed = client.get(
        f"/api/subscriptions?workspace_id={personal_ws['id']}", headers=headers
    )
    assert listed.status_code == 200
    by_name = {item["service_name"]: item for item in listed.json()}

    assert by_name["Spotify"]["next_renewal_date"] == expected_monthly.isoformat()
    assert by_name["Spotify"]["days_until_renewal"] >= 0
    assert by_name["Domain"]["next_renewal_date"] == expected_yearly.isoformat()
    assert by_name["Domain"]["days_until_renewal"] >= 0

    assert by_name["Figma Trial"]["next_renewal_date"] == yesterday.isoformat()
    assert by_name["Figma Trial"]["days_until_renewal"] == -1
    assert by_name["Adobe Paused"]["next_renewal_date"] == yesterday.isoformat()
    assert by_name["Netflix Cancelled"]["next_renewal_date"] == yesterday.isoformat()

    # Confirm DB persisted the rolled date
    db = SessionLocal()
    try:
        sp_row = db.get(Subscription, created_ids["Spotify"])
        assert sp_row is not None
        assert sp_row.next_renewal_date == expected_monthly
    finally:
        db.close()


def test_notification_engine_preferences_push_tokens_and_patch_routes(client: TestClient):
    from uuid import uuid4
    from app.database import SessionLocal
    from app.notifications_engine import evaluate_user_notifications, send_push_notification
    from app.models import Notification

    email = f"notif_engine_{uuid4().hex[:8]}@loopay.app"
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": "Notif Tester", "password": "TestPassword123!"},
    )
    assert reg.status_code == 201
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    workspaces = client.get("/api/workspaces", headers=headers).json()
    personal_ws = next(w for w in workspaces if w["type"] == "personal")

    # 1. Device push token registration & duplicate upsert
    reg_dev = client.post(
        "/api/notifications/register-device",
        headers=headers,
        json={"token": "ExponentPushToken[abc123456789]", "platform": "expo"},
    )
    assert reg_dev.status_code == 201
    assert reg_dev.json()["platform"] == "expo"
    assert reg_dev.json()["is_active"] is True

    # 2. Seed trial (ends in 2 days), virtual card active (renews in 2 days), and active hike
    trial_end = date.today() + timedelta(days=2)
    res_trial = client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "workspace_id": personal_ws["id"],
            "service_name": "Canva Pro",
            "category": "Tasarım",
            "amount": 199.90,
            "currency": "TRY",
            "billing_cycle": "monthly",
            "status": "trial",
            "next_renewal_date": trial_end.isoformat(),
            "trial_start_date": (date.today() - timedelta(days=5)).isoformat(),
            "trial_end_date": trial_end.isoformat(),
            "payment_label": "Ana Kart",
        },
    )
    assert res_trial.status_code == 201

    res_vcard = client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "workspace_id": personal_ws["id"],
            "service_name": "Spotify",
            "category": "Müzik",
            "amount": 60.0,
            "currency": "TRY",
            "billing_cycle": "monthly",
            "status": "active",
            "next_renewal_date": (date.today() + timedelta(days=2)).isoformat(),
            "payment_label": "Sanal Kart",
            "previous_amount": 50.0,
            "price_changed_at": date.today().isoformat(),
        },
    )
    assert res_vcard.status_code == 201

    # 3. GET /api/notifications evaluates all 4 types with dedup_key protection
    n1 = client.get("/api/notifications", headers=headers)
    assert n1.status_code == 200
    body1 = n1.json()
    assert body1["unread_count"] == 4
    types_seen = {item["type"] for item in body1["items"]}
    assert types_seen == {
        "trial_ending",
        "price_hike",
        "virtual_card_limit",
        "weekly_summary",
    }

    by_type = {item["type"]: item for item in body1["items"]}
    assert "2 gün sonra" in by_type["trial_ending"]["body"]
    assert "₺199,90" in by_type["trial_ending"]["body"]
    assert by_type["trial_ending"]["target_route"] == "/trials"
    assert by_type["price_hike"]["target_route"] == "/insights#zam-dedektoru"
    assert "Sanal Kart" in by_type["virtual_card_limit"]["body"]
    assert by_type["virtual_card_limit"]["target_route"] == "/subscriptions"
    assert by_type["weekly_summary"]["target_route"] == "/calendar"

    # Re-running GET /api/notifications must NOT duplicate any notification
    n2 = client.get("/api/notifications", headers=headers)
    assert n2.status_code == 200
    assert n2.json()["unread_count"] == 4
    assert len(n2.json()["items"]) == 4

    # Direct evaluate_user_notifications & send_push_notification check
    db = SessionLocal()
    try:
        assert evaluate_user_notifications(user_id, db) == []
        notif_row = db.get(Notification, by_type["trial_ending"]["id"])
        assert notif_row is not None
        assert send_push_notification(user_id, notif_row, db=db) == 1
    finally:
        db.close()

    # 4. PATCH read single + PATCH read-all
    patch_one = client.patch(
        f"/api/notifications/{by_type['trial_ending']['id']}/read", headers=headers
    )
    assert patch_one.status_code == 200
    assert patch_one.json()["is_read"] is True

    patch_all = client.patch("/api/notifications/read-all", headers=headers)
    assert patch_all.status_code == 200
    assert patch_all.json()["updated_count"] == 3

    after_read = client.get("/api/notifications", headers=headers).json()
    assert after_read["unread_count"] == 0

    # 5. Preferences GET / PATCH suppress disabled notification types
    prefs_get = client.get("/api/notifications/preferences", headers=headers)
    assert prefs_get.status_code == 200
    assert prefs_get.json()["trial_alerts_enabled"] is True

    prefs_patch = client.patch(
        "/api/notifications/preferences",
        headers=headers,
        json={"trial_alerts_enabled": False, "weekly_summary_enabled": False},
    )
    assert prefs_patch.status_code == 200
    assert prefs_patch.json()["trial_alerts_enabled"] is False
    assert prefs_patch.json()["weekly_summary_enabled"] is False
    assert prefs_patch.json()["price_hike_alerts_enabled"] is True

    # Add a new trial ending tomorrow -> should be suppressed because trial_alerts_enabled is False
    tomorrow = date.today() + timedelta(days=1)
    client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "workspace_id": personal_ws["id"],
            "service_name": "Figma Trial",
            "category": "Tasarım",
            "amount": 15.0,
            "currency": "USD",
            "billing_cycle": "monthly",
            "status": "trial",
            "next_renewal_date": tomorrow.isoformat(),
            "trial_end_date": tomorrow.isoformat(),
            "payment_label": "Ana Kart",
        },
    )
    suppressed = client.get("/api/notifications", headers=headers).json()
    assert not any(
        item["type"] == "trial_ending" and "Figma Trial" in item["title"]
        for item in suppressed["items"]
    )

    # 6. DELETE /api/notifications/register-device removes token
    del_dev = client.request(
        "DELETE",
        "/api/notifications/register-device",
        headers=headers,
        json={"token": "ExponentPushToken[abc123456789]"},
    )
    assert del_dev.status_code == 200
    assert del_dev.json()["removed"] is True


def test_root_health_and_cloud_config(client: TestClient):
    from pathlib import Path

    from app.config import normalize_database_url, parse_cors_origins
    from app.main import _ensure_schema_columns

    # Lightweight root /health endpoint for Render/uptime probes
    root_health = client.get("/health")
    assert root_health.status_code == 200
    assert root_health.json() == {"status": "ok"}

    # Database URL normalization for Neon / Supabase / Render & local SQLite
    assert (
        normalize_database_url("postgres://user:pass@db.example.com:5432/loopay")
        == "postgresql+psycopg://user:pass@db.example.com:5432/loopay"
    )
    assert (
        normalize_database_url("postgresql://user:pass@db.example.com:5432/loopay?sslmode=require")
        == "postgresql+psycopg://user:pass@db.example.com:5432/loopay?sslmode=require"
    )
    assert (
        normalize_database_url("postgresql+psycopg://user:pass@localhost:5432/loopay")
        == "postgresql+psycopg://user:pass@localhost:5432/loopay"
    )
    sqlite_norm = normalize_database_url("sqlite:///./loopay.db")
    assert sqlite_norm.startswith("sqlite:///")
    assert sqlite_norm.endswith("/loopay.db")
    assert Path(sqlite_norm[len("sqlite:///"):]).is_absolute()
    assert normalize_database_url("") == sqlite_norm

    # Dynamic CORS origins parsing
    assert parse_cors_origins(" https://loopay.vercel.app/ , http://localhost:5173/ , https://loopay.vercel.app ") == [
        "https://loopay.vercel.app",
        "http://localhost:5173",
    ]
    assert parse_cors_origins("*") == ["*"]
    assert "http://localhost:5173" in parse_cors_origins("")

    # Startup schema check remains idempotent on existing SQLite DB
    _ensure_schema_columns()


def test_gmail_rate_limit_throttling_backoff_and_429_message(client: TestClient, monkeypatch):
    import base64
    import json
    import threading
    import time as py_time
    from types import SimpleNamespace

    import httpx

    from app.gmail_pipeline import (
        GMAIL_MAX_CONCURRENCY,
        GMAIL_SCAN_MAX_RESULTS,
        GMAIL_SUBSCRIPTION_QUERY,
        fetch_and_scan_gmail,
        parse_gmail_messages,
    )

    assert "newer_than:120d" in GMAIL_SUBSCRIPTION_QUERY
    assert "-category:promotions" in GMAIL_SUBSCRIPTION_QUERY
    assert "-trendyol" in GMAIL_SUBSCRIPTION_QUERY
    assert "from:kick.com" in GMAIL_SUBSCRIPTION_QUERY
    assert "from:xbox.com" in GMAIL_SUBSCRIPTION_QUERY
    assert "üyelik" in GMAIL_SUBSCRIPTION_QUERY

    sleep_calls: list[float] = []
    monkeypatch.setattr("app.gmail_pipeline.time.sleep", lambda s: sleep_calls.append(float(s)))

    def _b64(text: str) -> str:
        return base64.urlsafe_b64encode(text.encode("utf-8")).decode("ascii")

    # Single Kick $5.99 receipt parses cleanly with catalog_id='kick'
    _, kick_candidates = parse_gmail_messages(
        [
            {
                "id": "kick-single-receipt",
                "snippet": "Your Kick subscription receipt $5.99",
                "payload": {
                    "headers": [
                        {"name": "From", "value": "Apple <no_reply@email.apple.com>"},
                        {"name": "Subject", "value": "Apple'dan gelen faturanız"},
                        {"name": "Date", "value": "Thu, 26 Nov 2026 10:00:00 +0000"},
                    ],
                    "mimeType": "text/plain",
                    "body": {
                        "data": _b64(
                            "Fatura özeti: Kick: Live Streaming (Monthly Subscription) $5.99"
                        )
                    },
                },
            }
        ],
        ref_today=date(2026, 12, 7),
    )
    assert len(kick_candidates) == 1
    assert kick_candidates[0].catalog_id == "kick"
    assert kick_candidates[0].service_name == "Kick"
    assert kick_candidates[0].amount == pytest.approx(5.99)
    assert kick_candidates[0].currency == "USD"

    # GMAIL_SCAN_MAX_RESULTS + 20 IDs returned by list, cap restricts messages.get to GMAIL_SCAN_MAX_RESULTS (150)
    all_ids = [f"msg-{i}" for i in range(GMAIL_SCAN_MAX_RESULTS + 20)]
    fetched_ids: list[str] = []
    attempts: dict[str, int] = {}
    active_lock = threading.Lock()
    active_count = 0
    max_active_seen = 0

    def _fake_rate_limit_http_error(msg_id: str) -> httpx.HTTPStatusError:
        req = httpx.Request("GET", f"https://gmail.googleapis.com/gmail/v1/users/me/messages/{msg_id}")
        resp = httpx.Response(
            403,
            json={
                "error": {
                    "code": 403,
                    "message": "Quota exceeded for quota metric 'Total Query Cost' and limit 'Units per minute per user'.",
                    "errors": [{"reason": "rateLimitExceeded", "domain": "usageLimits"}],
                }
            },
            request=req,
        )
        return httpx.HTTPStatusError("403 rateLimitExceeded", request=req, response=resp)

    class _ThrottledExec:
        def __init__(self, op: str, msg_id: str | None = None):
            self._op = op
            self._msg_id = msg_id

        def execute(self):
            nonlocal active_count, max_active_seen
            if self._op == "list":
                return {"messages": [{"id": mid} for mid in all_ids]}

            assert self._msg_id is not None
            with active_lock:
                active_count += 1
                max_active_seen = max(max_active_seen, active_count)
            try:
                py_time.sleep(0.01)
                with active_lock:
                    attempts[self._msg_id] = attempts.get(self._msg_id, 0) + 1
                    cur_attempt = attempts[self._msg_id]
                # Simulate transient 403 rateLimitExceeded on first 2 attempts for msg-0
                if self._msg_id == "msg-0" and cur_attempt <= 2:
                    raise _fake_rate_limit_http_error(self._msg_id)
                with active_lock:
                    fetched_ids.append(self._msg_id)
                return {
                    "id": self._msg_id,
                    "snippet": "Netflix aylık fatura 229,99 TL",
                    "payload": {
                        "headers": [
                            {"name": "From", "value": "Netflix <info@mailer.netflix.com>"},
                            {"name": "Subject", "value": "Netflix Faturanız"},
                            {"name": "Date", "value": "Thu, 03 Dec 2026 10:00:00 +0000"},
                        ],
                        "mimeType": "text/plain",
                        "body": {"data": _b64("Netflix aylık abonelik ödemeniz alındı. Toplam: 229,99 TL")},
                    },
                }
            finally:
                with active_lock:
                    active_count -= 1

    class _ThrottledMessagesResource:
        def list(self, userId, q, maxResults, pageToken=None):
            assert maxResults <= GMAIL_SCAN_MAX_RESULTS
            return _ThrottledExec("list")

        def get(self, userId, id, format):
            assert format == "full"
            return _ThrottledExec("get", id)

    class _ThrottledGmailService:
        def users(self):
            return SimpleNamespace(messages=lambda: _ThrottledMessagesResource())

    monkeypatch.setattr(
        "app.smart_import.build",
        lambda api_name, version, credentials, cache_discovery=False: _ThrottledGmailService(),
    )

    scanned, candidates = fetch_and_scan_gmail(object(), max_results=200)
    assert scanned == GMAIL_SCAN_MAX_RESULTS
    assert len(fetched_ids) == GMAIL_SCAN_MAX_RESULTS
    assert max_active_seen <= GMAIL_MAX_CONCURRENCY
    assert attempts["msg-0"] == 3
    # Verify batch pacing delays (0.35) AND increasing exponential backoff delays (>= 1.5, >= 3.0)
    assert any(d >= 1.5 for d in sleep_calls)
    assert any(d >= 3.0 for d in sleep_calls)
    assert len(candidates) >= 1

    # Graceful partial fallback: if msg-3 persistently rate-limits mid-scan after msg-0..2 succeed,
    # fetch_and_scan_gmail returns parsed candidates from already-fetched messages instead of raising 429.
    class _PartialRateLimitExec:
        def __init__(self, op: str, msg_id: str | None = None):
            self._op = op
            self._msg_id = msg_id

        def execute(self):
            if self._op == "list":
                return {"messages": [{"id": mid} for mid in ("msg-0", "msg-1", "msg-2", "msg-3")]}
            if self._msg_id == "msg-3":
                raise _fake_rate_limit_http_error("msg-3")
            return {
                "id": self._msg_id,
                "snippet": "Netflix aylık fatura 229,99 TL",
                "payload": {
                    "headers": [
                        {"name": "From", "value": "Netflix <info@mailer.netflix.com>"},
                        {"name": "Subject", "value": "Netflix Faturanız"},
                        {"name": "Date", "value": "Thu, 03 Dec 2026 10:00:00 +0000"},
                    ],
                    "mimeType": "text/plain",
                    "body": {"data": _b64("Netflix aylık abonelik ödemeniz alındı. Toplam: 229,99 TL")},
                },
            }

    class _PartialGmailService:
        def users(self):
            return SimpleNamespace(
                messages=lambda: SimpleNamespace(
                    list=lambda **kw: _PartialRateLimitExec("list"),
                    get=lambda userId, id, format: _PartialRateLimitExec("get", id),
                )
            )

    monkeypatch.setattr(
        "app.smart_import.build",
        lambda api_name, version, credentials, cache_discovery=False: _PartialGmailService(),
    )
    partial_scanned, partial_candidates = fetch_and_scan_gmail(object(), max_results=20)
    assert partial_scanned == 3
    assert len(partial_candidates) == 1
    assert partial_candidates[0].service_name == "Netflix"

    # Persistent 403 rateLimitExceeded on /api/import/scan-gmail -> HTTP 429 with rate-limit Turkish message
    unique_email = f"gmail_rl_{date.today().isoformat()}_{id(client)}@loopay.app"
    reg = client.post(
        "/api/auth/register",
        json={
            "email": unique_email,
            "full_name": "Rate Limit User",
            "password": "securepassword123",
        },
    )
    assert reg.status_code == 201
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    from app.database import SessionLocal
    from app.google_oauth import GMAIL_READONLY_SCOPE
    from app.models import GoogleOAuthToken, User

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == unique_email).one()
        db.add(
            GoogleOAuthToken(
                user_id=user.id,
                google_sub=f"sub-{user.id}",
                access_token="fake-access-token",
                refresh_token="fake-refresh-token",
                scopes=f"openid email profile {GMAIL_READONLY_SCOPE}",
            )
        )
        db.commit()
    finally:
        db.close()

    monkeypatch.setattr(
        "app.routers.smart_import.build_gmail_credentials",
        lambda row, session: object(),
    )

    def _always_rate_limited(creds, max_results=GMAIL_SCAN_MAX_RESULTS):
        raise _fake_rate_limit_http_error("msg-always")

    monkeypatch.setattr("app.routers.smart_import.fetch_and_scan_gmail", _always_rate_limited)
    rl_resp = client.post("/api/import/scan-gmail", headers=headers)
    assert rl_resp.status_code == 429
    detail = rl_resp.json()["detail"]
    assert detail == "Gmail tarama hız sınırına takıldı, 1 dakika sonra tekrar deneyin."
    assert "erişim" not in detail.lower()
    assert "reddedildi" not in detail.lower()

    # Background sync skips Gmail API call when user has 0 active subscriptions
    sync_calls = 0

    def _should_not_scan(*args, **kwargs):
        nonlocal sync_calls
        sync_calls += 1
        return (0, [])

    monkeypatch.setattr("app.gmail_sync.fetch_and_scan_gmail", _should_not_scan)
    sync_empty = client.post("/api/import/sync-if-stale", headers=headers)
    assert sync_empty.status_code == 200
    assert sync_empty.json()["skipped"] is True
    assert sync_empty.json()["reason"] == "no_active_subscriptions"
    assert sync_calls == 0


def test_google_oauth_consent_params_overwrite_and_missing_gmail_scope(
    client: TestClient, monkeypatch
):
    from datetime import datetime, timedelta, timezone
    from types import SimpleNamespace
    from urllib.parse import parse_qs, urlparse

    from app.database import SessionLocal
    from app.google_oauth import GMAIL_READONLY_SCOPE, create_oauth_state
    from app.models import GoogleOAuthToken, User

    # 1. Verify /api/auth/google/login enforces prompt=consent & access_type=offline
    class _FakeLoginFlow:
        code_verifier = "pkce-verifier-123"

        def authorization_url(self, **kwargs):
            return (
                "https://accounts.google.com/o/oauth2/auth?client_id=test&state="
                + str(kwargs.get("state", "")),
                kwargs.get("state"),
            )

    monkeypatch.setenv("GOOGLE_CLIENT_ID", "real-test-client.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "real-test-secret")
    from app.config import get_settings

    get_settings.cache_clear()
    monkeypatch.setattr("app.routers.auth.build_google_flow", lambda state=None: _FakeLoginFlow())

    try:
        login_resp = client.get(
            "/api/auth/google/login?return_to=http://localhost:5174&open_import=1",
            follow_redirects=False,
        )
        assert login_resp.status_code == 302
        auth_query = parse_qs(urlparse(login_resp.headers["location"]).query)
        assert auth_query["prompt"] == ["consent"]
        assert auth_query["access_type"] == ["offline"]
    finally:
        monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
        monkeypatch.delenv("GOOGLE_CLIENT_SECRET", raising=False)
        get_settings.cache_clear()

    # 2. Callback when user unchecks gmail.readonly -> saves scopes without gmail.readonly + signals gmail_scope_missing
    oauth_email = f"oauth_consent_{date.today().isoformat()}_{id(client)}@loopay.app"

    class _NoScopeFlow:
        def __init__(self):
            self.code_verifier = None
            self.credentials = SimpleNamespace(
                token="access-token-no-gmail",
                refresh_token="refresh-token-1",
                expiry=datetime.now(timezone.utc) + timedelta(hours=1),
                scopes=["openid", "email", "profile", GMAIL_READONLY_SCOPE],
            )

        def fetch_token(self, code):
            return {
                "access_token": "access-token-no-gmail",
                "refresh_token": "refresh-token-1",
                "scope": "openid https://www.googleapis.com/auth/userinfo.email",
            }

    monkeypatch.setattr("app.routers.auth.build_google_flow", lambda state=None: _NoScopeFlow())
    monkeypatch.setattr(
        "app.routers.auth.fetch_google_userinfo",
        lambda token: {
            "email": oauth_email,
            "name": "Consent Tester",
            "sub": "google-sub-consent-1",
            "picture": "https://lh3.googleusercontent.com/a/consent1",
        },
    )

    state1 = create_oauth_state(return_to="http://localhost:5174", open_import=True)
    cb1 = client.get(
        f"/api/auth/google/callback?code=code-no-gmail&state={state1}",
        follow_redirects=False,
    )
    assert cb1.status_code == 302
    frag1 = parse_qs(urlparse(cb1.headers["location"]).fragment)
    assert "oauth_token" in frag1
    assert frag1.get("gmail_scope_missing") == ["1"]
    assert frag1.get("oauth_error") == ["gmail_scope_missing"]
    assert frag1.get("open_import") == ["1"]

    app_token1 = frag1["oauth_token"][0]
    me1 = client.get("/api/auth/me", headers={"Authorization": f"Bearer {app_token1}"})
    assert me1.status_code == 200
    assert me1.json()["gmail_connected"] is False

    # 3. Reconnect with gmail.readonly granted -> overwrites access_token, refresh_token & scopes
    class _FullScopeFlow:
        def __init__(self):
            self.code_verifier = None
            self.credentials = SimpleNamespace(
                token="access-token-with-gmail",
                refresh_token="refresh-token-2",
                expiry=datetime.now(timezone.utc) + timedelta(hours=1),
                scopes=["openid", "email", GMAIL_READONLY_SCOPE],
            )

        def fetch_token(self, code):
            return {
                "access_token": "access-token-with-gmail",
                "refresh_token": "refresh-token-2",
                "scope": f"openid https://www.googleapis.com/auth/userinfo.email {GMAIL_READONLY_SCOPE}",
            }

    monkeypatch.setattr("app.routers.auth.build_google_flow", lambda state=None: _FullScopeFlow())
    state2 = create_oauth_state(return_to="http://localhost:5174", open_import=True)
    cb2 = client.get(
        f"/api/auth/google/callback?code=code-with-gmail&state={state2}",
        follow_redirects=False,
    )
    assert cb2.status_code == 302
    frag2 = parse_qs(urlparse(cb2.headers["location"]).fragment)
    assert "oauth_token" in frag2
    assert "gmail_scope_missing" not in frag2
    assert "oauth_error" not in frag2

    app_token2 = frag2["oauth_token"][0]
    me2 = client.get("/api/auth/me", headers={"Authorization": f"Bearer {app_token2}"})
    assert me2.status_code == 200
    assert me2.json()["gmail_connected"] is True

    db = SessionLocal()
    try:
        user_row = db.query(User).filter(User.email == oauth_email).one()
        tok_row = db.get(GoogleOAuthToken, user_row.id)
        assert tok_row is not None
        assert tok_row.access_token == "access-token-with-gmail"
        assert tok_row.refresh_token == "refresh-token-2"
        assert GMAIL_READONLY_SCOPE in tok_row.scopes
    finally:
        db.close()


def test_multi_gmail_link_accounts_sequential_scan_dedup_and_delete(
    client: TestClient, monkeypatch, caplog
):
    import logging
    from datetime import datetime, timedelta, timezone
    from types import SimpleNamespace
    from urllib.parse import parse_qs, urlparse

    from app.config import get_settings
    from app.database import SessionLocal
    from app.google_oauth import GMAIL_READONLY_SCOPE, decode_oauth_state
    from app.main import _backfill_connected_email_accounts
    from app.models import ConnectedEmailAccount, GoogleOAuthToken, Subscription, User
    from app.schemas import ParsedSubscriptionCandidateOut

    primary_email = f"multi_primary_{date.today().isoformat()}_{id(client)}@gmail.com"
    work_email = f"multi_work_{date.today().isoformat()}_{id(client)}@gmail.com"

    reg = client.post(
        "/api/auth/register",
        json={
            "email": primary_email,
            "full_name": "Multi Gmail User",
            "password": "securepassword123",
        },
    )
    assert reg.status_code == 201
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    ws_id = client.get("/api/workspaces", headers=headers).json()[0]["id"]

    # 1. Legacy GoogleOAuthToken is automatically backfilled into connected_email_accounts
    db = SessionLocal()
    try:
        db.add(
            GoogleOAuthToken(
                user_id=user_id,
                google_sub=f"sub-{user_id}",
                access_token="primary-token-1",
                refresh_token="primary-refresh-1",
                expiry=datetime.now(timezone.utc) + timedelta(hours=1),
                scopes=f"openid email {GMAIL_READONLY_SCOPE}",
            )
            if False
            else GoogleOAuthToken(
                user_id=user_id,
                google_sub=f"sub-{user_id}",
                access_token="primary-token-1",
                refresh_token="primary-refresh-1",
                token_expiry=datetime.now(timezone.utc) + timedelta(hours=1),
                scopes=f"openid email {GMAIL_READONLY_SCOPE}",
            )
        )
        db.commit()
        migrated = _backfill_connected_email_accounts(db)
        assert migrated >= 1
        user_count_before = db.query(User).count()
    finally:
        db.close()

    # 2. /api/auth/google/link builds URL with prompt=select_account consent, access_type=offline & mode=link state
    class _FakeLinkFlow:
        code_verifier = "pkce-link-verifier"

        def authorization_url(self, **kwargs):
            return (
                "https://accounts.google.com/o/oauth2/auth?client_id=test&state="
                + str(kwargs.get("state", "")),
                kwargs.get("state"),
            )

    monkeypatch.setenv("GOOGLE_CLIENT_ID", "real-test-client.apps.googleusercontent.com")
    monkeypatch.setenv("GOOGLE_CLIENT_SECRET", "real-test-secret")
    get_settings.cache_clear()
    monkeypatch.setattr("app.routers.auth.build_google_flow", lambda state=None: _FakeLinkFlow())

    try:
        link_json = client.get(
            "/api/auth/google/link?return_to=http://localhost:5174&open_import=1&format=json",
            headers=headers,
        )
        assert link_json.status_code == 200
        auth_url = link_json.json()["auth_url"]
        query_params = parse_qs(urlparse(auth_url).query)
        assert query_params["prompt"] == ["select_account consent"]
        assert query_params["access_type"] == ["offline"]
        state_token = query_params["state"][0]
        state_data = decode_oauth_state(state_token)
        assert state_data["mode"] == "link"
        assert state_data["user_id"] == user_id

        link_redir = client.get(
            "/api/auth/google/link?return_to=http://localhost:5174&open_import=1",
            headers=headers,
            follow_redirects=False,
        )
        assert link_redir.status_code == 302
        redir_q = parse_qs(urlparse(link_redir.headers["location"]).query)
        assert redir_q["prompt"] == ["select_account consent"]
    finally:
        monkeypatch.delenv("GOOGLE_CLIENT_ID", raising=False)
        monkeypatch.delenv("GOOGLE_CLIENT_SECRET", raising=False)
        get_settings.cache_clear()

    # 3. OAuth callback in mode="link" attaches second Gmail to existing user without creating a new User
    class _LinkCallbackFlow:
        def __init__(self):
            self.code_verifier = None
            self.credentials = SimpleNamespace(
                token="work-token-1",
                refresh_token="work-refresh-1",
                expiry=datetime.now(timezone.utc) + timedelta(hours=1),
                scopes=["openid", "email", GMAIL_READONLY_SCOPE],
            )

        def fetch_token(self, code):
            return {
                "access_token": "work-token-1",
                "refresh_token": "work-refresh-1",
                "scope": f"openid https://www.googleapis.com/auth/userinfo.email {GMAIL_READONLY_SCOPE}",
            }

    monkeypatch.setattr("app.routers.auth.build_google_flow", lambda state=None: _LinkCallbackFlow())
    monkeypatch.setattr(
        "app.routers.auth.fetch_google_userinfo",
        lambda token: {
            "email": work_email,
            "name": "Work Gmail",
            "sub": "work-sub-1",
        },
    )

    cb = client.get(
        f"/api/auth/google/callback?code=work-code-1&state={state_token}",
        follow_redirects=False,
    )
    assert cb.status_code == 302
    frag = parse_qs(urlparse(cb.headers["location"]).fragment)
    assert frag.get("oauth_linked") == ["1"]
    assert frag.get("open_import") == ["1"]
    assert "gmail_scope_missing" not in frag

    db = SessionLocal()
    try:
        assert db.query(User).count() == user_count_before
    finally:
        db.close()

    # 4. List connected accounts cleanly without exposing tokens
    accts_resp = client.get("/api/auth/google/accounts", headers=headers)
    assert accts_resp.status_code == 200
    accts = accts_resp.json()
    assert len(accts) == 2
    by_email = {a["email"]: a for a in accts}
    assert by_email[primary_email]["gmail_connected"] is True
    assert by_email[work_email]["gmail_connected"] is True
    assert "access_token" not in by_email[primary_email]
    assert "refresh_token" not in by_email[work_email]

    # 5. Sequential scan across both accounts attaches distinct source_email & deduplicates
    call_sequence: list[str] = []

    def _fake_build_creds(acct, session):
        return SimpleNamespace(token=acct.access_token, account_email=acct.email)

    def _fake_scan_seq(creds, max_results=90):
        call_sequence.append(creds.account_email)
        if creds.account_email == primary_email:
            return (
                12,
                [
                    ParsedSubscriptionCandidateOut(
                        service_name="Netflix",
                        amount=229.99,
                        currency="TRY",
                        detected_date=date.today() - timedelta(days=3),
                        suggested_next_renewal_date=date.today() + timedelta(days=27),
                        billing_cycle="monthly",
                        confidence="high",
                        confidence_score=95,
                        catalog_id="netflix",
                        category="Yayın & Medya",
                        cancel_url="https://www.netflix.com/account",
                        icon_key="netflix",
                        brand_color="#E50914",
                        source_excerpt="Netflix faturası",
                        detection_reason="recurring",
                        intent="RECEIPT",
                        status="active",
                    )
                ],
            )
        return (
            8,
            [
                ParsedSubscriptionCandidateOut(
                    service_name="Figma Professional",
                    amount=30.0,
                    currency="USD",
                    detected_date=date.today() - timedelta(days=2),
                    suggested_next_renewal_date=date.today() + timedelta(days=28),
                    billing_cycle="monthly",
                    confidence="high",
                    confidence_score=92,
                    catalog_id="figma",
                    category="Tasarım",
                    cancel_url="https://www.figma.com/settings",
                    icon_key="figma",
                    brand_color="#A259FF",
                    source_excerpt="Figma invoice",
                    detection_reason="explicit_subscription",
                    intent="RECEIPT",
                    status="active",
                )
            ],
        )

    monkeypatch.setattr("app.routers.smart_import.build_gmail_credentials", _fake_build_creds)
    monkeypatch.setattr("app.routers.smart_import.fetch_and_scan_gmail", _fake_scan_seq)

    with caplog.at_level(logging.INFO, logger="app"):
        scan_all = client.post("/api/import/scan-gmail", headers=headers)
    assert scan_all.status_code == 200
    assert call_sequence == [primary_email, work_email]
    scan_data = scan_all.json()
    assert scan_data["total_lines_scanned"] == 20
    by_svc = {c["service_name"]: c for c in scan_data["candidates"]}
    assert by_svc["Netflix"]["source_email"] == primary_email
    assert by_svc["Figma Professional"]["source_email"] == work_email

    # Privacy: neither account email nor message contents leaked into logs
    combined_logs = "\n".join(rec.message for rec in caplog.records)
    assert primary_email not in combined_logs
    assert work_email not in combined_logs

    # Single-account scan via ?account_id=
    call_sequence.clear()
    scan_work = client.post(
        f"/api/import/scan-gmail?account_id={by_email[work_email]['id']}",
        headers=headers,
    )
    assert scan_work.status_code == 200
    assert call_sequence == [work_email]
    assert [c["service_name"] for c in scan_work.json()["candidates"]] == ["Figma Professional"]

    # Bulk create stores source_email and dedups both repeated bulk save and subsequent re-scan
    bulk_payload = {
        "workspace_id": ws_id,
        "items": [
            {
                "service_name": c["service_name"],
                "catalog_id": c["catalog_id"],
                "category": c["category"],
                "amount": c["amount"],
                "currency": c["currency"],
                "billing_cycle": c["billing_cycle"],
                "status": "active",
                "next_renewal_date": c["suggested_next_renewal_date"],
                "payment_label": "Sanal Kart",
                "source_email": c["source_email"],
            }
            for c in scan_data["candidates"]
        ],
    }
    b1 = client.post("/api/subscriptions/bulk", headers=headers, json=bulk_payload)
    assert b1.status_code == 201
    created_by_name = {s["service_name"]: s for s in b1.json()["subscriptions"]}
    assert created_by_name["Netflix"]["source_email"] == primary_email
    assert created_by_name["Figma Professional"]["source_email"] == work_email

    # Re-scan omits already-tracked candidates
    rescan = client.post("/api/import/scan-gmail", headers=headers)
    assert rescan.status_code == 200
    assert rescan.json()["candidates"] == []

    # Repeat bulk save updates in place rather than duplicating rows
    client.post("/api/subscriptions/bulk", headers=headers, json=bulk_payload)
    subs_after = client.get(f"/api/subscriptions?workspace_id={ws_id}", headers=headers).json()
    assert len(subs_after) == 2

    # 6. Delete second Gmail account cleanly
    del_resp = client.delete(
        f"/api/auth/google/accounts/{by_email[work_email]['id']}",
        headers=headers,
    )
    assert del_resp.status_code == 200
    assert del_resp.json()["ok"] is True

    accts_after = client.get("/api/auth/google/accounts", headers=headers).json()
    assert [a["email"] for a in accts_after] == [primary_email]


def test_multi_gmail_same_service_gemini_dedup_by_source_email(client: TestClient, monkeypatch):
    from datetime import datetime, timedelta, timezone
    from types import SimpleNamespace

    from app.database import SessionLocal
    from app.google_oauth import GMAIL_READONLY_SCOPE
    from app.models import ConnectedEmailAccount
    from app.schemas import ParsedSubscriptionCandidateOut

    primary_email = f"dup_primary_{date.today().isoformat()}_{id(client)}@gmail.com"
    second_email = f"dup_second_{date.today().isoformat()}_{id(client)}@gmail.com"

    reg = client.post(
        "/api/auth/register",
        json={
            "email": primary_email,
            "full_name": "Multi Gemini User",
            "password": "securepassword123",
        },
    )
    assert reg.status_code == 201
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    ws_id = client.get("/api/workspaces", headers=headers).json()[0]["id"]

    # Connect two Gmail accounts + seed a legacy source_email=None Gemini sub from 1st Gmail
    db = SessionLocal()
    try:
        acct1 = ConnectedEmailAccount(
            user_id=user_id,
            provider="gmail",
            email=primary_email,
            access_token="tok-1",
            refresh_token="ref-1",
            token_expiry=datetime.now(timezone.utc) + timedelta(hours=1),
            scopes=f"openid email {GMAIL_READONLY_SCOPE}",
        )
        acct2 = ConnectedEmailAccount(
            user_id=user_id,
            provider="gmail",
            email=second_email,
            access_token="tok-2",
            refresh_token="ref-2",
            token_expiry=datetime.now(timezone.utc) + timedelta(hours=1),
            scopes=f"openid email {GMAIL_READONLY_SCOPE}",
        )
        db.add_all([acct1, acct2])
        db.commit()
        db.refresh(acct2)
        second_id = acct2.id
    finally:
        db.close()

    # Save legacy (source_email=None) Google One / Gemini 219.99 TRY from 1st account
    create_legacy = client.post(
        "/api/subscriptions",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "service_name": "Google One / Gemini",
            "catalog_id": "google_one",
            "category": "Yapay Zeka",
            "amount": 219.99,
            "currency": "TRY",
            "billing_cycle": "monthly",
            "status": "active",
            "next_renewal_date": (date.today() + timedelta(days=20)).isoformat(),
            "payment_label": "Sanal Kart",
        },
    )
    assert create_legacy.status_code == 201

    same_date = date.today() - timedelta(days=2)
    next_date = date.today() + timedelta(days=28)

    def _gemini_cand():
        return ParsedSubscriptionCandidateOut(
            service_name="Google One / Gemini",
            amount=219.99,
            currency="TRY",
            detected_date=same_date,
            suggested_next_renewal_date=next_date,
            billing_cycle="monthly",
            confidence="high",
            confidence_score=95,
            catalog_id="google_one",
            category="Yapay Zeka",
            cancel_url="https://one.google.com/settings",
            icon_key="google",
            brand_color="#4285F4",
            source_excerpt="Google One AI Pro",
            detection_reason="explicit_subscription",
            intent="RECEIPT",
            status="active",
        )

    monkeypatch.setattr(
        "app.routers.smart_import.build_gmail_credentials",
        lambda acct, session: SimpleNamespace(token=acct.access_token, account_email=acct.email),
    )
    monkeypatch.setattr(
        "app.routers.smart_import.fetch_and_scan_gmail",
        lambda creds, max_results=90: (5, [_gemini_cand()]),
    )

    # 1. Scanning ONLY 2nd Gmail MUST still surface Gemini (not suppressed by 1st Gmail legacy row)
    scan_second = client.post(f"/api/import/scan-gmail?account_id={second_id}", headers=headers)
    assert scan_second.status_code == 200
    second_cands = scan_second.json()["candidates"]
    assert len(second_cands) == 1
    assert second_cands[0]["catalog_id"] == "google_one"
    assert second_cands[0]["source_email"] == second_email

    # 2. Saving 2nd Gmail Gemini creates a second row with source_email=second_email
    b2 = client.post(
        "/api/subscriptions/bulk",
        headers=headers,
        json={
            "workspace_id": ws_id,
            "items": [
                {
                    "service_name": second_cands[0]["service_name"],
                    "catalog_id": second_cands[0]["catalog_id"],
                    "category": second_cands[0]["category"],
                    "amount": second_cands[0]["amount"],
                    "currency": second_cands[0]["currency"],
                    "billing_cycle": second_cands[0]["billing_cycle"],
                    "status": "active",
                    "next_renewal_date": second_cands[0]["suggested_next_renewal_date"],
                    "payment_label": "Sanal Kart",
                    "source_email": second_cands[0]["source_email"],
                }
            ],
        },
    )
    assert b2.status_code == 201
    all_subs = client.get(f"/api/subscriptions?workspace_id={ws_id}", headers=headers).json()
    assert len(all_subs) == 2
    assert {s["source_email"] for s in all_subs} == {None, second_email}

    # 3. Scanning BOTH accounts when neither is in DB keeps BOTH Gemini candidates (one per source_email)
    for s in all_subs:
        client.delete(f"/api/subscriptions/{s['id']}", headers=headers)

    scan_both = client.post("/api/import/scan-gmail", headers=headers)
    assert scan_both.status_code == 200
    both_cands = scan_both.json()["candidates"]
    assert len(both_cands) == 2
    assert {c["source_email"] for c in both_cands} == {primary_email, second_email}


def test_disconnect_google_account_subscription_count_and_optional_delete(
    client: TestClient, caplog
):
    import logging
    from datetime import datetime, timedelta, timezone

    from app.database import SessionLocal
    from app.google_oauth import GMAIL_READONLY_SCOPE
    from app.models import ConnectedEmailAccount

    primary_email = f"disc_primary_{date.today().isoformat()}_{id(client)}@gmail.com"
    second_email = f"disc_second_{date.today().isoformat()}_{id(client)}@gmail.com"
    third_email = f"disc_third_{date.today().isoformat()}_{id(client)}@gmail.com"

    reg = client.post(
        "/api/auth/register",
        json={
            "email": primary_email,
            "full_name": "Disconnect User",
            "password": "securepassword123",
        },
    )
    assert reg.status_code == 201
    user_id = reg.json()["user"]["id"]
    headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}
    workspaces = client.get("/api/workspaces", headers=headers).json()
    personal_ws = next(w["id"] for w in workspaces if w["type"] == "personal")
    business_ws = next(w["id"] for w in workspaces if w["type"] == "business")

    db = SessionLocal()
    try:
        a1 = ConnectedEmailAccount(
            user_id=user_id,
            provider="gmail",
            email=primary_email,
            access_token="t1",
            refresh_token="r1",
            token_expiry=datetime.now(timezone.utc) + timedelta(hours=1),
            scopes=f"openid email {GMAIL_READONLY_SCOPE}",
        )
        a2 = ConnectedEmailAccount(
            user_id=user_id,
            provider="gmail",
            email=second_email,
            access_token="t2",
            refresh_token="r2",
            token_expiry=datetime.now(timezone.utc) + timedelta(hours=1),
            scopes=f"openid email {GMAIL_READONLY_SCOPE}",
        )
        a3 = ConnectedEmailAccount(
            user_id=user_id,
            provider="gmail",
            email=third_email,
            access_token="t3",
            refresh_token="r3",
            token_expiry=datetime.now(timezone.utc) + timedelta(hours=1),
            scopes=f"openid email {GMAIL_READONLY_SCOPE}",
        )
        db.add_all([a1, a2, a3])
        db.commit()
        for row in (a1, a2, a3):
            db.refresh(row)
        a1_id, a2_id, a3_id = a1.id, a2.id, a3.id
    finally:
        db.close()

    future_iso = (date.today() + timedelta(days=15)).isoformat()
    # Create:
    # - 1 active sub with source_email=None (legacy primary)
    # - 1 active sub with source_email=primary_email.upper() (case-insensitive)
    # - 1 cancelled sub with source_email=primary_email (must NOT count)
    # - 2 active subs across personal + business with source_email=second_email.upper()
    # - 1 active sub with source_email=third_email
    to_create = [
        (personal_ws, "Netflix", "active", None),
        (personal_ws, "Spotify", "active", primary_email.upper()),
        (personal_ws, "Disney+", "cancelled", primary_email),
        (personal_ws, "Google One / Gemini", "active", second_email.upper()),
        (business_ws, "Figma Professional", "active", second_email),
        (personal_ws, "Kick", "active", third_email),
    ]
    for ws_id, name, st, src in to_create:
        resp = client.post(
            "/api/subscriptions",
            headers=headers,
            json={
                "workspace_id": ws_id,
                "service_name": name,
                "category": "Yayın & Medya",
                "amount": 100.0,
                "currency": "TRY",
                "billing_cycle": "monthly",
                "status": st,
                "next_renewal_date": future_iso,
                "payment_label": "Sanal Kart",
                "source_email": src,
            },
        )
        assert resp.status_code == 201

    # 1. Verify subscription_count per account
    accts = client.get("/api/auth/google/accounts", headers=headers).json()
    by_email = {a["email"]: a for a in accts}
    assert by_email[primary_email]["subscription_count"] == 2  # Netflix (NULL) + Spotify (primary), excludes cancelled Disney+
    assert by_email[second_email]["subscription_count"] == 2  # Gemini + Figma
    assert by_email[third_email]["subscription_count"] == 1  # Kick

    # 2. Default DELETE (delete_subscriptions=false) keeps third_email's Kick subscription
    with caplog.at_level(logging.INFO, logger="app"):
        del_keep = client.delete(f"/api/auth/google/accounts/{a3_id}", headers=headers)
    assert del_keep.status_code == 200
    assert del_keep.json() == {
        "ok": True,
        "deleted_id": a3_id,
        "deleted_subscriptions_count": 0,
    }
    p_subs = client.get(f"/api/subscriptions?workspace_id={personal_ws}", headers=headers).json()
    assert any(s["service_name"] == "Kick" for s in p_subs)

    # 3. DELETE second_email with delete_subscriptions=true removes BOTH Gemini & Figma across workspaces
    with caplog.at_level(logging.INFO, logger="app"):
        del_second = client.delete(
            f"/api/auth/google/accounts/{a2_id}?delete_subscriptions=true",
            headers=headers,
        )
    assert del_second.status_code == 200
    assert del_second.json() == {
        "ok": True,
        "deleted_id": a2_id,
        "deleted_subscriptions_count": 2,
    }
    p_subs_after = client.get(f"/api/subscriptions?workspace_id={personal_ws}", headers=headers).json()
    b_subs_after = client.get(f"/api/subscriptions?workspace_id={business_ws}", headers=headers).json()
    assert not any(s["service_name"] == "Google One / Gemini" for s in p_subs_after)
    assert b_subs_after == []
    assert any(s["service_name"] == "Netflix" for s in p_subs_after)
    assert any(s["service_name"] == "Spotify" for s in p_subs_after)
    assert any(s["service_name"] == "Kick" for s in p_subs_after)

    # 4. DELETE primary_email with delete_subscriptions=true also removes legacy source_email=NULL rows
    del_primary = client.delete(
        f"/api/auth/google/accounts/{a1_id}?delete_subscriptions=true",
        headers=headers,
    )
    assert del_primary.status_code == 200
    assert del_primary.json()["deleted_subscriptions_count"] == 2

    p_subs_final = client.get(f"/api/subscriptions?workspace_id={personal_ws}", headers=headers).json()
    # Cancelled Disney+ and third_email Kick remain; Netflix & Spotify were deleted
    assert {s["service_name"] for s in p_subs_final} == {"Disney+", "Kick"}

    # Privacy: no email addresses leaked into logs
    log_text = "\n".join(rec.message for rec in caplog.records)
    assert primary_email not in log_text
    assert second_email not in log_text
    assert third_email not in log_text







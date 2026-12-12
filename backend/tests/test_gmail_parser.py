import base64
from datetime import date

import pytest

from app.gmail_pipeline import (
    GMAIL_SUBSCRIPTION_QUERY,
    parse_gmail_messages,
)


def _b64(text: str) -> str:
    return base64.urlsafe_b64encode(text.encode("utf-8")).decode("ascii")


def _plain_msg(
    msg_id: str,
    sender: str,
    subject: str,
    body: str,
    date_hdr: str = "Thu, 03 Dec 2026 10:00:00 +0000",
) -> dict:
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


def _html_msg(
    msg_id: str,
    sender: str,
    subject: str,
    html_body: str,
    date_hdr: str = "Thu, 03 Dec 2026 10:00:00 +0000",
    plain_body: str = "",
) -> dict:
    return {
        "id": msg_id,
        "snippet": "",
        "payload": {
            "headers": [
                {"name": "From", "value": sender},
                {"name": "Subject", "value": subject},
                {"name": "Date", "value": date_hdr},
            ],
            "mimeType": "multipart/alternative",
            "parts": [
                {"mimeType": "text/plain", "body": {"data": _b64(plain_body)}},
                {"mimeType": "text/html", "body": {"data": _b64(html_body)}},
            ],
        },
    }


def test_gmail_pipeline_six_core_production_scenarios():
    ref_today = date(2026, 12, 6)
    assert "-from:insideapple.apple.com" in GMAIL_SUBSCRIPTION_QUERY

    messages = [
        # 1. Spotify Turkish price-change email (no-reply@legal.spotify.com, ₺55,00 -> ₺60,00) -> MUST parse as Spotify, 60.00 TRY, PRICE_CHANGE
        _html_msg(
            "sc1-spotify-price-change",
            "Spotify <no-reply@legal.spotify.com>",
            "Spotify Premium abonelik ücretinde yapılacak değişiklikler",
            "<p>Merhaba, Aylık ₺55,00 olan üyelik fiyatın Kasım ayındaki fatura tarihinden itibaren aylık ₺60,00 olarak değişecek.</p>",
            "Tue, 24 Nov 2026 10:00:00 +0000",
        ),
        # 2. Google Play Order Receipt (googleplay-noreply@google.com, Google One / Gemini, 219,99 TRY) -> MUST parse accurately
        _html_msg(
            "sc2-google-one-gemini",
            "Google Play <googleplay-noreply@google.com>",
            "Google Play Sipariş Makbuzunuz",
            "<table><tr><td>Google One AI Pro (2 TB) - Gemini Advanced</td><td>219,99 ₺</td></tr>"
            "<tr><td>Toplam:</td><td>219,99 TL</td></tr></table>",
            "Wed, 25 Nov 2026 11:00:00 +0000",
        ),
        # 3. Apple marketing newsletter -> MUST be rejected
        _html_msg(
            "sc3-apple-marketing",
            "Apple <news@insideapple.apple.com>",
            "Karşınızda yeni Apple Ev serisi",
            "<p>Yeni ürünler sadece 9999 TL fiyatla. Fatura benzeri metinler içerse bile reddedilmeli.</p>",
        ),
        # 4. Apple iCloud storage warning -> MUST be rejected
        _html_msg(
            "sc4-icloud-storage-warning",
            "Apple <no_reply@email.apple.com>",
            "iCloud saklama alanınız dolmak üzere",
            "<p>Saklama alanınız dolmak üzere. 50 GB için aylık 49,99 TL ödeyerek yükseltin.</p>",
        ),
        # 5. Cancelled subscription (Netflix receipt in Oct + Cancellation email in Nov) -> MUST NOT appear as active
        _plain_msg(
            "sc5-netflix-oct-receipt",
            "Netflix <info@mailer.netflix.com>",
            "Netflix Faturanız - Ekim",
            "Netflix aylık üyelik ödemeniz alındı. Toplam: 229,99 TL",
            "Mon, 12 Oct 2026 10:00:00 +0000",
        ),
        _plain_msg(
            "sc5-netflix-nov-cancel",
            "Netflix <info@mailer.netflix.com>",
            "Netflix üyeliğiniz iptal edildi",
            "Üyeliğiniz iptal edildi. Fatura dönemi sonunda erişiminiz kapanacaktır.",
            "Thu, 12 Nov 2026 10:00:00 +0000",
        ),
        # 6. One-time e-commerce cargo/order emails (Trendyol / Hepsiburada) -> MUST be rejected
        _html_msg(
            "sc6-trendyol-cargo",
            "Trendyol <siparis@trendyol.com>",
            "Siparişiniz yola çıktı - Kargonuz yolda",
            "<p>Kargonuz teslim edildi. Ödenen Toplam: 749,90 TL</p>",
        ),
        _html_msg(
            "sc6-hepsiburada-order",
            "Hepsiburada <siparis@hepsiburada.com>",
            "Siparişiniz teslim edildi",
            "<p>Sipariş özeti Toplam: 1.299,00 TL</p>",
        ),
    ]

    scanned, candidates = parse_gmail_messages(messages, ref_today=ref_today)
    assert scanned == len(messages)
    by_id = {c.catalog_id: c for c in candidates}

    assert set(by_id.keys()) == {"spotify", "google_one"}

    sp = by_id["spotify"]
    assert sp.service_name == "Spotify"
    assert sp.amount == pytest.approx(60.0)
    assert sp.currency == "TRY"
    assert sp.intent == "PRICE_CHANGE"
    assert sp.previous_amount == pytest.approx(55.0)
    assert sp.detection_label == "Fiyat Artışı Bildirimi"
    assert sp.confidence == "high"
    assert sp.confidence_score >= 80
    assert sp.price_hike is not None
    assert sp.price_hike.previous_amount == pytest.approx(55.0)
    assert sp.price_hike.current_amount == pytest.approx(60.0)
    assert sp.price_hike.increase_percent == 9

    g1 = by_id["google_one"]
    assert g1.service_name == "Google One / Gemini"
    assert g1.amount == pytest.approx(219.99)
    assert g1.currency == "TRY"
    assert g1.intent == "RECEIPT"
    assert g1.detection_label == "Abonelik Makbuzu"
    assert g1.confidence == "high"
    assert g1.confidence_score >= 80


def test_gmail_pipeline_resubscription_retail_memberships_and_renewal_notices():
    ref_today = date(2026, 12, 6)

    messages = [
        # Re-subscribing after cancellation: Oct receipt -> Nov cancel -> Dec receipt => MUST appear active with 249.99
        _plain_msg(
            "resub-oct",
            "Exxen <billing@exxen.com>",
            "Exxen Faturanız",
            "Exxen aylık abonelik makbuzu Toplam: 160,90 TL",
            "Thu, 01 Oct 2026 10:00:00 +0000",
        ),
        _plain_msg(
            "resub-nov-cancel",
            "Exxen <billing@exxen.com>",
            "Aboneliğiniz sona erdi",
            "Exxen aboneliğiniz iptal edildi.",
            "Sun, 01 Nov 2026 10:00:00 +0000",
        ),
        _plain_msg(
            "resub-dec-new",
            "Exxen <billing@exxen.com>",
            "Exxen Faturanız",
            "Exxen aylık abonelik makbuzu Toplam: 224,90 TL",
            "Tue, 01 Dec 2026 10:00:00 +0000",
        ),
        # Explicit Hepsiburada Premium recurring membership (NOT one-time cargo) -> ACCEPTED
        _html_msg(
            "hb-premium",
            "Hepsiburada <uyelik@hepsiburada.com>",
            "Hepsiburada Premium abonelik makbuzunuz",
            "<p>Hepsiburada Premium aylık üyelik ödemeniz alındı. Toplam: 39,90 TL</p>",
            "Wed, 02 Dec 2026 10:00:00 +0000",
        ),
        # Upcoming renewal reminder (RENEWAL_NOTICE) -> ACCEPTED
        _plain_msg(
            "rn-chatgpt",
            "OpenAI <billing@openai.com>",
            "Your ChatGPT Plus subscription will automatically renew",
            "Upcoming charge: $20.00 on your next renewal date (monthly plan).",
            "Thu, 03 Dec 2026 10:00:00 +0000",
        ),
        # Ambiguous non-catalog single receipt from random sender -> suppressed below confidence threshold (< 50)
        _plain_msg(
            "low-conf-unknown",
            "TinyTool <hello@tinytool.io>",
            "Your invoice #42",
            "Billed monthly plan Total: $4.00",
            "Fri, 04 Dec 2026 10:00:00 +0000",
        ),
    ]

    scanned, candidates = parse_gmail_messages(messages, ref_today=ref_today)
    assert scanned == len(messages)
    by_name = {c.service_name: c for c in candidates}

    assert "Exxen" in by_name
    assert by_name["Exxen"].amount == pytest.approx(224.90)
    assert by_name["Exxen"].intent == "RECEIPT"
    assert by_name["Exxen"].occurrences_count == 1

    assert "Hepsiburada" in by_name
    assert by_name["Hepsiburada"].amount == pytest.approx(39.90)

    assert "ChatGPT" in by_name
    assert by_name["ChatGPT"].intent == "RENEWAL_NOTICE"
    assert by_name["ChatGPT"].detection_label == "Yenileme Bildirimi"
    assert by_name["ChatGPT"].amount == pytest.approx(20.0)
    assert by_name["ChatGPT"].confidence_score >= 70

    assert "Tinytool" not in by_name
    assert "TinyTool" not in by_name


def test_gmail_pipeline_free_trial_detection_dates_and_edge_cases():
    assert "deneme" in GMAIL_SUBSCRIPTION_QUERY
    assert "trial" in GMAIL_SUBSCRIPTION_QUERY

    # 1. Active TR trial with duration & post-trial price (sent 2026-12-01, ref_today 2026-12-06)
    ref_today = date(2026, 12, 6)
    _, cands1 = parse_gmail_messages(
        [
            _html_msg(
                "ft-tr-duration",
                "Google Play <googleplay-noreply@google.com>",
                "Google Play Sipariş Makbuzunuz - Google One",
                "<p>14 günlük ücretsiz denemeniz başladı. Bugün ₺0,00, sonrasında aylık ₺219,99 olarak yenilenecek.</p>",
                "Tue, 01 Dec 2026 10:00:00 +0000",
            )
        ],
        ref_today=ref_today,
    )
    assert len(cands1) == 1
    tr_trial = cands1[0]
    assert tr_trial.intent == "FREE_TRIAL"
    assert tr_trial.status == "trial"
    assert tr_trial.detection_reason == "Ücretsiz Deneme"
    assert tr_trial.detection_label == "Ücretsiz Deneme"
    assert tr_trial.amount == pytest.approx(219.99)
    assert tr_trial.currency == "TRY"
    assert tr_trial.billing_cycle == "monthly"
    assert tr_trial.trial_start_date == date(2026, 12, 1)
    assert tr_trial.trial_end_date == date(2026, 12, 15)
    assert tr_trial.suggested_next_renewal_date == date(2026, 12, 15)

    # 2. Active EN trial with explicit Dec -> Jan year rollover (sent 2026-12-22, ends Jan 5 2027)
    _, cands2 = parse_gmail_messages(
        [
            _plain_msg(
                "ft-en-rollover",
                "OpenAI <noreply@openai.com>",
                "ChatGPT Plus free trial started",
                "Your free trial has started. Ends on Jan 5, then $20.00/month.",
                "Tue, 22 Dec 2026 09:00:00 +0000",
            )
        ],
        ref_today=date(2026, 12, 24),
    )
    assert len(cands2) == 1
    en_trial = cands2[0]
    assert en_trial.service_name == "ChatGPT"
    assert en_trial.intent == "FREE_TRIAL"
    assert en_trial.status == "trial"
    assert en_trial.trial_start_date == date(2026, 12, 22)
    assert en_trial.trial_end_date == date(2027, 1, 5)
    assert en_trial.suggested_next_renewal_date == date(2027, 1, 5)
    assert en_trial.amount == pytest.approx(20.0)
    assert en_trial.currency == "USD"
    assert en_trial.billing_cycle == "monthly"

    # 3. Google Play ₺0,00 trial receipt for YouTube Premium
    _, cands3 = parse_gmail_messages(
        [
            _html_msg(
                "ft-gplay-yt",
                "Google Play <googleplay-noreply@google.com>",
                "Google Play Sipariş Makbuzunuz",
                "<table><tr><td>Abonelik: YouTube Premium (Aylık)</td><td>0,00 ₺</td></tr>"
                "<tr><td>1 aylık ücretsiz deneme sonrası aylık 79,99 TL faturalandırılır.</td></tr></table>",
                "Wed, 02 Dec 2026 11:00:00 +0000",
            )
        ],
        ref_today=ref_today,
    )
    assert len(cands3) == 1
    yt_trial = cands3[0]
    assert yt_trial.service_name == "YouTube Premium"
    assert yt_trial.intent == "FREE_TRIAL"
    assert yt_trial.status == "trial"
    assert yt_trial.amount == pytest.approx(79.99)
    assert yt_trial.currency == "TRY"
    assert yt_trial.billing_cycle == "monthly"
    assert yt_trial.trial_start_date == date(2026, 12, 2)
    assert yt_trial.trial_end_date == date(2027, 1, 1)

    # 4. Expired trial (started 2 months ago, 7-day trial, no other emails) -> MUST be dropped
    _, cands4 = parse_gmail_messages(
        [
            _plain_msg(
                "ft-expired",
                "Spotify <no-reply@spotify.com>",
                "Spotify Premium ücretsiz denemeniz başladı",
                "7 günlük ücretsiz denemeniz başladı. Sonrasında aylık ₺59,99.",
                "Tue, 06 Oct 2026 10:00:00 +0000",
            )
        ],
        ref_today=ref_today,
    )
    assert cands4 == []

    # 5. Promotional upsells -> MUST be rejected
    _, cands5 = parse_gmail_messages(
        [
            _plain_msg(
                "ft-promo-tr",
                "Canva <hello@canva.com>",
                "Hoş geldiniz! Pro'yu 30 gün ücretsiz deneyin!",
                "Hemen tıklayın, 30 gün ücretsiz deneyin. Sonrasında aylık ₺129,99.",
                "Fri, 04 Dec 2026 10:00:00 +0000",
            ),
            _plain_msg(
                "ft-promo-en",
                "Figma <updates@figma.com>",
                "Start your free trial today",
                "Start your free trial and explore Pro features for $15.00/month.",
                "Fri, 04 Dec 2026 10:00:00 +0000",
            ),
            _plain_msg(
                "ft-promo-sender",
                "Spotify <marketing@spotify.com>",
                "Ücretsiz denemeniz başladı",
                "30 günlük ücretsiz denemeniz başladı. Sonrasında ₺59,99.",
                "Fri, 04 Dec 2026 10:00:00 +0000",
            ),
        ],
        ref_today=ref_today,
    )
    assert cands5 == []

    # 6. Trial -> Cancellation (day 1 trial, day 3 cancellation) -> MUST be dropped
    _, cands6 = parse_gmail_messages(
        [
            _plain_msg(
                "ft-cancel-1",
                "Netflix <info@mailer.netflix.com>",
                "Netflix ücretsiz denemeniz başladı",
                "7 günlük ücretsiz denemeniz başladı. Sonrasında aylık ₺229,99.",
                "Tue, 01 Dec 2026 10:00:00 +0000",
            ),
            _plain_msg(
                "ft-cancel-2",
                "Netflix <info@mailer.netflix.com>",
                "Netflix üyeliğiniz iptal edildi",
                "Üyeliğiniz iptal edildi. Ücret alınmayacaktır.",
                "Thu, 03 Dec 2026 10:00:00 +0000",
            ),
        ],
        ref_today=ref_today,
    )
    assert cands6 == []

    # 7. Trial -> Paid Receipt (Nov 1 trial, Nov 15 paid ₺60,00 receipt) -> active RECEIPT, NOT FREE_TRIAL
    _, cands7 = parse_gmail_messages(
        [
            _plain_msg(
                "ft-paid-1",
                "Spotify <no-reply@spotify.com>",
                "Spotify ücretsiz denemeniz başladı",
                "14 günlük ücretsiz denemeniz başladı. Bugün ₺0,00, sonrasında aylık ₺60,00.",
                "Sun, 01 Nov 2026 10:00:00 +0000",
            ),
            _plain_msg(
                "ft-paid-2",
                "Spotify <no-reply@spotify.com>",
                "Spotify Faturanız",
                "Spotify Premium aylık abonelik ödemeniz alındı. Toplam: 60,00 TL",
                "Sun, 15 Nov 2026 10:00:00 +0000",
            ),
        ],
        ref_today=ref_today,
    )
    assert len(cands7) == 1
    paid = cands7[0]
    assert paid.intent == "RECEIPT"
    assert paid.status == "active"
    assert paid.amount == pytest.approx(60.0)
    assert paid.trial_start_date is None
    assert paid.trial_end_date is None

    # 8. Edge cases: TR apostrophe date, out-of-range explicit date fallback, zero-price trial, >35d unanchored drop
    _, cands8 = parse_gmail_messages(
        [
            _plain_msg(
                "ft-tr-apostrophe",
                "Apple <no_reply@email.apple.com>",
                "Apple'dan gelen faturanız - iCloud+",
                "Ücretsiz deneme süreniz 20 Aralık'ta sona erecek. Sonrasında aylık 49,99 TL.",
                "Fri, 04 Dec 2026 10:00:00 +0000",
            ),
            _plain_msg(
                "ft-zero-only",
                "Adobe <billing@adobe.com>",
                "Your free trial has started",
                "Adobe Creative Cloud free trial started today. Today: $0.00.",
                "Fri, 04 Dec 2026 10:00:00 +0000",
            ),
            _plain_msg(
                "ft-bad-date-fallback",
                "Notion <billing@makenotion.com>",
                "Your Notion trial is now active",
                "Your free trial is now active. Ends on 2029-01-01. 10-day trial, then $10.00/month.",
                "Thu, 03 Dec 2026 10:00:00 +0000",
            ),
            _plain_msg(
                "ft-stale-unanchored",
                "Dropbox <billing@dropbox.com>",
                "Dropbox free trial started",
                "60 days free trial started. Then $11.99/month.",
                "Sun, 25 Oct 2026 10:00:00 +0000",
            ),
        ],
        ref_today=ref_today,
    )
    by_srv = {c.service_name: c for c in cands8}
    assert "Apple iCloud+" in by_srv
    assert by_srv["Apple iCloud+"].trial_end_date == date(2026, 12, 20)
    assert by_srv["Apple iCloud+"].amount == pytest.approx(49.99)

    assert "Adobe Creative Cloud" in by_srv
    assert by_srv["Adobe Creative Cloud"].amount == pytest.approx(0.0)
    assert by_srv["Adobe Creative Cloud"].currency == "USD"
    assert by_srv["Adobe Creative Cloud"].trial_end_date == date(2026, 12, 11)

    assert "Notion" in by_srv
    assert by_srv["Notion"].trial_end_date == date(2026, 12, 13)
    assert by_srv["Notion"].amount == pytest.approx(10.0)

    assert "Dropbox" not in by_srv


def test_gmail_pipeline_google_payments_gemini_student_and_zero_try_plans():
    ref_today = date(2026, 12, 13)

    # 1. payments-noreply@google.com 0,00 TL Google AI Pro / Gemini Student plan (1 year free)
    _, cands_payments = parse_gmail_messages(
        [
            _html_msg(
                "gemini-payments-student",
                "Google Payments <payments-noreply@google.com>",
                "Google One sipariş makbuzunuz",
                "<table><tr><td>Google AI Pro (2 TB) - Gemini Öğrenci Planı</td><td>₺0,00</td></tr>"
                "<tr><td>15 Aralık 2027 tarihinden itibaren aylık ₺219,99 otomatik yenileme</td></tr></table>",
                "Thu, 10 Dec 2026 09:00:00 +0000",
            )
        ],
        ref_today=ref_today,
    )
    assert len(cands_payments) == 1
    gp = cands_payments[0]
    assert gp.catalog_id == "google_one"
    assert gp.service_name == "Google One / Gemini"
    assert gp.intent == "FREE_TRIAL"
    assert gp.status == "trial"
    assert gp.amount == pytest.approx(219.99)
    assert gp.currency == "TRY"
    assert gp.trial_end_date == date(2027, 12, 15)

    # 2. googleplay-noreply@google.com 0,00 TL Gemini student receipt without literal "deneme"
    _, cands_play = parse_gmail_messages(
        [
            _html_msg(
                "gemini-play-student",
                "Google Play <googleplay-noreply@google.com>",
                "Google Play Sipariş Makbuzunuz",
                "<p>Google Gemini Pro Öğrenci Planı: ₺0,00 / 1 yıl ücretsiz. Sonrasında aylık ₺219,99.</p>",
                "Fri, 11 Dec 2026 12:00:00 +0000",
            )
        ],
        ref_today=ref_today,
    )
    assert len(cands_play) == 1
    gplay = cands_play[0]
    assert gplay.catalog_id == "google_one"
    assert gplay.service_name == "Google One / Gemini"
    assert gplay.intent == "FREE_TRIAL"
    assert gplay.status == "trial"
    assert gplay.amount == pytest.approx(219.99)
    assert gplay.trial_end_date == date(2027, 12, 11)


import base64
import calendar
import html
import logging
import random
import re
import statistics
import sys
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from email.utils import parseaddr, parsedate_to_datetime
from typing import Literal

import httpx

try:
    from googleapiclient.discovery import build
except ImportError:
    build = None  # type: ignore[assignment]

from .catalog import (
    AGGREGATOR_SENDER_DOMAINS,
    CATALOG_ALIASES,
    CATALOG_BY_ID,
    CATALOG_SERVICES,
)
from .schemas import (
    BillingCycle,
    CatalogServiceOut,
    Currency,
    ParsedSubscriptionCandidateOut,
    PriceHistoryPointOut,
)
from .serializers import compute_price_hike

logger = logging.getLogger(__name__)

GmailIntent = Literal["RECEIPT", "PRICE_CHANGE", "RENEWAL_NOTICE", "CANCELLATION", "FREE_TRIAL"]

MONTHS_MAP: dict[str, int] = {
    "ocak": 1,
    "oca": 1,
    "jan": 1,
    "january": 1,
    "şubat": 2,
    "subat": 2,
    "şub": 2,
    "feb": 2,
    "february": 2,
    "mart": 3,
    "mar": 3,
    "march": 3,
    "nisan": 4,
    "nis": 4,
    "apr": 4,
    "april": 4,
    "mayıs": 5,
    "mayis": 5,
    "may": 5,
    "haziran": 6,
    "haz": 6,
    "jun": 6,
    "june": 6,
    "temmuz": 7,
    "tem": 7,
    "jul": 7,
    "july": 7,
    "ağustos": 8,
    "agustos": 8,
    "ağu": 8,
    "aug": 8,
    "august": 8,
    "eylül": 9,
    "eylul": 9,
    "eyl": 9,
    "sep": 9,
    "sept": 9,
    "september": 9,
    "ekim": 10,
    "eki": 10,
    "oct": 10,
    "october": 10,
    "kasım": 11,
    "kasim": 11,
    "kas": 11,
    "nov": 11,
    "november": 11,
    "aralık": 12,
    "aralik": 12,
    "ara": 12,
    "dec": 12,
    "december": 12,
}

RECURRING_KEYWORDS = (
    "abonelik",
    "aboneli",
    "yenileme",
    "otomatik ödeme",
    "otomatik odeme",
    "subscription",
    "subscr",
    "recurring",
    "membership",
    "renewal",
    "billing",
    "fatura",
    "invoice",
    "plan",
    "cloud",
    "hosting",
)

PAN_REDACT_RE = re.compile(r"\b(?:\d[ -]*){13,19}\b")

AMOUNT_PATTERNS: list[tuple[re.Pattern[str], str | None]] = [
    # Suffix currency (case-sensitive TRY so English "try" is never matched as TRY)
    (
        re.compile(
            r"(?P<num>\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})|\d+(?:[.,]\d{1,2})?)[ \t]*(?P<cur>TL|tl|TRY|₺|USD|\$|EUR|€)(?![A-Za-zÇĞİÖŞÜçğıöşü])"
        ),
        None,
    ),
    # Prefix symbol/code (word boundary guards letter codes so e.g. "HTML 5" never matches as "TL 5")
    (
        re.compile(
            r"(?:(?P<cur>₺|\$|€)|(?<![A-Za-zÇĞİÖŞÜçğıöşü])(?P<cur_code>US\$|USD[ \t]*\$?|TL|TRY|EUR))[ \t]*(?P<num>\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})|\d+(?:[.,]\d{1,2})?)(?!\d|[.,]\d|[A-Za-zÇĞİÖŞÜçğıöşü])"
        ),
        None,
    ),
]

ISO_DATE_RE = re.compile(r"\b(?P<y>20\d{2})[-/](?P<m>\d{1,2})[-/](?P<d>\d{1,2})\b")
DMY_DATE_RE = re.compile(r"\b(?P<d>\d{1,2})[./-](?P<m>\d{1,2})[./-](?P<y>20\d{2})\b")
TEXT_DATE_DMY_RE = re.compile(
    r"\b(?P<d>\d{1,2})\s+(?P<mon>[a-zA-ZçğıöşüÇĞİÖŞÜ]+)(?:\s+(?P<y>20\d{2}))?\b"
)
TEXT_DATE_MDY_RE = re.compile(
    r"\b(?P<mon>[a-zA-ZçğıöşüÇĞİÖŞÜ]+)\s+(?P<d>\d{1,2})(?:,?\s+(?P<y>20\d{2}))?\b"
)

GMAIL_SCAN_MAX_RESULTS = 90
GMAIL_RECENT_SYNC_MAX_RESULTS = 35
GMAIL_MAX_CONCURRENCY = 2
GMAIL_BATCH_DELAY_SECONDS = 0.20
GMAIL_RETRY_MAX_ATTEMPTS = 3
GMAIL_RETRY_BASE_DELAY_SECONDS = 1.5

_GMAIL_STRICT_BILLING_CLAUSE = (
    "(fatura OR makbuz OR makbuzun OR abonelik OR yenileme "
    "OR iptal OR deneme OR receipt OR invoice OR subscription OR billing "
    "OR renewal OR cancelled OR trial)"
)

_GMAIL_SENDER_BILLING_CLAUSE = (
    "(fatura OR makbuz OR makbuzun OR abonelik OR üyelik OR ödeme OR yenileme "
    "OR iptal OR deneme OR sipariş OR ücretsiz OR öğrenci "
    "OR receipt OR invoice OR subscription OR billing "
    "OR renewal OR cancelled OR trial OR payment OR student OR gemini OR \"google one\")"
)

_GMAIL_KEYWORD_CLAUSE = f"(category:purchases OR {_GMAIL_STRICT_BILLING_CLAUSE})"

_GMAIL_SENDER_CLAUSE = (
    "(from:spotify.com OR from:netflix.com OR from:google.com OR from:apple.com "
    "OR from:amazon OR from:openai.com OR from:anthropic.com OR from:figma.com "
    "OR from:adobe.com OR from:microsoft.com OR from:exxen.com OR from:blutv.com "
    "OR from:gain.tv OR from:kick.com OR from:xbox.com OR from:stripe.com "
    "OR from:paddle.com OR from:iyzico.com)"
)

_GMAIL_NOISE_EXCLUSIONS = (
    "-category:promotions -category:social -from:insideapple.apple.com "
    "-trendyol -yemeksepeti -getir -kargo"
)

GMAIL_SUBSCRIPTION_QUERY = (
    f"(({_GMAIL_KEYWORD_CLAUSE}) OR ({_GMAIL_SENDER_CLAUSE} {_GMAIL_SENDER_BILLING_CLAUSE})) "
    f"{_GMAIL_NOISE_EXCLUSIONS} newer_than:120d"
)

GMAIL_RECENT_SYNC_QUERY = (
    f"(({_GMAIL_KEYWORD_CLAUSE}) OR ({_GMAIL_SENDER_CLAUSE} {_GMAIL_SENDER_BILLING_CLAUSE})) "
    f"{_GMAIL_NOISE_EXCLUSIONS} newer_than:60d"
)

_HTML_TAG_RE = re.compile(r"<[^>]+>")
_HTML_CELL_BREAK_RE = re.compile(r"</(?:td|th)>", re.IGNORECASE)
_HTML_BLOCK_BREAK_RE = re.compile(
    r"(?:<br\s*/?>|</(?:p|div|tr|li|h[1-6])>)", re.IGNORECASE
)
_HTML_HEAD_RE = re.compile(r"<head[^>]*>.*?</head>", re.IGNORECASE | re.DOTALL)
_HTML_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)
_STYLE_SCRIPT_RE = re.compile(r"<(script|style)[^>]*>.*?</\1>", re.IGNORECASE | re.DOTALL)

_RECEIPT_TOTAL_LINE_RE = re.compile(
    r"(?:grand\s+total|genel\s+toplam|toplam|ödenen|odenen|tutar|tutarı|tutari|ödenecek|ödemeniz|odemeniz|total\s+paid|total|amount\s*paid|charged|billed|fiyat|price|ücret|ucret)"
    r"(?:\s*\([^)\n]{1,30}\))?\s*[:\-–]?\s*([^\n]{1,80})",
    re.IGNORECASE,
)

# --- Stage 1 Patterns & Allow/Blocklists ---
_ALWAYS_BLOCKED_DOMAINS = (
    "insideapple.apple.com",
)

_ALWAYS_BLOCKED_SENDER_PREFIXES = (
    "news@",
    "newsletter@",
    "marketing@",
    "promo@",
    "offers@",
    "updates@",
    "digest@",
)

_CONDITIONAL_LEGAL_DOMAINS = (
    "legal.spotify.com",
)

_MARKETING_UPSELL_RE = re.compile(
    r"(?:\b(?:"
    r"karşınızda|karsinizda"
    r"|yeni\s+seri"
    r"|saklama\s+alanınız\s+dolmak\s+üzere|saklama\s+alaniniz\s+dolmak\s+uzere"
    r"|alanınız\s+doldu|alaniniz\s+doldu"
    r"|yükseltin|yukseltin"
    r"|ücretsiz\s+deneyin|ucretsiz\s+deneyin|ücretsiz\s+dene|ucretsiz\s+dene"
    r"|deneyin"
    r"|deneme\s+fırsat\w*|deneme\s+firsat\w*"
    r"|kampanya"
    r"|fırsat\w*|firsat\w*"
    r"|sadece\s+bugün|sadece\s+bugun"
    r"|storage\s+is\s+almost\s+full"
    r"|upgrade\s+now"
    r"|introducing"
    r"|try\s+(?:it\s+)?free"
    r"|start\s+your\s+(?:\d+[- ]?(?:day|week|month)\s+)?free\s+trial"
    r"|claim\s+your\s+(?:\d+[- ]?(?:day|week|month)\s+)?free\s+trial"
    r"|get\s+(?:your\s+)?(?:\d+[- ]?(?:day|week|month)\s+)?free\s+trial"
    r"|newsletter"
    r")\b|(?:%\s*\d*\s*indirim|\d+\s*%\s*indirim|indirim\s+fırsat\w*))",
    re.IGNORECASE,
)

_PROMO_TRIAL_INVITE_RE = re.compile(
    r"\b(?:"
    r"ücretsiz\s+dene(?:yin)?|ucretsiz\s+dene(?:yin)?"
    r"|deneme\s+fırsat\w*|deneme\s+firsat\w*"
    r"|try\s+(?:it\s+)?free"
    r"|start\s+your\s+(?:\d+[- ]?(?:day|week|month)\s+)?free\s+trial"
    r"|claim\s+your\s+(?:\d+[- ]?(?:day|week|month)\s+)?free\s+trial"
    r"|get\s+(?:your\s+)?(?:\d+[- ]?(?:day|week|month)\s+)?free\s+trial"
    r")\b",
    re.IGNORECASE,
)

_STORE_RECEIPT_SENDERS = (
    "googleplay-noreply@google.com",
    "payments-noreply@google.com",
    "googleone-noreply@google.com",
    "no_reply@email.apple.com",
    "noreply@email.apple.com",
)

_TRIAL_KEYWORD_RE = re.compile(
    r"\b(?:ücretsiz\s+deneme|ucretsiz\s+deneme|deneme\s+s(?:ü|u)resi|deneme\s+d(?:ö|o)nemi|free\s+trial|trial\s+period)\b",
    re.IGNORECASE,
)

_ZERO_PRICE_SUB_HINT_RE = re.compile(
    r"\b(?:öğrenci|ogrenci|student|ücretsiz|ucretsiz|free\s+for|boyunca\s+ücretsiz"
    r"|abonelik|subscription|plan|google\s+one|google\s+ai|gemini)\b",
    re.IGNORECASE,
)

_ZERO_CURRENCY_RE = re.compile(
    r"(?:(?:₺|\$|€)[ \t]*0(?:[.,]0{1,2})?(?!\d|[.,]\d|[A-Za-zÇĞİÖŞÜçğıöşü])"
    r"|(?<![\d.,A-Za-zÇĞİÖŞÜçğıöşü])(?:US\$|USD[ \t]*\$?|TL|TRY|EUR)[ \t]*0(?:[.,]0{1,2})?(?!\d|[.,]\d|[A-Za-zÇĞİÖŞÜçğıöşü])"
    r"|(?<![\d.,])0(?:[.,]0{1,2})?[ \t]*(?:TL|tl|TRY|₺|USD|\$|EUR|€)(?![A-Za-zÇĞİÖŞÜçğıöşü]))",
)

_CONFIRMED_FREE_TRIAL_RE = re.compile(
    r"(?:"
    r"\b(?:(?:ücretsiz|ucretsiz)\s+)?deneme(?:niz|\s+süreniz|\s+sureniz|\s+sürümünüz|\s+surumunuz|\s+üyeliğiniz|\s+uyeliginiz)\s+(?:başladı|basladi|aktif(?:leştirildi|lestirildi)?|başlatıldı|baslatildi)\b"
    r"|\b(?:(?:ücretsiz|ucretsiz)\s+)?deneme\s+s(?:ü|u)reniz\b(?:.|\n){0,100}\b(?:sona\s+erecek|bitecek|sonlanacak)\b"
    r"|\bdeneme\s+d(?:ö|o)neminiz\b"
    r"|\b(?:your\s+)?(?:(?:\d+[- ]?(?:day|week|month)\s+)?(?:free\s+)?)?trial\s+(?:has\s+)?(?:started|begun)\b"
    r"|\b(?:your\s+)?(?:free\s+)?trial\s+is\s+now\s+active\b"
    r"|\bwelcome\s+to\s+your\s+(?:\d+[- ]?(?:day|week|month)\s+)?(?:free\s+)?trial\b"
    r"|\b(?:free\s+)?trial(?:\s+period)?\s+(?:ends|expires)\s+(?:on\b)?"
    r"|\btrial\s+period\s+ends\b"
    r")",
    re.IGNORECASE,
)

_POST_TRIAL_PRICE_ANCHOR_RE = re.compile(
    r"(?:sonras[ıi]nda|ard[ıi]ndan|sonra|deneme\s+(?:sonras[ıi]|bitiminde|s[üu]resi\s+sonunda)"
    r"|then|after|afterwards|renew\w*|billed\s+at|charged|will\s+be\s+charged"
    r"|ayl[ıi]k|aylik|y[ıi]ll[ıi]k|yillik|monthly|yearly|annual|/(?:mo(?:nth)?|yr|year|ay|y[ıi]l))",
    re.IGNORECASE,
)

_TRIAL_END_ANCHOR_RE = re.compile(
    r"\b(?:"
    r"sona\s+erecek|sona\s+erer|bitecek|biter|tarihine\s+kadar|kadar\s+[üu]cretsiz"
    r"|ilk\s+[öo]deme|ilk\s+fatura|[üu]cretlendirilecek|biti[şs]\s+tarihi"
    r"|otomatik\s+yenileme|sonraki\s+(?:[öo]deme|fatura|yenileme)|tarihinden\s+itibaren"
    r"|ends\s+on|ends|expires\s+on|expires|until|through"
    r"|billed\s+on|billing\s+begins|first\s+(?:charge|payment|billing)|renews\s+on|charged\s+on"
    r"|next\s+(?:billing|payment|renewal)|starting\s+on"
    r")\b",
    re.IGNORECASE,
)

_TRIAL_TEXT_DMY_RE = re.compile(
    r"\b(?P<d>\d{1,2})(?:st|nd|rd|th)?\s+(?P<mon>[a-zA-ZçğıöşüÇĞİÖŞÜ]+\.?)"
    r"(?:['’][a-zA-ZçğıöşüÇĞİÖŞÜ]+)?(?:\s+(?P<y>20\d{2})(?:['’][a-zA-ZçğıöşüÇĞİÖŞÜ]+)?)?\b"
)

_TRIAL_TEXT_MDY_RE = re.compile(
    r"\b(?P<mon>[a-zA-ZçğıöşüÇĞİÖŞÜ]+\.?)\s+(?P<d>\d{1,2})(?:st|nd|rd|th)?"
    r"(?:,?\s+(?P<y>20\d{2}))?\b"
)

_DURATION_DAYS_RE = re.compile(r"\b(?P<n>\d{1,3})\s*[- ]?(?:günlük|gunluk|gün|gun|days?)\b", re.IGNORECASE)
_DURATION_WEEKS_RE = re.compile(r"\b(?P<n>\d{1,2})\s*[- ]?(?:haftalık|haftalik|hafta|weeks?)\b", re.IGNORECASE)
_DURATION_MONTHS_RE = re.compile(r"\b(?P<n>\d{1,2})\s*[- ]?(?:aylık|aylik|ay|months?)\b", re.IGNORECASE)
_DURATION_YEARS_RE = re.compile(r"\b(?P<n>\d{1,2})\s*[- ]?(?:yıllık|yillik|yıl|yil|years?)\b", re.IGNORECASE)
_TRIAL_PROXIMITY_KW_RE = re.compile(r"\b(?:ücretsiz|ucretsiz|deneme|free|trial)\b", re.IGNORECASE)

_GENERIC_LEGAL_NOTICE_RE = re.compile(
    r"\b(?:"
    r"yapılacak\s+değişiklikler|yapilacak\s+degisiklikler"
    r"|kullanım\s+koşulları|kullanim\s+kosullari"
    r"|gizlilik\s+politikası|gizlilik\s+politikasi"
    r"|terms\s+of\s+service"
    r"|privacy\s+policy"
    r"|changes\s+to"
    r")\b",
    re.IGNORECASE,
)

_FAILED_OR_REFUND_RE = re.compile(
    r"\b(?:"
    r"ödeme(?:niz)?\s+(?:alınamadı|alinamadi|başarısız|basarisiz|reddedildi|gerçekleşmedi|gerceklesmedi)"
    r"|tahsil\s+edilemedi"
    r"|payment\s+(?:failed|declined|unsuccessful)"
    r"|card\s+(?:was\s+)?declined"
    r"|iade\s+(?:edildi|işlemi|tutarı|onayı|onayi)"
    r"|refund(?:ed)?"
    r")\b",
    re.IGNORECASE,
)

_WELCOME_OR_ACTIVATION_RE = re.compile(
    r"\b(?:tebrikler|hoş\s+geldiniz|welcome\s+to|you(?:'|’)?re\s+now\s+a\s+(?:member|subscriber)"
    r"|üyeliğiniz\s+başladı|denemeniz\s+başladı|free\s+trial\s+started)\b"
    r"|artık\s+bir\s+.{1,40}\s+üyesisiniz",
    re.IGNORECASE,
)

_EXCLUDED_RETAIL_MARKERS = (
    "trendyol",
    "hepsiburada",
    "n11.com",
    "ciceksepeti",
    "çiçeksepeti",
    "yemeksepeti",
    "getir",
    "migros",
    "uber",
    "marti",
    "martı",
    "bitaksi",
    "booking.com",
    "airbnb",
    "obilet",
    "biletix",
    "turkishairlines",
    "flypgs",
    "pegasus",
    "ikea",
    "decathlon",
    "mediamarkt",
    "teknosa",
    "vatanbilgisayar",
)

_PHYSICAL_SHIPPING_OR_ORDER_RE = re.compile(
    r"\b(?:kargonuz|kargoya\s+verildi|teslim\s+edildi|siparişiniz\s+yola\s+çıktı|siparisiniz\s+yola\s+cikti"
    r"|sipariş\s+edildi|order\s+confirmation|your\s+amazon(?:\.com(?:\.tr)?)?\s+order"
    r"|tahmini\s+teslimat|has\s+shipped|out\s+for\s+delivery|delivered)\b",
    re.IGNORECASE,
)

_AMAZON_PRIME_BILLING_RE = re.compile(
    r"\b(?:amazon\s+prime\s+(?:(?:ayl[ıi]k|y[ıi]ll[ıi]k|monthly|annual)\s+)?(?:üyeli[gğ]\w*|abonelik\w*|fatura\w*|makbuz\w*|ödeme\w*|yenileme\w*)"
    r"|prime\s+(?:membership|subscription)\s+(?:renewal|receipt|invoice|charged|billing|payment)"
    r"|prime\s+(?:üyeli[gğ]\w*|abonelik\w*)\s+(?:ödemeniz|faturanız|yenileme\w*))\b",
    re.IGNORECASE,
)

_WALLET_TOPUP_RE = re.compile(
    r"\b(?:steam\s+cüzdan\w*|cüzdan\s+bakiyesi|cüzdanınıza|steam\s+wallet|wallet\s+funds"
    r"|wallet\s+credit|bakiye\s+eklediniz|bakiye\s+yükle\w*|hediye\s+kartı|gift\s+card"
    r"|top[- ]?up|kodunuz|redemption\s+code)\b",
    re.IGNORECASE,
)

_GAME_STORE_DOMAINS = ("steampowered.com", "epicgames.com", "riotgames.com")

_RETAIL_MEMBERSHIP_OVERRIDE_RE = re.compile(
    r"\b(?:hepsiburada\s+premium|trendyol\s+plus|yemeksepeti\s+(?:club|pro)|uber\s+one"
    r"|abonelik|subscription|membership|yenileme|renewal|auto[- ]?renew)\b",
    re.IGNORECASE,
)

# --- Stage 2 Intent Classification Regexes ---
_RECEIPT_SUBJECT_RE = re.compile(
    r"\b(?:fatura\w*|makbuz\w*|receipt|invoice)\b",
    re.IGNORECASE,
)

_CANCELLATION_RE = re.compile(
    r"\b(?:"
    r"üyeliğiniz\s+(?:iptal\s+edildi|sonlandırıldı|sonlandirildi|sona\s+erdi)"
    r"|uyeliginiz\s+(?:iptal\s+edildi|sonlandirildi|sona\s+erdi)"
    r"|aboneliğiniz\s+(?:iptal\s+edildi|sona\s+erdi|sonlandırıldı|sonlandirildi)"
    r"|aboneliginiz\s+(?:iptal\s+edildi|sona\s+erdi|sonlandirildi)"
    r"|abonelik\s+(?:iptal\s+edildi|sonlandırıldı|sonlandirildi)"
    r"|iptal\s+onayı|iptal\s+onayi"
    r"|subscription\s+(?:has\s+been\s+)?(?:canceled|cancelled|expired|ended)"
    r"|membership\s+(?:has\s+been\s+)?(?:canceled|cancelled|ended)"
    r"|cancellation\s+confirmation"
    r")\b",
    re.IGNORECASE,
)

_PRICE_CHANGE_NOTICE_RE = re.compile(
    r"\b(?:"
    r"üyelik\s+fiyatın\w*|uyelik\s+fiyatin\w*"
    r"|abonelik\s+ücretin\w*|abonelik\s+ucretin\w*"
    r"|abonelik\s+fiyatın\w*|abonelik\s+fiyatin\w*"
    r"|fatura\s+tarihinden\s+itibaren"
    r"|olarak\s+değişecek|olarak\s+degisecek"
    r"|olarak\s+güncellenecek|olarak\s+guncellenecek"
    r"|yeni\s+fiyat\w*"
    r"|yeni\s+dönem\s+ücret\w*|yeni\s+donem\s+ucret\w*"
    r"|plan\s+fiyatın\w*|plan\s+fiyatin\w*"
    r"|membership\s+price"
    r"|subscription\s+price"
    r"|will\s+change\s+(?:from\b.+\b)?to\b|will\s+change\s+to"
    r"|will\s+increase\s+(?:from\b.+\b)?to\b|will\s+increase\s+to"
    r"|starting\s+on\s+your\s+next\s+billing\s+date"
    r"|new\s+price"
    r"|plan\s+price"
    r")\b",
    re.IGNORECASE,
)

_PAYMENT_CONFIRMATION_RE = re.compile(
    r"\b(?:makbuz\w*|fatura\w*|fatura\s+numaras[ıi]"
    r"|ödeme\s+alındı|odeme\s+alindi|ödemeniz|odemeniz"
    r"|tahsil\s+edildi|sipariş\s+makbuz\w*|sipariş\s+özeti|siparis\s+ozeti"
    r"|ödeme\s+özeti|odeme\s+ozeti|kartınızdan\s+çekildi|kartinizdan\s+cekildi"
    r"|üyelik\s+(?:ödemeniz|yenilendi|faturanız)|abonelik\s+(?:ödemeniz|yenilendi|faturanız)"
    r"|order\s+receipt|receipt|invoice|tax\s+invoice"
    r"|payment\s+(?:received|confirmation)|amount\s+paid|total\s+paid|your\s+payment"
    r"|billed|statement|was\s+charged|charged\s+on|paid\s+on|invoice\s+#?\S*\s+paid)\b",
    re.IGNORECASE,
)

_RENEWAL_NOTICE_RE = re.compile(
    r"\b(?:"
    r"otomatik\s+olarak\s+yenilenecek|otomatik\s+yenilenecek"
    r"|yenileme\s+tarihi|yenileme\s+tutar[ıi]"
    r"|yaklaşan\s+(?:ödeme|tahsilat|yenileme)|yaklasan\s+(?:odeme|tahsilat|yenileme)"
    r"|will\s+automatically\s+renew|auto[- ]?renew"
    r"|upcoming\s+(?:charge|renewal|payment)"
    r"|renewal\s+reminder"
    r")\b",
    re.IGNORECASE,
)

_NEW_PRICE_PREFIX_ANCHOR_RE = re.compile(
    r"(?:fatura\s+tarihinden\s+itibaren|tarihinden\s+itibaren|itibaren"
    r"|yeni\s+(?:ayl[ıi]k\s+|y[ıi]ll[ıi]k\s+)?fiyat\w*|yeni\s+dönem\s+ücret\w*|yeni\s+donem\s+ucret\w*|yenileme\s+tutar[ıi]"
    r"|will\s+change\s+to|will\s+increase\s+to|changing\s+to|increasing\s+to|new\s+price|\bto)"
    r"\s*(?:ayl[ıi]k\s+|y[ıi]ll[ıi]k\s+|monthly\s+|yearly\s+|annual\s+)?[:\-–]?\s*$",
    re.IGNORECASE,
)

_NEW_PRICE_SUFFIX_ANCHOR_RE = re.compile(
    r"^\s*(?:olarak\s+(?:değişecek|degisecek|güncellenecek|guncellenecek|yenilenecek)"
    r"|olacak\b|yüksel\w*|yuksel\w*)",
    re.IGNORECASE,
)

_EXPLICIT_SUBSCRIPTION_RE = re.compile(
    r"\b(?:"
    r"abonelik|aboneli[gğ]\w*|üyelik|uyelik|üyeli[gğ]\w*|uyeli[gğ]\w*|yenileme|otomatik\s+yenileme|otomatik\s+[oö]deme"
    r"|subscription|membership|renewal|auto[- ]?renew\w*"
    r"|monthly\s+plan|annual\s+plan|yearly\s+plan|monthly"
    r"|ayl[ıi]k\s+plan|y[ıi]ll[ıi]k\s+plan|ayl[ıi]k\s+[uü]yelik|y[ıi]ll[ıi]k\s+[uü]yelik|ayl[ıi]k|y[ıi]ll[ıi]k"
    r"|google\s+one|gemini|google\s+ai\s+pro|youtube\s+premium|spotify|chatgpt|claude\s+pro|amazon\s+prime"
    r")\b|(?<![A-Za-z0-9])icloud\+(?![A-Za-z0-9])",
    re.IGNORECASE,
)

_CORPORATE_OR_ANNUAL_OVERRIDE_RE = re.compile(
    r"\b(?:kurumsal|şirket|sirket|enterprise|business|team|workspace|koltuk|seats)\b",
    re.IGNORECASE,
)

_TRUSTED_HIGH_BILLING_ADDRESSES = (
    "googleplay-noreply@google.com",
    "payments-noreply@google.com",
    "googleone-noreply@google.com",
    "no_reply@email.apple.com",
    "noreply@email.apple.com",
)

_DIRECT_BILLING_PREFIXES = (
    "billing@",
    "receipts@",
    "invoice@",
    "invoices@",
    "payments@",
    "uyelik@",
    "aws-billing@",
    "no-reply-aws@",
)

_CONSUMER_WEBMAIL_DOMAINS = {
    "gmail.com",
    "googlemail.com",
    "outlook.com",
    "hotmail.com",
    "live.com",
    "yahoo.com",
    "icloud.com",
    "yandex.com",
    "proton.me",
    "protonmail.com",
}

_LINE_ITEM_LABEL_RES = (
    re.compile(
        r"(?:ürün|urun|öğe|oge|paket|item|abonelik|subscription|sipariş|siparis|hizmet|service|uygulama|app|plan)\s*:\s*([^\n\r|•]{2,70})",
        re.IGNORECASE,
    ),
    re.compile(
        r"(?:your\s+receipt\s+from|receipt\s+from|invoice\s+from)\s+([^\n\r(#–-]{2,55})",
        re.IGNORECASE,
    ),
    re.compile(
        r"^([A-ZÇĞİÖŞÜ][A-Za-zÇĞİÖŞÜçğıöşü0-9+&.' -]{1,45}?)\s+(?:faturanız|ödeme\s+makbuzunuz|receipt|invoice)\b",
        re.IGNORECASE,
    ),
)

_GENERIC_SENDER_WORDS_RE = re.compile(
    r"\b(?:billing|receipts?|invoice|invoices|payments?|support|no[- ]?reply|noreply|team|hello|info|fatura|bildirim|notifications?)\b",
    re.IGNORECASE,
)

_IGNORED_DYNAMIC_ITEMS = {
    "google",
    "google play",
    "google payments",
    "apple",
    "app store",
    "itunes",
    "iyzico",
    "stripe",
    "paypal",
    "paddle",
    "fatura",
    "makbuz",
    "sipariş",
    "siparis",
    "toplam",
    "total",
    "receipt",
    "invoice",
    "subscription",
    "abonelik",
}

_STRICT_GAIN_CASE_RE = re.compile(r"(?<![A-Za-zÇĞİÖŞÜçğıöşü])GA[İI]N(?![A-Za-zÇĞİÖŞÜçğıöşü])")
_STRICT_GAIN_DOMAIN_RE = re.compile(r"\bgain\.(?:tv|com)\b|\bgain\s+medya\b", re.I)

_SENDER_DOMAIN_INDEX: list[tuple[str, CatalogServiceOut]] = sorted(
    (
        (domain.lower(), svc)
        for svc in CATALOG_SERVICES
        for domain in svc.sender_domains
    ),
    key=lambda pair: len(pair[0]),
    reverse=True,
)

_GOOGLE_AI_STRICT_RE = re.compile(
    r"\b(?:google\s+ai\s+(?:pro|plus|ultra|premium|plan)|gemini\s+(?:advanced|pro|plus|ultra|öğrenci|ogrenci|student)|google\s+one\s+(?:ai|öğrenci|ogrenci|student))\b"
    r"|(?:\bgoogle\b.*\bgemini\b)"
    r"|(?:\bgemini\b(?=.*\b(?:google|abonelik|subscription|plan|monthly|aylık|yıllık|annual|deneme|trial|öğrenci|ogrenci|student)\b))",
    re.IGNORECASE | re.DOTALL,
)

_AGGREGATOR_STRICT_PATTERNS: list[tuple[str, list[re.Pattern[str]]]] = [
    (
        "youtube_premium",
        [
            re.compile(
                r"\byoutube\s+(?:premium|music)(?:\s+(?:öğrenci|ogrenci|bireysel|aile|student|family))?\b",
                re.I,
            ),
            re.compile(r"\bgoogle\s*\*\s*youtube\b", re.I),
        ],
    ),
    ("apple_music", [re.compile(r"\bapple\s+music\b", re.I), re.compile(r"\bitunes\s+music\b", re.I)]),
    ("icloud_plus", [re.compile(r"(?<![A-Za-z0-9])icloud\+(?![A-Za-z0-9])", re.I), re.compile(r"\bicloud\s+(?:50\s*gb|200\s*gb|2\s*tb|6\s*tb|12\s*tb|depolama|storage)\b", re.I), re.compile(r"\bapple\s+icloud\b", re.I)]),
    ("google_one", [re.compile(r"\bgoogle\s+one(?:\s+ai)?\b", re.I), re.compile(r"\bgoogle\s*\*\s*google\s+one\b", re.I), re.compile(r"\bgoogle\s+(?:storage|depolama)\b", re.I)]),
    ("google_workspace", [re.compile(r"\bgoogle\s+workspace\b", re.I), re.compile(r"\bgoogle\s*\*\s*workspace\b", re.I), re.compile(r"\bg\s*suite\b", re.I)]),
    ("netflix", [re.compile(r"\bnetflix(?:\.com)?\b", re.I)]),
    ("disney_plus", [re.compile(r"(?<![A-Za-z0-9])disney\+(?![A-Za-z0-9])", re.I), re.compile(r"\bdisney\s+plus\b", re.I), re.compile(r"\bdisneyplus\b", re.I)]),
    ("amazon_prime", [re.compile(r"\bamazon\s+prime\b", re.I), re.compile(r"\bprime\s+video\b", re.I), re.compile(r"\bamzn\s+prime\b", re.I)]),
    ("exxen", [re.compile(r"\bexxen(?:\.com|spor)?\b", re.I)]),
    ("blutv", [re.compile(r"\bblutv(?:\.com)?\b", re.I), re.compile(r"\bblu\s+tv\b", re.I), re.compile(r"\bhbo\s+max\b", re.I), re.compile(r"\bmax\s+abonelik\b", re.I)]),
    ("gain", [_STRICT_GAIN_DOMAIN_RE, _STRICT_GAIN_CASE_RE]),
    ("mubi", [re.compile(r"\bmubi(?:\.com)?\b", re.I)]),
    ("tod", [re.compile(r"\btod\s*tv\b", re.I), re.compile(r"\btodtv(?:\.com(?:\.tr)?)?\b", re.I), re.compile(r"\btod\s+abonelik\b", re.I)]),
    (
        "kick",
        [
            re.compile(r"\bkick\.com\b", re.I),
            re.compile(r"\bkick\s+(?:streaming|subscription|abonelik|channel|kanal)\b", re.I),
            re.compile(r"\bKick\b(?!\s+(?:off|start|started|starting|back|in|out|up|it)\b)"),
        ],
    ),
    (
        "spotify",
        [
            re.compile(
                r"\bspotify(?:\s+(?:ab|premium|bireysel|individual|duo|family|aile|student|öğrenci|ogrenci|mini))*\b",
                re.I,
            )
        ],
    ),
    ("xbox_game_pass", [re.compile(r"\bxbox\s+(?:game\s+pass|live)\b", re.I), re.compile(r"\bgame\s+pass\s+ultimate\b", re.I)]),
    ("playstation_plus", [re.compile(r"\bplaystation\s+(?:plus|network)\b", re.I), re.compile(r"\bps\s+plus\b", re.I)]),
    ("microsoft_365", [re.compile(r"\bmicrosoft\s+365\b", re.I), re.compile(r"\boffice\s+365\b", re.I)]),
    ("dropbox", [re.compile(r"\bdropbox(?:\s+(?:plus|pro|essentials))?\b", re.I)]),
    ("chatgpt_plus", [re.compile(r"\bchatgpt(?:\s+(?:plus|pro|team|go))?\b", re.I), re.compile(r"\bopenai\b", re.I)]),
    ("claude_pro", [re.compile(r"\bclaude(?:\.(?:ai)|(?:\s+(?:pro|max|team)))\b", re.I), re.compile(r"\banthropic\b", re.I)]),
    ("github_copilot", [re.compile(r"\bgithub\s+copilot\b", re.I), re.compile(r"\bgithub\s+(?:pro|team|enterprise)\b", re.I)]),
    ("cursor", [re.compile(r"\bcursor\.com\b", re.I), re.compile(r"\bcursor\s+(?:pro|ai|ultra|business|subscription)\b", re.I), re.compile(r"\banysphere\b", re.I)]),
    ("midjourney", [re.compile(r"\bmidjourney\b", re.I)]),
    ("adobe_cc", [re.compile(r"\badobe\s+(?:creative\s+cloud|photoshop|illustrator|acrobat|systems)\b", re.I)]),
    ("canva_pro", [re.compile(r"\bcanva(?:\s+(?:pro|teams))?\b", re.I)]),
    ("notion", [re.compile(r"\bnotion\.so\b", re.I), re.compile(r"\bnotion\s+(?:labs|plus|business|ai|subscription)\b", re.I)]),
    ("figma", [re.compile(r"\bfigma(?:\s+(?:pro|professional|organization|dev))?\b", re.I)]),
    ("discord_nitro", [re.compile(r"\bdiscord\s+nitro\b", re.I)]),
    ("telegram_premium", [re.compile(r"\btelegram\s+premium\b", re.I)]),
    ("linkedin_premium", [re.compile(r"\blinkedin\s+premium\b", re.I), re.compile(r"\bsales\s+navigator\b", re.I)]),
    ("vercel", [re.compile(r"\bvercel(?:\s+pro)?\b", re.I)]),
    ("supabase", [re.compile(r"\bsupabase(?:\s+pro)?\b", re.I)]),
    ("digitalocean", [re.compile(r"\bdigitalocean\b", re.I)]),
    ("aws", [re.compile(r"\bamazon\s+web\s+services\b", re.I), re.compile(r"\baws\b")]),
    ("hetzner", [re.compile(r"\bhetzner\b", re.I)]),
    ("slack", [re.compile(r"\bslack\.com\b", re.I), re.compile(r"\bslack\s+(?:pro|business\+?)\b", re.I)]),
    ("linear", [re.compile(r"\blinear\.app\b", re.I), re.compile(r"\blinear\s+(?:standard|plus|orbit)\b", re.I)]),
]


@dataclass
class ParsedGmailEvent:
    intent: GmailIntent
    resolved: dict
    amount: float
    currency: Currency | None
    previous_amount: float | None
    billing_date: date
    timestamp_ms: int
    cycle: BillingCycle
    is_explicit_sub: bool
    sender_domain: str
    from_address: str | None
    subject: str | None
    snippet: str
    trusted_sender_bonus: int
    trial_start_date: date | None = None
    trial_end_date: date | None = None
    has_explicit_trial_end: bool = False


def _decode_text_bytes(raw_bytes: bytes) -> str:
    for enc in ("utf-8-sig", "utf-8", "cp1254", "latin-1"):
        try:
            return raw_bytes.decode(enc)
        except UnicodeDecodeError:
            continue
    return raw_bytes.decode("utf-8", errors="replace")


def _decode_b64url(data: str) -> str:
    if not data:
        return ""
    padded = data + "=" * ((4 - len(data) % 4) % 4)
    try:
        raw = base64.urlsafe_b64decode(padded.encode("ascii"))
        return _decode_text_bytes(raw)
    except Exception:
        return ""


def _strip_html(raw_html: str) -> str:
    no_head = _HTML_HEAD_RE.sub(" ", raw_html)
    no_comments = _HTML_COMMENT_RE.sub(" ", no_head)
    no_scripts = _STYLE_SCRIPT_RE.sub(" ", no_comments)
    with_cells = _HTML_CELL_BREAK_RE.sub(" ", no_scripts)
    with_breaks = _HTML_BLOCK_BREAK_RE.sub("\n", with_cells)
    no_tags = _HTML_TAG_RE.sub(" ", with_breaks)
    unescaped = html.unescape(no_tags).replace("\u00a0", " ").replace("\u202f", " ")
    lines = [re.sub(r"[ \t]+", " ", ln).strip() for ln in unescaped.splitlines()]
    return "\n".join(ln for ln in lines if ln)


def _extract_body_from_payload(payload: dict | None) -> str:
    if not payload:
        return ""

    plain_parts: list[str] = []
    html_parts: list[str] = []

    def _walk(part: dict) -> None:
        mime = (part.get("mimeType") or "").lower().split(";", 1)[0].strip()
        body_data = (part.get("body") or {}).get("data")
        if body_data:
            decoded = _decode_b64url(body_data)
            if mime.startswith("text/plain"):
                stripped_plain = decoded.replace("\u00a0", " ").strip()
                if stripped_plain:
                    plain_parts.append(stripped_plain)
            elif mime.startswith("text/html"):
                stripped_html = _strip_html(decoded)
                if stripped_html:
                    html_parts.append(stripped_html)
        for child in part.get("parts") or []:
            _walk(child)

    _walk(payload)
    sections: list[str] = []
    if plain_parts:
        sections.append("\n".join(plain_parts)[:12000])
    if html_parts:
        sections.append("\n".join(html_parts)[:16000])
    return "\n".join(sections).strip()


def _normalize_number(raw: str) -> float | None:
    s = raw.strip()
    if not s:
        return None
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        parts = s.split(",")
        if len(parts) == 2 and len(parts[1]) <= 2:
            s = parts[0] + "." + parts[1]
        else:
            s = s.replace(",", "")
    elif "." in s:
        parts = s.split(".")
        if len(parts) == 2 and len(parts[1]) == 3 and len(parts[0]) >= 1:
            s = parts[0] + parts[1]
    try:
        val = float(s)
        return round(val, 2) if val > 0 else None
    except ValueError:
        return None


def _normalize_currency(token: str) -> Currency:
    t = token.strip().upper()
    if "$" in t or "USD" in t:
        return "USD"
    if "€" in t or "EUR" in t:
        return "EUR"
    return "TRY"


def _extract_all_amounts(text: str) -> list[tuple[int, int, float, Currency]]:
    raw_hits: list[tuple[int, int, float | None, Currency]] = []
    for pattern, _ in AMOUNT_PATTERNS:
        for match in pattern.finditer(text):
            cur_token = match.groupdict().get("cur") or match.groupdict().get("cur_code") or ""
            if not cur_token:
                continue
            cur = _normalize_currency(cur_token)
            num = _normalize_number(match.group("num"))
            if num is not None and num > 250000:
                continue
            raw_hits.append((match.start(), match.end(), num, cur))

    raw_hits.sort(key=lambda item: (item[0], -(item[1] - item[0])))
    deduped: list[tuple[int, int, float, Currency]] = []
    occupied_end = -1
    for start, end, num, cur in raw_hits:
        if start < occupied_end:
            continue
        occupied_end = end
        if num is not None:
            deduped.append((start, end, num, cur))
    return deduped


def _extract_amount(text: str) -> tuple[float, Currency] | None:
    hits = _extract_all_amounts(text)
    if not hits:
        return None
    return hits[0][2], hits[0][3]


def _safe_date(y: int, m: int, d: int) -> date | None:
    try:
        return date(y, m, d)
    except ValueError:
        return None


def _extract_date(text: str, ref_today: date) -> date | None:
    m_iso = ISO_DATE_RE.search(text)
    if m_iso:
        dt = _safe_date(int(m_iso.group("y")), int(m_iso.group("m")), int(m_iso.group("d")))
        if dt:
            return dt

    m_dmy = DMY_DATE_RE.search(text)
    if m_dmy:
        dt = _safe_date(int(m_dmy.group("y")), int(m_dmy.group("m")), int(m_dmy.group("d")))
        if dt:
            return dt

    for m_txt in TEXT_DATE_DMY_RE.finditer(text):
        mon = MONTHS_MAP.get(m_txt.group("mon").lower())
        if mon:
            y = int(m_txt.group("y")) if m_txt.group("y") else ref_today.year
            dt = _safe_date(y, mon, int(m_txt.group("d")))
            if dt:
                return dt

    for m_txt in TEXT_DATE_MDY_RE.finditer(text):
        mon = MONTHS_MAP.get(m_txt.group("mon").lower())
        if mon:
            y = int(m_txt.group("y")) if m_txt.group("y") else ref_today.year
            dt = _safe_date(y, mon, int(m_txt.group("d")))
            if dt:
                return dt

    return None


def _add_months(base: date, months: int) -> date:
    total = (base.year * 12 + (base.month - 1)) + months
    year = total // 12
    month = (total % 12) + 1
    max_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(base.day, max_day))


def _suggest_next_renewal(detected: date | None, cycle: BillingCycle, ref_today: date) -> date:
    step_months = 12 if cycle == "yearly" else 1
    if detected is None:
        return _add_months(ref_today, step_months)
    if detected > ref_today:
        return detected
    for step in range(1, 61):
        candidate = _add_months(detected, step_months * step)
        if candidate >= ref_today:
            return candidate
    return _add_months(ref_today, step_months)


def _infer_cycle(text: str, service: CatalogServiceOut | None) -> BillingCycle:
    lower = text.lower()
    if any(k in lower for k in ("yıllık", "yillik", "annual", "yearly", "/yr", "12 ay")):
        return "yearly"
    if any(k in lower for k in ("ücretsiz deneme", "ucretsiz deneme", "free trial", "trial")):
        return "trial"
    if service is not None:
        return service.default_cycle
    return "monthly"


def _redact_excerpt(text: str) -> str:
    redacted = PAN_REDACT_RE.sub("****", text.strip())
    return redacted[:180]


def _domain_matches(sender_domain: str, target_domain: str) -> bool:
    if not sender_domain or not target_domain:
        return False
    return sender_domain == target_domain or sender_domain.endswith("." + target_domain)


def _is_aggregator_domain(sender_domain: str) -> bool:
    return any(_domain_matches(sender_domain, agg) for agg in AGGREGATOR_SENDER_DOMAINS)


def _match_sender_domain_service(sender_domain: str, text: str) -> CatalogServiceOut | None:
    if not sender_domain:
        return None
    if _domain_matches(sender_domain, "microsoft.com") and re.search(
        r"\bxbox(?:\s+(?:game\s+pass|live))?\b", text, re.I
    ):
        return CATALOG_BY_ID.get("xbox_game_pass")
    if _domain_matches(sender_domain, "amazon.com") and (
        _domain_matches(sender_domain, "aws.amazon.com")
        or re.search(r"\bamazon\s+web\s+services\b|\bAWS\b", text)
    ):
        return CATALOG_BY_ID.get("aws")
    for dom, svc in _SENDER_DOMAIN_INDEX:
        if _domain_matches(sender_domain, dom):
            return svc
    return None


def _match_aggregator_service_strict(text: str) -> CatalogServiceOut | None:
    if not text:
        return None
    for cid, patterns in _AGGREGATOR_STRICT_PATTERNS:
        if any(pat.search(text) for pat in patterns):
            return CATALOG_BY_ID.get(cid)
    return None


def _clean_extracted_item_name(raw_name: str) -> str:
    cleaned = re.sub(
        r"\b\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?\s*(?:TL|TRY|₺|USD|\$|EUR|€)\b.*$",
        "",
        raw_name,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(
        r"\s*\((?:aylık|yıllık|monthly|yearly|annual|auto-renew|ücretsiz\s+deneme|free\s+trial|trial)\)\s*$",
        "",
        cleaned,
        flags=re.IGNORECASE,
    )
    cleaned = re.sub(r"\s*#\S+$", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip(" -–:•|,.")
    if not cleaned or len(cleaned) < 2 or cleaned.isdigit():
        return ""
    if cleaned.lower() in _IGNORED_DYNAMIC_ITEMS:
        return ""
    return cleaned[:70]


def _root_domain(domain: str) -> str:
    parts = [p for p in domain.lower().split(".") if p]
    if len(parts) >= 3 and parts[-2] in ("com", "co", "net", "org") and len(parts[-1]) == 2:
        return ".".join(parts[-3:])
    if len(parts) >= 2:
        return ".".join(parts[-2:])
    return domain.lower()


def _derive_direct_brand_name(display_name: str, sender_domain: str) -> str:
    cleaned_disp = _GENERIC_SENDER_WORDS_RE.sub(" ", display_name)
    cleaned_disp = re.sub(r"[\"'<>()]+", " ", cleaned_disp)
    cleaned_disp = re.sub(r"\s+", " ", cleaned_disp).strip(" -–:•|,.")
    if len(cleaned_disp) >= 2 and cleaned_disp.lower() not in _IGNORED_DYNAMIC_ITEMS:
        return cleaned_disp[:60]

    root = _root_domain(sender_domain)
    brand_part = root.split(".")[0] if root else ""
    if not brand_part:
        return ""
    return brand_part.replace("-", " ").title()


def _resolve_gmail_merchant(
    sender_display: str, sender_domain: str, subject: str, snippet: str, body: str
) -> dict | None:
    combined_text = f"{subject}\n{snippet}\n{body}".strip()

    if _is_aggregator_domain(sender_domain):
        if _GOOGLE_AI_STRICT_RE.search(combined_text):
            return {
                "group_key_base": ("cat", "google_one"),
                "service_name": "Google One / Gemini",
                "catalog_id": "google_one",
                "category": "Yapay Zeka",
                "cancel_url": "https://one.google.com/settings",
                "icon_key": "google",
                "brand_color": "#4285F4",
                "logo_slug": "google",
                "domain": "one.google.com",
                "catalog_service": CATALOG_BY_ID.get("google_one"),
            }

        strict_cat = _match_aggregator_service_strict(combined_text)
        if strict_cat is not None:
            return {
                "group_key_base": ("cat", strict_cat.id),
                "service_name": strict_cat.name,
                "catalog_id": strict_cat.id,
                "category": strict_cat.category,
                "cancel_url": strict_cat.cancel_url,
                "icon_key": strict_cat.icon_key,
                "brand_color": strict_cat.brand_color,
                "logo_slug": strict_cat.logo_slug,
                "domain": strict_cat.domain,
                "catalog_service": strict_cat,
            }

        for pat in _LINE_ITEM_LABEL_RES:
            for match in pat.finditer(combined_text):
                candidate_name = _clean_extracted_item_name(match.group(1))
                if not candidate_name:
                    continue
                if _GOOGLE_AI_STRICT_RE.search(candidate_name):
                    return {
                        "group_key_base": ("cat", "google_one"),
                        "service_name": "Google One / Gemini",
                        "catalog_id": "google_one",
                        "category": "Yapay Zeka",
                        "cancel_url": "https://one.google.com/settings",
                        "icon_key": "google",
                        "brand_color": "#4285F4",
                        "logo_slug": "google",
                        "domain": "one.google.com",
                        "catalog_service": CATALOG_BY_ID.get("google_one"),
                    }
                cat_match = _match_aggregator_service_strict(candidate_name)
                if cat_match is not None:
                    return {
                        "group_key_base": ("cat", cat_match.id),
                        "service_name": cat_match.name,
                        "catalog_id": cat_match.id,
                        "category": cat_match.category,
                        "cancel_url": cat_match.cancel_url,
                        "icon_key": cat_match.icon_key,
                        "brand_color": cat_match.brand_color,
                        "logo_slug": cat_match.logo_slug,
                        "domain": cat_match.domain,
                        "catalog_service": cat_match,
                    }
                norm_key = re.sub(r"[^a-z0-9çğıöşü]+", "_", candidate_name.lower()).strip("_")
                return {
                    "group_key_base": ("item", norm_key),
                    "service_name": candidate_name,
                    "catalog_id": None,
                    "category": "Diğer",
                    "cancel_url": None,
                    "icon_key": None,
                    "brand_color": "#0F294A",
                    "logo_slug": None,
                    "domain": None,
                    "catalog_service": None,
                }
        return None

    direct_cat = _match_sender_domain_service(sender_domain, combined_text)
    if direct_cat is not None:
        return {
            "group_key_base": ("cat", direct_cat.id),
            "service_name": direct_cat.name,
            "catalog_id": direct_cat.id,
            "category": direct_cat.category,
            "cancel_url": direct_cat.cancel_url,
            "icon_key": direct_cat.icon_key,
            "brand_color": direct_cat.brand_color,
            "logo_slug": direct_cat.logo_slug,
            "domain": direct_cat.domain,
            "catalog_service": direct_cat,
        }

    if not sender_domain or _domain_matches(sender_domain, "example"):
        return None
    root_dom = _root_domain(sender_domain)
    if root_dom in _CONSUMER_WEBMAIL_DOMAINS:
        return None

    brand_name = _derive_direct_brand_name(sender_display, sender_domain)
    if not brand_name:
        return None

    return {
        "group_key_base": ("domain", root_dom),
        "service_name": brand_name,
        "catalog_id": None,
        "category": "Diğer",
        "cancel_url": f"https://{root_dom}" if root_dom else None,
        "icon_key": None,
        "brand_color": "#0F294A",
        "logo_slug": None,
        "domain": root_dom or None,
        "catalog_service": None,
    }


def _pick_price_change_pair(window_text: str) -> tuple[float, Currency, float | None] | None:
    hits = [h for h in _extract_all_amounts(window_text) if h[2] > 0]
    if not hits:
        return None
    if len(hits) == 1:
        return hits[0][2], hits[0][3], None

    new_idx: int | None = None
    for idx, (start, end, _amt, _cur) in enumerate(hits):
        before = window_text[max(0, start - 65) : start]
        after = window_text[end : end + 45]
        if _NEW_PRICE_SUFFIX_ANCHOR_RE.search(after) or _NEW_PRICE_PREFIX_ANCHOR_RE.search(before):
            new_idx = idx

    if new_idx is None:
        new_idx = len(hits) - 1

    new_amt = hits[new_idx][2]
    new_cur = hits[new_idx][3]
    prev_amt: float | None = None
    for idx, (_s, _e, amt, cur) in enumerate(hits):
        if idx != new_idx and cur == new_cur and round(amt, 2) != round(new_amt, 2):
            prev_amt = amt
            break

    return new_amt, new_cur, prev_amt


def _extract_price_change_amounts(
    subject: str, snippet: str, body: str
) -> tuple[float, Currency, float | None] | None:
    combined = f"{subject}\n{snippet}\n{body}"
    lines = [ln.strip() for ln in combined.splitlines() if ln.strip()]

    for i, line in enumerate(lines):
        if _PRICE_CHANGE_NOTICE_RE.search(line):
            window = line
            if i + 1 < len(lines):
                window = f"{line} {lines[i + 1]}"
            picked = _pick_price_change_pair(window)
            if picked is not None:
                return picked

    for m in _PRICE_CHANGE_NOTICE_RE.finditer(combined):
        lo = max(0, m.start() - 120)
        hi = min(len(combined), m.end() + 140)
        picked = _pick_price_change_pair(combined[lo:hi])
        if picked is not None:
            return picked

    return None


def _extract_receipt_amount(subject: str, snippet: str, body: str) -> tuple[float, Currency] | None:
    combined = f"{subject}\n{snippet}\n{body}"
    for m in _RECEIPT_TOTAL_LINE_RE.finditer(combined):
        found = _extract_amount(m.group(1))
        if found is not None and found[0] > 0:
            return found

    for line in combined.splitlines():
        if _PAYMENT_CONFIRMATION_RE.search(line) or re.search(
            r"\b(?:ödendi|odendi|alındı|alindi|çekildi|cekildi|paid|charged|billed)\b",
            line,
            re.IGNORECASE,
        ):
            found = _extract_amount(line)
            if found is not None and found[0] > 0:
                return found

    return _extract_amount(subject)


def _extract_renewal_amount(subject: str, snippet: str, body: str) -> tuple[float, Currency] | None:
    combined = f"{subject}\n{snippet}\n{body}"
    for m in _RECEIPT_TOTAL_LINE_RE.finditer(combined):
        found = _extract_amount(m.group(1))
        if found is not None and found[0] > 0:
            return found

    for line in combined.splitlines():
        if _RENEWAL_NOTICE_RE.search(line) or re.search(
            r"\b(?:yenileme|renewal|tutar|amount|ücret|fiyat|price)\b",
            line,
            re.IGNORECASE,
        ):
            found = _extract_amount(line)
            if found is not None and found[0] > 0:
                return found

    return _extract_amount(subject)


def _is_unrealistic_consumer_amount(
    amount: float,
    currency: Currency,
    cycle: BillingCycle,
    catalog_service: CatalogServiceOut | None,
    combined_text: str,
) -> bool:
    if cycle == "yearly":
        if catalog_service and catalog_service.recommended_for == "personal":
            limits = {"TRY": 15000.0, "USD": 600.0, "EUR": 600.0}
            return amount > limits.get(currency, 15000.0)
        return False

    if _CORPORATE_OR_ANNUAL_OVERRIDE_RE.search(combined_text):
        return False

    if catalog_service is not None:
        if catalog_service.category in ("Müzik", "Yayın & Medya"):
            limits = {"TRY": 2000.0, "USD": 100.0, "EUR": 100.0}
            return amount > limits.get(currency, 2000.0)
        if catalog_service.recommended_for == "personal":
            limits = {"TRY": 3500.0, "USD": 150.0, "EUR": 150.0}
            return amount > limits.get(currency, 3500.0)

    return False


def _is_excluded_retail_order(
    from_address: str,
    sender_domain: str,
    display_name: str,
    subject: str,
    combined_text: str,
) -> bool:
    if _WALLET_TOPUP_RE.search(combined_text):
        return True

    if any(_domain_matches(sender_domain, d) for d in _GAME_STORE_DOMAINS):
        if not re.search(r"\b(?:abonelik|subscription|renewal)\b", combined_text, re.IGNORECASE):
            return True

    is_aws = (
        _domain_matches(sender_domain, "aws.amazon.com")
        or _domain_matches(sender_domain, "amazonaws.com")
        or from_address.startswith(("aws-", "no-reply-aws@"))
        or bool(
            _domain_matches(sender_domain, "amazon.com")
            and re.search(r"\bamazon\s+web\s+services\b|\bAWS\b", f"{display_name}\n{subject}")
        )
    )
    if is_aws:
        return False

    is_amazon = _domain_matches(sender_domain, "amazon.com") or _domain_matches(
        sender_domain, "amazon.com.tr"
    )
    if is_amazon:
        if _PHYSICAL_SHIPPING_OR_ORDER_RE.search(combined_text):
            return True
        if from_address.startswith(
            ("otomatik-onay@", "auto-confirm@", "shipment-tracking@", "order-update@")
        ) and not _AMAZON_PRIME_BILLING_RE.search(subject):
            return True
        return not _AMAZON_PRIME_BILLING_RE.search(combined_text)

    haystack = f"{sender_domain} {display_name}".lower()
    if any(m in haystack for m in _EXCLUDED_RETAIL_MARKERS):
        if _PHYSICAL_SHIPPING_OR_ORDER_RE.search(combined_text) and not re.search(
            r"\b(?:hepsiburada\s+premium|trendyol\s+plus|yemeksepeti\s+(?:club|pro)|uber\s+one)\b",
            combined_text,
            re.IGNORECASE,
        ):
            return True
        return not _RETAIL_MEMBERSHIP_OVERRIDE_RE.search(combined_text)

    return False


def extract_gmail_message_fields(raw_msg: dict) -> dict:
    payload = raw_msg.get("payload") or {}
    headers = {
        (h.get("name") or "").lower(): (h.get("value") or "")
        for h in payload.get("headers") or []
    }
    sender = headers.get("from", "")
    display_name, raw_addr = parseaddr(sender)
    from_address = raw_addr.strip().lower()
    subject = headers.get("subject", "")
    date_header = headers.get("date", "")
    email_date: date | None = None
    ts_ms = 0
    if raw_msg.get("internalDate"):
        try:
            ts_ms = int(raw_msg["internalDate"])
        except Exception:
            ts_ms = 0

    if date_header:
        try:
            dt_obj = parsedate_to_datetime(date_header)
            email_date = dt_obj.date()
            if ts_ms == 0:
                ts_ms = int(dt_obj.timestamp() * 1000)
        except Exception:
            email_date = None
    if email_date is None and ts_ms > 0:
        try:
            email_date = datetime.fromtimestamp(ts_ms / 1000.0, tz=timezone.utc).date()
        except Exception:
            email_date = None

    snippet = html.unescape(raw_msg.get("snippet") or "")
    body = _extract_body_from_payload(payload)
    return {
        "sender": sender,
        "display_name": display_name.strip(),
        "from_address": from_address,
        "subject": subject,
        "email_date": email_date,
        "timestamp_ms": ts_ms,
        "snippet": snippet,
        "body": body,
    }


def _is_confirmed_free_trial(from_address: str, combined_text: str) -> bool:
    if _CONFIRMED_FREE_TRIAL_RE.search(combined_text):
        return True
    if (
        from_address in _STORE_RECEIPT_SENDERS
        and _ZERO_CURRENCY_RE.search(combined_text)
        and (_TRIAL_KEYWORD_RE.search(combined_text) or _ZERO_PRICE_SUB_HINT_RE.search(combined_text))
    ):
        return True
    return False


def _lookup_month(token: str) -> int | None:
    norm = token.strip().lower().replace("\u0307", "").rstrip(".")
    return MONTHS_MAP.get(norm)


def _is_valid_trial_end_date(dt: date | None, start: date) -> bool:
    return dt is not None and start < dt <= (start + timedelta(days=460))


def _resolve_trial_date_match(
    y: int | None, m: int, d: int, start: date
) -> date | None:
    if y is not None:
        return _safe_date(y, m, d)
    cand = _safe_date(start.year, m, d)
    if cand is None or cand <= start:
        cand = _safe_date(start.year + 1, m, d)
    return cand


def _extract_trial_dates(combined_text: str, trial_start_date: date) -> tuple[date, bool]:
    # Priority 1: Explicit end/billing date near trial-end or first-charge phrases
    best_explicit: tuple[int, date] | None = None
    for anchor in _TRIAL_END_ANCHOR_RE.finditer(combined_text):
        lo = max(0, anchor.start() - 60)
        hi = min(len(combined_text), anchor.end() + 60)
        window = combined_text[lo:hi]
        anchor_mid = (anchor.start() + anchor.end()) // 2

        candidates_in_win: list[tuple[int, date]] = []
        for m_iso in ISO_DATE_RE.finditer(window):
            dt = _safe_date(int(m_iso.group("y")), int(m_iso.group("m")), int(m_iso.group("d")))
            if _is_valid_trial_end_date(dt, trial_start_date):
                pos = lo + (m_iso.start() + m_iso.end()) // 2
                candidates_in_win.append((abs(pos - anchor_mid), dt))  # type: ignore[arg-type]

        for m_dmy in DMY_DATE_RE.finditer(window):
            dt = _safe_date(int(m_dmy.group("y")), int(m_dmy.group("m")), int(m_dmy.group("d")))
            if _is_valid_trial_end_date(dt, trial_start_date):
                pos = lo + (m_dmy.start() + m_dmy.end()) // 2
                candidates_in_win.append((abs(pos - anchor_mid), dt))  # type: ignore[arg-type]

        for m_tdmy in _TRIAL_TEXT_DMY_RE.finditer(window):
            mon = _lookup_month(m_tdmy.group("mon"))
            if mon is None:
                continue
            yr = int(m_tdmy.group("y")) if m_tdmy.group("y") else None
            dt = _resolve_trial_date_match(yr, mon, int(m_tdmy.group("d")), trial_start_date)
            if _is_valid_trial_end_date(dt, trial_start_date):
                pos = lo + (m_tdmy.start() + m_tdmy.end()) // 2
                candidates_in_win.append((abs(pos - anchor_mid), dt))  # type: ignore[arg-type]

        for m_tmdy in _TRIAL_TEXT_MDY_RE.finditer(window):
            mon = _lookup_month(m_tmdy.group("mon"))
            if mon is None:
                continue
            yr = int(m_tmdy.group("y")) if m_tmdy.group("y") else None
            dt = _resolve_trial_date_match(yr, mon, int(m_tmdy.group("d")), trial_start_date)
            if _is_valid_trial_end_date(dt, trial_start_date):
                pos = lo + (m_tmdy.start() + m_tmdy.end()) // 2
                candidates_in_win.append((abs(pos - anchor_mid), dt))  # type: ignore[arg-type]

        if candidates_in_win:
            candidates_in_win.sort(key=lambda item: item[0])
            top = candidates_in_win[0]
            if best_explicit is None or top[0] < best_explicit[0]:
                best_explicit = top

    if best_explicit is not None:
        return best_explicit[1], True

    # Priority 2: Duration phrase fallback (days / weeks / months / years)
    duration_candidates: list[tuple[int, int, date]] = []
    for regex, mult in (
        (_DURATION_DAYS_RE, 1),
        (_DURATION_WEEKS_RE, 7),
        (_DURATION_MONTHS_RE, 30),
        (_DURATION_YEARS_RE, 365),
    ):
        for dm in regex.finditer(combined_text):
            count = int(dm.group("n"))
            if count <= 0:
                continue
            cand = trial_start_date + timedelta(days=count * mult)
            if not _is_valid_trial_end_date(cand, trial_start_date):
                continue
            ctx = combined_text[max(0, dm.start() - 35) : min(len(combined_text), dm.end() + 45)]
            near_trial = 0 if _TRIAL_PROXIMITY_KW_RE.search(ctx) else 1
            duration_candidates.append((near_trial, dm.start(), cand))

    if duration_candidates:
        duration_candidates.sort(key=lambda item: (item[0], item[1]))
        return duration_candidates[0][2], False

    # Priority 3: Safe 7-day default fallback
    return trial_start_date + timedelta(days=7), False


def _infer_currency_from_zero_tokens(
    text: str, catalog_service: CatalogServiceOut | None
) -> Currency:
    m = _ZERO_CURRENCY_RE.search(text)
    if m:
        return _normalize_currency(m.group(0))
    if catalog_service is not None:
        return catalog_service.default_currency
    return "TRY"


def _extract_free_trial_amount(
    combined_text: str, catalog_service: CatalogServiceOut | None
) -> tuple[float, Currency, tuple[int, int] | None]:
    hits = [h for h in _extract_all_amounts(combined_text) if h[2] > 0]
    if not hits:
        return 0.0, _infer_currency_from_zero_tokens(combined_text, catalog_service), None

    best_idx = 0
    best_score = -999
    for idx, (start, end, _amt, _cur) in enumerate(hits):
        before = combined_text[max(0, start - 70) : start]
        after = combined_text[end : min(len(combined_text), end + 35)]
        score = 0
        if _POST_TRIAL_PRICE_ANCHOR_RE.search(before):
            score += 4
        if _POST_TRIAL_PRICE_ANCHOR_RE.search(after):
            score += 3
        if re.search(r"\b(?:tasarruf|save|indirim|off)\b", f"{before} {after}", re.IGNORECASE):
            score -= 3
        if score > best_score:
            best_score = score
            best_idx = idx

    start, end, amount, currency = hits[best_idx]
    return amount, currency, (start, end)


def _infer_free_trial_cycle(
    combined_text: str,
    amount_span: tuple[int, int] | None,
    catalog_service: CatalogServiceOut | None,
) -> BillingCycle:
    if amount_span is not None:
        lo = max(0, amount_span[0] - 45)
        hi = min(len(combined_text), amount_span[1] + 35)
        local = combined_text[lo:hi].lower()
        if re.search(r"(?:\byıllık\b|\byillik\b|\bannual\b|\byearly\b|/\s*(?:yr|year|yıl)\b|\b12\s*ay\b)", local):
            return "yearly"
        if re.search(r"(?:\baylık\b|\baylik\b|\bmonthly\b|/\s*(?:mo|month|ay)\b|\bher\s+ay\b|\bper\s+month\b)", local):
            return "monthly"

    # Strip explicit trial-duration phrases like "1 aylık ücretsiz deneme" before checking whole text
    cleaned_lower = re.sub(
        r"\b\d{1,2}\s*(?:aylık|aylik|month|months)\s+(?:ücretsiz\s+|ucretsiz\s+)?(?:deneme|free\s+trial|trial)\b",
        " ",
        combined_text,
        flags=re.IGNORECASE,
    ).lower()
    if re.search(r"(?:\byıllık\b|\byillik\b|\bannual\b|\byearly\b|/\s*(?:yr|year|yıl)\b|\b12\s*ay\b)", cleaned_lower):
        return "yearly"
    if re.search(r"(?:\baylık\b|\baylik\b|\bmonthly\b|/\s*(?:mo|month|ay)\b|\bher\s+ay\b|\bper\s+month\b)", cleaned_lower):
        return "monthly"
    if catalog_service is not None and catalog_service.default_cycle in ("monthly", "yearly"):
        return catalog_service.default_cycle
    return "monthly"


def _is_blocked_non_billing_sender(
    from_address: str,
    sender_domain: str,
    subject: str,
    *,
    allow_legal_notice: bool = False,
    allow_info_trial: bool = False,
) -> bool:
    if any(_domain_matches(sender_domain, dom) for dom in _ALWAYS_BLOCKED_DOMAINS):
        return True
    if from_address.startswith(_ALWAYS_BLOCKED_SENDER_PREFIXES):
        return True
    is_conditional_legal = from_address.startswith("legal@") or any(
        _domain_matches(sender_domain, dom) for dom in _CONDITIONAL_LEGAL_DOMAINS
    )
    if is_conditional_legal:
        return not allow_legal_notice
    if from_address.startswith("info@"):
        is_netflix_billing = _domain_matches(sender_domain, "netflix.com") and (
            allow_legal_notice
            or allow_info_trial
            or bool(
                re.search(
                    r"\b(?:fatura\w*|makbuz\w*|receipt|invoice|ödeme\w*|payment\w*|iptal\w*|cancel\w*)\b",
                    subject,
                    re.IGNORECASE,
                )
            )
        )
        return not is_netflix_billing
    return False


# ==============================================================================
# Stage 1 — Hard Noise & One-Time Purchase Filter
# ==============================================================================
def stage1_filter_noise(
    fields: dict,
    combined_text: str,
    notice_window: str,
    *,
    is_valid_price_change: bool,
    has_cancellation: bool,
    is_confirmed_trial: bool = False,
) -> str | None:
    from_address: str = fields["from_address"]
    display_name: str = fields["display_name"]
    subject: str = fields["subject"]
    sender_domain = from_address.split("@", 1)[1] if "@" in from_address else ""

    if _is_blocked_non_billing_sender(
        from_address,
        sender_domain,
        subject,
        allow_legal_notice=(is_valid_price_change or has_cancellation),
        allow_info_trial=is_confirmed_trial,
    ):
        return "blocked_sender"

    if _FAILED_OR_REFUND_RE.search(notice_window):
        return "non_charge_notice"

    has_receipt_subject = bool(_RECEIPT_SUBJECT_RE.search(subject))
    if _PROMO_TRIAL_INVITE_RE.search(subject) or (
        not has_receipt_subject and _PROMO_TRIAL_INVITE_RE.search(notice_window)
    ):
        return "non_receipt_notice"

    if _MARKETING_UPSELL_RE.search(subject) or (
        not has_receipt_subject and _MARKETING_UPSELL_RE.search(notice_window)
    ):
        return "non_receipt_notice"

    if (
        not is_valid_price_change
        and not has_cancellation
        and (
            _GENERIC_LEGAL_NOTICE_RE.search(subject)
            or (not has_receipt_subject and _GENERIC_LEGAL_NOTICE_RE.search(notice_window))
        )
    ):
        return "non_receipt_notice"

    if (
        not has_receipt_subject
        and not has_cancellation
        and not is_confirmed_trial
        and _WELCOME_OR_ACTIVATION_RE.search(notice_window)
    ):
        return "welcome_or_activation"

    if not has_cancellation and _is_excluded_retail_order(
        from_address, sender_domain, display_name, subject, combined_text
    ):
        return "excluded_retail_order"

    return None


# ==============================================================================
# Stage 2 — Email Intent Classification (5 Categories)
# ==============================================================================
def stage2_classify_intent(
    subject: str,
    snippet: str,
    body: str,
    sender_domain: str,
    *,
    is_valid_price_change: bool,
    has_cancellation: bool,
    is_confirmed_trial: bool = False,
) -> GmailIntent | None:
    if has_cancellation:
        return "CANCELLATION"

    if is_confirmed_trial:
        return "FREE_TRIAL"

    if is_valid_price_change:
        return "PRICE_CHANGE"

    combined_text = f"{subject}\n{snippet}\n{body}".strip()
    has_receipt_subject = bool(_RECEIPT_SUBJECT_RE.search(subject))
    if _PAYMENT_CONFIRMATION_RE.search(combined_text):
        if _domain_matches(sender_domain, "apple.com") and not has_receipt_subject:
            return None
        return "RECEIPT"

    if _RENEWAL_NOTICE_RE.search(combined_text):
        if _domain_matches(sender_domain, "apple.com") and not has_receipt_subject:
            return None
        return "RENEWAL_NOTICE"

    return None


# ==============================================================================
# Stage 3 — Context-Aware Extraction (HTML + Plain Text)
# ==============================================================================
def _compute_sender_trust_bonus(
    from_address: str, sender_domain: str, catalog_service: CatalogServiceOut | None
) -> int:
    if from_address in _TRUSTED_HIGH_BILLING_ADDRESSES:
        return 25
    if catalog_service is not None and any(
        _domain_matches(sender_domain, dom) for dom in catalog_service.sender_domains
    ):
        return 22
    if _is_aggregator_domain(sender_domain):
        return 18
    if from_address.startswith(_DIRECT_BILLING_PREFIXES):
        return 15
    return 0


def stage3_extract_event(
    fields: dict,
    intent: GmailIntent,
    price_change_info: tuple[float, Currency, float | None] | None,
    today: date,
) -> tuple[ParsedGmailEvent | None, str | None]:
    from_address: str = fields["from_address"]
    display_name: str = fields["display_name"]
    sender_domain = from_address.split("@", 1)[1] if "@" in from_address else ""
    subject: str = fields["subject"]
    snippet: str = fields["snippet"]
    body: str = fields["body"]
    email_date: date | None = fields["email_date"]
    timestamp_ms: int = int(fields.get("timestamp_ms") or 0)
    combined_text = f"{subject}\n{snippet}\n{body}".strip()

    resolved = _resolve_gmail_merchant(
        display_name, sender_domain, subject, snippet, body
    )
    if resolved is None:
        return None, "unknown_merchant"

    billing_date = email_date or _extract_date(combined_text, today) or today
    if timestamp_ms == 0:
        timestamp_ms = int(
            datetime(billing_date.year, billing_date.month, billing_date.day, tzinfo=timezone.utc).timestamp()
            * 1000
        )

    catalog_service: CatalogServiceOut | None = resolved["catalog_service"]
    cycle = _infer_cycle(combined_text, catalog_service)
    trust_bonus = _compute_sender_trust_bonus(from_address, sender_domain, catalog_service)

    if intent == "CANCELLATION":
        return (
            ParsedGmailEvent(
                intent="CANCELLATION",
                resolved=resolved,
                amount=0.0,
                currency=None,
                previous_amount=None,
                billing_date=billing_date,
                timestamp_ms=timestamp_ms,
                cycle=cycle,
                is_explicit_sub=True,
                sender_domain=sender_domain,
                from_address=from_address or None,
                subject=subject[:160] if subject else None,
                snippet=snippet,
                trusted_sender_bonus=trust_bonus,
            ),
            None,
        )

    if intent == "FREE_TRIAL":
        trial_start = billing_date
        trial_end, has_explicit_end = _extract_trial_dates(combined_text, trial_start)
        amount, currency, amt_span = _extract_free_trial_amount(combined_text, catalog_service)
        trial_cycle = _infer_free_trial_cycle(combined_text, amt_span, catalog_service)
        if amount > 0 and _is_unrealistic_consumer_amount(
            amount, currency, trial_cycle, catalog_service, combined_text
        ):
            return None, "unrealistic_amount"
        return (
            ParsedGmailEvent(
                intent="FREE_TRIAL",
                resolved=resolved,
                amount=amount,
                currency=currency,
                previous_amount=None,
                billing_date=trial_start,
                timestamp_ms=timestamp_ms,
                cycle=trial_cycle,
                is_explicit_sub=True,
                sender_domain=sender_domain,
                from_address=from_address or None,
                subject=subject[:160] if subject else None,
                snippet=snippet,
                trusted_sender_bonus=trust_bonus,
                trial_start_date=trial_start,
                trial_end_date=trial_end,
                has_explicit_trial_end=has_explicit_end,
            ),
            None,
        )

    previous_amount: float | None = None
    if intent == "PRICE_CHANGE":
        if price_change_info is None or price_change_info[0] <= 0:
            return None, "no_amount_found"
        amount, currency, previous_amount = price_change_info
    elif intent == "RENEWAL_NOTICE":
        amt_res = _extract_renewal_amount(subject, snippet, body)
        if amt_res is None or amt_res[0] <= 0:
            return None, "no_amount_found"
        amount, currency = amt_res
    else:
        amt_res = _extract_receipt_amount(subject, snippet, body)
        if amt_res is None or amt_res[0] <= 0:
            return None, "no_amount_found"
        amount, currency = amt_res

    if _is_unrealistic_consumer_amount(
        amount, currency, cycle, catalog_service, combined_text
    ):
        return None, "unrealistic_amount"

    is_explicit_sub = bool(
        _EXPLICIT_SUBSCRIPTION_RE.search(combined_text)
        or intent in ("PRICE_CHANGE", "RENEWAL_NOTICE")
        or resolved["catalog_id"] is not None
    )

    return (
        ParsedGmailEvent(
            intent=intent,
            resolved=resolved,
            amount=amount,
            currency=currency,
            previous_amount=previous_amount,
            billing_date=billing_date,
            timestamp_ms=timestamp_ms,
            cycle=cycle,
            is_explicit_sub=is_explicit_sub,
            sender_domain=sender_domain,
            from_address=from_address or None,
            subject=subject[:160] if subject else None,
            snippet=snippet,
            trusted_sender_bonus=trust_bonus,
        ),
        None,
    )


# ==============================================================================
# Stage 4 — Merchant Grouping, Cancellation Override & Confidence Scoring
# ==============================================================================
def _classify_recurrence(
    dates: list[date], default_cycle: BillingCycle
) -> tuple[bool, BillingCycle]:
    unique_dates = sorted(set(dates))
    if len(unique_dates) < 2:
        return False, default_cycle

    deltas = [
        (unique_dates[i] - unique_dates[i - 1]).days
        for i in range(1, len(unique_dates))
    ]
    median_delta = statistics.median(deltas)
    if 350 <= median_delta <= 380 and any(350 <= d <= 380 for d in deltas):
        return True, "yearly"
    monthly_hits = sum(25 <= d <= 35 for d in deltas)
    if 25 <= median_delta <= 35 and monthly_hits >= (len(deltas) + 1) // 2:
        return True, "monthly"
    return False, default_cycle


def _score_candidate_confidence(
    *,
    is_recurring: bool,
    latest: ParsedGmailEvent,
    max_trust_bonus: int,
) -> int:
    if is_recurring:
        base = 55
    elif latest.intent == "FREE_TRIAL":
        base = 55
    elif latest.intent == "PRICE_CHANGE":
        base = 50
    elif latest.intent == "RECEIPT" and latest.is_explicit_sub:
        base = 45 if latest.resolved["catalog_id"] is not None else 40
    elif latest.intent == "RENEWAL_NOTICE":
        base = 42
    elif latest.resolved["catalog_id"] is not None:
        base = 38
    else:
        base = 20

    catalog_bonus = 15 if latest.resolved["catalog_id"] is not None else 0
    amount_bonus = 5 if latest.amount > 0 and latest.currency is not None else 0
    return min(100, base + max_trust_bonus + catalog_bonus + amount_bonus)


def stage4_aggregate_candidates(
    events: list[ParsedGmailEvent],
    today: date,
    total_fetched: int,
    skipped_reasons: Counter[str],
    skipped_samples: list[dict[str, str]] | None = None,
) -> tuple[int, list[ParsedSubscriptionCandidateOut]]:
    def _record_skip(reason: str, _domain_val: str = "", _subj_val: str = "") -> None:
        skipped_reasons[reason] += 1

    by_merchant: dict[tuple[str, str], list[ParsedGmailEvent]] = {}
    for ev in events:
        mkey = (ev.resolved["group_key_base"][0], ev.resolved["group_key_base"][1])
        by_merchant.setdefault(mkey, []).append(ev)

    candidates: list[tuple[date, ParsedSubscriptionCandidateOut]] = []

    for _merchant_key, merchant_events in by_merchant.items():
        merchant_events.sort(key=lambda e: (e.billing_date, e.timestamp_ms))

        cancel_events = [e for e in merchant_events if e.intent == "CANCELLATION"]
        active_events = [e for e in merchant_events if e.intent != "CANCELLATION"]

        if not active_events:
            if cancel_events:
                latest_c = cancel_events[-1]
                _record_skip(
                    "cancelled_subscription",
                    latest_c.sender_domain,
                    latest_c.subject or "",
                )
            continue

        if cancel_events:
            latest_c = cancel_events[-1]
            latest_a = active_events[-1]
            c_key = (latest_c.billing_date, latest_c.timestamp_ms)
            a_key = (latest_a.billing_date, latest_a.timestamp_ms)
            if c_key >= a_key:
                _record_skip(
                    "cancelled_subscription",
                    latest_c.sender_domain,
                    latest_c.subject or "",
                )
                continue
            # Keep only active events occurring strictly after the cancellation (re-subscription)
            active_events = [
                e for e in active_events if (e.billing_date, e.timestamp_ms) > c_key
            ]
            if not active_events:
                continue

        paid_events = [e for e in active_events if e.intent != "FREE_TRIAL"]
        trial_events = [e for e in active_events if e.intent == "FREE_TRIAL"]

        emit_trial_only = False
        if trial_events and not paid_events:
            emit_trial_only = True
        elif trial_events and paid_events:
            latest_t_key = (trial_events[-1].billing_date, trial_events[-1].timestamp_ms)
            latest_p_key = (paid_events[-1].billing_date, paid_events[-1].timestamp_ms)
            if latest_t_key > latest_p_key:
                emit_trial_only = True

        if emit_trial_only:
            latest_trial = trial_events[-1]
            t_start = latest_trial.trial_start_date or latest_trial.billing_date
            t_end = latest_trial.trial_end_date or (t_start + timedelta(days=7))
            if t_end < (today - timedelta(days=1)):
                _record_skip(
                    "expired_trial",
                    latest_trial.sender_domain,
                    latest_trial.subject or "",
                )
                if not paid_events:
                    continue
                active_events = paid_events
            elif not latest_trial.has_explicit_trial_end and (today - t_start).days > 35:
                _record_skip(
                    "stale_trial",
                    latest_trial.sender_domain,
                    latest_trial.subject or "",
                )
                if not paid_events:
                    continue
                active_events = paid_events
            else:
                resolved = latest_trial.resolved
                cur: Currency = latest_trial.currency or "TRY"
                score = _score_candidate_confidence(
                    is_recurring=False,
                    latest=latest_trial,
                    max_trust_bonus=latest_trial.trusted_sender_bonus,
                )
                confidence: Literal["high", "medium", "low"] = (
                    "high" if score >= 80 else "medium"
                )
                excerpt_src = (
                    f"{latest_trial.subject} — {latest_trial.snippet}".strip(" —")
                    if latest_trial.subject
                    else latest_trial.snippet
                )
                candidate = ParsedSubscriptionCandidateOut(
                    service_name=resolved["service_name"],
                    amount=latest_trial.amount,
                    currency=cur,
                    detected_date=t_start,
                    suggested_next_renewal_date=t_end,
                    billing_cycle=latest_trial.cycle,
                    confidence=confidence,
                    confidence_score=score,
                    catalog_id=resolved["catalog_id"],
                    category=resolved["category"],
                    cancel_url=resolved["cancel_url"],
                    icon_key=resolved["icon_key"],
                    brand_color=resolved["brand_color"],
                    logo_slug=resolved["logo_slug"],
                    domain=resolved["domain"],
                    from_address=latest_trial.from_address,
                    source_subject=latest_trial.subject,
                    source_excerpt=_redact_excerpt(excerpt_src or resolved["service_name"]),
                    occurrences_count=1,
                    detection_reason="Ücretsiz Deneme",
                    detection_label="Ücretsiz Deneme",
                    intent="FREE_TRIAL",
                    status="trial",
                    trial_start_date=t_start,
                    trial_end_date=t_end,
                    previous_amount=None,
                    last_paid_date=None,
                    price_hike=None,
                    price_history=[],
                )
                candidates.append((t_start, candidate))
                continue
        else:
            active_events = paid_events

        by_currency: dict[Currency, list[ParsedGmailEvent]] = {}
        for ev in active_events:
            if ev.currency is not None:
                by_currency.setdefault(ev.currency, []).append(ev)

        for cur, records in by_currency.items():
            dedup_map: dict[tuple[date, float], ParsedGmailEvent] = {}
            for rec in records:
                dedup_key = (rec.billing_date, round(rec.amount, 2))
                if dedup_key in dedup_map:
                    _record_skip(
                        "duplicate",
                        rec.sender_domain,
                        rec.subject or "",
                    )
                dedup_map[dedup_key] = rec
            ordered_recs = sorted(
                dedup_map.values(), key=lambda r: (r.billing_date, r.timestamp_ms)
            )

            dates = [r.billing_date for r in ordered_recs]
            latest = ordered_recs[-1]
            resolved = latest.resolved

            is_recurring, inferred_cycle = _classify_recurrence(dates, latest.cycle)
            has_explicit = any(r.is_explicit_sub for r in ordered_recs)

            if not is_recurring and not has_explicit:
                _record_skip(
                    "not_recurring_or_subscription",
                    latest.sender_domain,
                    latest.subject or "",
                )
                continue

            age_days = (today - latest.billing_date).days
            if inferred_cycle == "monthly" and age_days > 95:
                _record_skip(
                    "stale_receipt",
                    latest.sender_domain,
                    latest.subject or "",
                )
                continue
            if inferred_cycle == "yearly" and age_days > 400:
                _record_skip(
                    "stale_receipt",
                    latest.sender_domain,
                    latest.subject or "",
                )
                continue

            max_trust_bonus = max(r.trusted_sender_bonus for r in ordered_recs)
            score = _score_candidate_confidence(
                is_recurring=is_recurring,
                latest=latest,
                max_trust_bonus=max_trust_bonus,
            )
            if score < 50:
                _record_skip(
                    "low_confidence",
                    latest.sender_domain,
                    latest.subject or "",
                )
                continue

            confidence: Literal["high", "medium", "low"] = (
                "high" if score >= 80 else "medium"
            )
            occurrences_count = len(ordered_recs)
            detection_reason = "recurring" if is_recurring else "explicit_subscription"
            if is_recurring:
                detection_label = "Tekrarlanan Makbuz"
            elif latest.intent == "PRICE_CHANGE":
                detection_label = "Fiyat Artışı Bildirimi"
            elif latest.intent == "RENEWAL_NOTICE":
                detection_label = "Yenileme Bildirimi"
            else:
                detection_label = "Abonelik Makbuzu"

            next_date = _suggest_next_renewal(latest.billing_date, inferred_cycle, today)

            price_history = [
                PriceHistoryPointOut(
                    date=rec.billing_date.isoformat(),
                    amount=round(float(rec.amount), 2),
                    currency=rec.currency or cur,
                )
                for rec in ordered_recs
            ]
            prev_distinct = next(
                (
                    rec.amount
                    for rec in reversed(ordered_recs[:-1])
                    if round(float(rec.amount), 2) != round(float(latest.amount), 2)
                ),
                None,
            )
            if prev_distinct is None and latest.previous_amount is not None:
                if round(float(latest.previous_amount), 2) != round(float(latest.amount), 2):
                    prev_distinct = round(float(latest.previous_amount), 2)
                    if len(price_history) == 1:
                        prev_step = -12 if inferred_cycle == "yearly" else -1
                        price_history.insert(
                            0,
                            PriceHistoryPointOut(
                                date=_add_months(latest.billing_date, prev_step).isoformat(),
                                amount=prev_distinct,
                                currency=cur,
                            ),
                        )

            price_hike = compute_price_hike(
                prev_distinct,
                latest.amount,
                cur,
                inferred_cycle,
                latest.billing_date,
            )

            excerpt_src = (
                f"{latest.subject} — {latest.snippet}".strip(" —")
                if latest.subject
                else latest.snippet
            )
            candidate = ParsedSubscriptionCandidateOut(
                service_name=resolved["service_name"],
                amount=latest.amount,
                currency=cur,
                detected_date=latest.billing_date,
                suggested_next_renewal_date=next_date,
                billing_cycle=inferred_cycle,
                confidence=confidence,
                confidence_score=score,
                catalog_id=resolved["catalog_id"],
                category=resolved["category"],
                cancel_url=resolved["cancel_url"],
                icon_key=resolved["icon_key"],
                brand_color=resolved["brand_color"],
                logo_slug=resolved["logo_slug"],
                domain=resolved["domain"],
                from_address=latest.from_address,
                source_subject=latest.subject,
                source_excerpt=_redact_excerpt(excerpt_src or resolved["service_name"]),
                occurrences_count=occurrences_count,
                detection_reason=detection_reason,  # type: ignore[arg-type]
                detection_label=detection_label,
                intent=latest.intent,
                status="active",
                trial_start_date=None,
                trial_end_date=None,
                previous_amount=prev_distinct,
                last_paid_date=latest.billing_date,
                price_hike=price_hike,
                price_history=price_history,
            )
            candidates.append((latest.billing_date, candidate))

    candidates.sort(key=lambda pair: pair[0], reverse=True)
    logger.info(
        "Gmail scan summary: fetched_count=%d parsed_count=%d skipped_reasons=%s",
        total_fetched,
        len(candidates),
        dict(skipped_reasons),
    )
    return total_fetched, [pair[1] for pair in candidates]


def parse_gmail_messages(
    messages: list[dict], ref_today: date | None = None
) -> tuple[int, list[ParsedSubscriptionCandidateOut]]:
    today = ref_today or date.today()
    skipped_reasons: Counter[str] = Counter()
    parsed_events: list[ParsedGmailEvent] = []

    def _record_skip(reason: str, _domain_val: str = "", _subj_val: str = "") -> None:
        skipped_reasons[reason] += 1

    for raw_msg in messages:
        fields = extract_gmail_message_fields(raw_msg)
        from_address: str = fields["from_address"]
        sender_domain = from_address.split("@", 1)[1] if "@" in from_address else ""
        subject: str = fields["subject"]
        snippet: str = fields["snippet"]
        body: str = fields["body"]

        combined_text = f"{subject}\n{snippet}\n{body}".strip()
        notice_window = f"{subject}\n{snippet}\n{body[:450]}"
        cancel_window = f"{subject}\n{snippet}\n{body[:600]}"

        has_cancellation = bool(_CANCELLATION_RE.search(cancel_window))
        is_confirmed_trial = _is_confirmed_free_trial(from_address, combined_text)
        is_price_change_notice = bool(_PRICE_CHANGE_NOTICE_RE.search(combined_text))
        price_change_info = (
            _extract_price_change_amounts(subject, snippet, body)
            if is_price_change_notice
            else None
        )
        is_valid_price_change = (
            price_change_info is not None and price_change_info[0] > 0
        )

        # Stage 1: Hard Noise & One-Time Purchase Filter
        skip_reason = stage1_filter_noise(
            fields,
            combined_text,
            notice_window,
            is_valid_price_change=is_valid_price_change,
            has_cancellation=has_cancellation,
            is_confirmed_trial=is_confirmed_trial,
        )
        if skip_reason is not None:
            _record_skip(skip_reason, sender_domain, subject)
            continue

        # Stage 2: Email Intent Classification (RECEIPT | PRICE_CHANGE | RENEWAL_NOTICE | CANCELLATION | FREE_TRIAL)
        intent = stage2_classify_intent(
            subject,
            snippet,
            body,
            sender_domain,
            is_valid_price_change=is_valid_price_change,
            has_cancellation=has_cancellation,
            is_confirmed_trial=is_confirmed_trial,
        )
        if intent is None:
            _record_skip(
                "apple_non_receipt_subject"
                if _domain_matches(sender_domain, "apple.com")
                else "no_payment_confirmation",
                sender_domain,
                subject,
            )
            continue

        # Stage 3: Context-Aware Extraction
        event, extract_err = stage3_extract_event(fields, intent, price_change_info, today)
        if event is None:
            _record_skip(extract_err or "extraction_failed", sender_domain, subject)
            continue

        parsed_events.append(event)

    # Stage 4: Merchant Grouping, Cancellation Override & Confidence Scoring
    return stage4_aggregate_candidates(
        parsed_events,
        today,
        len(messages),
        skipped_reasons,
    )


def _resolve_google_build():
    smart_mod = sys.modules.get("app.smart_import")
    if smart_mod is not None and hasattr(smart_mod, "build"):
        return getattr(smart_mod, "build")
    return build


_RATE_LIMIT_KEYWORDS = (
    "ratelimitexceeded",
    "userratelimitexceeded",
    "quotaexceeded",
    "quota exceeded",
    "total query cost",
    "rate limit",
    "too many requests",
)


def is_gmail_rate_limit_reason(status_code: int | None, reason: str) -> bool:
    if status_code == 429:
        return True
    if status_code == 403:
        lower = (reason or "").lower()
        return any(marker in lower for marker in _RATE_LIMIT_KEYWORDS)
    return False


def _extract_rate_limit_info(exc: Exception) -> tuple[bool, float | None]:
    status_code: int | None = None
    reason_text = ""
    retry_after_raw: str | None = None

    if isinstance(exc, httpx.HTTPStatusError):
        status_code = exc.response.status_code
        reason_text = exc.response.text or str(exc)
        retry_after_raw = exc.response.headers.get("Retry-After")
    elif hasattr(exc, "resp"):
        resp_obj = getattr(exc, "resp", None)
        raw_status = getattr(resp_obj, "status", None)
        if raw_status is not None:
            try:
                status_code = int(raw_status)
            except (TypeError, ValueError):
                status_code = None
        if hasattr(resp_obj, "get"):
            retry_after_raw = resp_obj.get("retry-after") or resp_obj.get("Retry-After")
        content = getattr(exc, "content", None)
        if isinstance(content, bytes):
            reason_text = content.decode("utf-8", errors="ignore")
        elif content is not None:
            reason_text = str(content)
        else:
            reason_text = str(exc)

    if not is_gmail_rate_limit_reason(status_code, reason_text):
        return False, None

    retry_after: float | None = None
    if retry_after_raw:
        try:
            retry_after = min(15.0, max(0.5, float(retry_after_raw)))
        except (TypeError, ValueError):
            retry_after = None
    return True, retry_after


def _execute_with_backoff(
    fn,
    *,
    op_name: str,
    max_attempts: int = GMAIL_RETRY_MAX_ATTEMPTS,
    base_delay: float = GMAIL_RETRY_BASE_DELAY_SECONDS,
):
    for attempt in range(1, max_attempts + 1):
        try:
            return fn()
        except Exception as exc:
            is_rate_limit, retry_after = _extract_rate_limit_info(exc)
            if not is_rate_limit or attempt >= max_attempts:
                raise
            delay = (
                retry_after
                if retry_after is not None
                else min(12.0, base_delay * (2 ** (attempt - 1)) + random.uniform(0.05, 0.35))
            )
            logger.warning(
                "Gmail API rate limit on %s (attempt %d/%d); backing off %.2fs",
                op_name,
                attempt,
                max_attempts,
                delay,
            )
            time.sleep(delay)


def _fetch_messages_in_batches(msg_ids: list[str], fetch_fn) -> list[dict]:
    """Fetch Gmail messages in small paced batches, keeping partial results if quota hits mid-scan."""
    raw_messages: list[dict] = []
    max_workers = min(GMAIL_MAX_CONCURRENCY, len(msg_ids))
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        for batch_start in range(0, len(msg_ids), GMAIL_MAX_CONCURRENCY):
            if batch_start > 0 and GMAIL_BATCH_DELAY_SECONDS > 0:
                time.sleep(GMAIL_BATCH_DELAY_SECONDS)
            batch_ids = msg_ids[batch_start : batch_start + GMAIL_MAX_CONCURRENCY]
            futures = [pool.submit(fetch_fn, mid) for mid in batch_ids]
            rate_limit_exc: Exception | None = None
            for fut in futures:
                try:
                    raw_messages.append(fut.result())
                except Exception as exc:
                    is_rl, _ = _extract_rate_limit_info(exc)
                    if is_rl:
                        if rate_limit_exc is None:
                            rate_limit_exc = exc
                    else:
                        raise
            if rate_limit_exc is not None:
                if raw_messages:
                    logger.warning(
                        "Gmail rate limit reached after %d/%d messages; parsing fetched messages",
                        len(raw_messages),
                        len(msg_ids),
                    )
                    break
                raise rate_limit_exc
    return raw_messages


def fetch_and_scan_gmail(
    credentials, max_results: int = GMAIL_SCAN_MAX_RESULTS, query: str | None = None
) -> tuple[int, list[ParsedSubscriptionCandidateOut]]:
    effective_query = query or GMAIL_SUBSCRIPTION_QUERY
    capped_max = min(max(1, max_results), GMAIL_SCAN_MAX_RESULTS)
    msg_ids: list[str] = []
    seen_ids: set[str] = set()
    pages_fetched = 0

    google_build = _resolve_google_build()
    if google_build is not None:
        service = google_build("gmail", "v1", credentials=credentials, cache_discovery=False)
        page_token: str | None = None
        while len(msg_ids) < capped_max:
            if pages_fetched > 0 and GMAIL_BATCH_DELAY_SECONDS > 0:
                time.sleep(GMAIL_BATCH_DELAY_SECONDS)
            remaining = capped_max - len(msg_ids)
            list_kwargs: dict = {
                "userId": "me",
                "q": effective_query,
                "maxResults": min(100, remaining),
            }
            if page_token:
                list_kwargs["pageToken"] = page_token
            list_resp = _execute_with_backoff(
                lambda kwargs=list_kwargs: service.users().messages().list(**kwargs).execute(),
                op_name="messages.list",
            )
            pages_fetched += 1
            for ref in list_resp.get("messages") or []:
                mid = ref.get("id")
                if mid and mid not in seen_ids:
                    seen_ids.add(mid)
                    msg_ids.append(mid)
                    if len(msg_ids) >= capped_max:
                        break
            page_token = list_resp.get("nextPageToken")
            if not page_token:
                break

        logger.info(
            "Gmail messages.list fetched pages=%d message_ids=%d cap=%d",
            pages_fetched,
            len(msg_ids),
            capped_max,
        )
        if not msg_ids:
            return 0, []

        thread_local = threading.local()

        def _get_thread_service():
            svc = getattr(thread_local, "service", None)
            if svc is None:
                svc = google_build("gmail", "v1", credentials=credentials, cache_discovery=False)
                thread_local.service = svc
            return svc

        def _fetch_one_sdk(mid: str) -> dict:
            return _execute_with_backoff(
                lambda: (
                    _get_thread_service()
                    .users()
                    .messages()
                    .get(userId="me", id=mid, format="full")
                    .execute()
                ),
                op_name="messages.get",
            )

        raw_messages = _fetch_messages_in_batches(msg_ids, _fetch_one_sdk)
        return parse_gmail_messages(raw_messages)

    with httpx.Client(
        base_url="https://gmail.googleapis.com/gmail/v1/users/me",
        headers={"Authorization": f"Bearer {credentials.token}"},
        timeout=20.0,
    ) as client:
        page_token = None
        while len(msg_ids) < capped_max:
            if pages_fetched > 0 and GMAIL_BATCH_DELAY_SECONDS > 0:
                time.sleep(GMAIL_BATCH_DELAY_SECONDS)
            remaining = capped_max - len(msg_ids)
            params: dict[str, str | int] = {
                "q": effective_query,
                "maxResults": min(100, remaining),
            }
            if page_token:
                params["pageToken"] = page_token

            def _list_httpx(req_params=params) -> dict:
                res = client.get("/messages", params=req_params)
                res.raise_for_status()
                return res.json()

            list_payload = _execute_with_backoff(_list_httpx, op_name="messages.list")
            pages_fetched += 1
            for ref in list_payload.get("messages") or []:
                mid = ref.get("id")
                if mid and mid not in seen_ids:
                    seen_ids.add(mid)
                    msg_ids.append(mid)
                    if len(msg_ids) >= capped_max:
                        break
            page_token = list_payload.get("nextPageToken")
            if not page_token:
                break

        logger.info(
            "Gmail messages.list fetched pages=%d message_ids=%d cap=%d",
            pages_fetched,
            len(msg_ids),
            capped_max,
        )
        if not msg_ids:
            return 0, []

        def _fetch_one_httpx(mid: str) -> dict:
            def _call() -> dict:
                res = client.get(f"/messages/{mid}", params={"format": "full"})
                res.raise_for_status()
                return res.json()

            return _execute_with_backoff(_call, op_name="messages.get")

        raw_messages = _fetch_messages_in_batches(msg_ids, _fetch_one_httpx)

    return parse_gmail_messages(raw_messages)

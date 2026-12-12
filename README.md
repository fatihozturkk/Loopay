# Loopay (Loop + Pay)

**Loopay**, bireysel (`Şahsi`) ve ekip/şirket (`Kurumsal`) dijital abonelikleri ile tekrarlayan ödemeleri tek yerden yönetmek için tasarlanmış tam kapsamlı bir **FastAPI + React (Vite) + React Native (Expo)** monorepo sistemidir.

---

## Temel İlkeler & Güvenlik

- **Kart Numarası / CVV Saklanmaz:** Loopay kredi/banka kartı numarası, son kullanma tarihi, CVV veya banka giriş bilgisi istemez ve veritabanında saklamaz. Yalnızca okunabilir ödeme kanalı/kart etiketleri (`Sanal Kart`, `Ana Kart`, `App Store`, `Google Play`, `Şirket Kartı` vb.) tutulur. API katmanında `extra="forbid"` ve PAN numarası doğrulaması uygulanır.
- **Gmail Gizlilik Garantisi:** Google OAuth yalnızca salt okunur (`gmail.readonly`) izin ister. E-postalar bellekte anlık ayrıştırılır; ham e-posta gövdesi, konusu (`subject`), gönderen adresi veya Gmail mesaj ID'leri veritabanına ya da sunucu loglarına **asla yazılmaz**. Veritabanında yalnızca ayrıştırılmış abonelik verisi (servis adı, tutar, para birimi, yenileme tarihi, kaynak `source_email`) saklanır.
- **Tek Hesapta Şahsi & Kurumsal Mod:** Her kullanıcı otomatik olarak `Şahsi` ve `Kurumsal` çalışma alanlarına sahip olur. Üst menüdeki anahtarla anında geçiş yapılabilir.
- **Kurumsal Reklam Kontrolü (`ad_tier_mode` / `ads_enabled`):** İlk 100 kullanıcı fazında Loopay ücretsizdir. `Şahsi` çalışma alanı varsayılan olarak hafif sponsorlu/reklam destekli (`standard`), `Kurumsal` çalışma alanı ise varsayılan olarak reklamsız (`none`, `ads_enabled=false`) ve ciddi görünümde gelir. Ayarlar ekranından özelleştirilebilir.
- **Para Birimi & `tabular-nums`:** `TRY`, `USD` ve `EUR` desteklenir; aylık/yıllık toplamlar arka uçta `TRY`'ye dönüştürülür. Tüm tutarlar, sayaçlar ve tarihler `tabular-nums` ile hizalanır.

---

## Öne Çıkan Özellikler

- **Çoklu Gmail (Multi-Gmail) Bağlama & Sıralı Tarama:** Tek Loopay hesabına birden fazla Gmail hesabı bağlanabilir (`GET /api/auth/google/link`, `GET /api/auth/google/accounts`, `DELETE /api/auth/google/accounts/{account_id}`). `POST /api/import/scan-gmail` bağlı tüm Gmail hesaplarını (veya tek bir `?account_id=...` hesabını) rate-limit throttling ve exponential backoff korumasıyla sıralı olarak tarar; mükerrer kayıt oluşturmaz ve her aboneliğe hangi mailden çekildiğini gösteren `source_email` rozeti ekler.
- **Otomatik Ücretsiz Deneme (`FREE_TRIAL`) Tespiti:** Gmail'den gelen aktif deneme başlangıç e-postalarını ve sıfır tutarlı Google Play / App Store deneme makbuzlarını ayrıştırır, deneme bitiş tarihini (`trial_end_date`) çıkarır ve süresi dolmuş ya da iptal edilmiş denemeleri otomatik eler.
- **Ortak Plan Bölme (`shared_count`):** 2–20 kişilik paylaşımlı aboneliklerde toplam fatura tutarı korunurken tüm KPI, toplam ve grafikler kullanıcının kişisel payı (`amount / shared_count`) üzerinden hesaplanır.
- **Zam Dedektörü & Akıllı Bildirim Motoru:** Arka planda veya manuel olarak fiyat artışlarını tespit eder; deneme bitişi (2 gün kala), zam bildirimi, Sanal Kart limit hatırlatması (3 gün kala) ve haftalık özet bildirimlerini üretir (`/api/notifications/*`, mobil push token kaydı dahil).
- **Otomatik Yenileme İlerletme, Takvim & Mobil Uyumlu Arayüz:** Geçmiş yenileme tarihine sahip aktif abonelikler otomatik bir sonraki döneme ilerletilir; tüm görünümler masaüstü ve mobil (`< 768px`) cihazlara tam uyumludur.

---

## Monorepo Yapısı

```text
Loopay/
├── shared/               # Web & Mobil tarafından paylaşılan TypeScript tipleri, API istemcisi, tema ve formatlayıcılar
├── backend/              # FastAPI REST API, SQLAlchemy modelleri, seed data, export/import ve pytest testleri
├── web/                  # React + Vite + TypeScript + Tailwind web kontrol paneli
├── mobile/               # React Native + Expo + TypeScript mobil uygulama (4 sekmeli düzen + yerel bildirimler)
└── docker-compose.yml    # Yerel PostgreSQL 16 geliştirme veritabanı
```

---

## Demo Hesabı

İlk başlatmada veritabanı otomatik olarak örnek `Şahsi` ve `Kurumsal` abonelikleriyle (aktif, deneme, duraklatılmış, iptal edilmiş kayıtlar; `TRY`, `USD`, `EUR`) doldurulur:

- **E-posta:** `demo@loopay.app`
- **Şifre:** `loopay123`
- Web ve Mobil giriş ekranlarında **"Demo Hesabı ile Hemen Dene"** butonu ile tek tıkla giriş yapabilirsiniz.

---

## Kurulum ve Çalıştırma Talimatları

### Hızlı Başlatma (Backend + Web Tek Komutla)

Kurulum tamamlandıktan sonra hem Backend (`http://127.0.0.1:8001`) hem Web panelini (`http://localhost:5173`) tek seferde başlatmak için:

```powershell
.\start-dev.ps1
```

### 1. Backend (`backend/` — FastAPI + Python)

Varsayılan `.env` dosyası sıfır kurulumla hemen çalışması için **SQLite (`sqlite:///./loopay.db`)** kullanır. PostgreSQL kullanmak isterseniz Docker Compose ile başlatıp `DATABASE_URL` satırını güncelleyebilirsiniz.

```powershell
# (İsteğe bağlı) PostgreSQL kullanmak için:
docker compose up -d
# ardından backend/.env içinde DATABASE_URL=postgresql+psycopg://loopay:loopay_dev_password@localhost:5432/loopay ayarlayın

cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt

# Sunucuyu başlat (http://127.0.0.1:8001)
uvicorn app.main:app --reload --host 0.0.0.0 --port 8001
```

API dokümantasyonu: `http://127.0.0.1:8001/docs`

Testleri çalıştırmak için:

```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```

---

### 2. Web Paneli (`web/` — React + Vite + TypeScript)

Yerel geliştirmede `web/vite.config.ts` `/api` isteklerini `http://127.0.0.1:8001` adresine yönlendirir; üretim/staging ortamında ise API adresi `VITE_API_URL` değişkeninden okunur (`web/.env.example`).

```powershell
cd web
npm install
npm run dev
```

Tarayıcıda açın: `http://localhost:5173`

Üretim derlemesi:

```powershell
cd web
npm run build
```

---

### 3. Mobil Uygulama (`mobile/` — React Native + Expo + TypeScript)

```powershell
cd mobile
npm install --legacy-peer-deps
npx expo start
```

> **Fiziksel Cihazda Test (Expo Go):** Android emülatör varsayılan olarak `http://10.0.2.2:8001`, iOS simülatör `http://127.0.0.1:8001` adresine bağlanır. Telefonunuzda Expo Go ile test ederken bilgisayarınızın yerel ağ IP'sini verin:
>
> ```powershell
> $env:EXPO_PUBLIC_API_URL="http://192.168.1.XX:8001"
> npx expo start
> ```

---

### Birleşik `+ Abonelik Ekle` & Akıllı İçe Aktar

- **Hızlı Seçim:** Katalogdaki servisleri çoklu seçerek ön tanımlı planlarla tek istekte (`POST /api/subscriptions/bulk`) kaydedin.
- **Çoklu Gmail Tarama:** Bağlı bir veya birden fazla Gmail hesabından abonelik faturalarını, zam bildirimlerini ve ücretsiz denemeleri tek tıkla tarayın (`POST /api/import/scan-gmail`).
- **Akıllı İçe Aktar (SMS / PDF / CSV):** Banka SMS/fatura metinlerini (`POST /api/import/parse-text`) veya `.pdf`/`.csv` ekstrelerini (`POST /api/import/parse-file`) bellekte anlık ayrıştırın; yüklenen dosyalar ve ham metinler veritabanında saklanmaz.
- **Manuel Ekle:** Katalog dışı yerel abonelikler (spor salonu, site aidatı, hosting vb.) için özel giriş formu.

---

## Bulut Dağıtım (Supabase / Neon + Render + Vercel)

- **PostgreSQL (Supabase / Neon):** `DATABASE_URL` içinde `postgres://` ve `postgresql://` adresleri başlangıçta otomatik olarak `postgresql+psycopg://` biçimine normalize edilir.
- **Backend (Render):**
  - **Root Directory:** `backend`
  - **Build Command:** `pip install -r requirements.txt`
  - **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
  - **Health Check Path:** `/health` (`{"status": "ok"}`)
  - **Ortam Değişkenleri:** `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`, `FRONTEND_URL`, *(Google OAuth için)* `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI`
- **Frontend (Vercel):**
  - **Root Directory:** `web` (`web/vercel.json` SPA fallback yönlendirmesini içerir)
  - **Build Command:** `npm run build` / **Output Directory:** `dist`
  - **Ortam Değişkeni:** `VITE_API_URL` (sonda `/` olmadan Render backend adresi)

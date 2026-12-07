# Loopay (Loop + Pay)

**Loopay**, bireysel (`Şahsi`) ve ekip/şirket (`Kurumsal`) dijital abonelikleri ile tekrarlayan ödemeleri tek yerden yönetmek için tasarlanmış tam kapsamlı bir **FastAPI + React (Vite) + React Native (Expo)** monorepo sistemidir.

---

## Temel İlkeler & Güvenlik

- **Kart Numarası / CVV Saklanmaz:** Loopay kredi/banka kartı numarası, son kullanma tarihi, CVV veya banka giriş bilgisi istemez ve veritabanında saklamaz. Yalnızca okunabilir ödeme kanalı/kart etiketleri (`Sanal Kart`, `Ana Kart`, `App Store`, `Google Play`, `Şirket Kartı` vb.) tutulur. API katmanında `extra="forbid"` ve PAN numarası doğrulaması uygulanır.
- **Tek Hesapta Şahsi & Kurumsal Mod:** Her kullanıcı otomatik olarak `Şahsi` ve `Kurumsal` çalışma alanlarına sahip olur. Üst menüdeki anahtarla anında geçiş yapılabilir.
- **Kurumsal Reklam Kontrolü (`ad_tier_mode` / `ads_enabled`):** İlk 100 kullanıcı fazında Loopay ücretsizdir. `Şahsi` çalışma alanı varsayılan olarak hafif sponsorlu/reklam destekli (`standard`), `Kurumsal` çalışma alanı ise varsayılan olarak reklamsız (`none`, `ads_enabled=false`) ve ciddi görünümde gelir. Ayarlar ekranından özelleştirilebilir.
- **Para Birimi & `tabular-nums`:** `TRY`, `USD` ve `EUR` desteklenir; aylık/yıllık toplamlar arka uçta `TRY`'ye dönüştürülür. Tüm tutarlar, sayaçlar ve tarihler `tabular-nums` ile hizalanır.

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

`web/vite.config.ts`, `/api` isteklerini otomatik olarak `http://127.0.0.1:8001` adresine yönlendirir.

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
- **Akıllı İçe Aktar:** Banka SMS/fatura metinlerini (`POST /api/import/parse-text`) veya `.pdf`/`.csv` ekstrelerini (`POST /api/import/parse-file`) bellekte anlık ayrıştırın; yüklenen dosyalar ve ham metinler veritabanında saklanmaz.
- **Manuel Ekle:** Katalog dışı yerel abonelikler (spor salonu, site aidatı, hosting vb.) için özel giriş formu.

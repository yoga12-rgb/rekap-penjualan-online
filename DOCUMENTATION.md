# 📘 Dokumentasi Aplikasi — Rajaklana Ops

**Outlet Operations — Sistem Operasional, Rekapitulasi & Analisis Penjualan, Monitoring Konten, Berita Acara, dan Administrasi Multi-Outlet untuk Abon Gulung Rajaklana**

> **Panduan terkait:** Lihat **[`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md)** untuk aturan desain & UI wajib, **[`AGENTS.md`](./AGENTS.md)** untuk konvensi keamanan/database/AI agent, dan **[`UI_UX_AUDIT.md`](./UI_UX_AUDIT.md)** untuk riwayat perbaikan UI/UX. Peta relasi kode & dokumentasi tersedia melalui **Graphify** (`graphify-out/graph.json` dan `graphify-out/GRAPH_REPORT.md`).

---

## 📋 Daftar Isi

1. [Tentang Aplikasi](#1-tentang-aplikasi)
2. [Arsitektur & Stack](#2-arsitektur--stack)
3. [Panduan Instalasi](#3-panduan-instalasi)
4. [Struktur Database](#4-struktur-database)
5. [Hak Akses & Role](#5-hak-akses--role)
6. [Panduan Penggunaan](#6-panduan-penggunaan)
7. [API Endpoints & Supabase RPC](#7-api-endpoints--supabase-rpc)
8. [Maintenance & Troubleshooting](#8-maintenance--troubleshooting)
9. [Deploy ke Production](#9-deploy-ke-production)
10. [Pengembangan Lanjutan](#10-pengembangan-lanjutan)

---

## 1. Tentang Aplikasi

### Tujuan

**Rajaklana Ops** adalah aplikasi operasional terpadu untuk merekap, menganalisis, dan mengelola aktivitas harian **Abon Gulung Rajaklana** di seluruh cabang outlet — mulai dari penjualan lintas platform food merchant (GoFood, GrabFood, ShopeeFood, dll.), biaya iklan, survey pelanggan, konten TikTok, promo bundling, berita acara produk, hingga administrasi alamat/geofence dan kredensial akun merchant outlet.

### Fitur Utama

- 📊 **Dashboard Analitik** — 8 tab visualisasi data (Tren Harian, Produk Terlaris, Profit Merchant, Outlet, Jam Ramai, Hari, Insight Otomatis, Detail Transaksi) + Export Excel (`.xlsx`)
- 📈 **Matriks Omset Harian** — Laporan pivot/crosstab dinamis per merchant dan outlet (mingguan, bulanan, tahunan), toggle Omset vs Net Profit, tampilan kartu mobile
- 📝 **Manajemen Transaksi** — Input multi-varian dengan komisi otomatis, HPP, beban perusahaan (`company_expense`), flag pesanan fiktif (`is_fake`), dan Export Excel (`.xlsx`)
- 📣 **Biaya Iklan Harian** — Catat biaya iklan per outlet + merchant, terpisah dari potongan admin transaksi
- 🗳️ **Survey Customer** — Pengumpulan sumber informasi konsumen beserta laporan distribusi grafik
- 🎬 **Konten TikTok** — Tab *Recent Update* (feed & video player lintas outlet untuk Super Admin & Kasir), log upload konten, performa akun TikTok, dan editor
- 🎁 **Promo Bundling** — Pencatatan paket promo bundling & laporan performa kasir/outlet
- 📝 **Berita Acara & Surat Pernyataan** — Pengajuan oleh kasir dengan tanda tangan digital canvas, foto bukti di storage privat, verifikasi link Google Review anti-duplikat, approval SPV (dengan badge *pending*), dan cetak A4
- 🏢 **Administrasi Outlet** — Profil alamat manual + peta geofence interaktif (Leaflet / OpenStreetMap) & pendataan akun merchant dinamis dengan password terenkripsi AES-256-GCM (reveal on-demand)
- 🟢 **User Online** — Monitoring status online, IP tersamarkan, lokasi perkiraan, dan last seen user (Super Admin)
- 🏪 **Master Data** — CRUD Outlet, Food Merchant (dinamis + warna badge), Produk & Varian (bulk inline edit harga & HPP + penyesuaian massal), Master Survey, dan Akun Kasir
- 🔐 **Role-based Access** — Super Admin vs Kasir diamankan RLS PostgreSQL (`private.*` helpers)
- 🌙 **Dark/Light Mode & PWA Minimalis** — `Sidebar` docked rounded (`>= 1024px`), `MobileNavbar` kapsul mengambang + popup menu animasi ala macOS (`< 1024px`), `PageTransition`, dan `OfflineIndicator`

### Target Pengguna

| Role            | Kemampuan                                                                                                                                      |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Super Admin** | Akses penuh: semua outlet, Dashboard, Matriks Omset, seluruh modul operasional, approval SPV Berita Acara, User Online, dan seluruh Master Data |
| **Kasir**       | Operasional outlet sendiri: Dashboard, Transaksi, Biaya Iklan, Survey, Konten TikTok (*Recent Update* lintas outlet read-only), Promo Bundling, Admin Outlet, dan pengajuan Berita Acara |

---

## 2. Arsitektur & Stack

### Tech Stack

| Layer          | Teknologi                                      | Versi      |
| -------------- | ---------------------------------------------- | ---------- |
| **Framework**  | Next.js (App Router + Turbopack)               | 16.2+      |
| **Frontend**   | React + TypeScript                             | 19.x / 5.x |
| **Styling**    | Tailwind CSS                                   | 3.4+       |
| **Database**   | Supabase (PostgreSQL + Storage)                | -          |
| **Auth**       | Supabase Auth + RLS (`private.*` helpers)      | -          |
| **Charting**   | Recharts                                       | 2.12+      |
| **Excel**      | exceljs                                        | 4.4+       |
| **Maps**       | Leaflet (OpenStreetMap, dynamic `ssr: false`)  | 1.9+       |
| **Icons**      | lucide-react                                   | 0.439+     |
| **Validation** | zod                                            | 3.23+      |
| **Date**       | date-fns + `Intl.DateTimeFormat`               | 3.6+       |
| **Testing**    | Vitest                                         | 4.1+       |
| **Linting**    | ESLint                                         | 9.x        |

### Arsitektur Folder

```text
📁 rekap-penjualan-online/
├── 📁 src/
│   ├── 📁 app/                                  # Next.js App Router pages
│   │   ├── layout.tsx                           # Root layout (font, ThemeScript, PWA, viewport themeColor)
│   │   ├── page.tsx                             # Root → redirect /dashboard
│   │   ├── globals.css                          # Design tokens, shadows, keyframe animasi
│   │   ├── 📁 login/                            # Halaman login
│   │   │   ├── page.tsx
│   │   │   └── LoginForm.tsx
│   │   ├── 📁 (app)/                            # Protected layout group
│   │   │   ├── layout.tsx                       # Sidebar (>=1024px), header floating, MobileNavbar (<1024px)
│   │   │   ├── 📁 dashboard/                    # Dashboard analitik (8 tab)
│   │   │   ├── 📁 reports/matrix/               # Matriks Omset Harian (Super Admin)
│   │   │   ├── 📁 transactions/                 # CRUD transaksi, HPP, company_expense, is_fake
│   │   │   ├── 📁 ad-costs/                     # Biaya iklan harian
│   │   │   ├── 📁 surveys/                      # Survey customer (input & laporan)
│   │   │   ├── 📁 tiktok/                       # Monitoring konten TikTok & Recent Update
│   │   │   ├── 📁 bundling/                     # Pencatatan & laporan promo bundling
│   │   │   ├── 📁 outlet-admin/                 # Profil geofence Leaflet & akun merchant terenkripsi
│   │   │   ├── 📁 statements/                   # Berita acara & surat pernyataan produk
│   │   │   └── 📁 masters/                      # Master data (Super Admin)
│   │   │       ├── 📁 outlets/
│   │   │       ├── 📁 merchants/
│   │   │       ├── 📁 products/                 # Bulk inline edit harga & HPP
│   │   │       ├── 📁 surveys/
│   │   │       ├── 📁 users/
│   │   │       └── 📁 user-presence/
│   │   └── 📁 api/                              # 12 API Route Handlers
│   │       ├── 📁 dashboard/
│   │       │   ├── 📁 transactions/route.ts     # GET infinite scroll detail transaksi
│   │       │   └── 📁 export/route.ts           # POST export Excel (.xlsx) dashboard
│   │       ├── 📁 transactions/
│   │       │   ├── 📁 orders/route.ts           # GET batch order transaksi
│   │       │   └── 📁 export/route.ts           # GET export Excel (.xlsx) transaksi
│   │       ├── 📁 reports/matrix/route.ts       # GET pivot matriks omset
│   │       ├── 📁 presence/route.ts             # POST heartbeat user online
│   │       ├── 📁 tiktok/resolve-embed/route.ts # POST resolve metadata/video ID TikTok
│   │       ├── 📁 outlet-admin/reveal-password/route.ts # POST dekripsi password on-demand
│   │       └── 📁 product-statements/
│   │           ├── 📁 evidence/route.ts         # POST upload foto bukti (private bucket)
│   │           ├── 📁 evidence/[photoId]/route.ts # GET unduh/tampil foto bukti
│   │           ├── 📁 [id]/signatures/route.ts  # GET data tanda tangan digital
│   │           └── 📁 google-review-preview/route.ts # POST validasi & preview link Google Review
│   ├── 📁 components/                           # Komponen reusable
│   │   ├── Sidebar.tsx                          # Docked rounded sidebar (>=1024px)
│   │   ├── MobileNavbar.tsx                     # Kapsul bottom nav + macOS spring popup (<1024px)
│   │   ├── OfflineIndicator.tsx                 # Banner/indikator offline PWA
│   │   ├── PageTransition.tsx                   # Transisi masuk halaman (.animate-page-enter)
│   │   ├── SplashScreen.tsx                     # Splash screen PWA Rajaklana Ops
│   │   ├── LogoutButton.tsx / ThemeToggle.tsx / ThemeScript.tsx
│   │   ├── MerchantBadge.tsx / NavProgress.tsx / Toast.tsx
│   │   └── 📁 ui/                               # UI primitives
│   │       ├── Combobox.tsx                     # Searchable dropdown (ARIA lengkap)
│   │       ├── Modal.tsx                        # Modal dialog (focus trap + stack)
│   │       ├── ConfirmDialog.tsx                # Konfirmasi aksi destruktif
│   │       ├── EmptyState.tsx / ErrorState.tsx  # State kosong & error + retry
│   │       ├── MobileFilterToggle.tsx           # Toggle filter collapsible mobile
│   │       ├── ColorPicker.tsx
│   │       └── Skeleton.tsx / MasterTableSkeleton.tsx
│   ├── 📁 lib/                                  # Utility & library inti
│   │   ├── auth.ts                              # getProfile, requireProfile, requireAdmin, getVerifiedUserId
│   │   ├── navMenu.ts                           # Registrasi menu Sidebar & MobileNavbar terpusat
│   │   ├── routeMemory.ts                       # Ingatan query filter per route (sessionStorage)
│   │   ├── mastersCache.ts                      # unstable_cache data master + invalidateMasterTags
│   │   ├── secretCrypto.ts                      # Enkripsi/dekripsi AES-256-GCM + HKDF
│   │   ├── googleReview.ts                      # Validasi/normalisasi link Google Review
│   │   ├── tiktokEmbed.ts                       # Ekstraksi & cache embed video TikTok
│   │   ├── date.ts / utils.ts / merchantColors.ts / urlParams.ts / formDraft.ts
│   │   ├── imageCompress.ts / modalStack.ts / presence.ts / useScrollLock.ts
│   │   └── 📁 supabase/
│   │       ├── client.ts                        # Browser client
│   │       ├── server.ts                        # Server client + createAdminClient()
│   │       ├── jwks.ts                          # Verifikasi JWT via JWKS
│   │       └── middleware.ts                    # Proxy session refresh
│   └── proxy.ts                                 # Middleware entry point (dilindungi src/proxy.test.ts)
├── 📁 supabase/
│   ├── schema.sql                               # Skema dasar database
│   ├── seed.sql                                 # Data awal opsional
│   └── 📁 migrations/                           # 002_order_id.sql – 031_outlet_administration.sql
├── 📁 graphify-out/                             # Knowledge graph (graph.json, GRAPH_REPORT.md)
├── 📄 AGENTS.md                                 # Panduan utama AI Agent & developer
├── 📄 DESIGN_SYSTEM.md                          # Sistem desain minimalis resmi
├── 📄 UI_UX_AUDIT.md                            # Riwayat audit & milestone UI/UX
├── 📄 .env.example                              # Template environment variables
├── next.config.mjs / tailwind.config.ts / tsconfig.json / eslint.config.mjs
```

### Pola Caching & Navigasi

- **Router Cache (`experimental.staleTimes`):** Menjaga perpindahan bolak-balik antar menu terasa instan tanpa memunculkan skeleton berulang.
- **Filter URL-first + `routeMemory.ts`:** Query params aktif disimpan di `sessionStorage` per route (menggantikan pendekatan cookie filter lama `filterCookies.ts` yang sudah dihapus). Khusus `/reports/matrix`, perubahan `period`/`metric`/`date` disinkronkan via `window.history.replaceState` + fetch `GET /api/reports/matrix`.
- **Master Cache (`mastersCache.ts`):** Data master (`outlets`, `merchants`, `products`, `productPrices`, `statementCategories`, `pendingStatements`) di-cache dengan tag; setiap mutasi wajib memanggil `invalidateMasterTags(...)`.
- **Knowledge Graph (Graphify):** Gunakan `graphify query "<topik>"`, `graphify path "<A>" "<B>"`, atau `graphify explain "<node>"` untuk menelusuri arsitektur sebelum membaca banyak file satu per satu.

---

## 3. Panduan Instalasi

### Prasyarat

- Node.js 20+ (direkomendasikan LTS)
- npm
- Akun Supabase

### Langkah 1: Clone & Install

```bash
git clone https://github.com/yoga12-rgb/rekap-penjualan-online.git
cd rekap-penjualan-online
npm install
```

### Langkah 2: Setup Supabase & Migrasi (`002`–`031`)

1. Buka [supabase.com](https://supabase.com) → **New Project**
2. Catat **Project URL**, **anon key**, dan **service_role key** dari Settings → API
3. Untuk database baru, jalankan `supabase/schema.sql` di SQL Editor, lalu terapkan migrasi yang lebih baru sesuai urutan versi.
4. Untuk database existing, terapkan migrasi via CLI aman (**jangan** jalankan `supabase db push` langsung tanpa izin eksplisit):
   ```bash
   npx supabase db query --linked -f supabase/migrations/<nama_file>.sql
   ```
   Ringkasan kelompok migrasi di `supabase/migrations/`:
   - **`002`–`013`:** Order ID, warna merchant, timezone legacy, order number, pricing matrix per merchant, biaya iklan harian, user presence, survey Q&A, serta RPC awal dashboard/transaksi.
   - **`014`–`022`:** Flag pesanan fiktif (`is_fake`), beban perusahaan (`company_expense`), HPP, RPC Matriks Omset (`021_add_daily_matrix.sql`), dan optimasi performa awal (`022_performance_optimizations.sql`).
   - **`023`–`024` & `030`:** Modul Konten TikTok (`tiktok_accounts`, `tiktok_editors`, `tiktok_content_logs`), URL akun, dan cache metadata embed video (`tiktok_video_id`, `tiktok_media_type`).
   - **`025`:** Modul Promo Bundling (`bundling_packages`, `bundling_cashiers`, `bundling_sales`, RPC `get_bundling_report`).
   - **`026` & `028`–`029`:** Modul Berita Acara & Surat Pernyataan (`product_statement_categories`, `spv_signature_profiles`, `product_statements`, `product_statement_items`, `product_statement_photos`, private bucket `product-statement-evidence`), sinkronisasi nama staff/kasir/SPV, dan dukungan link Google Review anti-duplikat.
   - **`027_perf_and_security_hardening.sql`:** Hardening keamanan DB (mengunci `search_path`, memindahkan `pg_trgm` ke schema `extensions`, memindahkan helper RLS `is_super_admin()` & `my_outlet_id()` ke schema **`private`**) serta optimasi RPC anti-disk spill.
   - **`031_outlet_administration.sql`:** Modul Administrasi Outlet (`outlet_profiles`, `outlet_merchant_accounts` dengan RLS memakai `private.is_super_admin()` & `private.my_outlet_id()`).
5. (Opsional) Jalankan `supabase/seed.sql` untuk data contoh.

### Langkah 3: Konfigurasi Environment

```bash
cp .env.example .env.local
```

Isi `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here

# Opsional (direkomendasikan di production): kunci enkripsi AES-256-GCM (>= 32 karakter acak)
# untuk password akun merchant di fitur Administrasi Outlet (/outlet-admin).
# Jika kosong, sistem fallback via HKDF dari SUPABASE_SERVICE_ROLE_KEY.
# OUTLET_SECRET_ENCRYPTION_KEY=
```

### Langkah 4: Buat Super Admin Pertama

1. Supabase Dashboard → **Authentication** → **Users** → **Add User** (email + password)
2. Salin **UID user** yang baru dibuat
3. Di SQL Editor, jalankan:

```sql
insert into public.profiles (id, full_name, role)
values ('USER-UID-DI-SINI', 'Super Admin', 'super_admin')
on conflict (id) do update set role = 'super_admin';
```

### Langkah 5: Jalankan Development & Verifikasi

```bash
npm run dev
# Sebelum commit / deploy:
npx tsc --noEmit
npm test
npm run lint
npm run build
```

---

## 4. Struktur Database

### Tabel Inti & Operasional

#### Master & Transaksi (`schema.sql`, `002`–`022`)
- **`outlets`**, **`food_merchants`** (kolom `color` hex), **`product_variants`** (`base_price`, `hpp`), **`product_variant_prices`** (harga khusus per merchant), **`profiles`** (`full_name`, `role`: `'super_admin' | 'kasir'`, `outlet_id`).
- **`transactions`**: `order_id`, `order_number`, `created_by`, `outlet_id`, `food_merchant_id`, `product_variant_id`, `transaction_date`, `qty`, `initial_price`, `deduction_fee`, **`net_profit`** (`GENERATED ALWAYS AS (qty * initial_price) - deduction_fee`), `total_hpp`, `company_expense`, `is_fake`.
- **`daily_ad_costs`**: `cost_date`, `outlet_id`, `food_merchant_id`, `amount`, `note`, `created_by` — unique `(cost_date, outlet_id, food_merchant_id)`.
- **`user_presence`**: `user_id` (PK), `last_seen_at`, `ip_address` (masked), `country`, `region`, `city`, `timezone`, `user_agent`, `path`.
- **Survey:** `survey_questions`, `survey_answers`, `survey_question_answers`, `survey_responses` (`other_text`, `response_date`).

#### Konten TikTok (`023`, `024`, `030`)
- **`tiktok_accounts`**: `outlet_id`, `username`, `display_name`, URL akun, `is_active`, `created_by`.
- **`tiktok_editors`**: `outlet_id`, `name`, `profile_id` (opsional relasi ke `profiles`), `is_active`, `created_by`.
- **`tiktok_content_logs`**: `outlet_id`, `tiktok_account_id`, `editor_id`, `video_url`, `normalized_video_url` (unique), `title`, `note`, `uploaded_at`, `upload_date`, `tiktok_video_id`, `tiktok_media_type` (`'video' | 'photo'`), `created_by`.

#### Promo Bundling (`025`)
- **`bundling_packages`**: `name` (unique case-insensitive), `description`, `discount_amount`, `is_active`, `sort_order`.
- **`bundling_cashiers`**: `outlet_id`, `name`, `profile_id` (opsional), `is_active`, `created_by`.
- **`bundling_sales`**: `outlet_id`, `cashier_id`, `package_id`, `qty`, `discount_per_package`, **`total_discount`** (`GENERATED ALWAYS AS (qty * discount_per_package)`), `note`, `sold_at`, `sale_date`, `created_by`.

#### Berita Acara & Surat Pernyataan (`026`, `028`, `029`)
- **`product_statement_categories`**: `name`, `description`, `color`, `is_active`, `sort_order`.
- **`spv_signature_profiles`**: `user_id` (PK → `profiles`), `signer_name`, `signature_data` (PNG base64 ≤ 200 KB).
- **`product_statements`**: `statement_number` (otomatis format `BA/YYYY/MM/0001`), `outlet_id`, `statement_date`, `cashier_name`, `division`, `category_id`, `description`, `status` (`'pending_spv' | 'approved' | 'rejected'`), `cashier_signature_data`, `cashier_signed_at`, `spv_user_id`, `spv_name`, `spv_signature_data`, `spv_signed_at`, `spv_notes`, `google_review_url`, `google_review_normalized_url` (partial unique index untuk `status <> 'rejected'`), `google_review_snapshot` (jsonb), `created_by`.
- **`product_statement_items`**: `statement_id`, `product_variant_id` (nullable untuk input manual), `product_name`, `qty`, `unit_hpp`, **`total_hpp`** (generated), `sort_order`.
- **`product_statement_photos`**: `statement_id`, `storage_path`, `file_name`, `mime_type`, `file_size`, `caption`, `uploaded_by`. File gambar disimpan di private storage bucket **`product-statement-evidence`** (limit 5 MB; JPEG/PNG/WebP) dan hanya diakses via route handler server.

#### Administrasi Outlet (`031`)
- **`outlet_profiles`**: `outlet_id` (PK → `outlets`), `address`, `city`, `postal_code`, `google_maps_url`, `latitude`, `longitude` (check pair null/non-null), `geofence_radius_m` (10–5000, default 100), `notes`, `updated_by`.
- **`outlet_merchant_accounts`**: `outlet_id`, `food_merchant_id` (dinamis ke `food_merchants`), `merchant_store_name`, `merchant_store_id`, `account_email`, **`account_password_encrypted`** (ciphertext AES-256-GCM — **tidak pernah dikirim ke payload klien**, diganti `has_password: boolean`), `registered_phone`, `owner_name`, `bank_name`, `bank_account_number`, `bank_account_holder`, `store_url`, `status` (`'active' | 'pending' | 'suspended' | 'inactive'`), `notes`, `created_by`, `updated_by`.

### Row Level Security (RLS)

> **PENTING (sejak migrasi `027_perf_and_security_hardening.sql`):**  
> Helper functions RLS berada di schema **`private`**, bukan `public`. Akses dicabut dari `public`/`anon` dan hanya diberikan ke `authenticated` & `service_role`. Selalu bungkus dengan `(select ...)` untuk optimasi InitPlan PostgreSQL:
>
> - `(select private.is_super_admin())` — cek apakah user saat ini `super_admin`
> - `(select private.my_outlet_id())` — ambil `outlet_id` dari user saat ini

Ringkasan kebijakan per kelompok tabel:
- **Master tables** (`outlets`, `food_merchants`, `product_variants`, `product_variant_prices`, `survey_questions`, `survey_answers`, `survey_question_answers`, `bundling_packages`, `product_statement_categories`): semua user login dapat `SELECT`, hanya `super_admin` yang `INSERT`/`UPDATE`/`DELETE`.
- **`profiles`**: user `SELECT` profil sendiri; `super_admin` `SELECT` semua & menulis.
- **`transactions`, `daily_ad_costs`, `survey_responses`, `tiktok_accounts`, `tiktok_editors`, `tiktok_content_logs`, `bundling_cashiers`, `bundling_sales`, `outlet_merchant_accounts`**: `super_admin` semua outlet; kasir dibatasi ke `outlet_id = (select private.my_outlet_id())` (dan `created_by = (select auth.uid())` pada `INSERT`).
  - *Pengecualian read-only di server:* tab *Recent Update* pada `/tiktok` menampilkan log lintas outlet bagi kasir via `createAdminClient()` secara read-only tanpa mengekspos `profile_id`.
- **`outlet_profiles`**: `super_admin` akses penuh; kasir dapat `SELECT`/`INSERT`/`UPDATE` untuk outletnya sendiri; `DELETE` hanya `super_admin`.
- **`product_statements`, `product_statement_items`, `product_statement_photos`**: `super_admin` akses penuh & approval SPV; kasir hanya mengakses/mengubah miliknya selama status `pending_spv`.
- **`spv_signature_profiles`**: khusus `super_admin`.
- **`user_presence`**: `super_admin` `SELECT` semua & `DELETE`; user hanya record heartbeat sendiri.

### Database RPC (Ringkasan)

Semua RPC berada di schema `public` dan telah diperkeras pada migrasi `027_perf_and_security_hardening.sql` (menghindari temp disk spill & merujuk helper `private.*`):
- `public.get_dashboard_summary(...)` — agregasi seluruh KPI, chart, perbandingan periode, dan insight dashboard.
- `public.get_transactions_summary(...)` — ringkasan total card halaman Transaksi.
- `public.get_transaction_order_page(...)` — pagination batch card order beserta item & flag `is_fake`.
- `public.get_revenue_matrix(...)` — pivot crosstab Omset & Net Profit harian/bulanan/tahunan.
- `public.get_survey_report(...)` — agregasi laporan survey single-pass.
- `public.get_tiktok_monitoring(...)` — statistik konten, akun, editor, dan feed terbaru TikTok.
- `public.get_bundling_report(...)` — laporan performa penjualan promo bundling per kasir/outlet/paket.
- `public.get_product_statement_report(...)` — rekapitulasi berita acara & total HPP per kategori/status.

---

## 5. Hak Akses & Role

### Matrix Akses Menu

| Menu                         |   Super Admin   |                  Kasir                  |
| ---------------------------- | :-------------: | :-------------------------------------: |
| Dashboard                    | ✅ Semua outlet |         ✅ Hanya outlet sendiri         |
| Matriks Omset                |       ✅        |                   ❌                    |
| Transaksi (CRUD + Export)    | ✅ Semua outlet |         ✅ Hanya outlet sendiri         |
| Biaya Iklan Harian (CRUD)    | ✅ Semua outlet |         ✅ Hanya outlet sendiri         |
| Survey — Input & Laporan     | ✅ Semua outlet |         ✅ Hanya outlet sendiri         |
| Konten TikTok — Log & Kelola | ✅ Semua outlet |         ✅ Hanya outlet sendiri         |
| Konten TikTok — Recent Update| ✅ Semua outlet |     ✅ Semua outlet (read-only)         |
| Promo Bundling               | ✅ Semua outlet |         ✅ Hanya outlet sendiri         |
| Admin Outlet (CRUD)          | ✅ Semua outlet |         ✅ Hanya outlet sendiri         |
| Berita Acara                 | ✅ Semua & SPV  |   ✅ Ajukan & lihat outlet sendiri      |
| Master Outlet                |       ✅        |                   ❌                    |
| Master Food Merchant         |       ✅        |                   ❌                    |
| Master Produk & Varian       |       ✅        |                   ❌                    |
| Master Survey                |       ✅        |                   ❌                    |
| Akun Kasir                   |       ✅        |                   ❌                    |
| User Online                  |       ✅        |                   ❌                    |

### Alur Autentikasi & API Auth Invariant

```text
User → Login (/login) → Supabase Auth
  ↓
Middleware (src/proxy.ts) → Refresh session via Supabase SSR / JWKS
  ↓
Authenticated? → No → Redirect /login
  ↓ Yes
requireProfile() / getProfile() → Ambil profile dari tabel profiles
  ↓
Role check: requireAdmin() untuk halaman master & Matriks Omset
  ↓
RLS PostgreSQL (private.is_super_admin() & private.my_outlet_id())
```

> **API Route Auth Invariant:** Setiap file `src/app/api/**/route.ts` **wajib** mengimpor dan memanggil `await getProfile()` atau `await getVerifiedUserId()` dari `@/lib/auth`. Aturan ini dijaga otomatis oleh unit test `src/proxy.test.ts`.

---

## 6. Panduan Penggunaan

### 6.1 Dashboard (`/dashboard`)

- Filter rentang tanggal (preset cepat + date range), outlet, merchant, varian → **URL-first + `routeMemory.ts`** (`sessionStorage`) agar filter tetap tersimpan saat berpindah menu.
- **8 tab analitik:** Tren Harian, Produk Terlaris, Profit Merchant, Outlet, Jam Ramai, **Hari**, Insight, dan Detail Transaksi (infinite scroll via `GET /api/dashboard/transactions`).
- **Export Excel (`.xlsx`):** Menggunakan `POST /api/dashboard/export` (seragam dengan halaman Transaksi; tidak lagi menggunakan CSV).
- Saat filter varian aktif, biaya iklan tidak dikurangkan ke Profit Bersih karena biaya iklan dicatat per outlet + merchant.

### 6.2 Transaksi (`/transactions`)

- Input multi-varian dengan harga otomatis dari `product_variant_prices` / `base_price` (dapat disesuaikan manual).
- Mendukung pencatatan **HPP (`total_hpp`)**, **Beban Perusahaan (`company_expense`)**, dan flag **Pesanan Fiktif (`is_fake`)**.
- Pendapatan bersih diisi langsung; potongan/komisi dihitung otomatis & dibagi proporsional ke tiap item.
- Filter URL-first + `routeMemory.ts`; ringkasan via `get_transactions_summary`, pagination via `GET /api/transactions/orders`, dan **Export Excel (`.xlsx`)** via `GET /api/transactions/export`.

### 6.3 Biaya Iklan Harian (`/ad-costs`)

- Satu record mewakili kombinasi unik `tanggal + outlet + merchant` (upsert otomatis bila kombinasi sama).
- Filter URL-first + `routeMemory.ts`, dipisahkan dari komisi transaksi agar **Profit Bersih = Net Profit - Biaya Iklan** tetap akurat.

### 6.4 Master Data (`/masters/*`, Super Admin)

- **User Online (`/masters/user-presence`):** Status Online / Baru aktif / Offline dari heartbeat `POST /api/presence`, IP tersamarkan, lokasi perkiraan header proxy, device/browser, dan halaman terakhir.
- **Food Merchant (`/masters/merchants`):** Merchant dinamis (nama + warna hex `ColorPicker`) yang langsung terpakai di Transaksi, Dashboard, dan Administrasi Outlet.
- **Outlet (`/masters/outlets`):** CRUD cabang outlet (menginvalidasi tag cache & merevalidasi `/outlet-admin`).
- **Produk & Varian (`/masters/products`):** Overhaul **bulk inline edit** (`bulkSaveProductCatalog`) — edit `base_price`, `hpp`, dan matriks harga per merchant langsung di tabel/kartu mobile dengan format ribuan Indonesia, filter *"Hanya yang diubah"*, floating save bar, `beforeunload` guard, dan modal **Penyesuaian Harga Massal** (*Bulk Price Adjust*) dengan live preview.
- **Akun Kasir (`/masters/users`):** Kelola user `super_admin` dan `kasir` beserta penugasan `outlet_id`.
- **Master Survey (`/masters/surveys`):** Template pertanyaan, opsi jawaban, dan pemetaan relasi `survey_question_answers`.

### 6.5 Survey Customer (`/surveys`)

- Kasir menginput respon sumber pelanggan untuk outletnya; Super Admin memantau laporan grafik distribusi untuk seluruh outlet.

### 6.6 Laporan Matriks Omset Harian (`/reports/matrix`)

- Khusus Super Admin. Laporan pivot/crosstab Omset & Net Profit (Mingguan, Bulanan, Tahunan) berbasis RPC `get_revenue_matrix`.
- Sinkronisasi filter `period`/`metric`/`date` dilakukan *in-place* via `window.history.replaceState` + fetch `GET /api/reports/matrix`.
- Di layar mobile tersedia toggle tampilan **Ringkas** (kartu, default) / **Tabel**.

### 6.7 Konten TikTok (`/tiktok`)

- **Tab default `Recent Update`:** Feed & video player embed lintas outlet (dapat dilihat Super Admin maupun Kasir secara read-only). Resolusi metadata/short link (`vt.tiktok.com`) menggunakan `POST /api/tiktok/resolve-embed` dan di-cache ke kolom `tiktok_video_id` & `tiktok_media_type`.
- Tab pengelolaan lain (log konten, akun TikTok, tim editor) tetap mengikuti RLS per outlet untuk kasir dan semua outlet untuk Super Admin.

### 6.8 Promo Bundling (`/bundling`)

- Pencatatan penjualan paket promo bundling oleh kasir beserta laporan performa per paket, kasir, dan outlet melalui RPC `get_bundling_report`.
- Master paket promo hanya dapat diubah Super Admin.

### 6.9 Berita Acara & Surat Pernyataan (`/statements`)

- Pengajuan berita acara produk (Expired, Rusak, Compliment, dll.) dengan multi-produk (master atau manual), tanda tangan digital canvas (Kasir & SPV), profil TTD SPV tersimpan, dan cetak A4.
- Mendukung lampiran maksimal 3 foto bukti ke bucket privat (`POST /api/product-statements/evidence`, unduh via `GET /api/product-statements/evidence/[photoId]`).
- Mendukung verifikasi link **Google Review** anti-duplikat dan preview via `POST /api/product-statements/google-review-preview`.
- Badge jumlah *pending SPV* tampil otomatis di `Sidebar` dan `MobileNavbar`.

### 6.10 Administrasi Outlet (`/outlet-admin`)

- **Profil Alamat & Geofence (`outlet_profiles`):** Input alamat manual, kota, kode pos, link Google Maps, radius geofence (10–5000 m), dan titik koordinat melalui peta interaktif **Leaflet / OpenStreetMap** (`OutletGeofenceMap.tsx`, `ssr: false`).
- **Akun Merchant Dinamis (`outlet_merchant_accounts`):** Daftar otomatis mengikuti `food_merchants` (mis. GoFood, GrabFood, ShopeeFood, atau merchant baru dari Super Admin). Menyimpan email, nomor telepon, nama pemilik, nomor rekening pencairan, status akun, serta password terenkripsi **AES-256-GCM**.
- Password tidak pernah dikirim ke client saat load halaman (hanya `has_password: boolean`); tombol lihat password memanggil `POST /api/outlet-admin/reveal-password` dengan `Cache-Control: no-store`.

---

## 7. API Endpoints & Supabase RPC

### Route Handlers (12 Endpoint)

| Method & Path | Fungsi | Akses & Catatan |
| --- | --- | --- |
| `GET /api/dashboard/transactions` | Infinite scroll detail transaksi Dashboard | `getProfile()`, filter WIB/outlet/merchant/variant |
| `POST /api/dashboard/export` | Export laporan Dashboard ke **Excel (`.xlsx`)** | `getProfile()`, memakai `exceljs` |
| `GET /api/transactions/orders` | Pagination batch card order halaman Transaksi | `getProfile()`, memanggil `get_transaction_order_page` |
| `GET /api/transactions/export` | Export daftar Transaksi ke **Excel (`.xlsx`)** | `getProfile()`, memakai `exceljs` |
| `GET /api/reports/matrix` | Data pivot Matriks Omset Harian | Khusus `super_admin`, memanggil `get_revenue_matrix` |
| `POST /api/presence` | Heartbeat status online & lokasi perkiraan IP | `getProfile()`, throttle in-memory |
| `POST /api/tiktok/resolve-embed` | Resolve short link & metadata embed video TikTok | `super_admin` & `kasir` |
| `POST /api/product-statements/evidence` | Upload maks. 3 foto bukti (JPEG/PNG/WebP, ≤ 5 MB) | `getProfile()`, bucket privat `product-statement-evidence` |
| `GET /api/product-statements/evidence/[photoId]` | Unduh/tampilkan foto bukti berita acara | `getProfile()`, cek RLS sebelum akses storage |
| `GET /api/product-statements/[id]/signatures` | Ambil data PNG tanda tangan digital berita acara | `getProfile()`, RLS-scoped |
| `POST /api/product-statements/google-review-preview` | Validasi, normalisasi & cek duplikat link Google Review | `getProfile()` |
| `POST /api/outlet-admin/reveal-password` | Dekripsi on-demand password akun merchant | `super_admin` / `kasir` outlet sendiri, `Cache-Control: no-store` |

### Supabase RPC (`public.*`)

- `public.get_dashboard_summary(...)` — agregasi utama Dashboard (totals, comparison, daily, leaderboard, merchant/outlet breakdown, hourly, declines, merchantIncreases).
- `public.get_transactions_summary(...)` — ringkasan angka pada card halaman Transaksi (jumlah order, qty, omset, potongan, HPP, net profit).
- `public.get_transaction_order_page(...)` — pagination batch order beserta array item & filter `p_is_fake`.
- `public.get_revenue_matrix(...)` — agregasi pivot crosstab Omset & Net Profit.
- `public.get_survey_report(...)` — agregasi respon survey customer.
- `public.get_tiktok_monitoring(...)` — statistik dan feed monitoring konten TikTok.
- `public.get_bundling_report(...)` — laporan penjualan promo bundling.
- `public.get_product_statement_report(...)` — laporan rekap berita acara produk.

---

## 8. Maintenance & Troubleshooting

### Operasi Rutin

- **Backup Database:** Supabase Dashboard → **Database** → **Backups** (aktifkan Point-in-Time Recovery atau backup berkala).
- **Memantau Kinerja:** **Database** → **Query Performance** dan Vercel Observability/Runtime Logs.
- **Knowledge Graph:** Setelah perubahan arsitektur besar, jalankan `graphify update` atau `/graphify . --update`.

### Troubleshooting

| Masalah | Penyebab | Solusi |
| --- | --- | --- |
| Error `function public.is_super_admin() does not exist` | Migrasi baru memakai schema lama `public.*` | Gunakan `(select private.is_super_admin())` dan `(select private.my_outlet_id())` (migrasi `027+`) |
| Password akun merchant gagal didekripsi | `OUTLET_SECRET_ENCRYPTION_KEY` berubah setelah enkripsi | Pastikan key stabil di semua environment Vercel; jika diubah, input ulang password |
| Foto bukti Berita Acara 404/403 | Bucket `product-statement-evidence` atau RLS tidak cocok | Pastikan migrasi `026` terpasang dan user sesuai outlet / `super_admin` |
| Login sukses tapi redirect ke `/login` terus | Row pada `public.profiles` belum dibuat | Insert profil ke `public.profiles` |
| Transaksi tidak muncul di dashboard | Filter tanggal WIB / `is_fake` tidak sesuai | Cek rentang tanggal dan filter aktif |
| Grafik kosong / lambat | Tidak ada data di rentang tanggal atau RPC belum mutakhir | Perluas range tanggal dan pastikan migrasi `027` sudah terpasang |

---

## 9. Deploy ke Production

### Checklist & Deploy ke Vercel

1. Jalankan verifikasi lokal wajib:
   ```bash
   npx tsc --noEmit
   npm test
   npm run lint
   npm run build
   ```
2. Push repository ke GitHub dan import/link ke Vercel (`sin1`).
3. Set environment variables di Vercel:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=<url>
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
   SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
   OUTLET_SECRET_ENCRYPTION_KEY=<opsional-direkomendasikan-min-32-karakter-acak>
   ```
4. Checklist produksi:
   - [ ] Seluruh migrasi `supabase/migrations/002`–`031` terpasang & RLS aktif (`rowsecurity = true`)
   - [ ] Akun `super_admin` pertama sudah dibuat di `public.profiles`
   - [ ] `OUTLET_SECRET_ENCRYPTION_KEY` tetap konsisten antar deploy
   - [ ] Backup database aktif & pantau query performance / runtime logs

---

## 10. Pengembangan Lanjutan

- Notifikasi otomatis harian (ringkasan omset & pending Berita Acara via WhatsApp)
- Manajemen stok bahan & produk jadi per outlet
- Analisis prediktif & forecasting penjualan
- Integrasi API resmi platform GoFood / GrabFood / ShopeeFood bila tersedia

---

## Kontak & Support

- **WhatsApp**: [085374748881](https://wa.me/6285374748881?text=Halo%2C%20saya%20ingin%20buat%20akun%20Rajaklana%20Ops.)
- **Repository**: [github.com/yoga12-rgb/rekap-penjualan-online](https://github.com/yoga12-rgb/rekap-penjualan-online)
- **Dibuat dengan ❤️ untuk Rajaklana Abon Gulung**

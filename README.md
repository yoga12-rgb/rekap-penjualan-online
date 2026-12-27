# 🥩 Rajaklana Ops — Outlet Operations

**Sistem operasional, rekapitulasi & analisis penjualan, monitoring konten, berita acara, dan administrasi multi-outlet** untuk Abon Gulung Rajaklana.

---

## ✨ Fitur Unggulan

- 📊 **Dashboard Analitik** — **8 tab** visualisasi interaktif (Tren Harian, Produk Terlaris, Profit Merchant, Outlet, Jam Ramai, Hari, Insight Otomatis, Detail Transaksi), perbandingan periode, KPI HPP/margin, dan profit bersih.
- 📈 **Matriks Omset Harian** — Laporan pivot/crosstab per merchant & outlet (mingguan, bulanan, tahunan), toggle Omset vs Net Profit, tampilan kartu di mobile, dan sinkronisasi URL in-place.
- 📝 **Manajemen Transaksi** — Input multi-varian dengan perhitungan komisi otomatis, pencatatan HPP, beban perusahaan (`company_expense`), penanda pesanan fiktif (`is_fake`), dan pagination server-side.
- 📣 **Biaya Iklan Harian** — Catat biaya iklan per outlet + merchant, terpisah dari potongan admin transaksi.
- 🗳️ **Survey Customer** — Input sumber informasi pelanggan oleh kasir dan laporan distribusi grafik per pertanyaan.
- 🎬 **Konten TikTok** — Tab *Recent Update* (feed & video player lintas outlet untuk Super Admin dan Kasir), log konten, performa akun, dan tim editor.
- 🎁 **Promo Bundling** — Pencatatan paket promo bundling serta laporan performa kasir dan outlet.
- 📝 **Berita Acara & Surat Pernyataan** — Pengajuan kasir dengan tanda tangan digital canvas, foto bukti di storage privat, verifikasi link Google Review anti-duplikat, approval SPV (dengan badge *pending*), dan cetak A4.
- 🏢 **Administrasi Outlet** — Profil alamat manual + peta geofence interaktif (Leaflet / OpenStreetMap) serta pendataan akun merchant dinamis dengan password terenkripsi AES-256-GCM (reveal on-demand).
- 🏪 **Master Data & User Online** — Outlet, Food Merchant (dinamis + warna badge), Produk & Varian (bulk inline edit harga & HPP + penyesuaian massal), Master Survey, Akun Kasir, dan monitoring status online user.
- 📥 **Export Excel (`.xlsx`)** — Format seragam untuk Dashboard (`POST /api/dashboard/export`) dan Transaksi (`GET /api/transactions/export`).
- 📱 **PWA & Minimalist Responsive UI** — `Sidebar` docked rounded (`>= 1024px`), `MobileNavbar` kapsul mengambang dengan animasi popup ala macOS (`< 1024px`), dark/light mode anti-flicker, animasi transisi halaman, dan `OfflineIndicator`.
- ⏰ **Timezone WIB** — Semua timestamp dikelola dalam waktu Jakarta (`Asia/Jakarta`).

---

## 🛠 Stack

| Layer          | Teknologi                                                                   | Versi      |
| -------------- | --------------------------------------------------------------------------- | ---------- |
| **Framework**  | [Next.js](https://nextjs.org/) (App Router + Turbopack)                     | 16.2+      |
| **Frontend**   | [React](https://react.dev/) + [TypeScript](https://www.typescriptlang.org/) | 19.x / 5.x |
| **Styling**    | [Tailwind CSS](https://tailwindcss.com/)                                    | 3.4+       |
| **Database**   | [Supabase](https://supabase.com/) (PostgreSQL + Storage)                    | -          |
| **Auth**       | Supabase Auth + Row Level Security (`private.*` helpers)                    | -          |
| **Charting**   | [Recharts](https://recharts.org/)                                           | 2.12+      |
| **Excel**      | [exceljs](https://github.com/exceljs/exceljs)                               | 4.4+       |
| **Maps**       | [Leaflet](https://leafletjs.com/) (OpenStreetMap)                           | 1.9+       |
| **Icons**      | [lucide-react](https://lucide.dev/)                                         | 0.439+     |
| **Validation** | [zod](https://zod.dev/)                                                     | 3.23+      |
| **Date**       | date-fns + `Intl.DateTimeFormat`                                            | 3.6+       |
| **Testing**    | [Vitest](https://vitest.dev/)                                               | 4.1+       |
| **Linting**    | ESLint                                                                      | 9.x        |

---

## 🚀 Panduan Cepat

### 1. Prasyarat

- Node.js 20+ (direkomendasikan LTS)
- npm
- Akun Supabase

### 2. Clone & Install

```bash
git clone https://github.com/yoga12-rgb/rekap-penjualan-online.git
cd rekap-penjualan-online
npm install
```

### 3. Setup Supabase

1. Buka [supabase.com](https://supabase.com) → New Project
2. Catat **Project URL**, **anon key**, dan **service_role key** dari Settings → API
3. Untuk database baru, jalankan `supabase/schema.sql` di SQL Editor, lalu pastikan seluruh migrasi lanjutan yang belum termasuk ikut diterapkan
4. Untuk database yang sudah ada, terapkan migrasi bertahap dari `supabase/migrations/002_order_id.sql` hingga `031_outlet_administration.sql` menggunakan:
   ```bash
   npx supabase db query --linked -f supabase/migrations/<nama_file>.sql
   ```
   *(Hindari menjalankan `supabase db push` langsung tanpa izin eksplisit)*
5. (Opsional) Jalankan `supabase/seed.sql` untuk data contoh

### 4. Konfigurasi Environment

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

### 5. Buat Super Admin Pertama

1. Supabase Dashboard → Authentication → Users → Add User (email + password)
2. Salin UID user yang baru dibuat
3. Di SQL Editor, jalankan:

```sql
insert into public.profiles (id, full_name, role)
values ('USER-UID-DI-SINI', 'Super Admin', 'super_admin')
on conflict (id) do update set role = 'super_admin';
```

### 6. Jalankan Development

```bash
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000) dan login.

### 7. Verifikasi & Build Production

```bash
npx tsc --noEmit
npm test
npm run lint
npm run build
npm start
```

---

## 🔐 Hak Akses

| Menu                        |   Super Admin   |                     Kasir                     |
| --------------------------- | :-------------: | :-------------------------------------------: |
| Dashboard                   | ✅ Semua outlet |           ✅ Hanya outlet sendiri             |
| Matriks Omset               |       ✅        |                      ❌                       |
| Transaksi (CRUD)            | ✅ Semua outlet |           ✅ Hanya outlet sendiri             |
| Biaya Iklan Harian (CRUD)   | ✅ Semua outlet |           ✅ Hanya outlet sendiri             |
| Survey Customer — Input     | ✅ Semua outlet |           ✅ Hanya outlet sendiri             |
| Survey Customer — Laporan   | ✅ Semua outlet |           ✅ Hanya outlet sendiri             |
| Konten TikTok — Log & Kelola| ✅ Semua outlet |           ✅ Hanya outlet sendiri             |
| Konten TikTok — Recent Update| ✅ Semua outlet|        ✅ Semua outlet (read-only)            |
| Promo Bundling              | ✅ Semua outlet |           ✅ Hanya outlet sendiri             |
| Admin Outlet (CRUD)         | ✅ Semua outlet |           ✅ Hanya outlet sendiri             |
| Berita Acara                | ✅ Semua & SPV  |    ✅ Buat & lihat milik outlet sendiri       |
| Master Outlet               |       ✅        |                      ❌                       |
| Master Food Merchant        |       ✅        |                      ❌                       |
| Master Produk & Varian      |       ✅        |                      ❌                       |
| Master Survey               |       ✅        |                      ❌                       |
| Akun Kasir                  |       ✅        |                      ❌                       |
| User Online                 |       ✅        |                      ❌                       |

> Semua akses diamankan oleh **Row Level Security PostgreSQL** menggunakan fungsi helper di schema **`private`** (`private.is_super_admin()` dan `private.my_outlet_id()`) — bukan hanya validasi UI.

---

## 📖 Logika Bisnis Penting

- **Harga statis**: Harga transaksi disimpan pada kolom `initial_price`. Mengubah master harga produk **tidak** mempengaruhi transaksi yang sudah tersimpan.
- **Net profit otomatis**: `net_profit` adalah **generated column**: `(qty * initial_price) - deduction_fee`.
- **HPP, Beban Perusahaan & Pesanan Fiktif**: Transaksi mendukung pencatatan `total_hpp`, `company_expense`, dan flag `is_fake` agar omset & profit analitik tetap akurat.
- **Biaya iklan harian**: Dicatat per `tanggal + outlet + merchant`, terpisah dari potongan/komisi transaksi. Dashboard menghitung **Profit Bersih = Net Profit - Biaya Iklan** (kecuali saat filter varian aktif, biaya iklan tidak dikurangkan).
- **Komisi proporsional**: Potongan komisi dibagi proporsional ke setiap item berdasarkan omset.
- **Perbandingan periode**: Dashboard otomatis membandingkan periode aktif dengan periode sebelumnya berdurasi sama.
- **Filter URL-first & Navigasi Instan**: Filter disimpan pada query URL dan diingat antar perpindahan menu lewat `src/lib/routeMemory.ts` (`sessionStorage`) dipadukan dengan `experimental.staleTimes` agar kembali ke halaman terasa instan. Khusus **Matriks Omset**, URL disinkronkan secara *in-place* via `window.history.replaceState` + `GET /api/reports/matrix`.
- **Enkripsi Secret Outlet**: Password akun merchant di `/outlet-admin` dienkripsi menggunakan **AES-256-GCM** (`src/lib/secretCrypto.ts`). Ciphertext tidak pernah dikirim ke payload klien (hanya `has_password: boolean`); dekripsi dilakukan *on-demand* lewat `POST /api/outlet-admin/reveal-password` dengan `Cache-Control: no-store`.
- **Cache Invalidasi Master**: Data master di-cache dengan tag melalui `src/lib/mastersCache.ts` dan wajib diinvalidasi lewat `invalidateMasterTags(...)` setiap kali terjadi mutasi.
- **User online**: Status online dihitung dari heartbeat aplikasi. IP ditampilkan tersamarkan dan lokasi adalah perkiraan dari header IP/proxy, bukan GPS.

---

## 📂 Struktur Proyek

```text
📁 src/
├── 📁 app/
│   ├── layout.tsx              # Root layout, viewport themeColor, PWA & font
│   ├── login/                  # Halaman login
│   ├── (app)/                  # Layout terautentikasi (Sidebar, header floating, MobileNavbar)
│   │   ├── dashboard/          # Dashboard analitik (8 tab + export .xlsx)
│   │   ├── reports/matrix/     # Matriks Omset Harian (Super Admin)
│   │   ├── transactions/       # CRUD transaksi + HPP + is_fake + export .xlsx
│   │   ├── ad-costs/           # CRUD biaya iklan harian
│   │   ├── surveys/            # Input & laporan survey customer
│   │   ├── tiktok/             # Recent Update + monitoring konten TikTok
│   │   ├── bundling/           # Pencatatan & laporan promo bundling
│   │   ├── outlet-admin/       # Profil geofence & akun merchant terenkripsi
│   │   ├── statements/         # Berita acara, TTD digital, foto bukti, Google Review
│   │   └── masters/            # Master data (outlets, merchants, products, surveys, users, user-presence)
│   └── api/                    # 12 Route Handlers (auth wajib via @/lib/auth)
│       ├── dashboard/          # transactions, export
│       ├── transactions/       # orders, export
│       ├── reports/matrix/     # API pivot matriks omset
│       ├── presence/           # Heartbeat user online
│       ├── tiktok/resolve-embed/
│       ├── outlet-admin/reveal-password/
│       └── product-statements/ # evidence, evidence/[photoId], [id]/signatures, google-review-preview
├── 📁 components/              # Sidebar, MobileNavbar, Toast, OfflineIndicator, ui/*
└── 📁 lib/                     # auth, navMenu, routeMemory, mastersCache, secretCrypto,
                                # googleReview, tiktokEmbed, date, useScrollLock, supabase/*
📁 supabase/
├── schema.sql                  # Schema dasar
├── seed.sql                    # Data awal opsional
└── migrations/                 # Migrasi 002_*.sql – 031_outlet_administration.sql
📁 graphify-out/                # Knowledge graph arsitektur (graph.json & GRAPH_REPORT.md)
📄 AGENTS.md                    # Panduan utama untuk AI Agent & developer
📄 DESIGN_SYSTEM.md             # Standar desain minimalis & aksesibilitas
📄 DOCUMENTATION.md             # Dokumentasi teknis lengkap
📄 UI_UX_AUDIT.md               # Riwayat audit & milestone UI/UX
```

---

## 📘 Dokumentasi & Panduan

- **[DOCUMENTATION.md](./DOCUMENTATION.md)** — Arsitektur detail, skema DB & RLS, seluruh 12 API route, RPC, troubleshooting, dan checklist deploy.
- **[DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)** — Token warna, skala radius konsentris, *no nested borders*, responsivitas, animasi, dan aksesibilitas.
- **[AGENTS.md](./AGENTS.md)** — Panduan kerja AI Agent, keamanan, aturan database, dan verifikasi wajib.
- **[UI_UX_AUDIT.md](./UI_UX_AUDIT.md)** — Riwayat audit dan milestone perbaikan UI/UX (Agustus–Desember 2026).

---

## ☁️ Deploy ke Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fyoga12-rgb%2Frekap-penjualan-online)

1. Push repository ke GitHub
2. Buka [vercel.com](https://vercel.com) → Import repository
3. Set environment variables:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=<url>
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>
   SUPABASE_SERVICE_ROLE_KEY=<service-role-key>
   OUTLET_SECRET_ENCRYPTION_KEY=<opsional-direkomendasikan-min-32-karakter-acak>
   ```
4. Deploy ✅

---

## 📞 Kontak & Support

- **WhatsApp**: [085374748881](https://wa.me/6285374748881?text=Halo%2C%20saya%20ingin%20buat%20akun%20Rajaklana%20Ops.)
- **Repository**: [github.com/yoga12-rgb/rekap-penjualan-online](https://github.com/yoga12-rgb/rekap-penjualan-online)

---

> Dibuat dengan ❤️ untuk Rajaklana Abon Gulung

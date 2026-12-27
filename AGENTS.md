# AGENTS.md — Rajaklana Ops

Panduan utama untuk seluruh AI Agent (Antigravity, Codex, Claude Code, Cursor, Copilot) dan developer yang mengerjakan repository **Rajaklana Ops** (`rekap-penjualan-online`).

## 1. Identitas & Stack Proyek

- **Nama Aplikasi:** Rajaklana Ops (*Outlet Operations*)
- **Stack:** Next.js 16 (App Router + Turbopack), React 19, TypeScript, Tailwind CSS 3.4, Supabase (PostgreSQL + Auth + RLS), Vitest, Vercel (`sin1`).
- **PWA:** `public/manifest.json`, `public/sw.js`, ikon & splash di `public/icons/` dan `public/splash/`.
- **Referensi Dokumentasi:**
  - **[`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md)** — Aturan desain minimalis, token warna, radius konsentris, responsivitas, animasi, dan aksesibilitas (**WAJIB dibaca sebelum mengubah UI**).
  - [`DOCUMENTATION.md`](./DOCUMENTATION.md) — Arsitektur fitur, skema DB, dan alur deployment.
  - [`UI_UX_AUDIT.md`](./UI_UX_AUDIT.md) — Riwayat & milestone perbaikan UI/UX.

## 2. Knowledge Graph (Graphify)

- Knowledge graph proyek tersimpan di `graphify-out/graph.json` dan ringkasan arsitektur di `graphify-out/GRAPH_REPORT.md` (serta visualisasi lokal opsional `graphify-out/graph.html`).
- Untuk pertanyaan arsitektur atau relasi antar modul/dokumen, jalankan `graphify query "<topik>"`, `graphify path "<A>" "<B>"`, atau `graphify explain "<node>"` terlebih dahulu sebelum membaca banyak file satu per satu.
- Setelah perubahan arsitektur besar, perbarui index secara inkremental dengan `/graphify . --update` atau `graphify update`.
- Folder `.codegraph/` adalah peninggalan lama (*legacy*) dan tidak lagi diperlukan.

## 3. Aturan Desain & UI Wajib (Ringkasan `DESIGN_SYSTEM.md`)

- **Token warna (`src/app/globals.css`):** Light `--bg: #f8fafc`, `--card: #ffffff`, `--border: #e2e8f0`, `--muted: #526071`, `--hover: #f1f5f9`; Dark `--bg: #0b1220`, `--card: #111827`, `--border: #1e293b`, `--muted: #94a3b8`, `--hover: #1e293b`; Brand `#b91c1c`.
- **Tailwind v3.4 shadow bug:** JANGAN tulis `shadow-[var(--shadow-*)]` (terkompilasi menjadi `--tw-shadow-color`). Gunakan class di `globals.css` atau inline `style={{ boxShadow: "var(--shadow-*)" }}`.
- **Judul halaman:** Tepat 1 `<h1>` per halaman dengan `text-xl sm:text-2xl font-bold tracking-tight`, layout header `flex flex-wrap items-start justify-between gap-3`, subjudul singkat 1 baris (jangan memakai `.card` lebar penuh untuk teks instruksi).
- **Radius konsentris:** Wadah luar (`.card`, `Modal` desktop, floating header, `Sidebar` `rounded-r-2xl`) = `rounded-2xl`; kontrol/sub-blok/input/btn/tablist = `rounded-xl`; tab aktif & tombol kecil dalam = `rounded-lg`; bottom nav & dot = `rounded-full`; popup mobile hub = `rounded-3xl`.
- **No nested borders:** Di dalam `.card`, gunakan tint lembut tanpa border (`bg-slate-50/90 dark:bg-slate-800/45`); di dalam `Modal` form, gunakan garis `border-t pt-3.5`. Gunakan **dot indicator** untuk status sekunder; cadangkan pill berwarna penuh hanya untuk status prioritas tinggi.
- **Responsif & breakpoint:** Breakpoint sidebar desktop vs bottom nav mobile adalah **`lg:` (`1024px`)**. Jangan tambahkan `overflow-hidden` pada `<aside>` `Sidebar.tsx`. Tabel lebar wajib punya tampilan kartu mobile/tablet (`sm:hidden` atau `md:grid-cols-2 lg:hidden`). Filter mobile harus collapsible (`MobileFilterToggle`).
- **Motion:** `animate-page-enter` tidak boleh memakai `forwards`/`both`. Animasi pop-up mobile (`animate-macos-popup-in/out`) harus dipasang di panel dalam, bukan wrapper `-translate-x-1/2`. Semua animasi kustom wajib dimatikan di `@media (prefers-reduced-motion: reduce)`.
- **Kontras WCAG AA & Bahasa:** Bahasa Indonesia untuk seluruh UI; semua `text-red-600` wajib berpasangan `dark:text-red-400` (atau `dark:text-red-300`); jangan pakai `text-slate-400` sendirian di light mode (`text-slate-500 dark:text-slate-400` atau `var(--muted)`).
- **Komponen inti wajib:** `Modal`, `ConfirmDialog` (dilarang `window.confirm`/`window.alert`), `EmptyState`, `ErrorState`, `Skeleton`/`MasterTableSkeleton`, `useScrollLock`, `toast()`. Semua input terasosiasi dengan `<label htmlFor>` + `id`.
- **Navigasi terpusat:** Route menu baru wajib didaftarkan di `src/lib/navMenu.ts`, `src/lib/routeMemory.ts`, `src/lib/navMenu.test.ts`, serta icon di `Sidebar.tsx` & `MobileNavbar.tsx`.
- **React Compiler ESLint:** Deklarasikan semua subkomponen di top-level modul; jangan memanggil `setState` sinkron di `useEffect`; jangan membaca/menulis `ref.current` saat render.
- **Peta (Leaflet):** Muat via `next/dynamic(..., { ssr: false })`, custom SVG `L.divIcon`, bungkus dengan `isolate relative z-0`.

## 4. Keamanan, Database & Workflow

- **Environment & rahasia:** JANGAN pernah membaca, mencetak, meng-edit, atau men-stage `.env.local`.
- **Database Supabase & migrasi:**
  - **DILARANG** menjalankan `supabase db push` langsung tanpa izin eksplisit. Terapkan migrasi via `npx supabase db query --linked -f supabase/migrations/<file>.sql` lalu verifikasi tabel & RLS.
  - Fungsi helper RLS berada di schema **`private`** (bukan `public`): gunakan `(select private.is_super_admin())` dan `(select private.my_outlet_id())`.
- **API Route Auth Invariant:** Setiap `src/app/api/**/route.ts` wajib mengimpor dan memanggil `await getProfile()` atau `await getVerifiedUserId()` dari `@/lib/auth` (dijaga oleh `src/proxy.test.ts`).
- **Enkripsi Secret:** Gunakan `src/lib/secretCrypto.ts` (AES-256-GCM). Jangan pernah mengirim ciphertext password ke client payload; kirim `has_password: boolean` dan dekripsi hanya on-demand dengan `Cache-Control: no-store`.
- **Cache Invalidasi:** Perubahan data master (`outlets`, `merchants`, `products`, `productPrices`, `statementCategories`, `pendingStatements`) wajib memanggil `invalidateMasterTags(...)` dari `src/lib/mastersCache.ts`.
- **TDD & Verifikasi Sebelum Selesai:**
  - Tulis/perbarui unit test untuk helper murni, server action, dan API route.
  - Pastikan semua lulus: `npx tsc --noEmit`, `npm test`, `npm run lint`, `npm run build`.
  - Di Windows PowerShell 5.1, jangan gunakan `&&` atau `||` (gunakan `;` dan cek `$LASTEXITCODE`).
- **Git & Deploy:** Jangan auto-commit, push, atau deploy ke Vercel kecuali user memintanya secara eksplisit. Saat commit, stage file secara spesifik (bukan `git add .`).

# Instruksi untuk AI Agent

> **Sumber Kebenaran Utama:** Lihat **[`AGENTS.md`](./AGENTS.md)** (panduan proyek, keamanan, database & verifikasi) dan **[`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md)** (sistem desain minimalis Rajaklana Ops lengkap). File ini dipertahankan untuk kompatibilitas backward.

## Knowledge Graph (Graphify)

Project ini menggunakan **Graphify** untuk pemetaan arsitektur kode & dokumentasi (`graphify-out/graph.json` dan `graphify-out/GRAPH_REPORT.md`).

- Untuk pertanyaan arsitektur/relasi modul, jalankan `graphify query "<topik>"`, `graphify path "<A>" "<B>"`, atau `graphify explain "<node>"`.
- Setelah perubahan kode signifikan, jalankan `/graphify . --update` atau `graphify update`.
- Folder `.codegraph/` adalah peninggalan lama (*legacy*) dan tidak lagi digunakan.

## Panduan Umum

- Stack: **Next.js 16 (App Router)** + **Supabase** (PostgreSQL + Auth + RLS) + **Tailwind CSS**.
- Aplikasi ini sudah **PWA**: `public/manifest.json`, `public/sw.js`, dan ikon di `public/icons/`.
- Baca `README.md` dan `DOCUMENTATION.md` untuk konteks fitur, skema database, dan panduan deploy.
- Lihat **`UI_UX_AUDIT.md`** untuk roadmap & milestone perbaikan UI/UX.

## Konvensi Komponen & UI

### Heading
- Hanya **satu `<h1>` per halaman**, menggunakan `text-xl sm:text-2xl font-bold tracking-tight` (header `flex flex-wrap items-start justify-between gap-3` dengan subjudul singkat 1 baris bila perlu).
- Rincian token warna, radius konsentris, *no nested borders*, dot indicator, responsivitas `lg:`, animasi, dan kontras WCAG AA mengikuti **[`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md)**.

### Modal
- Semua dialog memakai `Modal` dari `src/components/ui/Modal.tsx`.
- Semua konfirmasi penghapusan/aksi destruktif memakai `ConfirmDialog` dari `src/components/ui/ConfirmDialog.tsx` — **jangan pakai `window.confirm()` / `window.alert()`**.

### Scroll lock
- Pakai `useScrollLock` dari `src/lib/useScrollLock.ts` (counter global) — jangan mengubah `document.body.style.overflow` secara manual.

### Empty & Error state
- Empty state: `EmptyState` (`src/components/ui/EmptyState.tsx`).
- Error state: `ErrorState` (`src/components/ui/ErrorState.tsx`) dengan tombol retry bila memungkinkan.
- Jangan menulis teks kosong/error polos langsung tanpa komponen ini.

### Loading state
- Gunakan skeleton (`Skeleton`, `SkeletonRows`, `MasterTableSkeleton`) — hindari teks "Memuat..." polos.

### Form
- Semua label harus terasosiasi dengan input: `htmlFor` + `id` (atau bungkus input di dalam `<label>`).

### Toast
- Panggil `toast(message, type)` dari `src/components/Toast.tsx`.
- `ToastHost` sudah menangani stacking, dismiss, dan posisi aman mobile.

### Filter
- Filter antar halaman diutamakan **URL-first** (query params + `router.push`).
- Pengecualian: **Matriks Omset** menyinkronkan parameter `period`/`metric`/`date` ke URL secara *in-place* via `window.history.replaceState` dan mengambil data lewat `GET /api/reports/matrix` tanpa reload penuh Server Component.

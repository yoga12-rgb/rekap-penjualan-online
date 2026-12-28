# Design System — Rajaklana Ops

Dokumen ini adalah panduan desain dan standar antarmuka resmi untuk **Rajaklana Ops** (*Outlet Operations*). Semua kontributor dan AI Agent **wajib** mengikuti aturan di bawah ini agar tampilan tetap konsisten, minimalis, responsif, dan bebas bug di seluruh halaman.

---

## 1. Identitas Brand & Filosofi Desain

- **Nama Aplikasi:** `Rajaklana Ops` (subjudul sidebar: `Outlet Operations`).
- **Filosofi:** *Clean Minimalist Operational SaaS* — terinspirasi kerapian Apple / Linear / Vercel namun tetap padat-informasi dan cepat dipakai tim kasir & SPV setiap hari.
- **Prinsip Utama:**
  1. **Whitespace > Border:** Pisahkan kelompok konten dengan ruang lega, tint lembut, atau garis 1px tipis — hindari kotak ber-border berlapis.
  2. **Satu Aksen Dominan:** Hanya gunakan merah brand (`#b91c1c`) untuk aksi utama, tab aktif, dan indikator terpilih.
  3. **Angka yang Mudah Dipindai:** Semua nominal Rupiah, kuantitas, persentase, tanggal, dan koordinat wajib `tabular-nums`.
  4. **Mobile & Tablet First:** Kasir banyak bekerja dari HP/tablet — tombol dan form harus nyaman disentuh dan bebas *horizontal scroll*.

---

## 2. Design Tokens (`src/app/globals.css` & `tailwind.config.ts`)

Selalu gunakan CSS custom properties dari `src/app/globals.css` agar *light mode* dan *dark mode* bekerja mulus tanpa hardcode warna.

| Token | Light Mode (`:root`) | Dark Mode (`.dark`) | Penggunaan |
| :--- | :--- | :--- | :--- |
| `--bg` | `#f8fafc` | `#0b1220` | Latar kanvas utama (`html`, `body`) |
| `--card` | `#ffffff` | `#111827` | Permukaan kartu, sidebar, header, modal |
| `--fg` | `#0f172a` | `#e2e8f0` | Teks utama |
| `--muted` | `#526071` | `#94a3b8` | Teks sekunder, subjudul, label halus |
| `--border` | `#e2e8f0` | `#1e293b` | Garis tepi halus & pemisah |
| `--hover` | `#f1f5f9` | `#1e293b` | Latar hover baris/tombol ghost |
| `brand` (Tailwind) | `#b91c1c` | `#b91c1c` | Aksi utama (`bg-brand`, `text-brand`), tab aktif |

**Shadow tokens:**
- Light: `--shadow-card`, `--shadow-control`, `--shadow-popover` (tipis & lembut).
- Dark: bayangan halus dengan highlight 1px transparan tipis.

> **Peringatan Penting Tailwind v3.4:**
> Jangan pernah menulis `shadow-[var(--shadow-card)]` atau `shadow-[var(--shadow-control)]` di className! Tailwind v3.4 mengompilasinya menjadi `--tw-shadow-color` (bukan `box-shadow`). Gunakan class CSS khusus di `src/app/globals.css` (contoh: `.app-header`) atau inline `style={{ boxShadow: "var(--shadow-card)" }}`.

**PWA (`public/manifest.json` & `src/app/layout.tsx`):**
- `background_color` diselaraskan dengan `--bg` light mode (`#f8fafc`).
- `theme_color` memakai warna brand (`#b91c1c`).
- `viewport.themeColor` pada `src/app/layout.tsx` diselaraskan ke `#f8fafc` (light) dan `#0b1220` (dark).

---

## 3. Tipografi & Hierarki Halaman

- **Font:** `Plus Jakarta Sans` (`next/font/google` dengan CSS variable `--font-sans`).
- **Judul Halaman (`<h1>`):**
  - Tepat **satu `<h1>` per halaman**.
  - Class standar: `text-xl sm:text-2xl font-bold tracking-tight`.
  - Subjudul (opsional, maksimal 1 baris ringkas): `mt-0.5 text-xs sm:text-sm` dengan `style={{ color: "var(--muted)" }}`.
  - Layout header halaman: `flex flex-wrap items-start justify-between gap-3` (judul + subjudul di kiri, tombol aksi di kanan).
- **Larangan Banner Panjang:** Jangan menaruh `.card` lebar penuh di atas tabel hanya untuk teks petunjuk 2–3 kalimat. Ringkas menjadi subjudul 1 baris di bawah `<h1>`.
- **Angka:** Wajib tambahkan `tabular-nums` pada angka uang, qty, urutan, persentase, jam, koordinat, dan nomor rekening.

---

## 4. Skala Border Radius Konsentris (Wajib)

Gunakan radius yang mengecil secara proporsional dari luar ke dalam:

| Tingkat | Komponen | Class |
| :--- | :--- | :--- |
| Popup Mobile Hub | Panel popup *Semua Menu* di atas bottom nav | `rounded-3xl` |
| Wadah Luar | `.card`, `Modal` desktop (`sm:`), header desktop floating, `Sidebar` (`rounded-r-2xl`) | `rounded-2xl` |
| Kontrol & Sub-Blok | `.btn`, `.input`, `Combobox` dropdown, `MobileFilterToggle`, `ConfirmDialog` box, wrapper `role="tablist"`, item menu sidebar, kotak tint tanpa border, inline currency input | `rounded-xl` |
| Elemen Kecil Dalam | Tombol tab aktif di dalam `tablist`, tombol hapus pilihan combobox, chip kecil | `rounded-lg` |
| Kapsul & Titik | Bottom nav mobile, badge status penting, dot indicator, avatar, tombol toggle bulat | `rounded-full` |

Jangan gunakan `rounded-md` atau `rounded` polos untuk kartu, panel, tombol, input, maupun container tab baru.

---

## 5. De-clutter: Hindari "Kotak di Dalam Kotak" & Badge Berlebih

- **Sub-bagian di dalam `.card`:** Gunakan latar tint lembut tanpa border:
  ```tsx
  <div className="space-y-2 rounded-xl bg-slate-50/90 p-3 text-xs dark:bg-slate-800/45">
    ...
  </div>
  ```
- **Seksi di dalam `Modal` form:** Gunakan pemisah garis horizontal atas (`border-t pt-3.5` dengan `style={{ borderColor: "var(--border)" }}`), bukan kotak ber-border berlapis.
- **Status Sekunder:** Gunakan **dot indicator** (`h-1.5 w-1.5` atau `h-2 w-2 rounded-full`) + teks netral:
  - Aktif / Lengkap: `bg-emerald-500`
  - Perlu perhatian / Kosong: `bg-amber-500`
  - Nonaktif / Belum diatur: `bg-slate-400 dark:bg-slate-500` (atau `bg-slate-300 dark:bg-slate-600`)
- **Pill Berwarna Penuh:** Cadangkan hanya untuk info prioritas tinggi (`Pending SPV`, `Diubah`, `MerchantBadge`, status akun kritis).

---

## 6. Layout, Responsivitas & Breakpoints

- **Breakpoint Navigasi (`lg:` = `1024px`):**
  - Desktop (`>= 1024px`): `Sidebar` menempel kiri (`rounded-r-2xl`, dapat di-collapse `15rem` ↔ `5rem`) + `header` floating rounded (`lg:top-3 lg:mx-6 lg:mt-3 lg:rounded-2xl lg:border`).
  - Mobile & Tablet Portrait (`< 1024px`): `MobileNavbar` kapsul mengambang di bawah; header menempel penuh di atas.
- **Sidebar Tooltip:** Jangan pernah menambahkan `overflow-hidden` pada `<aside>` di `Sidebar.tsx` karena tooltip mode collapsed tampil di `left-full`.
- **Safe Area Mobile:** Selalu beri clearance `env(safe-area-inset-bottom, 0px)` pada elemen fixed bawah maupun padding konten.
- **Tabel Lebar → Kartu di Layar Kecil:**
  - Tabel sedang (≤ 5 kolom): kartu di `sm:hidden`, tabel di `hidden sm:block`.
  - Tabel sangat lebar (multi-merchant/produk): kartu `grid-cols-1 gap-3 md:grid-cols-2 lg:hidden`, tabel di `hidden lg:block`.
- **Filter Mobile:** Gunakan pola collapsible dengan `MobileFilterToggle` / `FilterBar` (`src/components/ui/FilterBar.tsx`).
- **Input Tanggal/Waktu di iOS Safari:** Seluruh wrapper grid/flex untuk `<input type="date">` / `<input type="datetime-local">` wajib memakai `min-w-0` agar tidak *offside* di WebKit (aturan `-webkit-appearance: none`, `color-scheme`, dan rata kiri sudah dikelola global di `src/app/globals.css`).
- **Peta Pihak Ketiga (Leaflet):**
  - Muat dengan `next/dynamic(..., { ssr: false })`.
  - Gunakan custom SVG `L.divIcon` (jangan gambar default Leaflet).
  - Bungkus container peta dengan `isolate relative z-0 overflow-hidden rounded-xl border` agar pane internal Leaflet tidak menembus header, modal, bottom nav, atau toast.

---

## 7. Animasi & Motion

- **Transisi Halaman (`PageTransition`):**
  - Class `.animate-page-enter` (`220ms cubic-bezier(0.22, 1, 0.36, 1)`, `translateY(10px)` → `none`).
  - **Jangan** menambahkan fill-mode `forwards` atau `both` pada `animate-page-enter` karena `transform` yang tertinggal akan merusak `position: fixed` / `sticky` di dalamnya.
- **Popup Bottom Nav (`MobileNavbar`):**
  - Gunakan `.animate-macos-popup-in` (`340ms`) & `.animate-macos-popup-out` (`190ms`) pada **panel dalam** (`role="dialog"`), **bukan** pada wrapper luar yang memiliki `-translate-x-1/2` (agar posisi horizontal tidak melenceng).
  - Selama animasi keluar, terapkan `pointer-events-none` pada backdrop dan panel.
- **Reduced Motion:** Setiap `@keyframes`/class animasi baru **wajib** dinonaktifkan di blok `@media (prefers-reduced-motion: reduce)` pada `src/app/globals.css`.

---

## 8. Aksesibilitas, Kontras WCAG AA & Bahasa

- **Bahasa UI:** Seluruh label, tombol, pesan error, empty state, dan tooltip menggunakan **Bahasa Indonesia** yang ringkas dan jelas.
- **Pasangan Kontras Wajib:**
  - Setiap `text-red-600` wajib dipasangkan dengan `dark:text-red-400` (atau `dark:text-red-300`).
  - Jangan gunakan `text-slate-400` sendirian di light mode — selalu gunakan `text-slate-500 dark:text-slate-400` atau `style={{ color: "var(--muted)" }}`.
- **Komponen UI Wajib (Jangan Buat Alternatif Ad-hoc):**
  - Dialog: `Modal` (`src/components/ui/Modal.tsx`).
  - Konfirmasi hapus/destruktif: `ConfirmDialog` (`src/components/ui/ConfirmDialog.tsx`) — **dilarang `window.confirm()` / `window.alert()`**.
  - Empty / Error state: `EmptyState` & `ErrorState` (`src/components/ui/`).
  - Loading state: `Skeleton`, `SkeletonRows`, `MasterTableSkeleton` — hindari teks `"Memuat..."` polos.
  - Scroll lock modal: `useScrollLock` (`src/lib/useScrollLock.ts`) — jangan memodifikasi `document.body.style.overflow` manual.
  - Notifikasi: `toast(msg, "success" | "error" | "info")` (`src/components/Toast.tsx`).
- **Form:** Setiap input wajib memiliki `<label htmlFor>` + `id` (atau terbungkus di dalam `<label>`) dan `aria-label` untuk tombol ikon saja.

---

## 9. Checklist Saat Menambah Halaman atau Fitur Baru

- [ ] Hanya ada 1 `<h1>` (`text-xl sm:text-2xl font-bold tracking-tight`) + subjudul maks. 1 baris.
- [ ] Radius mengikuti skala konsentris (`rounded-2xl` / `rounded-xl` / `rounded-lg` / `rounded-full`).
- [ ] Tidak ada nested border berlapis di dalam `.card` atau `Modal`.
- [ ] Tidak ada `shadow-[var(...)]` di Tailwind v3.4.
- [ ] Tampilan rapi di mobile (`390px`), tablet portrait (`768px`), dan desktop (`>= 1024px`).
- [ ] Semua kelas warna lulus kontras WCAG AA di light & dark mode.
- [ ] Jika menambah route menu baru, daftarkan di:
  - `src/lib/navMenu.ts` (sidebar + mobile popup)
  - `src/components/Sidebar.tsx` & `src/components/MobileNavbar.tsx` (jika menambah icon baru)
  - `src/lib/routeMemory.ts` (`KNOWN_MENU_ROUTES`)
  - `src/lib/navMenu.test.ts`
- [ ] Komponen client mematuhi aturan **React Compiler ESLint** (subkomponen dideklarasikan di top-level modul, tidak memanggil `setState` sinkron di `useEffect`, tidak membaca/menulis `ref.current` saat render).
- [ ] Lulus seluruh verifikasi: `npx tsc --noEmit`, `npm test`, `npm run lint`, dan `npm run build`.

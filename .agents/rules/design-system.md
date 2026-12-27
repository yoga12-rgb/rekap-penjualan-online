# Rule: Rajaklana Ops Design System

Saat membuat, mengubah, atau mengaudit komponen UI di repository ini, ikuti aturan kanonis di [`DESIGN_SYSTEM.md`](../../DESIGN_SYSTEM.md) dan [`AGENTS.md`](../../AGENTS.md):

1. **Token & Tema:** Gunakan variabel CSS di `src/app/globals.css` (`--bg`, `--card`, `--fg`, `--muted`, `--border`, `--hover`) dan aksen `brand` (`#b91c1c`). Jangan hardcode hex netral kecuali untuk icon/chart/SVG khusus.
2. **Bug Tailwind v3.4:** Jangan gunakan `shadow-[var(--shadow-*)]` — pakai class CSS di `globals.css` atau inline `style={{ boxShadow: ... }}`.
3. **Header Halaman:** Tepat satu `<h1>` per halaman (`text-xl sm:text-2xl font-bold tracking-tight`) + subjudul maks. 1 baris di dalam header `flex flex-wrap items-start justify-between gap-3`. Jangan gunakan banner `.card` penuh hanya untuk kalimat petunjuk.
4. **Radius Konsentris:** `rounded-2xl` untuk wadah luar (`.card`, `Modal` desktop, floating header, sidebar `rounded-r-2xl`); `rounded-xl` untuk tombol, input, dropdown, filter toggle, `role="tablist"`, dan sub-blok tint; `rounded-lg` untuk tab aktif & elemen kecil dalam; `rounded-full` untuk kapsul, dot, dan badge; `rounded-3xl` untuk popup mobile menu.
5. **Minimalis & De-clutter:** Hindari border bersarang di dalam `.card` (pakai `bg-slate-50/90 dark:bg-slate-800/45` tanpa border atau divider `border-t` di modal). Gunakan dot indicator untuk status sekunder, bukan banyak pill berwarna penuh.
6. **Responsif:** Breakpoint sidebar vs bottom nav adalah `lg:` (`1024px`). Sediakan kartu mobile/tablet untuk tabel lebar dan collapsible filter (`MobileFilterToggle`). Jaga `env(safe-area-inset-bottom, 0px)` dan `isolate relative z-0` untuk peta Leaflet.
7. **Kontras WCAG AA & Bahasa:** Copy UI Bahasa Indonesia; setiap `text-red-600` wajib memiliki pasangan `dark:text-red-400`/`dark:text-red-300`; hindari `text-slate-400` polos di light mode.
8. **Komponen Standar & React Compiler:** Pakai `Modal`, `ConfirmDialog`, `EmptyState`, `ErrorState`, `Skeleton`/`MasterTableSkeleton`, `useScrollLock`, `toast()`. Deklarasikan subkomponen di top-level modul dan pastikan semua `@keyframes` baru dimatikan di `prefers-reduced-motion: reduce`.
9. **Angka:** Wajib `tabular-nums` pada nominal uang, qty, tanggal, persentase, koordinat, dan nomor rekening.
10. **Verifikasi:** Wajib jalankan `npx tsc --noEmit`, `npm test`, `npm run lint`, dan `npm run build` sebelum selesai.

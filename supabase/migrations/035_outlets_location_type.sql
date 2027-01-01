-- =====================================================================
-- 035_outlets_location_type.sql
-- Tambah kolom non-breaking pada public.outlets (code, location_type,
-- is_active) dan public.profiles (is_active) sebagai prasyarat aman
-- integrasi modul Inventori & Produksi.
-- =====================================================================

alter table public.outlets
  add column if not exists code text,
  add column if not exists location_type text not null default 'outlet',
  add column if not exists is_active boolean not null default true;

do $$
begin
  if not exists (
    select 1
      from pg_constraint
     where conrelid = 'public.outlets'::regclass
       and conname = 'outlets_location_type_check'
  ) then
    alter table public.outlets
      add constraint outlets_location_type_check
      check (location_type in ('central_kitchen', 'outlet'));
  end if;
end $$;

create unique index if not exists idx_outlets_code_unique
  on public.outlets(code)
  where code is not null;

alter table public.profiles
  add column if not exists is_active boolean not null default true;

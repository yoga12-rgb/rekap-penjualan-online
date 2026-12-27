-- =====================================================================
-- 031_outlet_administration.sql
-- Administrasi Outlet: alamat + geofence & akun merchant terenkripsi
-- =====================================================================

-- 1. OUTLET PROFILES (alamat manual & koordinat geofence) -------------

create table if not exists public.outlet_profiles (
  outlet_id uuid primary key references public.outlets(id) on delete cascade,
  address text,
  city text,
  postal_code text,
  google_maps_url text,
  latitude double precision check (latitude is null or (latitude >= -90 and latitude <= 90)),
  longitude double precision check (longitude is null or (longitude >= -180 and longitude <= 180)),
  geofence_radius_m integer not null default 100 check (geofence_radius_m between 10 and 5000),
  notes text,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint outlet_profiles_coords_pair_check check (
    (latitude is null and longitude is null)
    or (latitude is not null and longitude is not null)
  )
);

drop trigger if exists trg_outlet_profiles_updated_at on public.outlet_profiles;
create trigger trg_outlet_profiles_updated_at
  before update on public.outlet_profiles
  for each row execute function public.set_updated_at();

alter table public.outlet_profiles enable row level security;

drop policy if exists "outlet_profiles_select" on public.outlet_profiles;
create policy "outlet_profiles_select" on public.outlet_profiles for select
  using ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

drop policy if exists "outlet_profiles_insert" on public.outlet_profiles;
create policy "outlet_profiles_insert" on public.outlet_profiles for insert
  with check ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

drop policy if exists "outlet_profiles_update" on public.outlet_profiles;
create policy "outlet_profiles_update" on public.outlet_profiles for update
  using ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) )
  with check ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

drop policy if exists "outlet_profiles_delete" on public.outlet_profiles;
create policy "outlet_profiles_delete" on public.outlet_profiles for delete
  using ( (select private.is_super_admin()) );

-- 2. OUTLET MERCHANT ACCOUNTS (dinamis dari food_merchants) ------------

create table if not exists public.outlet_merchant_accounts (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id) on delete cascade,
  food_merchant_id uuid not null references public.food_merchants(id) on delete restrict,
  merchant_store_name text not null,
  merchant_store_id text,
  account_email text,
  account_password_encrypted text,
  registered_phone text,
  owner_name text,
  bank_name text,
  bank_account_number text,
  bank_account_holder text,
  store_url text,
  status text not null default 'active' check (status in ('active', 'pending', 'suspended', 'inactive')),
  notes text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_outlet_merchant_accounts_outlet
  on public.outlet_merchant_accounts(outlet_id, food_merchant_id);

create index if not exists idx_outlet_merchant_accounts_merchant
  on public.outlet_merchant_accounts(food_merchant_id);

drop trigger if exists trg_outlet_merchant_accounts_updated_at on public.outlet_merchant_accounts;
create trigger trg_outlet_merchant_accounts_updated_at
  before update on public.outlet_merchant_accounts
  for each row execute function public.set_updated_at();

alter table public.outlet_merchant_accounts enable row level security;

drop policy if exists "outlet_merchant_accounts_select" on public.outlet_merchant_accounts;
create policy "outlet_merchant_accounts_select" on public.outlet_merchant_accounts for select
  using ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

drop policy if exists "outlet_merchant_accounts_insert" on public.outlet_merchant_accounts;
create policy "outlet_merchant_accounts_insert" on public.outlet_merchant_accounts for insert
  with check (
    (select private.is_super_admin())
    or (outlet_id = (select private.my_outlet_id()) and created_by = (select auth.uid()))
  );

drop policy if exists "outlet_merchant_accounts_update" on public.outlet_merchant_accounts;
create policy "outlet_merchant_accounts_update" on public.outlet_merchant_accounts for update
  using ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) )
  with check ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

drop policy if exists "outlet_merchant_accounts_delete" on public.outlet_merchant_accounts;
create policy "outlet_merchant_accounts_delete" on public.outlet_merchant_accounts for delete
  using ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

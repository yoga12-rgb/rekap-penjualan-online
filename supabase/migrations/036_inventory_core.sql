-- =====================================================================
-- 036_inventory_core.sql
-- Fase 1 Integrasi Inventori & Produksi (Rajaklana Ops)
-- Seluruh tabel memakai prefix `inv_` dan helper RLS berada di `private`.
-- =====================================================================

-- ---------- 1. HELPER RLS (SCHEMA private) ---------------------------

create or replace function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.profiles
     where id = (select auth.uid())
       and is_active = true
  );
$$;

create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.profiles
     where id = (select auth.uid())
       and role = 'super_admin'
       and is_active = true
  );
$$;

create or replace function private.my_outlet_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select outlet_id
    from public.profiles
   where id = (select auth.uid())
     and is_active = true;
$$;

create or replace function private.is_central_kitchen_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.profiles p
      join public.outlets o on o.id = p.outlet_id
     where p.id = (select auth.uid())
       and p.is_active = true
       and o.is_active = true
       and o.location_type = 'central_kitchen'
  );
$$;

grant execute on function private.is_active_user() to authenticated;
grant execute on function private.is_central_kitchen_user() to authenticated;

-- ---------- 2. ENUMS -------------------------------------------------

do $$
begin
  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'inv_stock_movement_type'
  ) then
    create type public.inv_stock_movement_type as enum (
      'production_in',
      'entry_in',
      'sale_out',
      'sale_void',
      'expired_out',
      'compliment_out',
      'tester_out',
      'damage_out',
      'adjustment_in',
      'adjustment_out',
      'transfer_out',
      'transfer_in',
      'transfer_loss'
    );
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'inv_transfer_mode'
  ) then
    create type public.inv_transfer_mode as enum ('one_way', 'two_way');
  end if;

  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where n.nspname = 'public' and t.typname = 'inv_transfer_status'
  ) then
    create type public.inv_transfer_status as enum (
      'pending',
      'in_transit',
      'received',
      'cancelled',
      'rejected'
    );
  end if;
end $$;

-- ---------- 3. MASTER TABLES -----------------------------------------

create table if not exists public.inv_categories (
  id         uuid primary key default gen_random_uuid(),
  code       text not null unique check (char_length(trim(code)) between 1 and 40),
  name       text not null check (char_length(trim(name)) between 1 and 100),
  icon       text,
  color      text,
  sort_order integer not null default 0,
  is_active  boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_inv_categories_active_sort
  on public.inv_categories(sort_order, name)
  where is_active;

drop trigger if exists trg_inv_categories_updated_at on public.inv_categories;
create trigger trg_inv_categories_updated_at
  before update on public.inv_categories
  for each row execute function public.set_updated_at();

alter table public.inv_categories enable row level security;

drop policy if exists "inv_categories_select" on public.inv_categories;
create policy "inv_categories_select" on public.inv_categories for select
  to authenticated
  using ( (select private.is_active_user()) );

drop policy if exists "inv_categories_write_admin" on public.inv_categories;
create policy "inv_categories_write_admin" on public.inv_categories for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

create table if not exists public.inv_products (
  id                       uuid primary key default gen_random_uuid(),
  sku                      text not null unique check (char_length(trim(sku)) between 1 and 40),
  name                     text not null check (char_length(trim(name)) between 1 and 160),
  unit                     text not null default 'pcs' check (char_length(trim(unit)) between 1 and 30),
  category_id              uuid references public.inv_categories(id) on delete set null,
  variant_id               uuid references public.product_variants(id) on delete set null,
  is_perishable            boolean not null default true,
  default_shelf_life_hours integer,
  expiry_warning_hours     integer not null default 24 check (expiry_warning_hours >= 0),
  expiry_discount_percent  numeric(5,2) not null default 0 check (expiry_discount_percent between 0 and 100),
  min_stock                integer not null default 0 check (min_stock >= 0),
  sort_order               integer not null default 0,
  is_active                boolean not null default true,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  constraint inv_products_perishable_needs_shelf_life
    check (is_perishable = false or default_shelf_life_hours is not null),
  constraint inv_products_shelf_life_positive
    check (default_shelf_life_hours is null or default_shelf_life_hours > 0)
);

create index if not exists idx_inv_products_category on public.inv_products(category_id);
create index if not exists idx_inv_products_variant on public.inv_products(variant_id);
create index if not exists idx_inv_products_sort on public.inv_products(sort_order, name);

drop trigger if exists trg_inv_products_updated_at on public.inv_products;
create trigger trg_inv_products_updated_at
  before update on public.inv_products
  for each row execute function public.set_updated_at();

alter table public.inv_products enable row level security;

drop policy if exists "inv_products_select" on public.inv_products;
create policy "inv_products_select" on public.inv_products for select
  to authenticated
  using ( (select private.is_active_user()) );

drop policy if exists "inv_products_write_admin" on public.inv_products;
create policy "inv_products_write_admin" on public.inv_products for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

-- ---------- 4. BATCH & MOVEMENTS -------------------------------------

create table if not exists public.inv_stock_batches (
  id              uuid primary key default gen_random_uuid(),
  product_id      uuid not null references public.inv_products(id) on delete restrict,
  location_id     uuid not null references public.outlets(id) on delete restrict,
  produced_at     timestamptz not null default now(),
  expires_at      timestamptz,
  initial_qty     integer not null check (initial_qty >= 0),
  remaining_qty   integer not null check (remaining_qty >= 0),
  source_batch_id uuid references public.inv_stock_batches(id) on delete set null,
  notes           text,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint inv_batches_remaining_lte_initial check (remaining_qty <= initial_qty)
);

create index if not exists idx_inv_batches_fifo
  on public.inv_stock_batches(product_id, location_id, produced_at, created_at)
  where remaining_qty > 0;

create index if not exists idx_inv_batches_loc_active
  on public.inv_stock_batches(location_id, produced_at)
  where remaining_qty > 0;

create index if not exists idx_inv_batches_active_expires
  on public.inv_stock_batches(expires_at)
  where remaining_qty > 0 and expires_at is not null;

drop trigger if exists trg_inv_batches_updated_at on public.inv_stock_batches;
create trigger trg_inv_batches_updated_at
  before update on public.inv_stock_batches
  for each row execute function public.set_updated_at();

create or replace function public.tg_inv_batch_set_expiry()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_is_perishable boolean;
  v_shelf_hours   integer;
begin
  select is_perishable, default_shelf_life_hours
    into v_is_perishable, v_shelf_hours
    from public.inv_products
   where id = new.product_id;

  if v_is_perishable and new.expires_at is null and v_shelf_hours is not null then
    new.expires_at := new.produced_at + make_interval(hours => v_shelf_hours);
  elsif not coalesce(v_is_perishable, false) then
    new.expires_at := null;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_inv_batches_set_expiry on public.inv_stock_batches;
create trigger trg_inv_batches_set_expiry
  before insert on public.inv_stock_batches
  for each row execute function public.tg_inv_batch_set_expiry();

alter table public.inv_stock_batches enable row level security;

drop policy if exists "inv_stock_batches_select" on public.inv_stock_batches;
create policy "inv_stock_batches_select" on public.inv_stock_batches for select
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or location_id = (select private.my_outlet_id())
    )
  );

drop policy if exists "inv_stock_batches_write_admin" on public.inv_stock_batches;
create policy "inv_stock_batches_write_admin" on public.inv_stock_batches for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

create table if not exists public.inv_stock_movements (
  id             uuid primary key default gen_random_uuid(),
  batch_id       uuid not null references public.inv_stock_batches(id) on delete restrict,
  product_id     uuid not null references public.inv_products(id) on delete restrict,
  location_id    uuid not null references public.outlets(id) on delete restrict,
  movement_type  public.inv_stock_movement_type not null,
  quantity       integer not null check (quantity > 0),
  occurred_at    timestamptz not null default now(),
  reference_type text,
  reference_id   uuid,
  notes          text,
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now()
);

create index if not exists idx_inv_movements_loc_date
  on public.inv_stock_movements(location_id, occurred_at desc);

create index if not exists idx_inv_movements_eod_lookup
  on public.inv_stock_movements(location_id, movement_type, occurred_at desc);

create index if not exists idx_inv_movements_ref_type_id
  on public.inv_stock_movements(reference_type, reference_id)
  where reference_id is not null;

create index if not exists idx_inv_movements_batch on public.inv_stock_movements(batch_id);
create index if not exists idx_inv_movements_product on public.inv_stock_movements(product_id);

alter table public.inv_stock_movements enable row level security;

drop policy if exists "inv_stock_movements_select" on public.inv_stock_movements;
create policy "inv_stock_movements_select" on public.inv_stock_movements for select
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or location_id = (select private.my_outlet_id())
    )
  );

drop policy if exists "inv_stock_movements_write_admin" on public.inv_stock_movements;
create policy "inv_stock_movements_write_admin" on public.inv_stock_movements for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

-- ---------- 5. SALES, TRANSFERS & OPNAME TABLES ----------------------

create table if not exists public.inv_sales (
  id          uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.outlets(id) on delete restrict,
  occurred_at timestamptz not null default now(),
  notes       text,
  created_by  uuid references public.profiles(id) on delete set null,
  voided_at   timestamptz,
  voided_by   uuid references public.profiles(id) on delete set null,
  void_reason text,
  created_at  timestamptz not null default now()
);

create index if not exists idx_inv_sales_loc_date
  on public.inv_sales(location_id, occurred_at desc);

alter table public.inv_sales enable row level security;

drop policy if exists "inv_sales_select" on public.inv_sales;
create policy "inv_sales_select" on public.inv_sales for select
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or location_id = (select private.my_outlet_id())
    )
  );

drop policy if exists "inv_sales_write_admin" on public.inv_sales;
create policy "inv_sales_write_admin" on public.inv_sales for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

create table if not exists public.inv_sale_items (
  id                uuid primary key default gen_random_uuid(),
  sale_id           uuid not null references public.inv_sales(id) on delete cascade,
  product_id        uuid not null references public.inv_products(id) on delete restrict,
  quantity          integer not null check (quantity > 0),
  override_batch_id uuid references public.inv_stock_batches(id) on delete set null,
  created_at        timestamptz not null default now()
);

create index if not exists idx_inv_sale_items_sale on public.inv_sale_items(sale_id);

alter table public.inv_sale_items enable row level security;

drop policy if exists "inv_sale_items_select" on public.inv_sale_items;
create policy "inv_sale_items_select" on public.inv_sale_items for select
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or exists (
        select 1 from public.inv_sales s
         where s.id = sale_id
           and s.location_id = (select private.my_outlet_id())
      )
    )
  );

drop policy if exists "inv_sale_items_write_admin" on public.inv_sale_items;
create policy "inv_sale_items_write_admin" on public.inv_sale_items for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

create table if not exists public.inv_transfers (
  id               uuid primary key default gen_random_uuid(),
  code             text not null unique,
  from_location_id uuid not null references public.outlets(id) on delete restrict,
  to_location_id   uuid not null references public.outlets(id) on delete restrict,
  mode             public.inv_transfer_mode not null default 'two_way',
  status           public.inv_transfer_status not null default 'pending',
  notes            text,
  created_by       uuid references public.profiles(id) on delete set null,
  confirmed_by     uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  shipped_at       timestamptz,
  received_at      timestamptz,
  constraint inv_transfer_locations_differ check (from_location_id <> to_location_id)
);

create index if not exists idx_inv_transfers_status on public.inv_transfers(status);
create index if not exists idx_inv_transfers_to_active
  on public.inv_transfers(to_location_id, created_at desc)
  where status in ('pending', 'in_transit');

alter table public.inv_transfers enable row level security;

drop policy if exists "inv_transfers_select" on public.inv_transfers;
create policy "inv_transfers_select" on public.inv_transfers for select
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or from_location_id = (select private.my_outlet_id())
      or to_location_id = (select private.my_outlet_id())
    )
  );

drop policy if exists "inv_transfers_write_admin" on public.inv_transfers;
create policy "inv_transfers_write_admin" on public.inv_transfers for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

create table if not exists public.inv_transfer_items (
  id                   uuid primary key default gen_random_uuid(),
  transfer_id          uuid not null references public.inv_transfers(id) on delete cascade,
  source_batch_id      uuid not null references public.inv_stock_batches(id) on delete restrict,
  product_id           uuid not null references public.inv_products(id) on delete restrict,
  quantity             integer not null check (quantity > 0),
  received_qty         integer check (received_qty is null or (received_qty >= 0 and received_qty <= quantity)),
  loss_reason          text,
  destination_batch_id uuid references public.inv_stock_batches(id) on delete set null,
  created_at           timestamptz not null default now()
);

create index if not exists idx_inv_transfer_items_transfer on public.inv_transfer_items(transfer_id);

alter table public.inv_transfer_items enable row level security;

drop policy if exists "inv_transfer_items_select" on public.inv_transfer_items;
create policy "inv_transfer_items_select" on public.inv_transfer_items for select
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or exists (
        select 1 from public.inv_transfers t
         where t.id = transfer_id
           and (
             t.from_location_id = (select private.my_outlet_id())
             or t.to_location_id = (select private.my_outlet_id())
           )
      )
    )
  );

drop policy if exists "inv_transfer_items_write_admin" on public.inv_transfer_items;
create policy "inv_transfer_items_write_admin" on public.inv_transfer_items for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

create table if not exists public.inv_stock_opnames (
  id          uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.outlets(id) on delete restrict,
  occurred_at timestamptz not null default now(),
  notes       text,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);

create index if not exists idx_inv_opnames_loc_date
  on public.inv_stock_opnames(location_id, occurred_at desc);

alter table public.inv_stock_opnames enable row level security;

drop policy if exists "inv_stock_opnames_select" on public.inv_stock_opnames;
create policy "inv_stock_opnames_select" on public.inv_stock_opnames for select
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or location_id = (select private.my_outlet_id())
    )
  );

drop policy if exists "inv_stock_opnames_write_admin" on public.inv_stock_opnames;
create policy "inv_stock_opnames_write_admin" on public.inv_stock_opnames for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

create table if not exists public.inv_stock_opname_items (
  id           uuid primary key default gen_random_uuid(),
  opname_id    uuid not null references public.inv_stock_opnames(id) on delete cascade,
  product_id   uuid not null references public.inv_products(id) on delete restrict,
  system_qty   integer not null check (system_qty >= 0),
  physical_qty integer not null check (physical_qty >= 0),
  variance     integer not null check (variance = physical_qty - system_qty),
  notes        text,
  created_at   timestamptz not null default now(),
  constraint inv_opname_items_unique_product unique (opname_id, product_id)
);

create index if not exists idx_inv_opname_items_opname on public.inv_stock_opname_items(opname_id);

alter table public.inv_stock_opname_items enable row level security;

drop policy if exists "inv_stock_opname_items_select" on public.inv_stock_opname_items;
create policy "inv_stock_opname_items_select" on public.inv_stock_opname_items for select
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or exists (
        select 1 from public.inv_stock_opnames o
         where o.id = opname_id
           and o.location_id = (select private.my_outlet_id())
      )
    )
  );

drop policy if exists "inv_stock_opname_items_write_admin" on public.inv_stock_opname_items;
create policy "inv_stock_opname_items_write_admin" on public.inv_stock_opname_items for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

-- ---------- 6. FORECAST, HOLIDAYS & SETTINGS -------------------------

create table if not exists public.inv_national_holidays (
  holiday_date date primary key,
  name         text not null check (char_length(trim(name)) >= 2),
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);

alter table public.inv_national_holidays enable row level security;

drop policy if exists "inv_national_holidays_select" on public.inv_national_holidays;
create policy "inv_national_holidays_select" on public.inv_national_holidays for select
  to authenticated
  using ( (select private.is_active_user()) );

drop policy if exists "inv_national_holidays_write_admin" on public.inv_national_holidays;
create policy "inv_national_holidays_write_admin" on public.inv_national_holidays for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

create table if not exists public.inv_forecast_baselines (
  location_id   uuid not null references public.outlets(id) on delete cascade,
  product_id    uuid not null references public.inv_products(id) on delete cascade,
  history_group text not null check (history_group in ('weekday', 'weekend_or_holiday')),
  daily_avg     numeric(10,3) not null check (daily_avg >= 0),
  sample_days   integer not null default 0 check (sample_days >= 0),
  source_label  text not null default 'Sep-Des 2026',
  updated_at    timestamptz not null default now(),
  primary key (location_id, product_id, history_group)
);

drop trigger if exists trg_inv_forecast_baselines_updated_at on public.inv_forecast_baselines;
create trigger trg_inv_forecast_baselines_updated_at
  before update on public.inv_forecast_baselines
  for each row execute function public.set_updated_at();

alter table public.inv_forecast_baselines enable row level security;

drop policy if exists "inv_forecast_baselines_select" on public.inv_forecast_baselines;
create policy "inv_forecast_baselines_select" on public.inv_forecast_baselines for select
  to authenticated
  using ( (select private.is_active_user()) );

drop policy if exists "inv_forecast_baselines_write_admin" on public.inv_forecast_baselines;
create policy "inv_forecast_baselines_write_admin" on public.inv_forecast_baselines for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

create table if not exists public.inv_settings (
  key        text primary key,
  value      jsonb not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_inv_settings_updated_at on public.inv_settings;
create trigger trg_inv_settings_updated_at
  before update on public.inv_settings
  for each row execute function public.set_updated_at();

alter table public.inv_settings enable row level security;

drop policy if exists "inv_settings_select" on public.inv_settings;
create policy "inv_settings_select" on public.inv_settings for select
  to authenticated
  using ( (select private.is_active_user()) );

drop policy if exists "inv_settings_write_admin" on public.inv_settings;
create policy "inv_settings_write_admin" on public.inv_settings for all
  to authenticated
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

-- ---------- 7. VIEW RINGKASAN STOK (SECURITY INVOKER) ----------------

create or replace view public.v_inv_stock_per_location
  with (security_invoker = true)
as
  select
    b.product_id,
    p.sku,
    p.name                          as product_name,
    p.unit,
    p.is_perishable,
    b.location_id,
    o.code                          as location_code,
    o.name                          as location_name,
    o.location_type,
    sum(b.remaining_qty)::integer   as total_qty,
    count(*)::integer               as active_batches,
    min(b.expires_at) filter (where b.expires_at is not null) as nearest_expiry,
    min(b.produced_at)              as oldest_produced_at,
    p.category_id,
    c.name                          as category_name,
    c.color                         as category_color,
    p.min_stock,
    p.expiry_warning_hours,
    p.expiry_discount_percent,
    p.sort_order
  from public.inv_stock_batches b
  join public.inv_products p on p.id = b.product_id
  join public.outlets o on o.id = b.location_id
  left join public.inv_categories c on c.id = p.category_id
  where b.remaining_qty > 0
  group by
    b.product_id, p.sku, p.name, p.unit, p.is_perishable,
    b.location_id, o.code, o.name, o.location_type,
    p.category_id, c.name, c.color,
    p.min_stock, p.expiry_warning_hours, p.expiry_discount_percent, p.sort_order;

grant select on public.v_inv_stock_per_location to authenticated;

-- ---------- 8. RPC FASE 1: STOK AWAL MULTI-ITEM (ATOMIC) -------------

create or replace function public.fn_inv_initial_stock_entry_batch(
  p_items jsonb
) returns integer
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_item        jsonb;
  v_index       integer := 0;
  v_count       integer := 0;
  v_location_id uuid;
  v_product_id  uuid;
  v_qty_num     numeric;
  v_quantity    integer;
  v_produced_at timestamptz;
  v_expires_at  timestamptz;
  v_notes       text;
  v_perishable  boolean;
  v_batch_id    uuid;
  v_user        uuid := auth.uid();
begin
  if not private.is_super_admin() then
    raise exception 'Hanya Super Admin yang dapat mencatat stok awal';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Minimal satu item stok awal wajib diisi';
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_index := v_index + 1;

    v_location_id := (v_item->>'location_id')::uuid;
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty_num := nullif(trim(coalesce(v_item->>'quantity', '')), '')::numeric;
    v_produced_at := nullif(trim(coalesce(v_item->>'produced_at', '')), '')::timestamptz;
    v_expires_at := nullif(trim(coalesce(v_item->>'expires_at', '')), '')::timestamptz;
    v_notes := nullif(trim(coalesce(v_item->>'notes', '')), '');

    if v_qty_num is null or v_qty_num <= 0 or v_qty_num <> trunc(v_qty_num) then
      raise exception 'Item #%: kuantitas harus bilangan bulat > 0', v_index;
    end if;
    v_quantity := v_qty_num::integer;

    if not exists (
      select 1
        from public.outlets
       where id = v_location_id
         and is_active = true
    ) then
      raise exception 'Item #%: lokasi tidak ditemukan atau tidak aktif', v_index;
    end if;

    select is_perishable
      into v_perishable
      from public.inv_products
     where id = v_product_id
       and is_active = true;

    if v_perishable is null then
      raise exception 'Item #%: produk stok tidak ditemukan atau tidak aktif', v_index;
    end if;

    if v_perishable and v_produced_at is null then
      raise exception 'Item #%: tanggal produksi wajib untuk produk perishable', v_index;
    end if;

    if v_perishable and v_expires_at is not null and v_expires_at <= coalesce(v_produced_at, now()) then
      raise exception 'Item #%: tanggal kedaluwarsa harus setelah tanggal produksi', v_index;
    end if;

    insert into public.inv_stock_batches (
      product_id, location_id, produced_at, expires_at,
      initial_qty, remaining_qty, notes, created_by
    ) values (
      v_product_id,
      v_location_id,
      coalesce(v_produced_at, now()),
      case when v_perishable then v_expires_at else null end,
      v_quantity,
      v_quantity,
      v_notes,
      v_user
    )
    returning id into v_batch_id;

    insert into public.inv_stock_movements (
      batch_id, product_id, location_id, movement_type, quantity,
      occurred_at, reference_type, reference_id, notes, created_by
    ) values (
      v_batch_id,
      v_product_id,
      v_location_id,
      'adjustment_in',
      v_quantity,
      coalesce(v_produced_at, now()),
      'initial_stock',
      v_batch_id,
      v_notes,
      v_user
    );

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.fn_inv_initial_stock_entry_batch(jsonb) from public, anon;
grant execute on function public.fn_inv_initial_stock_entry_batch(jsonb) to authenticated;

-- ---------- 9. PUBLIKASI SUPABASE REALTIME ---------------------------

do $$
declare
  v_table text;
  v_tables text[] := array[
    'inv_stock_batches',
    'inv_stock_movements',
    'inv_sales',
    'inv_sale_items',
    'inv_transfers',
    'inv_transfer_items'
  ];
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach v_table in array v_tables
    loop
      if not exists (
        select 1 from pg_publication_tables
         where pubname = 'supabase_realtime'
           and schemaname = 'public'
           and tablename = v_table
      ) then
        execute format('alter publication supabase_realtime add table public.%I', v_table);
      end if;
    end loop;
  end if;
end $$;

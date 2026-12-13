-- =====================================================================
-- 025_promo_bundling.sql
-- Fitur Pencatatan & Laporan Penjualan Promo Bundling per Kasir & Outlet
-- =====================================================================

-- 1. TABLES ------------------------------------------------------------

create table if not exists public.bundling_packages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  discount_amount numeric(12,2) not null check (discount_amount >= 0),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_bundling_packages_name_unique
  on public.bundling_packages(lower(btrim(name)));
create index if not exists idx_bundling_packages_active_order
  on public.bundling_packages(is_active, sort_order, name);

create table if not exists public.bundling_cashiers (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id) on delete restrict,
  name text not null,
  profile_id uuid references public.profiles(id) on delete set null,
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_bundling_cashiers_outlet_name_unique
  on public.bundling_cashiers(outlet_id, lower(btrim(name)));
create index if not exists idx_bundling_cashiers_outlet
  on public.bundling_cashiers(outlet_id, is_active);
create index if not exists idx_bundling_cashiers_profile
  on public.bundling_cashiers(profile_id);

create table if not exists public.bundling_sales (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id) on delete restrict,
  cashier_id uuid not null references public.bundling_cashiers(id) on delete restrict,
  package_id uuid not null references public.bundling_packages(id) on delete restrict,
  qty integer not null check (qty > 0),
  discount_per_package numeric(12,2) not null check (discount_per_package >= 0),
  total_discount numeric(14,2) generated always as (qty * discount_per_package) stored,
  note text,
  sold_at timestamptz not null default now(),
  sale_date date not null default ((timezone('Asia/Jakarta', now()))::date),
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_bundling_sales_sold_at
  on public.bundling_sales(sold_at desc);
create index if not exists idx_bundling_sales_sale_date
  on public.bundling_sales(sale_date desc);
create index if not exists idx_bundling_sales_outlet_date
  on public.bundling_sales(outlet_id, sale_date desc);
create index if not exists idx_bundling_sales_cashier_date
  on public.bundling_sales(cashier_id, sale_date desc);
create index if not exists idx_bundling_sales_package_date
  on public.bundling_sales(package_id, sale_date desc);

-- 2. UPDATED_AT TRIGGERS -----------------------------------------------

drop trigger if exists trg_bundling_packages_updated_at on public.bundling_packages;
create trigger trg_bundling_packages_updated_at before update on public.bundling_packages
  for each row execute function public.set_updated_at();

drop trigger if exists trg_bundling_cashiers_updated_at on public.bundling_cashiers;
create trigger trg_bundling_cashiers_updated_at before update on public.bundling_cashiers
  for each row execute function public.set_updated_at();

drop trigger if exists trg_bundling_sales_updated_at on public.bundling_sales;
create trigger trg_bundling_sales_updated_at before update on public.bundling_sales
  for each row execute function public.set_updated_at();

-- 3. RLS & POLICIES (InitPlan-optimized + split) -----------------------

alter table public.bundling_packages enable row level security;
alter table public.bundling_cashiers enable row level security;
alter table public.bundling_sales    enable row level security;

-- bundling_packages: semua login bisa baca; hanya super_admin menulis
drop policy if exists "bundling_packages_read" on public.bundling_packages;
create policy "bundling_packages_read" on public.bundling_packages for select
  using ( (select auth.uid()) is not null );

drop policy if exists "bundling_packages_admin_insert" on public.bundling_packages;
create policy "bundling_packages_admin_insert" on public.bundling_packages for insert
  with check ( (select public.is_super_admin()) );

drop policy if exists "bundling_packages_admin_update" on public.bundling_packages;
create policy "bundling_packages_admin_update" on public.bundling_packages for update
  using ( (select public.is_super_admin()) )
  with check ( (select public.is_super_admin()) );

drop policy if exists "bundling_packages_admin_delete" on public.bundling_packages;
create policy "bundling_packages_admin_delete" on public.bundling_packages for delete
  using ( (select public.is_super_admin()) );

-- bundling_cashiers: super_admin semua outlet, kasir hanya outlet miliknya
drop policy if exists "bundling_cashiers_select" on public.bundling_cashiers;
create policy "bundling_cashiers_select" on public.bundling_cashiers for select
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

drop policy if exists "bundling_cashiers_insert" on public.bundling_cashiers;
create policy "bundling_cashiers_insert" on public.bundling_cashiers for insert
  with check (
    (select public.is_super_admin())
    or (outlet_id = (select public.my_outlet_id()) and created_by = (select auth.uid()))
  );

drop policy if exists "bundling_cashiers_update" on public.bundling_cashiers;
create policy "bundling_cashiers_update" on public.bundling_cashiers for update
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) )
  with check ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

drop policy if exists "bundling_cashiers_delete" on public.bundling_cashiers;
create policy "bundling_cashiers_delete" on public.bundling_cashiers for delete
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

-- bundling_sales: super_admin semua outlet, kasir hanya outlet miliknya
drop policy if exists "bundling_sales_select" on public.bundling_sales;
create policy "bundling_sales_select" on public.bundling_sales for select
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

drop policy if exists "bundling_sales_insert" on public.bundling_sales;
create policy "bundling_sales_insert" on public.bundling_sales for insert
  with check (
    (select public.is_super_admin())
    or (outlet_id = (select public.my_outlet_id()) and created_by = (select auth.uid()))
  );

drop policy if exists "bundling_sales_update" on public.bundling_sales;
create policy "bundling_sales_update" on public.bundling_sales for update
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) )
  with check ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

drop policy if exists "bundling_sales_delete" on public.bundling_sales;
create policy "bundling_sales_delete" on public.bundling_sales for delete
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

-- 4. INITIAL DYNAMIC SEED DATA (editable & deletable from UI) ----------

insert into public.bundling_packages (name, description, discount_amount, sort_order)
values
  ('Abon Gulung Isi 8 / Roti Durian Sobek + Bolu Susu', 'Paket bundling isi 8 atau Roti Durian Sobek dengan Bolu Susu', 10000, 1),
  ('Abon Gulung Isi 4 / Roti Durian Sobek Mini + Bolu Susu', 'Paket bundling isi 4 atau Roti Durian Sobek Mini dengan Bolu Susu', 5000, 2),
  ('Abon Gulung Isi 8 + Abon Kemasan', 'Paket bundling Abon Gulung Isi 8 dengan Abon Kemasan', 15000, 3),
  ('Abon Gulung Isi 4 + Abon Kemasan', 'Paket bundling Abon Gulung Isi 4 dengan Abon Kemasan', 10000, 4)
on conflict do nothing;

insert into public.bundling_cashiers (outlet_id, name, profile_id, is_active, created_by)
select
  e.outlet_id,
  e.name,
  e.profile_id,
  e.is_active,
  e.created_by
from public.tiktok_editors e
on conflict do nothing;

-- 5. RPC: get_bundling_report ------------------------------------------

create or replace function public.get_bundling_report(
  p_from date,
  p_to date,
  p_outlet uuid default null,
  p_package uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_is_admin boolean := public.is_super_admin();
  v_outlet uuid := case when v_is_admin then p_outlet else public.my_outlet_id() end;
  v_from date := least(p_from, p_to);
  v_to date := greatest(p_from, p_to);
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized';
  end if;

  if not v_is_admin and v_outlet is null then
    return jsonb_build_object(
      'summary', jsonb_build_object(
        'totalEntries', 0,
        'totalQty', 0,
        'totalDiscount', 0,
        'activeOutletsCount', 0,
        'activeCashiersCount', 0
      ),
      'byCashier', '[]'::jsonb,
      'byOutlet', '[]'::jsonb,
      'byPackage', '[]'::jsonb
    );
  end if;

  with
  scoped_outlets as (
    select o.id, o.name
    from public.outlets o
    where v_outlet is null or o.id = v_outlet
  ),
  scoped_cashiers as (
    select
      c.id,
      c.outlet_id,
      c.name,
      c.is_active
    from public.bundling_cashiers c
    join scoped_outlets o on o.id = c.outlet_id
  ),
  filtered_sales as (
    select
      s.id,
      s.outlet_id,
      s.cashier_id,
      s.package_id,
      s.qty,
      s.total_discount,
      s.sold_at
    from public.bundling_sales s
    join scoped_outlets o on o.id = s.outlet_id
    where s.sale_date >= v_from
      and s.sale_date <= v_to
      and (p_package is null or s.package_id = p_package)
  ),
  cashier_pkg as (
    select
      fs.cashier_id,
      fs.package_id,
      coalesce(p.name, 'Paket dihapus') as package_name,
      sum(fs.qty)::integer as qty,
      sum(fs.total_discount)::numeric as total_discount
    from filtered_sales fs
    left join public.bundling_packages p on p.id = fs.package_id
    group by fs.cashier_id, fs.package_id, p.name
  ),
  cashier_pkg_agg as (
    select
      cp.cashier_id,
      jsonb_agg(
        jsonb_build_object(
          'packageId', cp.package_id,
          'packageName', cp.package_name,
          'qty', cp.qty,
          'totalDiscount', cp.total_discount
        )
        order by cp.qty desc, cp.package_name asc
      ) as package_breakdown
    from cashier_pkg cp
    group by cp.cashier_id
  ),
  cashier_agg as (
    select
      fs.cashier_id,
      count(*)::integer as entries_count,
      sum(fs.qty)::integer as total_qty,
      sum(fs.total_discount)::numeric as total_discount,
      max(fs.sold_at) as last_sold_at
    from filtered_sales fs
    group by fs.cashier_id
  ),
  cashier_rows as (
    select
      sc.id as cashier_id,
      sc.name as cashier_name,
      sc.outlet_id,
      so.name as outlet_name,
      sc.is_active,
      ca.entries_count,
      ca.total_qty,
      ca.total_discount,
      ca.last_sold_at,
      coalesce(cpa.package_breakdown, '[]'::jsonb) as package_breakdown
    from cashier_agg ca
    join scoped_cashiers sc on sc.id = ca.cashier_id
    join scoped_outlets so on so.id = sc.outlet_id
    left join cashier_pkg_agg cpa on cpa.cashier_id = ca.cashier_id
  ),
  outlet_pkg as (
    select
      fs.outlet_id,
      fs.package_id,
      coalesce(p.name, 'Paket dihapus') as package_name,
      sum(fs.qty)::integer as qty,
      sum(fs.total_discount)::numeric as total_discount
    from filtered_sales fs
    left join public.bundling_packages p on p.id = fs.package_id
    group by fs.outlet_id, fs.package_id, p.name
  ),
  outlet_pkg_agg as (
    select
      op.outlet_id,
      jsonb_agg(
        jsonb_build_object(
          'packageId', op.package_id,
          'packageName', op.package_name,
          'qty', op.qty,
          'totalDiscount', op.total_discount
        )
        order by op.qty desc, op.package_name asc
      ) as package_breakdown
    from outlet_pkg op
    group by op.outlet_id
  ),
  outlet_cashier_counts as (
    select
      outlet_id,
      count(*)::integer as total_active_cashiers
    from scoped_cashiers
    where is_active = true
    group by outlet_id
  ),
  outlet_agg as (
    select
      fs.outlet_id,
      count(*)::integer as entries_count,
      sum(fs.qty)::integer as total_qty,
      sum(fs.total_discount)::numeric as total_discount,
      count(distinct fs.cashier_id)::integer as active_cashiers_in_period,
      max(fs.sold_at) as last_sold_at
    from filtered_sales fs
    group by fs.outlet_id
  ),
  outlet_rows as (
    select
      so.id as outlet_id,
      so.name as outlet_name,
      coalesce(oa.entries_count, 0) as entries_count,
      coalesce(oa.total_qty, 0) as total_qty,
      coalesce(oa.total_discount, 0)::numeric as total_discount,
      coalesce(oa.active_cashiers_in_period, 0) as active_cashiers_in_period,
      coalesce(occ.total_active_cashiers, 0) as total_active_cashiers,
      oa.last_sold_at,
      coalesce(opa.package_breakdown, '[]'::jsonb) as package_breakdown
    from scoped_outlets so
    left join outlet_agg oa on oa.outlet_id = so.id
    left join outlet_cashier_counts occ on occ.outlet_id = so.id
    left join outlet_pkg_agg opa on opa.outlet_id = so.id
  ),
  package_agg as (
    select
      fs.package_id,
      count(*)::integer as entries_count,
      sum(fs.qty)::integer as total_qty,
      sum(fs.total_discount)::numeric as total_discount
    from filtered_sales fs
    group by fs.package_id
  ),
  package_rows as (
    select
      bp.id as package_id,
      bp.name as package_name,
      bp.discount_amount,
      bp.is_active,
      bp.sort_order,
      coalesce(pa.entries_count, 0) as entries_count,
      coalesce(pa.total_qty, 0) as total_qty,
      coalesce(pa.total_discount, 0)::numeric as total_discount
    from public.bundling_packages bp
    left join package_agg pa on pa.package_id = bp.id
    where (bp.is_active = true or pa.package_id is not null)
      and (p_package is null or bp.id = p_package)
  )
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'totalEntries', coalesce((select count(*)::integer from filtered_sales), 0),
      'totalQty', coalesce((select sum(qty)::integer from filtered_sales), 0),
      'totalDiscount', coalesce((select sum(total_discount)::numeric from filtered_sales), 0),
      'activeOutletsCount', coalesce((select count(distinct outlet_id)::integer from filtered_sales), 0),
      'activeCashiersCount', coalesce((select count(distinct cashier_id)::integer from filtered_sales), 0)
    ),
    'byCashier', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'cashierId', cr.cashier_id,
          'cashierName', cr.cashier_name,
          'outletId', cr.outlet_id,
          'outletName', cr.outlet_name,
          'isActive', cr.is_active,
          'entriesCount', cr.entries_count,
          'totalQty', cr.total_qty,
          'totalDiscount', cr.total_discount,
          'lastSoldAt', cr.last_sold_at,
          'packageBreakdown', cr.package_breakdown
        )
        order by
          cr.total_qty desc,
          cr.total_discount desc,
          cr.cashier_name asc
      )
      from cashier_rows cr
    ), '[]'::jsonb),
    'byOutlet', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'outletId', ot.outlet_id,
          'outletName', ot.outlet_name,
          'entriesCount', ot.entries_count,
          'totalQty', ot.total_qty,
          'totalDiscount', ot.total_discount,
          'activeCashiersInPeriod', ot.active_cashiers_in_period,
          'totalActiveCashiers', ot.total_active_cashiers,
          'lastSoldAt', ot.last_sold_at,
          'packageBreakdown', ot.package_breakdown
        )
        order by
          ot.total_qty desc,
          ot.total_discount desc,
          ot.outlet_name asc
      )
      from outlet_rows ot
    ), '[]'::jsonb),
    'byPackage', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'packageId', pr.package_id,
          'packageName', pr.package_name,
          'discountAmount', pr.discount_amount,
          'isActive', pr.is_active,
          'entriesCount', pr.entries_count,
          'totalQty', pr.total_qty,
          'totalDiscount', pr.total_discount
        )
        order by
          pr.total_qty desc,
          pr.total_discount desc,
          pr.sort_order asc,
          pr.package_name asc
      )
      from package_rows pr
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

grant execute on function public.get_bundling_report(date, date, uuid, uuid) to authenticated;

-- =====================================================================
-- 043_inventory_phase6_distribution_analytics.sql
-- Fase 6: Kirim Massal + Kurir/Sesi, Foto Bukti transfer_loss,
-- Request Restock Outlet -> PRO, Auto-Sinkron Order Online saat Terima
-- Transfer, dan Valuasi Kerugian Waste & Loss (Rp).
-- =====================================================================

-- ---------- 1. KOLOM KURIR & SESI PADA inv_transfers -----------------

alter table public.inv_transfers
  add column if not exists courier_name text,
  add column if not exists delivery_session text
    check (delivery_session is null or delivery_session in ('morning', 'afternoon'));

-- ---------- 2. TABEL FOTO BUKTI transfer_loss ------------------------

create table if not exists public.inv_transfer_loss_photos (
  id           uuid primary key default gen_random_uuid(),
  transfer_id  uuid not null references public.inv_transfers(id) on delete cascade,
  storage_path text not null,
  file_name    text not null,
  mime_type    text not null,
  file_size    integer not null check (file_size > 0),
  caption      text,
  uploaded_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);

create index if not exists idx_inv_transfer_loss_photos_transfer
  on public.inv_transfer_loss_photos(transfer_id);

alter table public.inv_transfer_loss_photos enable row level security;

drop policy if exists "inv_transfer_loss_photos_select" on public.inv_transfer_loss_photos;
create policy "inv_transfer_loss_photos_select" on public.inv_transfer_loss_photos for select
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

drop policy if exists "inv_transfer_loss_photos_insert" on public.inv_transfer_loss_photos;
create policy "inv_transfer_loss_photos_insert" on public.inv_transfer_loss_photos for insert
  to authenticated
  with check (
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

-- ---------- 3. TABEL REQUEST RESTOCK MENDESAK ------------------------

create table if not exists public.inv_restock_requests (
  id             uuid primary key default gen_random_uuid(),
  outlet_id      uuid not null references public.outlets(id) on delete cascade,
  product_id     uuid not null references public.inv_products(id) on delete cascade,
  requested_qty  integer not null check (requested_qty >= 1),
  needed_date    date not null,
  needed_session text not null default 'morning' check (needed_session in ('morning', 'afternoon')),
  notes          text,
  status         text not null default 'open' check (status in ('open', 'fulfilled', 'cancelled')),
  requested_by   uuid references public.profiles(id) on delete set null,
  fulfilled_by   uuid references public.profiles(id) on delete set null,
  fulfilled_at   timestamptz,
  created_at     timestamptz not null default now()
);

create index if not exists idx_inv_restock_req_status_date
  on public.inv_restock_requests(status, needed_date, needed_session);

create index if not exists idx_inv_restock_req_outlet_status
  on public.inv_restock_requests(outlet_id, status);

alter table public.inv_restock_requests enable row level security;

drop policy if exists "inv_restock_requests_select" on public.inv_restock_requests;
create policy "inv_restock_requests_select" on public.inv_restock_requests for select
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or (select private.is_central_kitchen_user())
      or outlet_id = (select private.my_outlet_id())
    )
  );

drop policy if exists "inv_restock_requests_insert" on public.inv_restock_requests;
create policy "inv_restock_requests_insert" on public.inv_restock_requests for insert
  to authenticated
  with check (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or outlet_id = (select private.my_outlet_id())
    )
  );

drop policy if exists "inv_restock_requests_update" on public.inv_restock_requests;
create policy "inv_restock_requests_update" on public.inv_restock_requests for update
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or (select private.is_central_kitchen_user())
      or outlet_id = (select private.my_outlet_id())
    )
  )
  with check (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or (select private.is_central_kitchen_user())
      or outlet_id = (select private.my_outlet_id())
    )
  );

-- ---------- 4. PERBARUI RPC fn_inv_ship_transfer ---------------------

drop function if exists public.fn_inv_ship_transfer(uuid);

create or replace function public.fn_inv_ship_transfer(
  p_transfer_id      uuid,
  p_courier_name     text default null,
  p_delivery_session text default null
) returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user        uuid := auth.uid();
  v_role        text;
  v_user_outlet uuid;
  v_t           record;
  v_courier     text := nullif(trim(coalesce(p_courier_name, '')), '');
  v_session     text := nullif(trim(coalesce(p_delivery_session, '')), '');
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  if v_session is not null and v_session not in ('morning', 'afternoon') then
    raise exception 'Sesi pengiriman harus morning atau afternoon';
  end if;

  select role, outlet_id
    into v_role, v_user_outlet
    from public.profiles
   where id = v_user
     and is_active = true;

  if not found or v_role is null then
    raise exception 'Profil tidak ditemukan atau tidak aktif';
  end if;

  select *
    into v_t
    from public.inv_transfers
   where id = p_transfer_id
   for update;

  if v_t.id is null then
    raise exception 'Transfer tidak ditemukan';
  end if;
  if v_t.mode <> 'two_way' then
    raise exception 'Hanya transfer two-way yang menggunakan tahap pengiriman';
  end if;
  if v_t.status <> 'pending' then
    raise exception 'Transfer tidak dalam status pending';
  end if;
  if v_role is distinct from 'super_admin' and v_user_outlet is distinct from v_t.from_location_id then
    raise exception 'Hanya pengirim yang bisa menandai dikirim';
  end if;

  update public.inv_transfers
     set status = 'in_transit',
         shipped_at = now(),
         courier_name = coalesce(v_courier, courier_name),
         delivery_session = coalesce(v_session, delivery_session)
   where id = p_transfer_id;
end;
$$;

revoke all on function public.fn_inv_ship_transfer(uuid, text, text) from public, anon;
grant execute on function public.fn_inv_ship_transfer(uuid, text, text) to authenticated;

-- ---------- 5. RPC KIRIM MASSAL fn_inv_ship_transfers_bulk -----------

create or replace function public.fn_inv_ship_transfers_bulk(
  p_transfer_ids     uuid[],
  p_courier_name     text default null,
  p_delivery_session text default null
) returns integer
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user        uuid := auth.uid();
  v_role        text;
  v_user_outlet uuid;
  v_unique_ids  uuid[];
  v_count       integer := 0;
  v_t           record;
  v_courier     text := nullif(trim(coalesce(p_courier_name, '')), '');
  v_session     text := nullif(trim(coalesce(p_delivery_session, '')), '');
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  if v_session is not null and v_session not in ('morning', 'afternoon') then
    raise exception 'Sesi pengiriman harus morning atau afternoon';
  end if;

  if p_transfer_ids is null or array_length(p_transfer_ids, 1) is null then
    raise exception 'Pilih minimal satu surat transfer';
  end if;

  select array_agg(distinct x) into v_unique_ids from unnest(p_transfer_ids) x;
  if array_length(v_unique_ids, 1) > 50 then
    raise exception 'Maksimal 50 surat transfer per pengiriman massal';
  end if;

  select role, outlet_id
    into v_role, v_user_outlet
    from public.profiles
   where id = v_user
     and is_active = true;

  if not found or v_role is null then
    raise exception 'Profil tidak ditemukan atau tidak aktif';
  end if;

  for v_t in
    select *
      from public.inv_transfers
     where id = any(v_unique_ids)
     order by id
     for update
  loop
    v_count := v_count + 1;
    if v_t.mode <> 'two_way' then
      raise exception 'Transfer % bukan mode two-way', v_t.code;
    end if;
    if v_t.status <> 'pending' then
      raise exception 'Transfer % tidak dalam status pending', v_t.code;
    end if;
    if v_role is distinct from 'super_admin' and v_user_outlet is distinct from v_t.from_location_id then
      raise exception 'Anda tidak berwenang mengirim transfer %', v_t.code;
    end if;
  end loop;

  if v_count <> array_length(v_unique_ids, 1) then
    raise exception 'Sebagian surat transfer tidak ditemukan';
  end if;

  update public.inv_transfers
     set status = 'in_transit',
         shipped_at = now(),
         courier_name = coalesce(v_courier, courier_name),
         delivery_session = coalesce(v_session, delivery_session)
   where id = any(v_unique_ids);

  return v_count;
end;
$$;

revoke all on function public.fn_inv_ship_transfers_bulk(uuid[], text, text) from public, anon;
grant execute on function public.fn_inv_ship_transfers_bulk(uuid[], text, text) to authenticated;

-- ---------- 6. RPC AUTO-SINKRON ORDER ONLINE TERTUNDA ----------------

create or replace function public.fn_inv_sync_pending_online_orders_for_outlet(
  p_outlet_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user     uuid := auth.uid();
  v_is_admin boolean;
  v_rec      record;
  v_res      jsonb;
  v_status   text;
  v_checked  integer := 0;
  v_synced   integer := 0;
  v_partial  integer := 0;
  v_pending  integer := 0;
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  v_is_admin := private.is_super_admin();
  if not v_is_admin and p_outlet_id is distinct from private.my_outlet_id() then
    raise exception 'Anda hanya bisa menyinkronkan order untuk outlet sendiri';
  end if;

  for v_rec in
    select order_id
      from public.inv_order_sync_status
     where outlet_id = p_outlet_id
       and status in ('pending_stock', 'partial')
     order by synced_at asc
     limit 50
  loop
    v_checked := v_checked + 1;
    v_res := public.fn_inv_sync_online_order(v_rec.order_id);
    v_status := v_res->>'status';
    if v_status = 'synced' then
      v_synced := v_synced + 1;
    elsif v_status = 'partial' then
      v_partial := v_partial + 1;
    elsif v_status = 'pending_stock' then
      v_pending := v_pending + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'total_checked', v_checked,
    'synced_count', v_synced,
    'partial_count', v_partial,
    'still_pending_count', v_pending
  );
end;
$$;

revoke all on function public.fn_inv_sync_pending_online_orders_for_outlet(uuid) from public, anon;
grant execute on function public.fn_inv_sync_pending_online_orders_for_outlet(uuid) to authenticated;

-- ---------- 7. RPC VALUASI KERUGIAN WASTE & LOSS (Rp) ----------------

create or replace function public.fn_inv_waste_valuation_report(
  p_from        date,
  p_to          date,
  p_location_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_tz         text := 'Asia/Jakarta';
  v_start      timestamptz;
  v_end        timestamptz;
  v_total_qty  integer := 0;
  v_total_val  numeric := 0;
  v_rev_total  numeric := 0;
  v_by_cat     jsonb := '[]'::jsonb;
  v_by_outlet  jsonb := '[]'::jsonb;
  v_top_prod   jsonb := '[]'::jsonb;
begin
  if auth.uid() is null or not private.is_super_admin() then
    raise exception 'Hanya Super Admin yang dapat melihat valuasi kerugian waste';
  end if;

  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Rentang tanggal tidak valid';
  end if;

  v_start := (p_from::timestamp at time zone v_tz);
  v_end   := (((p_to + 1)::timestamp) at time zone v_tz);

  with waste_rows as (
    select
      m.location_id,
      o.code as location_code,
      o.name as location_name,
      m.product_id,
      ip.sku,
      ip.name as product_name,
      ip.unit,
      m.movement_type::text as movement_type,
      m.quantity,
      coalesce(pv.hpp, 0)::numeric as unit_hpp,
      (m.quantity * coalesce(pv.hpp, 0))::numeric as loss_value
    from public.inv_stock_movements m
    join public.inv_products ip on ip.id = m.product_id
    left join public.product_variants pv on pv.id = ip.variant_id
    join public.outlets o on o.id = m.location_id
    where m.occurred_at >= v_start
      and m.occurred_at < v_end
      and m.movement_type in ('expired_out', 'damage_out', 'transfer_loss', 'adjustment_out')
      and coalesce(m.reference_type, '') not in ('production_void', 'production_edit')
      and (p_location_id is null or m.location_id = p_location_id)
  )
  select
    coalesce(sum(quantity), 0)::integer,
    coalesce(sum(loss_value), 0)::numeric
    into v_total_qty, v_total_val
    from waste_rows;

  select coalesce(sum(qty * initial_price), 0)::numeric
    into v_rev_total
    from public.transactions
   where transaction_date >= v_start
     and transaction_date < v_end
     and coalesce(is_fake, false) = false
     and (p_location_id is null or outlet_id = p_location_id);

  with waste_rows as (
    select
      m.movement_type::text as movement_type,
      m.quantity,
      (m.quantity * coalesce(pv.hpp, 0))::numeric as loss_value
    from public.inv_stock_movements m
    join public.inv_products ip on ip.id = m.product_id
    left join public.product_variants pv on pv.id = ip.variant_id
    where m.occurred_at >= v_start
      and m.occurred_at < v_end
      and m.movement_type in ('expired_out', 'damage_out', 'transfer_loss', 'adjustment_out')
      and coalesce(m.reference_type, '') not in ('production_void', 'production_edit')
      and (p_location_id is null or m.location_id = p_location_id)
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'movement_type', movement_type,
      'qty', qty_sum,
      'value', val_sum
    ) order by val_sum desc, qty_sum desc
  ), '[]'::jsonb)
    into v_by_cat
    from (
      select movement_type, sum(quantity)::integer as qty_sum, round(sum(loss_value), 0) as val_sum
        from waste_rows
       group by movement_type
    ) c;

  with waste_rows as (
    select
      m.location_id,
      o.code as location_code,
      o.name as location_name,
      m.quantity,
      (m.quantity * coalesce(pv.hpp, 0))::numeric as loss_value
    from public.inv_stock_movements m
    join public.inv_products ip on ip.id = m.product_id
    left join public.product_variants pv on pv.id = ip.variant_id
    join public.outlets o on o.id = m.location_id
    where m.occurred_at >= v_start
      and m.occurred_at < v_end
      and m.movement_type in ('expired_out', 'damage_out', 'transfer_loss', 'adjustment_out')
      and coalesce(m.reference_type, '') not in ('production_void', 'production_edit')
      and (p_location_id is null or m.location_id = p_location_id)
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'location_id', location_id,
      'location_code', location_code,
      'location_name', location_name,
      'qty', qty_sum,
      'value', val_sum
    ) order by val_sum desc, qty_sum desc
  ), '[]'::jsonb)
    into v_by_outlet
    from (
      select location_id, location_code, location_name,
             sum(quantity)::integer as qty_sum, round(sum(loss_value), 0) as val_sum
        from waste_rows
       group by location_id, location_code, location_name
    ) ol;

  with waste_rows as (
    select
      m.product_id,
      ip.sku,
      ip.name as product_name,
      ip.unit,
      m.quantity,
      coalesce(pv.hpp, 0)::numeric as unit_hpp,
      (m.quantity * coalesce(pv.hpp, 0))::numeric as loss_value
    from public.inv_stock_movements m
    join public.inv_products ip on ip.id = m.product_id
    left join public.product_variants pv on pv.id = ip.variant_id
    where m.occurred_at >= v_start
      and m.occurred_at < v_end
      and m.movement_type in ('expired_out', 'damage_out', 'transfer_loss', 'adjustment_out')
      and coalesce(m.reference_type, '') not in ('production_void', 'production_edit')
      and (p_location_id is null or m.location_id = p_location_id)
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'product_id', product_id,
      'sku', sku,
      'product_name', product_name,
      'unit', unit,
      'qty', qty_sum,
      'unit_hpp', unit_hpp,
      'value', val_sum
    ) order by val_sum desc, qty_sum desc
  ), '[]'::jsonb)
    into v_top_prod
    from (
      select product_id, sku, product_name, unit, unit_hpp,
             sum(quantity)::integer as qty_sum, round(sum(loss_value), 0) as val_sum
        from waste_rows
       group by product_id, sku, product_name, unit, unit_hpp
       order by val_sum desc, qty_sum desc
       limit 10
    ) tp;

  return jsonb_build_object(
    'total_qty', v_total_qty,
    'total_value', round(v_total_val, 0),
    'revenue_total', round(v_rev_total, 0),
    'waste_pct_of_revenue', case when v_rev_total > 0 then round((v_total_val / v_rev_total) * 100, 2) else 0 end,
    'by_category', v_by_cat,
    'by_outlet', v_by_outlet,
    'top_products', v_top_prod
  );
end;
$$;

revoke all on function public.fn_inv_waste_valuation_report(date, date, uuid) from public, anon;
grant execute on function public.fn_inv_waste_valuation_report(date, date, uuid) to authenticated;

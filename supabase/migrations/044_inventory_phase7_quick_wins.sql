-- =====================================================================
-- 044_inventory_phase7_quick_wins.sql
-- Fase 7: Quick Win Data Intelligence & Pelacakan Ongkir
--   1. Pencatatan jam stockout (inv_stockout_events) + auto open/close
--   2. Penanda Pre-Order / Corporate & Diskon Clearance FEFO
--   3. Metode Kirim (Tim Operasional vs Jasa Kirim) & Ongkir Transfer
--   4. Koreksi stockout pada forecast + RPC fn_inv_quick_wins_analytics
-- =====================================================================

-- ---------- 1. TABEL & HELPER STOCKOUT EVENTS ------------------------

create table if not exists public.inv_stockout_events (
  id             uuid primary key default gen_random_uuid(),
  location_id    uuid not null references public.outlets(id) on delete cascade,
  product_id     uuid not null references public.inv_products(id) on delete cascade,
  stocked_out_at timestamptz not null default now(),
  restocked_at   timestamptz,
  source         text not null default 'auto_sale'
    check (source in ('auto_sale', 'auto_online', 'manual')),
  notes          text,
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  constraint inv_stockout_restocked_gte
    check (restocked_at is null or restocked_at >= stocked_out_at)
);

create unique index if not exists idx_inv_stockout_open_unique
  on public.inv_stockout_events (location_id, product_id)
  where restocked_at is null;

create index if not exists idx_inv_stockout_loc_time
  on public.inv_stockout_events (location_id, stocked_out_at desc);

alter table public.inv_stockout_events enable row level security;

drop policy if exists "inv_stockout_events_select" on public.inv_stockout_events;
create policy "inv_stockout_events_select" on public.inv_stockout_events for select
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or (select private.is_central_kitchen_user())
      or location_id = (select private.my_outlet_id())
    )
  );

create or replace function public._inv_sync_stockout_state(
  p_location_id uuid,
  p_product_id  uuid,
  p_occurred_at timestamptz,
  p_source      text,
  p_user        uuid
) returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_loc_type text;
  v_at       timestamptz := coalesce(p_occurred_at, now());
  v_avail    integer := 0;
begin
  select location_type
    into v_loc_type
    from public.outlets
   where id = p_location_id;

  if v_loc_type is distinct from 'outlet' then
    return;
  end if;

  select coalesce(sum(remaining_qty), 0)::integer
    into v_avail
    from public.inv_stock_batches
   where location_id = p_location_id
     and product_id  = p_product_id
     and remaining_qty > 0
     and (expires_at is null or expires_at > v_at);

  if v_avail <= 0 then
    insert into public.inv_stockout_events (
      location_id, product_id, stocked_out_at, source, created_by
    ) values (
      p_location_id,
      p_product_id,
      v_at,
      case when p_source in ('auto_sale', 'auto_online', 'manual') then p_source else 'auto_sale' end,
      p_user
    )
    on conflict (location_id, product_id) where (restocked_at is null) do nothing;
  else
    update public.inv_stockout_events
       set restocked_at = greatest(stocked_out_at, v_at)
     where location_id = p_location_id
       and product_id  = p_product_id
       and restocked_at is null;
  end if;
end;
$$;

revoke all on function public._inv_sync_stockout_state(uuid, uuid, timestamptz, text, uuid)
  from public, anon, authenticated;

create or replace function public.tg_inv_close_stockout_on_restock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.remaining_qty > 0 and (new.expires_at is null or new.expires_at > now()) then
    update public.inv_stockout_events
       set restocked_at = greatest(stocked_out_at, now())
     where location_id = new.location_id
       and product_id  = new.product_id
       and restocked_at is null;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_inv_close_stockout_on_restock on public.inv_stock_batches;
create trigger trg_inv_close_stockout_on_restock
  after insert or update of remaining_qty on public.inv_stock_batches
  for each row
  when (new.remaining_qty > 0)
  execute function public.tg_inv_close_stockout_on_restock();

create or replace function public.fn_inv_report_stockout(
  p_location_id    uuid,
  p_product_id     uuid,
  p_stocked_out_at timestamptz default now(),
  p_notes          text default null
) returns uuid
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user        uuid := auth.uid();
  v_role        text;
  v_user_outlet uuid;
  v_loc_type    text;
  v_at          timestamptz;
  v_notes       text := nullif(trim(coalesce(p_notes, '')), '');
  v_existing_id uuid;
  v_new_id      uuid;
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  select role, outlet_id
    into v_role, v_user_outlet
    from public.profiles
   where id = v_user
     and is_active = true;

  if not found or v_role is null then
    raise exception 'Profil tidak ditemukan atau tidak aktif';
  end if;

  select location_type
    into v_loc_type
    from public.outlets
   where id = p_location_id
     and is_active = true;

  if v_loc_type is null then
    raise exception 'Outlet tidak ditemukan atau tidak aktif';
  end if;
  if v_loc_type <> 'outlet' then
    raise exception 'Laporan stok habis hanya berlaku untuk outlet retail';
  end if;
  if v_role is distinct from 'super_admin' and v_user_outlet is distinct from p_location_id then
    raise exception 'Anda hanya dapat melaporkan stok habis di outlet sendiri';
  end if;

  if not exists (
    select 1 from public.inv_products where id = p_product_id and is_active = true
  ) then
    raise exception 'Produk tidak ditemukan atau tidak aktif';
  end if;

  if v_role = 'super_admin' then
    v_at := least(coalesce(p_stocked_out_at, now()), now());
  else
    v_at := least(
      greatest(coalesce(p_stocked_out_at, now()), now() - interval '24 hours'),
      now()
    );
  end if;

  select id
    into v_existing_id
    from public.inv_stockout_events
   where location_id = p_location_id
     and product_id  = p_product_id
     and restocked_at is null
   for update;

  if v_existing_id is not null then
    if v_notes is not null then
      update public.inv_stockout_events
         set notes = v_notes
       where id = v_existing_id;
    end if;
    return v_existing_id;
  end if;

  insert into public.inv_stockout_events (
    location_id, product_id, stocked_out_at, source, notes, created_by
  ) values (
    p_location_id, p_product_id, v_at, 'manual', v_notes, v_user
  )
  returning id into v_new_id;

  return v_new_id;
end;
$$;

revoke all on function public.fn_inv_report_stockout(uuid, uuid, timestamptz, text)
  from public, anon;
grant execute on function public.fn_inv_report_stockout(uuid, uuid, timestamptz, text)
  to authenticated;

create or replace function public.fn_inv_resolve_stockout(
  p_event_id uuid
) returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user        uuid := auth.uid();
  v_is_admin    boolean;
  v_is_pro      boolean;
  v_my_outlet   uuid;
  v_loc_id      uuid;
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  v_is_admin := private.is_super_admin();
  v_is_pro := private.is_central_kitchen_user();
  v_my_outlet := private.my_outlet_id();

  select location_id
    into v_loc_id
    from public.inv_stockout_events
   where id = p_event_id
     for update;

  if v_loc_id is null then
    raise exception 'Catatan stockout tidak ditemukan';
  end if;
  if not v_is_admin and not v_is_pro and v_loc_id is distinct from v_my_outlet then
    raise exception 'Anda hanya dapat menyelesaikan stockout outlet sendiri';
  end if;

  update public.inv_stockout_events
     set restocked_at = greatest(stocked_out_at, now())
   where id = p_event_id
     and restocked_at is null;
end;
$$;

revoke all on function public.fn_inv_resolve_stockout(uuid) from public, anon;
grant execute on function public.fn_inv_resolve_stockout(uuid) to authenticated;

-- ---------- 2. PRE-ORDER / CORPORATE & CLEARANCE COLUMNS -------------

alter table public.inv_sales
  add column if not exists sale_type text not null default 'regular'
    check (sale_type in ('regular', 'preorder_corporate', 'clearance')),
  add column if not exists discount_percent numeric(5,2) not null default 0
    check (discount_percent between 0 and 100);

create index if not exists idx_inv_sales_type_date
  on public.inv_sales(sale_type, occurred_at desc)
  where voided_at is null;

alter table public.inv_sale_items
  add column if not exists discount_percent numeric(5,2) not null default 0
    check (discount_percent between 0 and 100);

alter table public.transactions
  add column if not exists is_preorder boolean not null default false;

-- ---------- 3. PERBARUI fn_inv_record_sale ---------------------------

drop function if exists public.fn_inv_record_sale(uuid, timestamptz, text, jsonb);

create or replace function public.fn_inv_record_sale(
  p_location_id      uuid,
  p_occurred_at      timestamptz,
  p_notes            text,
  p_items            jsonb,
  p_sale_type        text default 'regular',
  p_discount_percent numeric default 0
) returns uuid
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user        uuid := auth.uid();
  v_role        text;
  v_user_outlet uuid;
  v_loc_type    text;
  v_occurred_at timestamptz;
  v_sale_type   text := coalesce(nullif(trim(coalesce(p_sale_type, '')), ''), 'regular');
  v_discount    numeric(5,2) := round(coalesce(p_discount_percent, 0)::numeric, 2);
  v_item_disc   numeric(5,2);
  v_sale_id     uuid;
  v_item        jsonb;
  v_qty_num     numeric;
  v_qty         integer;
  v_pid         uuid;
  v_override    uuid;
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  if v_sale_type not in ('regular', 'preorder_corporate', 'clearance') then
    raise exception 'Tipe penjualan harus regular, preorder_corporate, atau clearance';
  end if;
  if v_discount < 0 or v_discount > 100 then
    raise exception 'Diskon clearance harus antara 0 dan 100 persen';
  end if;
  if v_sale_type <> 'clearance' then
    v_discount := 0;
  end if;

  select role, outlet_id
    into v_role, v_user_outlet
    from public.profiles
   where id = v_user
     and is_active = true;

  if not found or v_role is null then
    raise exception 'Profil tidak ditemukan atau tidak aktif';
  end if;

  select location_type
    into v_loc_type
    from public.outlets
   where id = p_location_id
     and is_active = true;

  if v_loc_type is null then
    raise exception 'Outlet tidak ditemukan atau tidak aktif';
  end if;
  if v_loc_type <> 'outlet' then
    raise exception 'Penjualan stok hanya dapat dicatat di outlet retail';
  end if;

  if v_role is distinct from 'super_admin' and v_user_outlet is distinct from p_location_id then
    raise exception 'Anda hanya bisa mencatat penjualan di outlet sendiri';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Minimal satu item penjualan wajib diisi';
  end if;

  v_occurred_at := case
    when v_role = 'super_admin' then coalesce(p_occurred_at, now())
    else now()
  end;

  perform 1
    from public.inv_stock_batches
   where location_id = p_location_id
     and remaining_qty > 0
     and product_id in (
       select distinct (elem->>'product_id')::uuid
         from jsonb_array_elements(p_items) elem
        where nullif(trim(coalesce(elem->>'product_id', '')), '') is not null
     )
   order by id
   for update;

  insert into public.inv_sales (
    location_id, occurred_at, notes, created_by, sale_type, discount_percent
  ) values (
    p_location_id,
    v_occurred_at,
    nullif(trim(coalesce(p_notes, '')), ''),
    v_user,
    v_sale_type,
    v_discount
  )
  returning id into v_sale_id;

  for v_item in
    select elem
      from jsonb_array_elements(p_items) as elem
     order by elem->>'product_id', elem->>'override_batch_id' nulls last
  loop
    v_pid := nullif(trim(coalesce(v_item->>'product_id', '')), '')::uuid;
    v_qty_num := nullif(trim(coalesce(v_item->>'quantity', '')), '')::numeric;
    v_override := nullif(trim(coalesce(v_item->>'override_batch_id', '')), '')::uuid;
    v_item_disc := case
      when v_sale_type <> 'clearance' then 0
      when nullif(trim(coalesce(v_item->>'discount_percent', '')), '') is not null then
        round(greatest(0, least(100, (v_item->>'discount_percent')::numeric)), 2)
      else v_discount
    end;

    if v_pid is null or v_qty_num is null or v_qty_num <= 0 or v_qty_num <> trunc(v_qty_num) then
      raise exception 'Item penjualan tidak valid (kuantitas harus bilangan bulat >= 1)';
    end if;
    v_qty := v_qty_num::integer;

    if not exists (
      select 1 from public.inv_products where id = v_pid and is_active = true
    ) then
      raise exception 'Produk stok tidak ditemukan atau tidak aktif';
    end if;

    insert into public.inv_sale_items (
      sale_id, product_id, quantity, override_batch_id, discount_percent
    ) values (
      v_sale_id, v_pid, v_qty, v_override, v_item_disc
    );

    perform public._inv_deduct_stock_fefo(
      p_product_id     => v_pid,
      p_location_id    => p_location_id,
      p_quantity       => v_qty,
      p_movement_type  => 'sale_out'::public.inv_stock_movement_type,
      p_batch_id       => v_override,
      p_reference_type => 'sale',
      p_reference_id   => v_sale_id,
      p_occurred_at    => v_occurred_at,
      p_notes          => null
    );

    perform public._inv_sync_stockout_state(
      p_location_id, v_pid, v_occurred_at, 'auto_sale', v_user
    );
  end loop;

  return v_sale_id;
end;
$$;

revoke all on function public.fn_inv_record_sale(uuid, timestamptz, text, jsonb, text, numeric)
  from public, anon;
grant execute on function public.fn_inv_record_sale(uuid, timestamptz, text, jsonb, text, numeric)
  to authenticated;

-- ---------- 4. PERBARUI fn_inv_sync_online_order ---------------------

create or replace function public.fn_inv_sync_online_order(
  p_order_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user            uuid := auth.uid();
  v_is_admin        boolean;
  v_my_outlet       uuid;
  v_now             timestamptz := now();
  v_outlet_id       uuid;
  v_tx_date         timestamptz;
  v_order_number    text;
  v_is_fake         boolean;
  v_is_preorder     boolean;
  v_row_count       integer := 0;
  v_existing_sale   record;
  v_mv              record;
  v_is_voided_batch boolean;
  v_mapped_count    integer := 0;
  v_item            record;
  v_avail           integer;
  v_deductable      jsonb := '[]'::jsonb;
  v_missing         jsonb := '[]'::jsonb;
  v_ded_elem        jsonb;
  v_sale_id         uuid := null;
  v_status          text;
  v_notes           text;
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  if p_order_id is null then
    raise exception 'ID order wajib diisi';
  end if;

  v_is_admin := private.is_super_admin();
  v_my_outlet := private.my_outlet_id();

  select
    count(*)::integer,
    max(outlet_id::text)::uuid,
    min(transaction_date),
    max(order_number),
    bool_or(coalesce(is_fake, false)),
    bool_or(coalesce(is_preorder, false))
    into v_row_count, v_outlet_id, v_tx_date, v_order_number, v_is_fake, v_is_preorder
    from public.transactions
   where order_id = p_order_id;

  if v_row_count = 0 or v_outlet_id is null then
    perform public.fn_inv_void_online_order_stock(p_order_id, 'Transaksi online dihapus');
    return jsonb_build_object(
      'status', 'voided',
      'inv_sale_id', null,
      'deducted_count', 0,
      'missing_items', '[]'::jsonb
    );
  end if;

  if not v_is_admin and v_outlet_id is distinct from v_my_outlet then
    raise exception 'Anda hanya bisa menyinkronkan order untuk outlet sendiri';
  end if;

  select id, location_id
    into v_existing_sale
    from public.inv_sales
   where source_order_id = p_order_id
     and voided_at is null
     for update;

  if v_existing_sale.id is not null then
    update public.inv_sales
       set voided_at   = v_now,
           voided_by   = v_user,
           void_reason = 'Sinkronisasi ulang transaksi online'
     where id = v_existing_sale.id;

    for v_mv in
      select id, batch_id, product_id, location_id, quantity
        from public.inv_stock_movements
       where reference_type = 'sale'
         and reference_id   = v_existing_sale.id
         and movement_type  = 'sale_out'
       order by batch_id, id
    loop
      select exists (
        select 1
          from public.inv_stock_movements mv
         where mv.batch_id = v_mv.batch_id
           and mv.reference_type = 'production_void'
      ) into v_is_voided_batch;

      if not v_is_voided_batch then
        update public.inv_stock_batches
           set remaining_qty = remaining_qty + v_mv.quantity
         where id = v_mv.batch_id;
      end if;

      insert into public.inv_stock_movements (
        batch_id, product_id, location_id, movement_type, quantity,
        occurred_at, reference_type, reference_id, notes, created_by
      ) values (
        v_mv.batch_id, v_mv.product_id, v_mv.location_id,
        'sale_void', v_mv.quantity,
        v_now, 'sale_void', v_existing_sale.id,
        'Sinkronisasi ulang transaksi online',
        v_user
      );

      if v_is_voided_batch then
        insert into public.inv_stock_movements (
          batch_id, product_id, location_id, movement_type, quantity,
          occurred_at, reference_type, reference_id, notes, created_by
        ) values (
          v_mv.batch_id, v_mv.product_id, v_mv.location_id,
          'adjustment_out', v_mv.quantity,
          v_now, 'production_void', v_existing_sale.id,
          'Penyesuaian resync order online pada batch produksi yang sudah di-void',
          v_user
        );
      end if;
    end loop;
  end if;

  if coalesce(v_is_fake, false) then
    insert into public.inv_order_sync_status (
      order_id, outlet_id, status, inv_sale_id, missing_items, synced_at
    ) values (
      p_order_id, v_outlet_id, 'skipped_fake', null, '[]'::jsonb, v_now
    )
    on conflict (order_id) do update set
      outlet_id = excluded.outlet_id,
      status = excluded.status,
      inv_sale_id = null,
      missing_items = '[]'::jsonb,
      synced_at = excluded.synced_at;

    return jsonb_build_object(
      'status', 'skipped_fake',
      'inv_sale_id', null,
      'deducted_count', 0,
      'missing_items', '[]'::jsonb
    );
  end if;

  perform 1
    from public.inv_stock_batches b
   where b.location_id = v_outlet_id
     and b.remaining_qty > 0
     and b.product_id in (
       select ip.id
         from public.transactions t
         join public.inv_products ip
           on ip.variant_id = t.product_variant_id
          and ip.is_active = true
        where t.order_id = p_order_id
     )
   order by b.product_id, b.expires_at asc nulls last, b.produced_at asc, b.created_at asc, b.id
   for update;

  for v_item in
    select
      ip.id as product_id,
      ip.sku,
      ip.name,
      sum(t.qty)::integer as needed_qty
    from public.transactions t
    join public.inv_products ip
      on ip.variant_id = t.product_variant_id
     and ip.is_active = true
   where t.order_id = p_order_id
   group by ip.id, ip.sku, ip.name
   order by ip.id
  loop
    v_mapped_count := v_mapped_count + 1;

    select coalesce(sum(b.remaining_qty), 0)::integer
      into v_avail
      from public.inv_stock_batches b
     where b.location_id = v_outlet_id
       and b.product_id = v_item.product_id
       and b.remaining_qty > 0;

    if v_avail >= v_item.needed_qty then
      v_deductable := v_deductable || jsonb_build_array(
        jsonb_build_object(
          'product_id', v_item.product_id,
          'sku', v_item.sku,
          'name', v_item.name,
          'quantity', v_item.needed_qty
        )
      );
    else
      v_missing := v_missing || jsonb_build_array(
        jsonb_build_object(
          'product_id', v_item.product_id,
          'sku', v_item.sku,
          'name', v_item.name,
          'needed', v_item.needed_qty,
          'available', v_avail
        )
      );
    end if;
  end loop;

  if v_mapped_count = 0 then
    insert into public.inv_order_sync_status (
      order_id, outlet_id, status, inv_sale_id, missing_items, synced_at
    ) values (
      p_order_id, v_outlet_id, 'unmapped', null, '[]'::jsonb, v_now
    )
    on conflict (order_id) do update set
      outlet_id = excluded.outlet_id,
      status = excluded.status,
      inv_sale_id = null,
      missing_items = '[]'::jsonb,
      synced_at = excluded.synced_at;

    return jsonb_build_object(
      'status', 'unmapped',
      'inv_sale_id', null,
      'deducted_count', 0,
      'missing_items', '[]'::jsonb
    );
  end if;

  if jsonb_array_length(v_deductable) > 0 then
    v_notes := 'Order Online ' || coalesce('#' || nullif(trim(v_order_number), ''), left(p_order_id::text, 8));

    insert into public.inv_sales (
      location_id, occurred_at, notes, created_by, source_order_id, sale_type
    ) values (
      v_outlet_id,
      coalesce(v_tx_date, v_now),
      v_notes,
      v_user,
      p_order_id,
      case when coalesce(v_is_preorder, false) then 'preorder_corporate' else 'regular' end
    )
    returning id into v_sale_id;

    for v_ded_elem in select * from jsonb_array_elements(v_deductable)
    loop
      insert into public.inv_sale_items (
        sale_id, product_id, quantity, override_batch_id
      ) values (
        v_sale_id,
        (v_ded_elem->>'product_id')::uuid,
        (v_ded_elem->>'quantity')::integer,
        null
      );

      perform public._inv_deduct_stock_fefo(
        p_product_id     => (v_ded_elem->>'product_id')::uuid,
        p_location_id    => v_outlet_id,
        p_quantity       => (v_ded_elem->>'quantity')::integer,
        p_movement_type  => 'sale_out'::public.inv_stock_movement_type,
        p_batch_id       => null,
        p_reference_type => 'sale',
        p_reference_id   => v_sale_id,
        p_occurred_at    => coalesce(v_tx_date, v_now),
        p_notes          => v_notes
      );

      perform public._inv_sync_stockout_state(
        v_outlet_id,
        (v_ded_elem->>'product_id')::uuid,
        coalesce(v_tx_date, v_now),
        'auto_online',
        v_user
      );
    end loop;
  end if;

  if jsonb_array_length(v_missing) = 0 then
    v_status := 'synced';
  elsif jsonb_array_length(v_deductable) > 0 then
    v_status := 'partial';
  else
    v_status := 'pending_stock';
  end if;

  insert into public.inv_order_sync_status (
    order_id, outlet_id, status, inv_sale_id, missing_items, synced_at
  ) values (
    p_order_id, v_outlet_id, v_status, v_sale_id, v_missing, v_now
  )
  on conflict (order_id) do update set
    outlet_id = excluded.outlet_id,
    status = excluded.status,
    inv_sale_id = excluded.inv_sale_id,
    missing_items = excluded.missing_items,
    synced_at = excluded.synced_at;

  return jsonb_build_object(
    'status', v_status,
    'inv_sale_id', v_sale_id,
    'deducted_count', jsonb_array_length(v_deductable),
    'missing_items', v_missing
  );
end;
$$;

revoke all on function public.fn_inv_sync_online_order(uuid) from public, anon;
grant execute on function public.fn_inv_sync_online_order(uuid) to authenticated;

-- ---------- 5. PERBARUI get_transaction_order_page (is_preorder) -----

create or replace function public.get_transaction_order_page(
  p_from date,
  p_to date,
  p_outlet uuid default null,
  p_merchant uuid default null,
  p_variant uuid default null,
  p_q text default null,
  p_offset integer default 0,
  p_limit integer default 12,
  p_is_fake text default 'all'
)
returns jsonb
language sql
stable
set search_path = public
as $$
with params as (
  select
    greatest(coalesce(p_offset, 0), 0) as off,
    least(greatest(coalesce(p_limit, 12), 0), 48) as lim
),
search_ctx as (
  select
    nullif(trim(coalesce(p_q, '')), '') as q_clean,
    case
      when nullif(trim(coalesce(p_q, '')), '') is not null then
        coalesce((select array_agg(o.id) from public.outlets o where o.name ilike '%' || trim(p_q) || '%'), '{}'::uuid[])
      else '{}'::uuid[]
    end as outlet_ids,
    case
      when nullif(trim(coalesce(p_q, '')), '') is not null then
        coalesce((select array_agg(m.id) from public.food_merchants m where m.name ilike '%' || trim(p_q) || '%'), '{}'::uuid[])
      else '{}'::uuid[]
    end as merchant_ids,
    case
      when nullif(trim(coalesce(p_q, '')), '') is not null then
        coalesce((select array_agg(v.id) from public.product_variants v where v.name ilike '%' || trim(p_q) || '%'), '{}'::uuid[])
      else '{}'::uuid[]
    end as variant_ids
),
order_totals as (
  select
    t.order_id,
    max(t.transaction_date) as sort_date,
    max(t.order_number) as order_number,
    bool_or(t.is_fake) as is_fake,
    bool_or(coalesce(t.is_preorder, false)) as is_preorder,
    sum(t.qty::numeric) as qty,
    sum(t.qty::numeric * t.initial_price::numeric) as gross,
    sum(t.deduction_fee::numeric) as fee,
    sum(t.net_profit::numeric) as net,
    sum(t.company_expense) as company_expense
  from public.transactions t
  cross join search_ctx sc
  where t.transaction_date >= (p_from::text || ' 00:00:00+07')::timestamptz
    and t.transaction_date <= (p_to::text || ' 23:59:59.999+07')::timestamptz
    and (p_outlet is null or t.outlet_id = p_outlet)
    and (p_merchant is null or t.food_merchant_id = p_merchant)
    and (p_variant is null or t.product_variant_id = p_variant)
    and (
      p_is_fake = 'all'
      or (p_is_fake = 'fake' and t.is_fake = true)
      or (p_is_fake = 'normal' and t.is_fake = false)
    )
    and (
      sc.q_clean is null
      or t.order_number ilike '%' || sc.q_clean || '%'
      or t.outlet_id = any(sc.outlet_ids)
      or t.food_merchant_id = any(sc.merchant_ids)
      or t.product_variant_id = any(sc.variant_ids)
    )
  group by t.order_id
),
paged_orders_plus_one as (
  select *
  from order_totals
  order by sort_date desc, order_id desc
  offset (select off from params)
  limit (select lim + 1 from params)
),
paged_orders as (
  select *
  from paged_orders_plus_one
  order by sort_date desc, order_id desc
  limit (select lim from params)
),
grouped as (
  select
    po.order_id::text as transaction_key,
    po.sort_date,
    po.order_number,
    max(coalesce(o.name, '')) as outlet_name,
    max(coalesce(m.name, '')) as merchant_name,
    max(m.color) as merchant_color,
    po.is_fake,
    po.is_preorder,
    po.company_expense,
    po.qty,
    po.gross,
    po.fee,
    po.net,
    jsonb_agg(
      jsonb_build_object(
        'id', tx.id,
        'order_id', tx.order_id,
        'order_number', tx.order_number,
        'transaction_date', tx.transaction_date,
        'qty', tx.qty::numeric,
        'initial_price', tx.initial_price::numeric,
        'deduction_fee', tx.deduction_fee::numeric,
        'net_profit', tx.net_profit::numeric,
        'total_hpp', tx.total_hpp::numeric,
        'is_fake', tx.is_fake,
        'is_preorder', coalesce(tx.is_preorder, false),
        'company_expense', tx.company_expense,
        'outlet_id', tx.outlet_id,
        'food_merchant_id', tx.food_merchant_id,
        'product_variant_id', tx.product_variant_id,
        'outlets', jsonb_build_object('name', coalesce(o.name, '')),
        'food_merchants', jsonb_build_object(
          'name', coalesce(m.name, ''),
          'color', m.color
        ),
        'product_variants', jsonb_build_object('name', coalesce(v.name, ''))
      )
      order by tx.transaction_date desc, tx.id desc
    ) as rows
  from paged_orders po
  join public.transactions tx on tx.order_id = po.order_id
  cross join search_ctx sc
  left join public.outlets o on o.id = tx.outlet_id
  left join public.food_merchants m on m.id = tx.food_merchant_id
  left join public.product_variants v on v.id = tx.product_variant_id
  where tx.transaction_date >= (p_from::text || ' 00:00:00+07')::timestamptz
    and tx.transaction_date <= (p_to::text || ' 23:59:59.999+07')::timestamptz
    and (p_outlet is null or tx.outlet_id = p_outlet)
    and (p_merchant is null or tx.food_merchant_id = p_merchant)
    and (p_variant is null or tx.product_variant_id = p_variant)
    and (
      p_is_fake = 'all'
      or (p_is_fake = 'fake' and tx.is_fake = true)
      or (p_is_fake = 'normal' and tx.is_fake = false)
    )
    and (
      sc.q_clean is null
      or tx.order_number ilike '%' || sc.q_clean || '%'
      or tx.outlet_id = any(sc.outlet_ids)
      or tx.food_merchant_id = any(sc.merchant_ids)
      or tx.product_variant_id = any(sc.variant_ids)
    )
  group by
    po.order_id,
    po.sort_date,
    po.order_number,
    po.is_fake,
    po.is_preorder,
    po.company_expense,
    po.qty,
    po.gross,
    po.fee,
    po.net
)
select jsonb_build_object(
  'groups', coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'order_id', g.transaction_key,
          'orderNumber', g.order_number,
          'date', g.sort_date,
          'outlet', g.outlet_name,
          'merchant', g.merchant_name,
          'merchantColor', g.merchant_color,
          'is_fake', g.is_fake,
          'is_preorder', g.is_preorder,
          'company_expense', g.company_expense,
          'qty', g.qty,
          'gross', g.gross,
          'fee', g.fee,
          'net', g.net,
          'rows', g.rows
        )
        order by g.sort_date desc, g.transaction_key desc
      )
      from grouped g
    ),
    '[]'::jsonb
  ),
  'nextOffset', (select off + lim from params),
  'hasMore', (select count(*) > (select lim from params) from paged_orders_plus_one)
);
$$;

-- ---------- 6. METODE KIRIM & ONGKIR TRANSFER ------------------------

alter table public.inv_transfers
  add column if not exists delivery_method text
    check (delivery_method is null or delivery_method in ('internal_ops', 'third_party')),
  add column if not exists shipping_cost numeric(12,2) not null default 0
    check (shipping_cost >= 0);

drop function if exists public.fn_inv_ship_transfer(uuid, text, text);

create or replace function public.fn_inv_ship_transfer(
  p_transfer_id      uuid,
  p_courier_name     text default null,
  p_delivery_session text default null,
  p_delivery_method  text default null,
  p_shipping_cost    numeric default 0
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
  v_method      text := nullif(trim(coalesce(p_delivery_method, '')), '');
  v_cost        numeric(12,2) := round(coalesce(p_shipping_cost, 0)::numeric, 2);
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  if v_session is not null and v_session not in ('morning', 'afternoon') then
    raise exception 'Sesi pengiriman harus morning atau afternoon';
  end if;
  if v_method is not null and v_method not in ('internal_ops', 'third_party') then
    raise exception 'Metode pengiriman harus internal_ops atau third_party';
  end if;
  if v_cost < 0 then
    raise exception 'Biaya ongkir tidak boleh negatif';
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
         delivery_session = coalesce(v_session, delivery_session),
         delivery_method = coalesce(v_method, delivery_method),
         shipping_cost = v_cost
   where id = p_transfer_id;
end;
$$;

revoke all on function public.fn_inv_ship_transfer(uuid, text, text, text, numeric) from public, anon;
grant execute on function public.fn_inv_ship_transfer(uuid, text, text, text, numeric) to authenticated;

drop function if exists public.fn_inv_ship_transfers_bulk(uuid[], text, text);

create or replace function public.fn_inv_ship_transfers_bulk(
  p_transfer_ids     uuid[],
  p_courier_name     text default null,
  p_delivery_session text default null,
  p_delivery_method  text default null,
  p_shipping_cost    numeric default 0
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
  v_idx         integer := 0;
  v_t           record;
  v_courier     text := nullif(trim(coalesce(p_courier_name, '')), '');
  v_session     text := nullif(trim(coalesce(p_delivery_session, '')), '');
  v_method      text := nullif(trim(coalesce(p_delivery_method, '')), '');
  v_total_cost  numeric(12,0) := round(coalesce(p_shipping_cost, 0)::numeric, 0);
  v_base_cost   numeric(12,0) := 0;
  v_rem_cost    numeric(12,0) := 0;
  v_row_cost    numeric(12,2) := 0;
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  if v_session is not null and v_session not in ('morning', 'afternoon') then
    raise exception 'Sesi pengiriman harus morning atau afternoon';
  end if;
  if v_method is not null and v_method not in ('internal_ops', 'third_party') then
    raise exception 'Metode pengiriman harus internal_ops atau third_party';
  end if;
  if v_total_cost < 0 then
    raise exception 'Biaya ongkir tidak boleh negatif';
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

  if v_total_cost > 0 then
    v_base_cost := floor(v_total_cost / v_count);
    v_rem_cost := v_total_cost - (v_base_cost * v_count);
  end if;

  for v_t in
    select id
      from public.inv_transfers
     where id = any(v_unique_ids)
     order by id
  loop
    v_idx := v_idx + 1;
    v_row_cost := case
      when v_total_cost <= 0 then 0
      when v_idx = 1 then v_base_cost + v_rem_cost
      else v_base_cost
    end;

    update public.inv_transfers
       set status = 'in_transit',
           shipped_at = now(),
           courier_name = coalesce(v_courier, courier_name),
           delivery_session = coalesce(v_session, delivery_session),
           delivery_method = coalesce(v_method, delivery_method),
           shipping_cost = v_row_cost
     where id = v_t.id;
  end loop;

  return v_count;
end;
$$;

revoke all on function public.fn_inv_ship_transfers_bulk(uuid[], text, text, text, numeric) from public, anon;
grant execute on function public.fn_inv_ship_transfers_bulk(uuid[], text, text, text, numeric) to authenticated;

create or replace function public.fn_inv_update_transfer_shipping(
  p_transfer_id      uuid,
  p_delivery_method  text default null,
  p_courier_name     text default null,
  p_delivery_session text default null,
  p_shipping_cost    numeric default 0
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
  v_method      text := nullif(trim(coalesce(p_delivery_method, '')), '');
  v_cost        numeric(12,2) := round(coalesce(p_shipping_cost, 0)::numeric, 2);
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  if v_session is not null and v_session not in ('morning', 'afternoon') then
    raise exception 'Sesi pengiriman harus morning atau afternoon';
  end if;
  if v_method is not null and v_method not in ('internal_ops', 'third_party') then
    raise exception 'Metode pengiriman harus internal_ops atau third_party';
  end if;
  if v_cost < 0 then
    raise exception 'Biaya ongkir tidak boleh negatif';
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
  if v_t.status not in ('in_transit', 'received') then
    raise exception 'Kurir dan ongkir hanya bisa diubah untuk transfer yang sedang dikirim atau sudah diterima';
  end if;
  if v_role is distinct from 'super_admin'
     and v_user_outlet is distinct from v_t.from_location_id
     and v_user_outlet is distinct from v_t.to_location_id
  then
    raise exception 'Anda tidak berwenang mengubah info pengiriman transfer ini';
  end if;

  update public.inv_transfers
     set delivery_method  = v_method,
         courier_name     = v_courier,
         delivery_session = v_session,
         shipping_cost    = v_cost
   where id = p_transfer_id;
end;
$$;

revoke all on function public.fn_inv_update_transfer_shipping(uuid, text, text, text, numeric) from public, anon;
grant execute on function public.fn_inv_update_transfer_shipping(uuid, text, text, text, numeric) to authenticated;

-- ---------- 7. PERBARUI fn_inv_production_forecast_inputs ------------

create or replace function public.fn_inv_production_forecast_inputs(
  p_target_date   date,
  p_shift         text,
  p_lookback_days integer default 56
) returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_tz            text := 'Asia/Jakarta';
  v_today         date := (now() at time zone v_tz)::date;
  v_shift_start   timestamptz;
  v_expiry_cutoff timestamptz;
  v_start         timestamptz;
  v_end           timestamptz;
  v_sales         jsonb;
  v_dates         jsonb;
  v_stock         jsonb;
  v_in_transit    jsonb;
  v_holidays      jsonb;
  v_baselines     jsonb;
  v_stockouts     jsonb;
begin
  if auth.uid() is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  if not (private.is_super_admin() or private.is_central_kitchen_user()) then
    raise exception 'Hanya Super Admin atau akun Central Kitchen (PRO) yang dapat melihat rencana produksi';
  end if;

  if p_target_date is null then
    raise exception 'Tanggal target wajib diisi';
  end if;

  if p_shift not in ('morning', 'afternoon') then
    raise exception 'Sesi harus morning atau afternoon';
  end if;

  if p_lookback_days is null or p_lookback_days < 7 or p_lookback_days > 180 then
    raise exception 'Lookback hari harus antara 7 dan 180';
  end if;

  if p_shift = 'morning' then
    v_shift_start := ((p_target_date::timestamp + interval '7 hours') at time zone v_tz);
    v_start := (((p_target_date - p_lookback_days)::timestamp + interval '7 hours') at time zone v_tz);
    v_end   := ((p_target_date::timestamp) at time zone v_tz);
  else
    v_shift_start := ((p_target_date::timestamp + interval '15 hours') at time zone v_tz);
    v_start := (((p_target_date - p_lookback_days)::timestamp + interval '15 hours') at time zone v_tz);
    v_end   := ((p_target_date::timestamp + interval '7 hours') at time zone v_tz);
  end if;

  v_expiry_cutoff := case
    when p_target_date >= v_today then greatest(now(), v_shift_start)
    else v_shift_start
  end;

  with valid_sales as (
    select
      m.location_id,
      m.product_id,
      m.quantity,
      (m.occurred_at at time zone v_tz) as ts_jkt
    from public.inv_stock_movements m
    join public.inv_sales s
      on s.id = m.reference_id
     and m.reference_type = 'sale'
    where m.movement_type = 'sale_out'
      and s.voided_at is null
      and coalesce(s.sale_type, 'regular') <> 'preorder_corporate'
      and m.occurred_at >= v_start
      and m.occurred_at < v_end
  ),
  bucketed as (
    select
      location_id,
      product_id,
      quantity,
      case
        when p_shift = 'morning' then ts_jkt::date
        when extract(hour from ts_jkt) >= 15 then ts_jkt::date
        else (ts_jkt::date - 1)
      end as shift_date
    from valid_sales
    where (
      (p_shift = 'morning' and extract(hour from ts_jkt) >= 7 and extract(hour from ts_jkt) < 15)
      or
      (p_shift = 'afternoon' and (extract(hour from ts_jkt) >= 15 or extract(hour from ts_jkt) < 7))
    )
  ),
  scoped as (
    select *
    from bucketed
    where shift_date between (p_target_date - p_lookback_days) and (p_target_date - 1)
      and (
        case
          when p_shift = 'morning' then ((shift_date::timestamp + interval '15 hours') at time zone v_tz)
          else (((shift_date + 1)::timestamp + interval '7 hours') at time zone v_tz)
        end
      ) <= now()
  )
  select
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'shift_date', to_char(shift_date, 'YYYY-MM-DD'),
            'location_id', location_id,
            'product_id', product_id,
            'qty', qty_sum
          )
        )
        from (
          select shift_date, location_id, product_id, sum(quantity)::integer as qty_sum
          from scoped
          group by shift_date, location_id, product_id
        ) q
      ),
      '[]'::jsonb
    ),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'shift_date', to_char(shift_date, 'YYYY-MM-DD'),
            'location_id', location_id
          )
        )
        from (
          select distinct shift_date, location_id
          from scoped
        ) d
      ),
      '[]'::jsonb
    )
  into v_sales, v_dates;

  with days as (
    select
      gs::date as shift_date,
      case
        when p_shift = 'morning' then ((gs::date::timestamp + interval '7 hours') at time zone v_tz)
        else ((gs::date::timestamp + interval '15 hours') at time zone v_tz)
      end as win_start,
      case
        when p_shift = 'morning' then ((gs::date::timestamp + interval '15 hours') at time zone v_tz)
        else ((gs::date::timestamp + interval '22 hours') at time zone v_tz)
      end as win_end,
      case when p_shift = 'morning' then 8.0 else 7.0 end as shift_hours
    from generate_series(
      (p_target_date - p_lookback_days)::timestamp,
      (p_target_date - 1)::timestamp,
      interval '1 day'
    ) gs
  ),
  stockout_overlaps as (
    select
      d.shift_date,
      e.location_id,
      e.product_id,
      d.shift_hours,
      extract(epoch from (
        least(coalesce(e.restocked_at, now()), d.win_end) - greatest(e.stocked_out_at, d.win_start)
      )) / 3600.0 as overlap_hours,
      extract(hour from (greatest(e.stocked_out_at, d.win_start) at time zone v_tz))::integer as stocked_out_hour_wib
    from days d
    join public.inv_stockout_events e
      on e.stocked_out_at < d.win_end
     and coalesce(e.restocked_at, now()) > d.win_start
    where d.win_end <= now()
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'shift_date', to_char(shift_date, 'YYYY-MM-DD'),
        'location_id', location_id,
        'product_id', product_id,
        'lost_hours', round(least(shift_hours, greatest(0, sum_hours))::numeric, 2),
        'stocked_out_hour_wib', min_hour
      )
    ),
    '[]'::jsonb
  )
  into v_stockouts
  from (
    select
      shift_date,
      location_id,
      product_id,
      max(shift_hours) as shift_hours,
      sum(overlap_hours) as sum_hours,
      min(stocked_out_hour_wib) as min_hour
    from stockout_overlaps
    where overlap_hours > 0
    group by shift_date, location_id, product_id
  ) so;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'location_id', location_id,
        'product_id', product_id,
        'qty', qty_sum
      )
    ),
    '[]'::jsonb
  )
  into v_stock
  from (
    select b.location_id, b.product_id, sum(b.remaining_qty)::integer as qty_sum
    from public.inv_stock_batches b
    where b.remaining_qty > 0
      and (b.expires_at is null or b.expires_at > v_expiry_cutoff)
    group by b.location_id, b.product_id
  ) sb;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'to_location_id', to_location_id,
        'product_id', product_id,
        'qty', qty_sum
      )
    ),
    '[]'::jsonb
  )
  into v_in_transit
  from (
    select t.to_location_id, ti.product_id, sum(ti.quantity)::integer as qty_sum
    from public.inv_transfers t
    join public.inv_transfer_items ti on ti.transfer_id = t.id
    join public.inv_stock_batches sb on sb.id = ti.source_batch_id
    where t.status in ('pending', 'in_transit')
      and (sb.expires_at is null or sb.expires_at > v_expiry_cutoff)
    group by t.to_location_id, ti.product_id
  ) tr;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'holiday_date', to_char(holiday_date, 'YYYY-MM-DD'),
        'name', name
      )
      order by holiday_date asc
    ),
    '[]'::jsonb
  )
  into v_holidays
  from public.inv_national_holidays;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'location_id', location_id,
        'product_id', product_id,
        'history_group', history_group,
        'daily_avg', daily_avg,
        'sample_days', sample_days
      )
    ),
    '[]'::jsonb
  )
  into v_baselines
  from public.inv_forecast_baselines;

  return jsonb_build_object(
    'sales_by_day', v_sales,
    'active_sale_dates', v_dates,
    'outlet_stock', v_stock,
    'in_transit', v_in_transit,
    'holidays', v_holidays,
    'baselines', v_baselines,
    'stockouts', v_stockouts
  );
end;
$$;

revoke all on function public.fn_inv_production_forecast_inputs(date, text, integer) from public, anon;
grant execute on function public.fn_inv_production_forecast_inputs(date, text, integer) to authenticated;

-- ---------- 8. RPC ANALITIK QUICK WINS -------------------------------

create or replace function public.fn_inv_quick_wins_analytics(
  p_from        date,
  p_to          date,
  p_location_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_tz                text := 'Asia/Jakarta';
  v_start             timestamptz;
  v_end               timestamptz;
  v_so_total          integer := 0;
  v_so_open           integer := 0;
  v_so_lost_hours     numeric := 0;
  v_so_top            jsonb := '[]'::jsonb;
  v_reg_qty           integer := 0;
  v_clr_qty           integer := 0;
  v_clr_avg_disc      numeric := 0;
  v_clr_tx            integer := 0;
  v_po_qty            integer := 0;
  v_po_tx             integer := 0;
  v_ship_internal     integer := 0;
  v_ship_third_party  integer := 0;
  v_ship_unspec       integer := 0;
  v_ship_total_cost   numeric := 0;
  v_ship_tp_avg_cost  numeric := 0;
  v_avg_transit_hours numeric := 0;
begin
  if auth.uid() is null or not private.is_super_admin() then
    raise exception 'Hanya Super Admin yang dapat melihat analitik operasional';
  end if;

  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Rentang tanggal tidak valid';
  end if;

  v_start := (p_from::timestamp at time zone v_tz);
  v_end   := (((p_to + 1)::timestamp) at time zone v_tz);

  with so_rows as (
    select
      e.id,
      e.location_id,
      o.code as location_code,
      o.name as location_name,
      e.product_id,
      ip.sku,
      ip.name as product_name,
      e.restocked_at,
      greatest(
        0,
        extract(epoch from (least(coalesce(e.restocked_at, now()), least(now(), v_end)) - greatest(e.stocked_out_at, v_start))) / 3600.0
      ) as lost_hours
    from public.inv_stockout_events e
    join public.outlets o on o.id = e.location_id
    join public.inv_products ip on ip.id = e.product_id
    where e.stocked_out_at < v_end
      and coalesce(e.restocked_at, now()) > v_start
      and (p_location_id is null or e.location_id = p_location_id)
  )
  select
    count(*)::integer,
    count(*) filter (where restocked_at is null)::integer,
    round(coalesce(sum(lost_hours), 0)::numeric, 1)
    into v_so_total, v_so_open, v_so_lost_hours
    from so_rows;

  with so_rows as (
    select
      e.location_id,
      o.code as location_code,
      o.name as location_name,
      e.product_id,
      ip.sku,
      ip.name as product_name,
      greatest(
        0,
        extract(epoch from (least(coalesce(e.restocked_at, now()), least(now(), v_end)) - greatest(e.stocked_out_at, v_start))) / 3600.0
      ) as lost_hours
    from public.inv_stockout_events e
    join public.outlets o on o.id = e.location_id
    join public.inv_products ip on ip.id = e.product_id
    where e.stocked_out_at < v_end
      and coalesce(e.restocked_at, now()) > v_start
      and (p_location_id is null or e.location_id = p_location_id)
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'location_id', location_id,
      'location_code', location_code,
      'location_name', location_name,
      'product_id', product_id,
      'sku', sku,
      'product_name', product_name,
      'events_count', events_count,
      'lost_hours', lost_hours_sum
    ) order by events_count desc, lost_hours_sum desc
  ), '[]'::jsonb)
    into v_so_top
    from (
      select
        location_id,
        location_code,
        location_name,
        product_id,
        sku,
        product_name,
        count(*)::integer as events_count,
        round(sum(lost_hours)::numeric, 1) as lost_hours_sum
      from so_rows
      group by location_id, location_code, location_name, product_id, sku, product_name
      order by events_count desc, lost_hours_sum desc
      limit 10
    ) t;

  select
    coalesce(sum(si.quantity) filter (where coalesce(s.sale_type, 'regular') = 'regular'), 0)::integer,
    coalesce(sum(si.quantity) filter (where s.sale_type = 'clearance'), 0)::integer,
    coalesce(sum(si.quantity) filter (where s.sale_type = 'preorder_corporate'), 0)::integer,
    count(distinct s.id) filter (where s.sale_type = 'clearance')::integer,
    count(distinct s.id) filter (where s.sale_type = 'preorder_corporate')::integer,
    round(
      coalesce(
        sum(si.quantity * coalesce(nullif(si.discount_percent, 0), s.discount_percent, 0))
          filter (where s.sale_type = 'clearance')
        / nullif(sum(si.quantity) filter (where s.sale_type = 'clearance'), 0),
        0
      )::numeric,
      1
    )
    into v_reg_qty, v_clr_qty, v_po_qty, v_clr_tx, v_po_tx, v_clr_avg_disc
    from public.inv_sales s
    join public.inv_sale_items si on si.sale_id = s.id
   where s.voided_at is null
     and s.occurred_at >= v_start
     and s.occurred_at < v_end
     and (p_location_id is null or s.location_id = p_location_id);

  select
    count(*) filter (where delivery_method = 'internal_ops')::integer,
    count(*) filter (where delivery_method = 'third_party')::integer,
    count(*) filter (where delivery_method is null)::integer,
    round(coalesce(sum(shipping_cost), 0)::numeric, 0),
    round(
      coalesce(
        avg(shipping_cost) filter (where delivery_method = 'third_party' and shipping_cost > 0),
        0
      )::numeric,
      0
    ),
    round(
      coalesce(
        avg(extract(epoch from (received_at - shipped_at)) / 3600.0)
          filter (where shipped_at is not null and received_at is not null and received_at >= shipped_at),
        0
      )::numeric,
      1
    )
    into v_ship_internal, v_ship_third_party, v_ship_unspec, v_ship_total_cost, v_ship_tp_avg_cost, v_avg_transit_hours
    from public.inv_transfers
   where status in ('in_transit', 'received')
     and coalesce(shipped_at, created_at) >= v_start
     and coalesce(shipped_at, created_at) < v_end
     and (p_location_id is null or from_location_id = p_location_id or to_location_id = p_location_id);

  return jsonb_build_object(
    'stockout', jsonb_build_object(
      'total_events', v_so_total,
      'open_count', v_so_open,
      'total_lost_hours', v_so_lost_hours,
      'top_items', v_so_top
    ),
    'sales_mix', jsonb_build_object(
      'regular_qty', v_reg_qty,
      'clearance_qty', v_clr_qty,
      'clearance_avg_discount', v_clr_avg_disc,
      'clearance_tx_count', v_clr_tx,
      'preorder_qty', v_po_qty,
      'preorder_tx_count', v_po_tx
    ),
    'shipping', jsonb_build_object(
      'internal_ops_count', v_ship_internal,
      'third_party_count', v_ship_third_party,
      'unspecified_count', v_ship_unspec,
      'total_shipping_cost', v_ship_total_cost,
      'third_party_avg_cost', v_ship_tp_avg_cost,
      'avg_transit_hours', v_avg_transit_hours
    )
  );
end;
$$;

revoke all on function public.fn_inv_quick_wins_analytics(date, date, uuid) from public, anon;
grant execute on function public.fn_inv_quick_wins_analytics(date, date, uuid) to authenticated;

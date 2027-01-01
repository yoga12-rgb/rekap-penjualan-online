-- =====================================================================
-- 040_inventory_phase4_rpcs.sql
-- Fase 4 Integrasi Inventori & Produksi (Rajaklana Ops)
-- RPC Produksi Central Kitchen, Stok Masuk Non-Perishable, Edit/Void
-- Produksi, Forecast Inputs (Audit Round-2), dan tightening SELECT RLS.
-- =====================================================================

-- ---------- 1. TIGHTEN SELECT RLS (AUDIT ROUND-2 FIX) ----------------

drop policy if exists "inv_settings_select" on public.inv_settings;
create policy "inv_settings_select" on public.inv_settings for select
  to authenticated
  using ( (select private.is_super_admin()) );

drop policy if exists "inv_forecast_baselines_select" on public.inv_forecast_baselines;
create policy "inv_forecast_baselines_select" on public.inv_forecast_baselines for select
  to authenticated
  using ( (select private.is_super_admin()) );

-- ---------- 2. CATAT PRODUKSI MULTI-ITEM (CENTRAL KITCHEN) -----------

create or replace function public.fn_inv_record_production_batch(
  p_location_id uuid,
  p_produced_at timestamptz,
  p_items       jsonb
) returns uuid[]
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  v_loc_type   text;
  v_user       uuid := auth.uid();
  v_item       jsonb;
  v_index      integer := 0;
  v_pid        uuid;
  v_qty_num    numeric;
  v_qty        integer;
  v_expires    timestamptz;
  v_perishable boolean;
  v_shelf      integer;
  v_batch_id   uuid;
  v_ids        uuid[] := array[]::uuid[];
  v_produced   timestamptz;
begin
  if not private.is_super_admin() then
    raise exception 'Hanya Super Admin yang bisa mencatat produksi';
  end if;

  select location_type into v_loc_type
    from public.outlets
   where id = p_location_id
     and is_active = true;

  if v_loc_type is null then
    raise exception 'Lokasi tidak ditemukan atau tidak aktif';
  end if;
  if v_loc_type <> 'central_kitchen' then
    raise exception 'Produksi hanya diperbolehkan di Central Kitchen / Produksi';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Minimal satu item produksi wajib diisi';
  end if;

  v_produced := coalesce(p_produced_at, now());

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_index := v_index + 1;
    v_pid := nullif(trim(coalesce(v_item->>'product_id', '')), '')::uuid;
    v_qty_num := nullif(trim(coalesce(v_item->>'quantity', '')), '')::numeric;
    v_expires := nullif(trim(coalesce(v_item->>'expires_at', '')), '')::timestamptz;

    if v_pid is null then
      raise exception 'Item #%: produk tidak boleh kosong', v_index;
    end if;
    if v_qty_num is null or v_qty_num <= 0 or v_qty_num <> trunc(v_qty_num) then
      raise exception 'Item #%: kuantitas harus bilangan bulat >= 1', v_index;
    end if;
    v_qty := v_qty_num::integer;

    select is_perishable, default_shelf_life_hours
      into v_perishable, v_shelf
      from public.inv_products
     where id = v_pid
       and is_active = true;

    if v_perishable is null then
      raise exception 'Item #%: produk tidak ditemukan atau tidak aktif', v_index;
    end if;

    if v_perishable then
      if v_expires is null and v_shelf is not null then
        v_expires := v_produced + make_interval(hours => v_shelf);
      end if;
      if v_expires is null then
        raise exception 'Item #%: tanggal kedaluwarsa wajib diisi untuk produk perishable', v_index;
      end if;
      if v_expires <= v_produced then
        raise exception 'Item #%: tanggal kedaluwarsa harus setelah waktu produksi', v_index;
      end if;
    else
      v_expires := null;
    end if;

    insert into public.inv_stock_batches (
      product_id, location_id, produced_at, expires_at,
      initial_qty, remaining_qty, created_by
    ) values (
      v_pid, p_location_id, v_produced, v_expires,
      v_qty, v_qty, v_user
    )
    returning id into v_batch_id;

    insert into public.inv_stock_movements (
      batch_id, product_id, location_id, movement_type, quantity,
      occurred_at, reference_type, reference_id, created_by
    ) values (
      v_batch_id, v_pid, p_location_id, 'production_in'::public.inv_stock_movement_type, v_qty,
      v_produced, 'production', v_batch_id, v_user
    );

    v_ids := array_append(v_ids, v_batch_id);
  end loop;

  return v_ids;
end;
$$;

revoke all on function public.fn_inv_record_production_batch(uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.fn_inv_record_production_batch(uuid, timestamptz, jsonb) to authenticated;

-- ---------- 3. STOK MASUK NON-PERISHABLE -----------------------------

create or replace function public.fn_inv_record_stock_entry(
  p_product_id  uuid,
  p_location_id uuid,
  p_quantity    integer,
  p_entered_at  timestamptz default now(),
  p_notes       text default null
) returns uuid
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  v_perishable boolean;
  v_batch_id   uuid;
  v_notes      text := nullif(trim(coalesce(p_notes, '')), '');
  v_entered    timestamptz := coalesce(p_entered_at, now());
  v_user       uuid := auth.uid();
begin
  if not private.is_super_admin() then
    raise exception 'Hanya Super Admin yang bisa mencatat stok masuk';
  end if;

  if p_quantity is null or p_quantity < 1 then
    raise exception 'Kuantitas harus bilangan bulat >= 1';
  end if;

  if not exists (
    select 1
      from public.outlets
     where id = p_location_id
       and is_active = true
  ) then
    raise exception 'Lokasi tidak ditemukan atau tidak aktif';
  end if;

  select is_perishable
    into v_perishable
    from public.inv_products
   where id = p_product_id
     and is_active = true;

  if v_perishable is null then
    raise exception 'Produk tidak ditemukan atau tidak aktif';
  end if;
  if v_perishable then
    raise exception 'Untuk produk perishable, gunakan tab Catat Produksi';
  end if;

  insert into public.inv_stock_batches (
    product_id, location_id, produced_at, expires_at,
    initial_qty, remaining_qty, notes, created_by
  ) values (
    p_product_id, p_location_id, v_entered, null,
    p_quantity, p_quantity, v_notes, v_user
  )
  returning id into v_batch_id;

  insert into public.inv_stock_movements (
    batch_id, product_id, location_id, movement_type, quantity,
    occurred_at, reference_type, reference_id, notes, created_by
  ) values (
    v_batch_id, p_product_id, p_location_id, 'entry_in'::public.inv_stock_movement_type, p_quantity,
    v_entered, 'entry', v_batch_id, v_notes, v_user
  );

  return v_batch_id;
end;
$$;

revoke all on function public.fn_inv_record_stock_entry(uuid, uuid, integer, timestamptz, text) from public, anon;
grant execute on function public.fn_inv_record_stock_entry(uuid, uuid, integer, timestamptz, text) to authenticated;

-- ---------- 4. EDIT QTY PRODUKSI -------------------------------------

create or replace function public.fn_inv_update_production_qty(
  p_batch_id uuid,
  p_new_qty  integer,
  p_reason   text default null
) returns void
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  v_old_qty       integer;
  v_remaining     integer;
  v_used_qty      integer;
  v_diff          integer;
  v_product_id    uuid;
  v_location_id   uuid;
  v_reason        text := nullif(trim(coalesce(p_reason, '')), '');
  v_user          uuid := auth.uid();
  v_movement_type public.inv_stock_movement_type;
begin
  if not private.is_super_admin() then
    raise exception 'Hanya Super Admin yang bisa mengubah qty produksi';
  end if;

  if p_new_qty is null or p_new_qty < 1 then
    raise exception 'Kuantitas baru harus bilangan bulat >= 1';
  end if;

  select initial_qty, remaining_qty, product_id, location_id
    into v_old_qty, v_remaining, v_product_id, v_location_id
    from public.inv_stock_batches
   where id = p_batch_id
     for update;

  if v_old_qty is null then
    raise exception 'Batch tidak ditemukan';
  end if;

  if exists (
    select 1
      from public.inv_stock_movements
     where (batch_id = p_batch_id or reference_id = p_batch_id)
       and reference_type = 'production_void'
  ) then
    raise exception 'Batch yang sudah dibatalkan tidak dapat diubah';
  end if;

  v_used_qty := v_old_qty - v_remaining;

  if p_new_qty < v_used_qty then
    raise exception 'Qty baru (%) tidak boleh kurang dari qty yang sudah terpakai (%)', p_new_qty, v_used_qty;
  end if;

  v_diff := p_new_qty - v_old_qty;

  update public.inv_stock_batches
     set initial_qty = p_new_qty,
         remaining_qty = remaining_qty + v_diff,
         notes = coalesce(v_reason, notes)
   where id = p_batch_id;

  if v_diff <> 0 then
    v_movement_type := case
      when v_diff > 0 then 'adjustment_in'::public.inv_stock_movement_type
      else 'adjustment_out'::public.inv_stock_movement_type
    end;

    insert into public.inv_stock_movements (
      batch_id, product_id, location_id, movement_type, quantity,
      occurred_at, reference_type, reference_id, notes, created_by
    ) values (
      p_batch_id, v_product_id, v_location_id, v_movement_type, abs(v_diff),
      now(), 'production_edit', p_batch_id,
      coalesce(v_reason, format('Penyesuaian qty produksi: %s -> %s', v_old_qty, p_new_qty)),
      v_user
    );
  end if;
end;
$$;

revoke all on function public.fn_inv_update_production_qty(uuid, integer, text) from public, anon;
grant execute on function public.fn_inv_update_production_qty(uuid, integer, text) to authenticated;

-- ---------- 5. VOID / BATALKAN PRODUKSI ------------------------------

create or replace function public.fn_inv_void_production(
  p_batch_id uuid,
  p_reason   text default null
) returns void
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  v_remaining   integer;
  v_product_id  uuid;
  v_location_id uuid;
  v_reason      text := nullif(trim(coalesce(p_reason, '')), '');
  v_user        uuid := auth.uid();
begin
  if not private.is_super_admin() then
    raise exception 'Hanya Super Admin yang bisa membatalkan produksi';
  end if;

  select remaining_qty, product_id, location_id
    into v_remaining, v_product_id, v_location_id
    from public.inv_stock_batches
   where id = p_batch_id
     for update;

  if v_remaining is null then
    raise exception 'Batch tidak ditemukan';
  end if;

  if exists (
    select 1
      from public.inv_stock_movements mv
     where mv.batch_id = p_batch_id
       and mv.reference_type = 'production_void'
  ) then
    raise exception 'Batch produksi sudah dibatalkan sebelumnya';
  end if;

  if exists (
    select 1
      from public.inv_transfer_items ti
      join public.inv_transfers t on t.id = ti.transfer_id
     where ti.source_batch_id = p_batch_id
       and t.status in ('pending', 'in_transit')
  ) then
    raise exception 'Batch masih memiliki transfer pending atau in-transit — batalkan transfer terlebih dahulu';
  end if;

  if v_remaining <= 0 then
    raise exception 'Batch sudah habis';
  end if;

  update public.inv_stock_batches
     set remaining_qty = 0,
         notes = coalesce(v_reason, notes)
   where id = p_batch_id;

  insert into public.inv_stock_movements (
    batch_id, product_id, location_id, movement_type, quantity,
    occurred_at, reference_type, reference_id, notes, created_by
  ) values (
    p_batch_id, v_product_id, v_location_id, 'adjustment_out'::public.inv_stock_movement_type, v_remaining,
    now(), 'production_void', p_batch_id,
    coalesce(v_reason, 'Produksi dihapus / dibatalkan'),
    v_user
  );
end;
$$;

revoke all on function public.fn_inv_void_production(uuid, text) from public, anon;
grant execute on function public.fn_inv_void_production(uuid, text) to authenticated;

-- ---------- 6. FORECAST INPUTS (AUDIT ROUND-2 HARDENED) --------------

create or replace function public.fn_inv_production_forecast_inputs(
  p_target_date   date,
  p_shift         text,
  p_lookback_days integer default 56
) returns jsonb
language plpgsql
security invoker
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
begin
  if not private.is_super_admin() then
    raise exception 'Hanya Super Admin yang dapat melihat rencana produksi';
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
    'baselines', v_baselines
  );
end;
$$;

revoke all on function public.fn_inv_production_forecast_inputs(date, text, integer) from public, anon;
grant execute on function public.fn_inv_production_forecast_inputs(date, text, integer) to authenticated;

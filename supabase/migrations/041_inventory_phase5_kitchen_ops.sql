-- =====================================================================
-- 041_inventory_phase5_kitchen_ops.sql
-- Paket 1: Akses Operasional Central Kitchen (PRO) & Transfer Massal
-- dari Rencana Produksi secara atomik.
-- =====================================================================

-- ---------- 1. PERBARUI SELECT RLS UNTUK AKUN PRO --------------------

drop policy if exists "inv_settings_select" on public.inv_settings;
create policy "inv_settings_select" on public.inv_settings for select
  to authenticated
  using (
    (select private.is_super_admin())
    or (select private.is_central_kitchen_user())
  );

drop policy if exists "inv_forecast_baselines_select" on public.inv_forecast_baselines;
create policy "inv_forecast_baselines_select" on public.inv_forecast_baselines for select
  to authenticated
  using (
    (select private.is_super_admin())
    or (select private.is_central_kitchen_user())
  );

-- ---------- 2. CATAT PRODUKSI (ADMIN + PRO LOKASI SENDIRI) -----------

create or replace function public.fn_inv_record_production_batch(
  p_location_id uuid,
  p_produced_at timestamptz,
  p_items       jsonb
) returns uuid[]
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user       uuid := auth.uid();
  v_is_admin   boolean;
  v_is_pro     boolean;
  v_loc_type   text;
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
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  v_is_admin := private.is_super_admin();
  v_is_pro := private.is_central_kitchen_user();

  if not (v_is_admin or v_is_pro) then
    raise exception 'Hanya Super Admin atau akun Central Kitchen (PRO) yang bisa mencatat produksi';
  end if;

  if not v_is_admin and p_location_id is distinct from private.my_outlet_id() then
    raise exception 'Akun produksi hanya dapat mencatat di lokasi sendiri';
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

-- ---------- 3. STOK MASUK NON-PERISHABLE (ADMIN + PRO SENDIRI) -------

create or replace function public.fn_inv_record_stock_entry(
  p_product_id  uuid,
  p_location_id uuid,
  p_quantity    integer,
  p_entered_at  timestamptz default now(),
  p_notes       text default null
) returns uuid
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user       uuid := auth.uid();
  v_is_admin   boolean;
  v_is_pro     boolean;
  v_perishable boolean;
  v_batch_id   uuid;
  v_notes      text := nullif(trim(coalesce(p_notes, '')), '');
  v_entered    timestamptz := coalesce(p_entered_at, now());
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  v_is_admin := private.is_super_admin();
  v_is_pro := private.is_central_kitchen_user();

  if not (v_is_admin or v_is_pro) then
    raise exception 'Hanya Super Admin atau akun Central Kitchen (PRO) yang bisa mencatat stok masuk';
  end if;

  if not v_is_admin and p_location_id is distinct from private.my_outlet_id() then
    raise exception 'Akun produksi hanya dapat mencatat stok masuk di lokasi sendiri';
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

-- ---------- 4. FORECAST INPUTS (ADMIN + PRO, SECURITY DEFINER) -------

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

-- ---------- 5. RPC TRANSFER MASSAL 2-ARAH (PENDING, FEFO) ------------

create or replace function public.fn_inv_create_transfers_bulk(
  p_from_location_id uuid,
  p_notes            text,
  p_transfers        jsonb
) returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user        uuid := auth.uid();
  v_is_admin    boolean;
  v_is_pro      boolean;
  v_now         timestamptz := now();
  v_today       date := (v_now at time zone 'Asia/Jakarta')::date;
  v_from_code   text;
  v_from_type   text;
  v_to_id       uuid;
  v_to_code     text;
  v_lock_key    bigint;
  v_seq         integer;
  v_code        text;
  v_transfer_id uuid;
  v_tr_elem     jsonb;
  v_item_elem   jsonb;
  v_pid         uuid;
  v_qty_num     numeric;
  v_qty         integer;
  v_need_left   integer;
  v_avail       integer;
  v_take        integer;
  v_prod_name   text;
  v_batch       record;
  v_pids        uuid[] := array[]::uuid[];
  v_item_count  integer;
  v_total_qty   integer;
  v_created     jsonb := '[]'::jsonb;
  v_notes       text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  v_is_admin := private.is_super_admin();
  v_is_pro := private.is_central_kitchen_user();

  if not (v_is_admin or v_is_pro) then
    raise exception 'Hanya Super Admin atau akun Central Kitchen (PRO) yang dapat membuat transfer massal';
  end if;

  if not v_is_admin and p_from_location_id is distinct from private.my_outlet_id() then
    raise exception 'Akun produksi hanya dapat mengirim transfer dari lokasi sendiri';
  end if;

  if p_from_location_id is null then
    raise exception 'Lokasi asal wajib diisi';
  end if;

  select
    coalesce(nullif(trim(code), ''), nullif(upper(left(regexp_replace(name, '[^a-zA-Z0-9]', '', 'g'), 3)), ''), 'PRO'),
    location_type
    into v_from_code, v_from_type
    from public.outlets
   where id = p_from_location_id
     and is_active = true;

  if v_from_code is null then
    raise exception 'Lokasi asal tidak ditemukan atau tidak aktif';
  end if;
  if v_from_type <> 'central_kitchen' then
    raise exception 'Transfer massal hanya diperbolehkan dari Central Kitchen / Produksi';
  end if;

  if p_transfers is null or jsonb_typeof(p_transfers) <> 'array' or jsonb_array_length(p_transfers) = 0 then
    raise exception 'Minimal satu tujuan transfer wajib diisi';
  end if;

  select coalesce(array_agg(distinct (it->>'product_id')::uuid), array[]::uuid[])
    into v_pids
    from jsonb_array_elements(p_transfers) tr,
         jsonb_array_elements(coalesce(tr->'items', '[]'::jsonb)) it
   where nullif(trim(coalesce(it->>'product_id', '')), '') is not null
     and coalesce(nullif(trim(coalesce(it->>'quantity', '')), '')::numeric, 0) > 0;

  if array_length(v_pids, 1) is null then
    raise exception 'Tidak ada item dengan kuantitas > 0 untuk ditransfer';
  end if;

  -- Lock seluruh batch aktif non-expired PRO untuk produk terlibat (anti-race)
  perform 1
    from public.inv_stock_batches
   where location_id = p_from_location_id
     and product_id = any(v_pids)
     and remaining_qty > 0
     and (expires_at is null or expires_at > v_now)
   order by product_id, expires_at asc nulls last, produced_at asc, created_at asc, id
   for update;

  for v_tr_elem in select * from jsonb_array_elements(p_transfers)
  loop
    v_to_id := nullif(trim(coalesce(v_tr_elem->>'to_location_id', '')), '')::uuid;
    if v_to_id is null then
      raise exception 'Tujuan transfer tidak valid';
    end if;
    if v_to_id = p_from_location_id then
      raise exception 'Lokasi asal dan tujuan harus berbeda';
    end if;

    if jsonb_typeof(coalesce(v_tr_elem->'items', '[]'::jsonb)) <> 'array' then
      raise exception 'Daftar item transfer tidak valid';
    end if;

    -- Lewati outlet tanpa item positif
    if not exists (
      select 1
        from jsonb_array_elements(v_tr_elem->'items') it
       where coalesce(nullif(trim(coalesce(it->>'quantity', '')), '')::numeric, 0) > 0
    ) then
      continue;
    end if;

    select coalesce(nullif(trim(code), ''), nullif(upper(left(regexp_replace(name, '[^a-zA-Z0-9]', '', 'g'), 3)), ''), 'LOC')
      into v_to_code
      from public.outlets
     where id = v_to_id
       and is_active = true;

    if v_to_code is null then
      raise exception 'Lokasi tujuan tidak ditemukan atau tidak aktif';
    end if;

    v_lock_key := hashtextextended(
      v_from_code || '>' || v_to_code || '>' || to_char(v_today, 'YYYYMMDD'),
      0
    );
    perform pg_advisory_xact_lock(v_lock_key);

    select count(*) + 1
      into v_seq
      from public.inv_transfers
     where from_location_id = p_from_location_id
       and to_location_id   = v_to_id
       and (created_at at time zone 'Asia/Jakarta')::date = v_today;

    v_code := 'TR-' || v_from_code || '-' || v_to_code || '-' ||
              v_seq::text || '-' || to_char(v_today, 'YYYY-MM-DD');

    insert into public.inv_transfers (
      code, from_location_id, to_location_id, mode, status, notes, created_by
    ) values (
      v_code, p_from_location_id, v_to_id, 'two_way', 'pending', v_notes, v_user
    )
    returning id into v_transfer_id;

    v_item_count := 0;
    v_total_qty := 0;

    for v_item_elem in
      select it
        from jsonb_array_elements(v_tr_elem->'items') it
       order by (it->>'product_id')::uuid
    loop
      v_pid := nullif(trim(coalesce(v_item_elem->>'product_id', '')), '')::uuid;
      v_qty_num := nullif(trim(coalesce(v_item_elem->>'quantity', '')), '')::numeric;

      if v_qty_num is null or v_qty_num <= 0 then
        continue;
      end if;
      if v_qty_num <> trunc(v_qty_num) then
        raise exception 'Kuantitas item transfer harus bilangan bulat';
      end if;
      v_qty := v_qty_num::integer;

      select name into v_prod_name
        from public.inv_products
       where id = v_pid
         and is_active = true;

      if v_prod_name is null then
        raise exception 'Produk tidak ditemukan atau tidak aktif';
      end if;

      select coalesce(sum(remaining_qty), 0)::integer
        into v_avail
        from public.inv_stock_batches
       where location_id = p_from_location_id
         and product_id = v_pid
         and remaining_qty > 0
         and (expires_at is null or expires_at > v_now);

      if v_avail < v_qty then
        raise exception 'Stok PRO untuk % tidak mencukupi (tersedia %, diminta %)',
          v_prod_name, v_avail, v_qty;
      end if;

      v_need_left := v_qty;

      for v_batch in
        select id, remaining_qty
          from public.inv_stock_batches
         where location_id = p_from_location_id
           and product_id = v_pid
           and remaining_qty > 0
           and (expires_at is null or expires_at > v_now)
         order by expires_at asc nulls last, produced_at asc, created_at asc, id
      loop
        exit when v_need_left <= 0;
        v_take := least(v_batch.remaining_qty, v_need_left);

        update public.inv_stock_batches
           set remaining_qty = remaining_qty - v_take
         where id = v_batch.id;

        insert into public.inv_stock_movements (
          batch_id, product_id, location_id, movement_type, quantity,
          occurred_at, reference_type, reference_id, notes, created_by
        ) values (
          v_batch.id, v_pid, p_from_location_id,
          'transfer_out', v_take, v_now, 'transfer', v_transfer_id,
          'Transfer ' || v_code, v_user
        );

        insert into public.inv_transfer_items (
          transfer_id, source_batch_id, product_id, quantity, destination_batch_id
        ) values (
          v_transfer_id, v_batch.id, v_pid, v_take, null
        );

        v_need_left := v_need_left - v_take;
      end loop;

      v_item_count := v_item_count + 1;
      v_total_qty := v_total_qty + v_qty;
    end loop;

    v_created := v_created || jsonb_build_array(
      jsonb_build_object(
        'transfer_id', v_transfer_id,
        'code', v_code,
        'to_location_id', v_to_id,
        'item_count', v_item_count,
        'total_qty', v_total_qty
      )
    );
  end loop;

  if jsonb_array_length(v_created) = 0 then
    raise exception 'Tidak ada transfer yang dibuat karena seluruh qty bernilai 0';
  end if;

  return jsonb_build_object('created', v_created);
end;
$$;

revoke all on function public.fn_inv_create_transfers_bulk(uuid, text, jsonb) from public, anon;
grant execute on function public.fn_inv_create_transfers_bulk(uuid, text, jsonb) to authenticated;

-- =====================================================================
-- 045_inventory_audit_hardening.sql
-- Audit Hardening Paket A & B:
--   1. Indeks performa (movement_type, occurred_at desc)
--   2. Perluas source inv_stockout_events (auto_disposal, auto_opname)
--   3. Fix bug batch expired di fn_inv_sync_online_order + isolasi loop
--      auto-sync fn_inv_sync_pending_online_orders_for_outlet
--   4. Tolak transfer batch expired di fn_inv_create_transfer &
--      fn_inv_update_transfer_items
--   5. Perketat izin edit ongkir pasca-received di
--      fn_inv_update_transfer_shipping
--   6. Cleanup stockout palsu saat void sale/online resync + auto-open
--      stockout saat disposal/opname membuat stok 0
--   7. Optimasi single-scan CTE MATERIALIZED di
--      fn_inv_waste_valuation_report
--   8. Policy DELETE RLS pada inv_transfer_loss_photos
-- =====================================================================

-- ---------- 1. INDEKS PERFORMA ---------------------------------------

create index if not exists idx_inv_movements_type_occurred
  on public.inv_stock_movements (movement_type, occurred_at desc);

-- ---------- 2. PERLUAS SOURCE inv_stockout_events --------------------

do $$
declare
  v_con text;
begin
  for v_con in
    select c.conname
      from pg_constraint c
      join pg_class t on t.oid = c.conrelid
      join pg_namespace n on n.oid = t.relnamespace
     where n.nspname = 'public'
       and t.relname = 'inv_stockout_events'
       and c.contype = 'c'
       and pg_get_constraintdef(c.oid) ilike '%source%'
  loop
    execute format('alter table public.inv_stockout_events drop constraint if exists %I', v_con);
  end loop;
end $$;

alter table public.inv_stockout_events
  add constraint inv_stockout_events_source_check
  check (source in ('auto_sale', 'auto_online', 'auto_disposal', 'auto_opname', 'manual'));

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
      case
        when p_source in ('auto_sale', 'auto_online', 'auto_disposal', 'auto_opname', 'manual')
          then p_source
        else 'auto_sale'
      end,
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

-- ---------- 3. DELETE RLS POLICY FOTO BUKTI SUSUT --------------------

drop policy if exists "inv_transfer_loss_photos_delete" on public.inv_transfer_loss_photos;
create policy "inv_transfer_loss_photos_delete" on public.inv_transfer_loss_photos for delete
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or uploaded_by = (select auth.uid())
    )
  );

-- ---------- 4. FIX #6: DISPOSAL & OPNAME AUTO-OPEN STOCKOUT ----------

create or replace function public.fn_inv_record_disposal(
  p_product_id     uuid,
  p_location_id    uuid,
  p_quantity       integer,
  p_movement_type  public.inv_stock_movement_type,
  p_batch_id       uuid default null,
  p_notes          text default null,
  p_occurred_at    timestamptz default now()
) returns integer
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user        uuid := auth.uid();
  v_role        text;
  v_user_outlet uuid;
  v_occurred_at timestamptz;
  v_total       integer := 0;
  v_line        public.inv_stock_deduction_line;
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

  if p_location_id is null or not exists (
    select 1 from public.outlets where id = p_location_id and is_active = true
  ) then
    raise exception 'Lokasi tidak ditemukan atau tidak aktif';
  end if;

  if v_role is distinct from 'super_admin' and v_user_outlet is distinct from p_location_id then
    raise exception 'Anda hanya bisa mencatat disposal di lokasi sendiri';
  end if;

  if p_movement_type not in (
    'expired_out',
    'damage_out',
    'compliment_out',
    'tester_out',
    'adjustment_out'
  ) then
    raise exception 'Jenis pengeluaran bukan disposal yang valid';
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Kuantitas harus bilangan bulat > 0';
  end if;

  v_occurred_at := case
    when v_role = 'super_admin' then coalesce(p_occurred_at, now())
    else now()
  end;

  for v_line in
    select * from public._inv_deduct_stock_fefo(
      p_product_id,
      p_location_id,
      p_quantity,
      p_movement_type,
      p_batch_id,
      'disposal',
      null,
      v_occurred_at,
      nullif(trim(coalesce(p_notes, '')), '')
    )
  loop
    v_total := v_total + v_line.quantity_taken;
  end loop;

  perform public._inv_sync_stockout_state(
    p_location_id, p_product_id, v_occurred_at, 'auto_disposal', v_user
  );

  return v_total;
end;
$$;

revoke all on function public.fn_inv_record_disposal(
  uuid, uuid, integer, public.inv_stock_movement_type, uuid, text, timestamptz
) from public, anon;
grant execute on function public.fn_inv_record_disposal(
  uuid, uuid, integer, public.inv_stock_movement_type, uuid, text, timestamptz
) to authenticated;

create or replace function public.fn_inv_record_stock_opname(
  p_location_id  uuid,
  p_items        jsonb,
  p_notes        text default null,
  p_occurred_at  timestamptz default now()
) returns uuid
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user        uuid := auth.uid();
  v_role        text;
  v_user_outlet uuid;
  v_now         timestamptz;
  v_opname_id   uuid;
  v_item        jsonb;
  v_pid         uuid;
  v_phys_num    numeric;
  v_phys        integer;
  v_system_qty  integer;
  v_variance    integer;
  v_item_note   text;
  v_batch_id    uuid;
  v_seen_pids   uuid[] := array[]::uuid[];
  v_sorted      record;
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

  if v_role is distinct from 'super_admin' and v_user_outlet is distinct from p_location_id then
    raise exception 'Anda hanya bisa mencatat stock opname untuk lokasi sendiri';
  end if;

  v_now := case
    when v_role = 'super_admin' then coalesce(p_occurred_at, now())
    else now()
  end;

  if p_location_id is null or not exists (
    select 1 from public.outlets where id = p_location_id and is_active = true
  ) then
    raise exception 'Lokasi tidak ditemukan atau tidak aktif';
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Minimal satu produk harus diisi untuk stock opname';
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_pid := nullif(trim(coalesce(v_item->>'product_id', '')), '')::uuid;
    if v_pid is null then
      raise exception 'product_id wajib diisi pada setiap item';
    end if;
    if v_pid = any(v_seen_pids) then
      raise exception 'Produk duplikat dalam satu stock opname tidak diizinkan';
    end if;
    v_seen_pids := array_append(v_seen_pids, v_pid);

    if not exists (
      select 1 from public.inv_products where id = v_pid and is_active = true
    ) then
      raise exception 'Produk stok tidak ditemukan atau tidak aktif';
    end if;

    v_phys_num := nullif(trim(coalesce(v_item->>'physical_qty', '')), '')::numeric;
    if v_phys_num is null or v_phys_num < 0 or v_phys_num <> trunc(v_phys_num) then
      raise exception 'Stok fisik harus bilangan bulat >= 0';
    end if;
  end loop;

  perform 1
    from public.inv_stock_batches
   where location_id = p_location_id
     and product_id = any(v_seen_pids)
     and remaining_qty > 0
   order by product_id, id
   for update;

  insert into public.inv_stock_opnames (
    location_id, occurred_at, notes, created_by
  ) values (
    p_location_id, v_now, nullif(trim(coalesce(p_notes, '')), ''), v_user
  )
  returning id into v_opname_id;

  for v_sorted in
    select
      (elem->>'product_id')::uuid as product_id,
      trunc((elem->>'physical_qty')::numeric)::integer as physical_qty,
      nullif(trim(coalesce(elem->>'notes', '')), '') as item_notes
    from jsonb_array_elements(p_items) as elem
    order by (elem->>'product_id')::uuid
  loop
    v_pid := v_sorted.product_id;
    v_phys := v_sorted.physical_qty;

    select coalesce(sum(remaining_qty), 0)::integer
      into v_system_qty
      from public.inv_stock_batches
     where product_id = v_pid
       and location_id = p_location_id
       and remaining_qty > 0;

    v_variance := v_phys - v_system_qty;

    v_item_note := coalesce(
      v_sorted.item_notes,
      nullif(trim(coalesce(p_notes, '')), ''),
      'Stock Opname (' || v_system_qty || ' -> ' || v_phys || ')'
    );

    insert into public.inv_stock_opname_items (
      opname_id, product_id, system_qty, physical_qty, variance, notes
    ) values (
      v_opname_id, v_pid, v_system_qty, v_phys, v_variance, v_sorted.item_notes
    );

    if v_variance > 0 then
      insert into public.inv_stock_batches (
        product_id, location_id, produced_at, expires_at,
        initial_qty, remaining_qty, notes, created_by
      ) values (
        v_pid, p_location_id, v_now, null,
        v_variance, v_variance, v_item_note, v_user
      )
      returning id into v_batch_id;

      insert into public.inv_stock_movements (
        batch_id, product_id, location_id, movement_type, quantity,
        occurred_at, reference_type, reference_id, notes, created_by
      ) values (
        v_batch_id, v_pid, p_location_id, 'adjustment_in'::public.inv_stock_movement_type,
        v_variance, v_now, 'stock_opname', v_opname_id, v_item_note, v_user
      );
    elsif v_variance < 0 then
      perform public._inv_deduct_stock_fefo(
        p_product_id     => v_pid,
        p_location_id    => p_location_id,
        p_quantity       => abs(v_variance),
        p_movement_type  => 'adjustment_out'::public.inv_stock_movement_type,
        p_batch_id       => null,
        p_reference_type => 'stock_opname',
        p_reference_id   => v_opname_id,
        p_occurred_at    => v_now,
        p_notes          => v_item_note
      );

      perform public._inv_sync_stockout_state(
        p_location_id, v_pid, v_now, 'auto_opname', v_user
      );
    end if;
  end loop;

  return v_opname_id;
end;
$$;

revoke all on function public.fn_inv_record_stock_opname(uuid, jsonb, text, timestamptz)
  from public, anon;
grant execute on function public.fn_inv_record_stock_opname(uuid, jsonb, text, timestamptz)
  to authenticated;

-- ---------- 5. FIX #6: VOID SALE & ONLINE VOID CLEANUP STOCKOUT ------

create or replace function public.fn_inv_void_sale(
  p_sale_id uuid,
  p_reason  text default null
) returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user            uuid := auth.uid();
  v_role            text;
  v_user_outlet     uuid;
  v_now             timestamptz := now();
  v_location_id     uuid;
  v_created_by      uuid;
  v_occurred_at     timestamptz;
  v_voided_at       timestamptz;
  v_mv              record;
  v_is_voided_batch boolean;
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak ada session aktif';
  end if;

  select role, outlet_id
    into v_role, v_user_outlet
    from public.profiles
   where id = v_user
     and is_active = true;

  if not found or v_role is null then
    raise exception 'Profil tidak ditemukan atau tidak aktif';
  end if;

  select location_id, created_by, occurred_at, voided_at
    into v_location_id, v_created_by, v_occurred_at, v_voided_at
    from public.inv_sales
   where id = p_sale_id
   for update;

  if v_location_id is null then
    raise exception 'Transaksi penjualan stok tidak ditemukan';
  end if;

  if v_role is distinct from 'super_admin' then
    if v_created_by is distinct from v_user
       or v_location_id is distinct from v_user_outlet
       or (v_occurred_at at time zone 'Asia/Jakarta')::date
          <> (v_now at time zone 'Asia/Jakarta')::date
    then
      raise exception 'Tidak diizinkan membatalkan transaksi ini (bukan milik Anda atau bukan hari yang sama)';
    end if;
  end if;

  if v_voided_at is not null then
    return;
  end if;

  update public.inv_sales
     set voided_at   = v_now,
         voided_by   = v_user,
         void_reason = nullif(trim(coalesce(p_reason, '')), '')
   where id = p_sale_id;

  for v_mv in
    select id, batch_id, product_id, location_id, quantity, occurred_at
      from public.inv_stock_movements
     where reference_type = 'sale'
       and reference_id   = p_sale_id
       and movement_type  = 'sale_out'
     order by batch_id, id
  loop
    delete from public.inv_stockout_events
     where location_id = v_mv.location_id
       and product_id  = v_mv.product_id
       and restocked_at is null
       and source in ('auto_sale', 'auto_online')
       and abs(extract(epoch from (stocked_out_at - v_occurred_at))) <= 60;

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
      v_now, 'sale_void', p_sale_id,
      coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Pembatalan transaksi')
        || case when v_is_voided_batch then ' (batch sudah di-void, stok tidak dipulihkan)' else '' end,
      v_user
    );

    if v_is_voided_batch then
      insert into public.inv_stock_movements (
        batch_id, product_id, location_id, movement_type, quantity,
        occurred_at, reference_type, reference_id, notes, created_by
      ) values (
        v_mv.batch_id, v_mv.product_id, v_mv.location_id,
        'adjustment_out', v_mv.quantity,
        v_now, 'production_void', p_sale_id,
        'Penyesuaian void penjualan pada batch produksi yang sudah di-void',
        v_user
      );
    end if;
  end loop;
end;
$$;

revoke all on function public.fn_inv_void_sale(uuid, text) from public, anon;
grant execute on function public.fn_inv_void_sale(uuid, text) to authenticated;

create or replace function public.fn_inv_void_online_order_stock(
  p_order_id uuid,
  p_reason   text default 'Transaksi online dihapus'
) returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user            uuid := auth.uid();
  v_is_admin        boolean;
  v_my_outlet       uuid;
  v_now             timestamptz := now();
  v_sale            record;
  v_mv              record;
  v_is_voided_batch boolean;
  v_reason          text := coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Transaksi online dihapus');
begin
  if v_user is null or not private.is_active_user() then
    raise exception 'Tidak terotentikasi atau profil tidak aktif';
  end if;

  if p_order_id is null then
    raise exception 'ID order wajib diisi';
  end if;

  v_is_admin := private.is_super_admin();
  v_my_outlet := private.my_outlet_id();

  select id, location_id, occurred_at
    into v_sale
    from public.inv_sales
   where source_order_id = p_order_id
     and voided_at is null
     for update;

  if v_sale.id is not null then
    if not v_is_admin and v_sale.location_id is distinct from v_my_outlet then
      raise exception 'Anda hanya bisa membatalkan stok order untuk outlet sendiri';
    end if;

    update public.inv_sales
       set voided_at   = v_now,
           voided_by   = v_user,
           void_reason = v_reason
     where id = v_sale.id;

    for v_mv in
      select id, batch_id, product_id, location_id, quantity
        from public.inv_stock_movements
       where reference_type = 'sale'
         and reference_id   = v_sale.id
         and movement_type  = 'sale_out'
       order by batch_id, id
    loop
      delete from public.inv_stockout_events
       where location_id = v_mv.location_id
         and product_id  = v_mv.product_id
         and restocked_at is null
         and source in ('auto_sale', 'auto_online')
         and abs(extract(epoch from (stocked_out_at - v_sale.occurred_at))) <= 60;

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
        v_now, 'sale_void', v_sale.id,
        v_reason || case when v_is_voided_batch then ' (batch sudah di-void, stok tidak dipulihkan)' else '' end,
        v_user
      );

      if v_is_voided_batch then
        insert into public.inv_stock_movements (
          batch_id, product_id, location_id, movement_type, quantity,
          occurred_at, reference_type, reference_id, notes, created_by
        ) values (
          v_mv.batch_id, v_mv.product_id, v_mv.location_id,
          'adjustment_out', v_mv.quantity,
          v_now, 'production_void', v_sale.id,
          'Penyesuaian void order online pada batch produksi yang sudah di-void',
          v_user
        );
      end if;
    end loop;
  end if;

  delete from public.inv_order_sync_status
   where order_id = p_order_id;
end;
$$;

revoke all on function public.fn_inv_void_online_order_stock(uuid, text) from public, anon;
grant execute on function public.fn_inv_void_online_order_stock(uuid, text) to authenticated;

-- ---------- 6. FIX #1: FILTER EXPIRED DI ONLINE ORDER SYNC -----------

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
  v_effective_at    timestamptz;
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

  v_effective_at := coalesce(v_tx_date, v_now);

  select id, location_id, occurred_at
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
      delete from public.inv_stockout_events
       where location_id = v_mv.location_id
         and product_id  = v_mv.product_id
         and restocked_at is null
         and source in ('auto_sale', 'auto_online')
         and abs(extract(epoch from (stocked_out_at - v_existing_sale.occurred_at))) <= 60;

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
     and (b.expires_at is null or b.expires_at > v_effective_at)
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
       and b.remaining_qty > 0
       and (b.expires_at is null or b.expires_at > v_effective_at);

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
      v_effective_at,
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
        p_occurred_at    => v_effective_at,
        p_notes          => v_notes
      );

      perform public._inv_sync_stockout_state(
        v_outlet_id,
        (v_ded_elem->>'product_id')::uuid,
        v_effective_at,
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
    begin
      v_res := public.fn_inv_sync_online_order(v_rec.order_id);
      v_status := v_res->>'status';
      if v_status = 'synced' then
        v_synced := v_synced + 1;
      elsif v_status = 'partial' then
        v_partial := v_partial + 1;
      elsif v_status = 'pending_stock' then
        v_pending := v_pending + 1;
      end if;
    exception when others then
      v_pending := v_pending + 1;
    end;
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

-- ---------- 7. FIX #2: BLOKIR TRANSFER BATCH EXPIRED -----------------

create or replace function public.fn_inv_create_transfer(
  p_from_location_id uuid,
  p_to_location_id   uuid,
  p_mode             public.inv_transfer_mode,
  p_notes            text,
  p_items            jsonb
) returns uuid
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user        uuid := auth.uid();
  v_role        text;
  v_user_outlet uuid;
  v_now         timestamptz := now();
  v_today       date := (v_now at time zone 'Asia/Jakarta')::date;
  v_from_code   text;
  v_to_code     text;
  v_lock_key    bigint;
  v_seq         integer;
  v_code        text;
  v_transfer_id uuid;
  v_item        jsonb;
  v_batch       record;
  v_qty_num     numeric;
  v_qty         integer;
  v_dest_batch  uuid;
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

  if p_from_location_id is null or p_to_location_id is null then
    raise exception 'Lokasi asal dan tujuan wajib diisi';
  end if;
  if p_from_location_id = p_to_location_id then
    raise exception 'Lokasi asal dan tujuan harus berbeda';
  end if;
  if p_mode is null then
    raise exception 'Mode transfer wajib diisi';
  end if;
  if p_mode = 'one_way' and v_role is distinct from 'super_admin' then
    raise exception 'Hanya Super Admin yang dapat membuat transfer langsung (one-way)';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Minimal satu item transfer wajib diisi';
  end if;
  if v_role is distinct from 'super_admin' and v_user_outlet is distinct from p_from_location_id then
    raise exception 'Anda hanya bisa transfer dari lokasi sendiri';
  end if;

  select coalesce(nullif(trim(code), ''), nullif(upper(left(regexp_replace(name, '[^a-zA-Z0-9]', '', 'g'), 3)), ''), 'LOC')
    into v_from_code
    from public.outlets
   where id = p_from_location_id and is_active = true;

  select coalesce(nullif(trim(code), ''), nullif(upper(left(regexp_replace(name, '[^a-zA-Z0-9]', '', 'g'), 3)), ''), 'LOC')
    into v_to_code
    from public.outlets
   where id = p_to_location_id and is_active = true;

  if v_from_code is null or v_to_code is null then
    raise exception 'Lokasi asal atau tujuan tidak ditemukan atau tidak aktif';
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
     and to_location_id   = p_to_location_id
     and (created_at at time zone 'Asia/Jakarta')::date = v_today;

  v_code := 'TR-' || v_from_code || '-' || v_to_code || '-' ||
            v_seq::text || '-' || to_char(v_today, 'YYYY-MM-DD');

  insert into public.inv_transfers (
    code, from_location_id, to_location_id, mode, status, notes,
    created_by, shipped_at, received_at
  ) values (
    v_code,
    p_from_location_id,
    p_to_location_id,
    p_mode,
    case when p_mode = 'one_way' then 'received'::public.inv_transfer_status
         else 'pending'::public.inv_transfer_status end,
    nullif(trim(coalesce(p_notes, '')), ''),
    v_user,
    case when p_mode = 'one_way' then v_now else null end,
    case when p_mode = 'one_way' then v_now else null end
  )
  returning id into v_transfer_id;

  for v_item in
    select elem
      from jsonb_array_elements(p_items) elem
     order by (elem->>'source_batch_id')::uuid
  loop
    v_qty_num := nullif(trim(coalesce(v_item->>'quantity', '')), '')::numeric;
    if v_qty_num is null or v_qty_num <= 0 or v_qty_num <> trunc(v_qty_num) then
      raise exception 'Kuantitas item transfer harus bilangan bulat >= 1';
    end if;
    v_qty := v_qty_num::integer;

    select *
      into v_batch
      from public.inv_stock_batches
     where id = (v_item->>'source_batch_id')::uuid
     for update;

    if v_batch.id is null then
      raise exception 'Batch sumber tidak ditemukan';
    end if;
    if v_batch.location_id <> p_from_location_id then
      raise exception 'Batch tidak berada di lokasi asal';
    end if;
    if v_batch.expires_at is not null and v_batch.expires_at <= v_now then
      raise exception 'Batch sudah kedaluwarsa dan tidak dapat ditransfer';
    end if;
    if v_batch.remaining_qty < v_qty then
      raise exception 'Stok batch hanya % unit', v_batch.remaining_qty;
    end if;

    update public.inv_stock_batches
       set remaining_qty = remaining_qty - v_qty
     where id = v_batch.id;

    insert into public.inv_stock_movements (
      batch_id, product_id, location_id, movement_type, quantity,
      occurred_at, reference_type, reference_id, notes, created_by
    ) values (
      v_batch.id, v_batch.product_id, p_from_location_id,
      'transfer_out', v_qty, v_now, 'transfer', v_transfer_id,
      'Transfer ' || v_code, v_user
    );

    insert into public.inv_transfer_items (
      transfer_id, source_batch_id, product_id, quantity, destination_batch_id
    ) values (
      v_transfer_id, v_batch.id, v_batch.product_id, v_qty, null
    );

    if p_mode = 'one_way' then
      insert into public.inv_stock_batches (
        product_id, location_id, produced_at, expires_at,
        initial_qty, remaining_qty, source_batch_id, notes, created_by
      ) values (
        v_batch.product_id, p_to_location_id,
        v_batch.produced_at, v_batch.expires_at,
        v_qty, v_qty, v_batch.id,
        'Hasil transfer ' || v_code, v_user
      )
      returning id into v_dest_batch;

      insert into public.inv_stock_movements (
        batch_id, product_id, location_id, movement_type, quantity,
        occurred_at, reference_type, reference_id, notes, created_by
      ) values (
        v_dest_batch, v_batch.product_id, p_to_location_id,
        'transfer_in', v_qty, v_now, 'transfer', v_transfer_id,
        'Transfer ' || v_code, v_user
      );

      update public.inv_transfer_items
         set destination_batch_id = v_dest_batch,
             received_qty = v_qty
       where transfer_id = v_transfer_id
         and source_batch_id = v_batch.id
         and destination_batch_id is null;
    end if;
  end loop;

  return v_transfer_id;
end;
$$;

revoke all on function public.fn_inv_create_transfer(
  uuid, uuid, public.inv_transfer_mode, text, jsonb
) from public, anon;
grant execute on function public.fn_inv_create_transfer(
  uuid, uuid, public.inv_transfer_mode, text, jsonb
) to authenticated;

create or replace function public.fn_inv_update_transfer_items(
  p_transfer_id uuid,
  p_items       jsonb
) returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user        uuid := auth.uid();
  v_role        text;
  v_user_outlet uuid;
  v_now         timestamptz := now();
  v_t           record;
  v_old         record;
  v_new         jsonb;
  v_src         record;
  v_qty_num     numeric;
  v_qty         integer;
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

  select *
    into v_t
    from public.inv_transfers
   where id = p_transfer_id
   for update;

  if v_t.id is null then
    raise exception 'Transfer tidak ditemukan';
  end if;
  if v_t.status <> 'pending' then
    raise exception 'Hanya transfer berstatus pending yang dapat diedit';
  end if;
  if v_role is distinct from 'super_admin' and v_user_outlet is distinct from v_t.from_location_id then
    raise exception 'Hanya pengirim yang bisa mengedit transfer';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Minimal satu item transfer wajib diisi';
  end if;

  for v_old in
    select *
      from public.inv_transfer_items
     where transfer_id = p_transfer_id
     order by source_batch_id, id
  loop
    if exists (
      select 1
        from public.inv_stock_movements mv
       where mv.batch_id = v_old.source_batch_id
         and mv.reference_type = 'production_void'
    ) then
      raise exception 'Batch sumber sudah di-void; item transfer tidak dapat diubah';
    end if;

    update public.inv_stock_batches
       set remaining_qty = remaining_qty + v_old.quantity
     where id = v_old.source_batch_id;
  end loop;

  delete from public.inv_stock_movements
   where reference_type = 'transfer'
     and reference_id   = p_transfer_id
     and movement_type  = 'transfer_out';

  delete from public.inv_transfer_items
   where transfer_id = p_transfer_id;

  for v_new in
    select elem
      from jsonb_array_elements(p_items) elem
     order by (elem->>'source_batch_id')::uuid
  loop
    v_qty_num := nullif(trim(coalesce(v_new->>'quantity', '')), '')::numeric;
    if v_qty_num is null or v_qty_num <= 0 or v_qty_num <> trunc(v_qty_num) then
      raise exception 'Kuantitas item harus bilangan bulat >= 1';
    end if;
    v_qty := v_qty_num::integer;

    select *
      into v_src
      from public.inv_stock_batches
     where id = (v_new->>'source_batch_id')::uuid
     for update;

    if v_src.id is null then
      raise exception 'Batch sumber tidak ditemukan';
    end if;
    if v_src.location_id <> v_t.from_location_id then
      raise exception 'Batch tidak berada di lokasi asal transfer';
    end if;
    if v_src.expires_at is not null and v_src.expires_at <= v_now then
      raise exception 'Batch sudah kedaluwarsa dan tidak dapat ditransfer';
    end if;
    if v_src.remaining_qty < v_qty then
      raise exception 'Stok batch hanya % unit', v_src.remaining_qty;
    end if;

    update public.inv_stock_batches
       set remaining_qty = remaining_qty - v_qty
     where id = v_src.id;

    insert into public.inv_stock_movements (
      batch_id, product_id, location_id, movement_type, quantity,
      occurred_at, reference_type, reference_id, notes, created_by
    ) values (
      v_src.id, v_src.product_id, v_t.from_location_id,
      'transfer_out', v_qty, v_t.created_at, 'transfer', p_transfer_id,
      'Edit transfer ' || v_t.code, v_user
    );

    insert into public.inv_transfer_items (
      transfer_id, source_batch_id, product_id, quantity, destination_batch_id
    ) values (
      p_transfer_id, v_src.id, v_src.product_id, v_qty, null
    );
  end loop;
end;
$$;

revoke all on function public.fn_inv_update_transfer_items(uuid, jsonb) from public, anon;
grant execute on function public.fn_inv_update_transfer_items(uuid, jsonb) to authenticated;

-- ---------- 8. FIX #4: PERKETAT EDIT ONGKIR PASCA-RECEIVED ------------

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
  v_today_wib   date := (now() at time zone 'Asia/Jakarta')::date;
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

  if v_role is distinct from 'super_admin' then
    if v_t.status = 'in_transit' then
      if v_user_outlet is distinct from v_t.from_location_id
         and v_user_outlet is distinct from v_t.to_location_id
      then
        raise exception 'Anda tidak berwenang mengubah info pengiriman transfer ini';
      end if;
    else
      if v_user_outlet is distinct from v_t.from_location_id
         or v_t.received_at is null
         or (v_t.received_at at time zone 'Asia/Jakarta')::date <> v_today_wib
      then
        raise exception 'Info ongkir untuk transfer yang sudah selesai hanya dapat diubah oleh Super Admin atau pengirim di hari yang sama';
      end if;
    end if;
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

-- ---------- 9. FIX #9: SINGLE-SCAN CTE fn_inv_waste_valuation_report -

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
  v_rev_total  numeric := 0;
  v_result     jsonb;
begin
  if auth.uid() is null or not private.is_super_admin() then
    raise exception 'Hanya Super Admin yang dapat melihat valuasi kerugian waste';
  end if;

  if p_from is null or p_to is null or p_to < p_from then
    raise exception 'Rentang tanggal tidak valid';
  end if;

  v_start := (p_from::timestamp at time zone v_tz);
  v_end   := (((p_to + 1)::timestamp) at time zone v_tz);

  select coalesce(sum(qty * initial_price), 0)::numeric
    into v_rev_total
    from public.transactions
   where transaction_date >= v_start
     and transaction_date < v_end
     and coalesce(is_fake, false) = false
     and (p_location_id is null or outlet_id = p_location_id);

  with waste_rows as materialized (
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
  ),
  totals as (
    select
      coalesce(sum(quantity), 0)::integer as total_qty,
      round(coalesce(sum(loss_value), 0)::numeric, 0) as total_val
    from waste_rows
  ),
  by_cat as (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'movement_type', movement_type,
        'qty', qty_sum,
        'value', val_sum
      ) order by val_sum desc, qty_sum desc
    ), '[]'::jsonb) as data
    from (
      select movement_type, sum(quantity)::integer as qty_sum, round(sum(loss_value), 0) as val_sum
      from waste_rows
      group by movement_type
    ) c
  ),
  by_outlet as (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'location_id', location_id,
        'location_code', location_code,
        'location_name', location_name,
        'qty', qty_sum,
        'value', val_sum
      ) order by val_sum desc, qty_sum desc
    ), '[]'::jsonb) as data
    from (
      select location_id, location_code, location_name,
             sum(quantity)::integer as qty_sum, round(sum(loss_value), 0) as val_sum
      from waste_rows
      group by location_id, location_code, location_name
    ) ol
  ),
  top_prod as (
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
    ), '[]'::jsonb) as data
    from (
      select product_id, sku, product_name, unit, unit_hpp,
             sum(quantity)::integer as qty_sum, round(sum(loss_value), 0) as val_sum
      from waste_rows
      group by product_id, sku, product_name, unit, unit_hpp
      order by val_sum desc, qty_sum desc
      limit 10
    ) tp
  )
  select jsonb_build_object(
    'total_qty', t.total_qty,
    'total_value', t.total_val,
    'revenue_total', round(v_rev_total, 0),
    'waste_pct_of_revenue', case when v_rev_total > 0 then round((t.total_val / v_rev_total) * 100, 2) else 0 end,
    'by_category', bc.data,
    'by_outlet', bo.data,
    'top_products', tp.data
  )
  into v_result
  from totals t, by_cat bc, by_outlet bo, top_prod tp;

  return v_result;
end;
$$;

revoke all on function public.fn_inv_waste_valuation_report(date, date, uuid) from public, anon;
grant execute on function public.fn_inv_waste_valuation_report(date, date, uuid) to authenticated;

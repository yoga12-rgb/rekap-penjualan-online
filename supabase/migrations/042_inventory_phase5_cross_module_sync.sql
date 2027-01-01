-- =====================================================================
-- 042_inventory_phase5_cross_module_sync.sql
-- Paket 2: Integrasi Lintas Modul (Transaksi Online & Berita Acara <-> Stok)
--   1. Auto-link 5 SKU tersisa ke product_variants (BOX2/4/12, SIS, SIT)
--   2. Tracking sinkronisasi order online (inv_sales.source_order_id + inv_order_sync_status)
--   3. Tracking disposal stok Berita Acara di product_statements
--   4. 3 RPC: fn_inv_void_online_order_stock, fn_inv_sync_online_order,
--      fn_inv_apply_statement_disposal
-- =====================================================================

-- ---------- 1. AUTO-LINK 5 SKU KE product_variants -------------------

update public.inv_products ip
   set variant_id = pv.id
  from public.product_variants pv
 where ip.variant_id is null
   and (
     (upper(trim(ip.sku)) = 'BOX2'  and upper(trim(pv.name)) = 'BOX (ISI 2)')
     or (upper(trim(ip.sku)) = 'BOX4'  and upper(trim(pv.name)) = 'BOX (ISI 4)')
     or (upper(trim(ip.sku)) = 'BOX12' and upper(trim(pv.name)) = 'BOX (ISI 12)')
     or (upper(trim(ip.sku)) = 'SIS'   and upper(trim(pv.name)) = 'SIS100')
     or (upper(trim(ip.sku)) = 'SIT'   and upper(trim(pv.name)) = 'SIT100')
   );

-- ---------- 2. SCHEMA TRACKING ---------------------------------------

alter table public.inv_sales
  add column if not exists source_order_id uuid;

create unique index if not exists idx_inv_sales_active_source_order
  on public.inv_sales(source_order_id)
  where source_order_id is not null and voided_at is null;

create index if not exists idx_inv_sales_source_order
  on public.inv_sales(source_order_id)
  where source_order_id is not null;

create table if not exists public.inv_order_sync_status (
  order_id      uuid primary key,
  outlet_id     uuid not null references public.outlets(id) on delete cascade,
  status        text not null check (status in ('synced', 'partial', 'pending_stock', 'skipped_fake', 'unmapped')),
  inv_sale_id   uuid references public.inv_sales(id) on delete set null,
  missing_items jsonb not null default '[]'::jsonb,
  synced_at     timestamptz not null default now()
);

create index if not exists idx_inv_order_sync_outlet_status
  on public.inv_order_sync_status(outlet_id, status);

alter table public.inv_order_sync_status enable row level security;

drop policy if exists "inv_order_sync_status_select" on public.inv_order_sync_status;
create policy "inv_order_sync_status_select" on public.inv_order_sync_status for select
  to authenticated
  using (
    (select private.is_active_user())
    and (
      (select private.is_super_admin())
      or outlet_id = (select private.my_outlet_id())
    )
  );

alter table public.product_statements
  add column if not exists stock_disposal_status text not null default 'none'
    check (stock_disposal_status in ('none', 'deducted', 'partial', 'skipped')),
  add column if not exists stock_disposal_summary jsonb,
  add column if not exists stock_disposal_at timestamptz;

-- ---------- 3. RPC VOID STOK ORDER ONLINE ----------------------------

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

  select id, location_id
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

-- ---------- 4. RPC SINKRONISASI STOK ORDER ONLINE --------------------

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

  -- Ambil ringkasan order dari tabel transactions
  select
    count(*)::integer,
    max(outlet_id::text)::uuid,
    min(transaction_date),
    max(order_number),
    bool_or(coalesce(is_fake, false))
    into v_row_count, v_outlet_id, v_tx_date, v_order_number, v_is_fake
    from public.transactions
   where order_id = p_order_id;

  -- Jika order tidak ditemukan, void stok lama (jika ada) lalu hapus status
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

  -- Void penjualan stok lama untuk order ini agar edit / re-sync idempoten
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

  -- Fake order hanya kirim box kosong -> tidak boleh memotong stok varian apa pun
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

  -- Lock seluruh batch aktif outlet untuk produk yang ter-map pada order ini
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
      location_id, occurred_at, notes, created_by, source_order_id
    ) values (
      v_outlet_id, coalesce(v_tx_date, v_now), v_notes, v_user, p_order_id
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

-- ---------- 5. RPC DISPOSAL OTOMATIS BERITA ACARA --------------------

create or replace function public.fn_inv_apply_statement_disposal(
  p_statement_id uuid,
  p_mode         text default 'available'
) returns jsonb
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user          uuid := auth.uid();
  v_now           timestamptz := now();
  v_stmt          record;
  v_cat_name      text;
  v_movement_type public.inv_stock_movement_type;
  v_item          record;
  v_avail         integer;
  v_take          integer;
  v_shortage      integer;
  v_total_ded     integer := 0;
  v_total_short   integer := 0;
  v_mapped_count  integer := 0;
  v_items_summary jsonb := '[]'::jsonb;
  v_status        text;
  v_summary       jsonb;
  v_notes         text;
begin
  if v_user is null or not private.is_super_admin() then
    raise exception 'Hanya Super Admin yang dapat memproses disposal stok Berita Acara';
  end if;

  if p_mode not in ('available', 'skip') then
    raise exception 'Mode disposal tidak valid (harus available atau skip)';
  end if;

  select *
    into v_stmt
    from public.product_statements
   where id = p_statement_id
     for update;

  if v_stmt.id is null then
    raise exception 'Berita Acara tidak ditemukan';
  end if;
  if v_stmt.status <> 'approved' then
    raise exception 'Berita Acara harus berstatus Disetujui SPV terlebih dahulu';
  end if;

  -- Idempoten: jika sudah pernah dipotong, kembalikan ringkasan lama
  if v_stmt.stock_disposal_status in ('deducted', 'partial') then
    return coalesce(v_stmt.stock_disposal_summary, '{}'::jsonb);
  end if;

  if p_mode = 'skip' then
    v_summary := jsonb_build_object(
      'status', 'skipped',
      'movement_type', null,
      'items', '[]'::jsonb
    );
    update public.product_statements
       set stock_disposal_status = 'skipped',
           stock_disposal_summary = v_summary,
           stock_disposal_at = v_now
     where id = p_statement_id;
    return v_summary;
  end if;

  select name into v_cat_name
    from public.product_statement_categories
   where id = v_stmt.category_id;

  v_movement_type := case
    when lower(coalesce(v_cat_name, '')) ~ '(compliment|review)' then 'compliment_out'::public.inv_stock_movement_type
    when lower(coalesce(v_cat_name, '')) ~ '(expired|kedaluwarsa)' then 'expired_out'::public.inv_stock_movement_type
    when lower(coalesce(v_cat_name, '')) ~ '(rusak|hama|cacat)' then 'damage_out'::public.inv_stock_movement_type
    else 'adjustment_out'::public.inv_stock_movement_type
  end;

  v_notes := 'Berita Acara ' || coalesce('#' || nullif(trim(coalesce(v_stmt.statement_number, '')), ''), left(p_statement_id::text, 8));

  perform 1
    from public.inv_stock_batches b
   where b.location_id = v_stmt.outlet_id
     and b.remaining_qty > 0
     and b.product_id in (
       select ip.id
         from public.product_statement_items si
         join public.inv_products ip
           on ip.variant_id = si.product_variant_id
          and ip.is_active = true
        where si.statement_id = p_statement_id
          and si.product_variant_id is not null
     )
   order by b.product_id, b.expires_at asc nulls last, b.produced_at asc, b.created_at asc, b.id
   for update;

  for v_item in
    select
      ip.id as product_id,
      ip.sku,
      ip.name,
      sum(si.qty)::integer as needed_qty
    from public.product_statement_items si
    join public.inv_products ip
      on ip.variant_id = si.product_variant_id
     and ip.is_active = true
   where si.statement_id = p_statement_id
     and si.product_variant_id is not null
   group by ip.id, ip.sku, ip.name
   order by ip.id
  loop
    v_mapped_count := v_mapped_count + 1;

    select coalesce(sum(b.remaining_qty), 0)::integer
      into v_avail
      from public.inv_stock_batches b
     where b.location_id = v_stmt.outlet_id
       and b.product_id = v_item.product_id
       and b.remaining_qty > 0;

    v_take := least(v_item.needed_qty, v_avail);
    v_shortage := v_item.needed_qty - v_take;

    if v_take > 0 then
      perform public._inv_deduct_stock_fefo(
        p_product_id     => v_item.product_id,
        p_location_id    => v_stmt.outlet_id,
        p_quantity       => v_take,
        p_movement_type  => v_movement_type,
        p_batch_id       => null,
        p_reference_type => 'statement',
        p_reference_id   => p_statement_id,
        p_occurred_at    => v_now,
        p_notes          => v_notes
      );
    end if;

    v_total_ded := v_total_ded + v_take;
    v_total_short := v_total_short + v_shortage;

    v_items_summary := v_items_summary || jsonb_build_array(
      jsonb_build_object(
        'product_id', v_item.product_id,
        'sku', v_item.sku,
        'name', v_item.name,
        'needed', v_item.needed_qty,
        'deducted', v_take,
        'shortage', v_shortage
      )
    );
  end loop;

  if v_mapped_count = 0 then
    v_status := 'skipped';
  elsif v_total_short = 0 then
    v_status := 'deducted';
  else
    v_status := 'partial';
  end if;

  v_summary := jsonb_build_object(
    'status', v_status,
    'movement_type', v_movement_type,
    'total_deducted', v_total_ded,
    'total_shortage', v_total_short,
    'items', v_items_summary
  );

  update public.product_statements
     set stock_disposal_status = v_status,
         stock_disposal_summary = v_summary,
         stock_disposal_at = v_now
   where id = p_statement_id;

  return v_summary;
end;
$$;

revoke all on function public.fn_inv_apply_statement_disposal(uuid, text) from public, anon;
grant execute on function public.fn_inv_apply_statement_disposal(uuid, text) to authenticated;

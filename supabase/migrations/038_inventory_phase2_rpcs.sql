-- =====================================================================
-- 038_inventory_phase2_rpcs.sql
-- Fase 2 Integrasi Inventori & Produksi (Rajaklana Ops)
-- RPC operasional: disposal, penjualan FEFO + void, transfer 1/2 arah
-- (terima parsial, tolak, batal, edit pending) dengan hardened guards.
-- =====================================================================

-- ---------- 1. CASE-INSENSITIVE UNIQUE INDEXES -----------------------

create unique index if not exists idx_outlets_code_ci
  on public.outlets (lower(code))
  where code is not null;

create unique index if not exists idx_inv_products_sku_ci
  on public.inv_products (lower(sku));

create unique index if not exists idx_inv_categories_code_ci
  on public.inv_categories (lower(code));

-- ---------- 2. COMPOSITE TYPE HASIL PEMOTONGAN STOK ------------------

do $$
begin
  if not exists (
    select 1
      from pg_type t
      join pg_namespace n on n.oid = t.typnamespace
     where n.nspname = 'public'
       and t.typname = 'inv_stock_deduction_line'
  ) then
    create type public.inv_stock_deduction_line as (
      batch_id       uuid,
      quantity_taken integer,
      movement_id    uuid
    );
  end if;
end $$;

-- ---------- 3. HELPER INTERNAL: FEFO DEDUCTION -----------------------

create or replace function public._inv_deduct_stock_fefo(
  p_product_id     uuid,
  p_location_id    uuid,
  p_quantity       integer,
  p_movement_type  public.inv_stock_movement_type,
  p_batch_id       uuid default null,
  p_reference_type text default null,
  p_reference_id   uuid default null,
  p_occurred_at    timestamptz default now(),
  p_notes          text default null
) returns setof public.inv_stock_deduction_line
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  v_remaining    integer := p_quantity;
  v_user         uuid := auth.uid();
  v_take         integer;
  v_batch        record;
  v_movement     uuid;
  v_total        integer;
  v_occurred_at  timestamptz := coalesce(p_occurred_at, now());
  v_is_sale      boolean := (p_movement_type = 'sale_out');
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Kuantitas harus bilangan bulat > 0';
  end if;

  if p_movement_type not in (
    'sale_out',
    'expired_out',
    'damage_out',
    'compliment_out',
    'tester_out',
    'adjustment_out'
  ) then
    raise exception 'Movement type % tidak diizinkan untuk pemotongan stok', p_movement_type;
  end if;

  select coalesce(sum(remaining_qty), 0)::integer
    into v_total
    from public.inv_stock_batches
   where product_id  = p_product_id
     and location_id = p_location_id
     and remaining_qty > 0
     and (not v_is_sale or expires_at is null or expires_at > v_occurred_at);

  if v_total < p_quantity then
    if v_is_sale then
      raise exception 'Stok layak jual tidak cukup. Tersedia (belum expired): %, diminta: %', v_total, p_quantity;
    end if;
    raise exception 'Stok tidak cukup. Tersedia: %, diminta: %', v_total, p_quantity;
  end if;

  if p_batch_id is not null then
    select *
      into v_batch
      from public.inv_stock_batches
     where id = p_batch_id
       and product_id = p_product_id
       and location_id = p_location_id
     for update;

    if v_batch.id is null then
      raise exception 'Batch tidak ditemukan untuk produk atau lokasi tersebut';
    end if;
    if v_is_sale and v_batch.expires_at is not null and v_batch.expires_at <= v_occurred_at then
      raise exception 'Batch sudah kedaluwarsa dan tidak dapat dijual';
    end if;
    if v_batch.remaining_qty < p_quantity then
      raise exception 'Batch hanya tersisa % unit', v_batch.remaining_qty;
    end if;

    update public.inv_stock_batches
       set remaining_qty = remaining_qty - p_quantity
     where id = v_batch.id;

    insert into public.inv_stock_movements (
      batch_id, product_id, location_id, movement_type, quantity,
      occurred_at, reference_type, reference_id, notes, created_by
    ) values (
      v_batch.id, p_product_id, p_location_id, p_movement_type, p_quantity,
      v_occurred_at, p_reference_type, p_reference_id, p_notes, v_user
    )
    returning id into v_movement;

    return next (v_batch.id, p_quantity, v_movement)::public.inv_stock_deduction_line;
    return;
  end if;

  for v_batch in
    select id, remaining_qty
      from public.inv_stock_batches
     where product_id  = p_product_id
       and location_id = p_location_id
       and remaining_qty > 0
       and (not v_is_sale or expires_at is null or expires_at > v_occurred_at)
     order by expires_at asc nulls last, produced_at asc, created_at asc, id asc
     for update
  loop
    exit when v_remaining <= 0;

    v_take := least(v_remaining, v_batch.remaining_qty);

    update public.inv_stock_batches
       set remaining_qty = remaining_qty - v_take
     where id = v_batch.id;

    insert into public.inv_stock_movements (
      batch_id, product_id, location_id, movement_type, quantity,
      occurred_at, reference_type, reference_id, notes, created_by
    ) values (
      v_batch.id, p_product_id, p_location_id, p_movement_type, v_take,
      v_occurred_at, p_reference_type, p_reference_id, p_notes, v_user
    )
    returning id into v_movement;

    v_remaining := v_remaining - v_take;
    return next (v_batch.id, v_take, v_movement)::public.inv_stock_deduction_line;
  end loop;

  if v_remaining > 0 then
    if v_is_sale then
      raise exception 'Stok layak jual tidak cukup setelah FEFO scan (sisa %)', v_remaining;
    end if;
    raise exception 'Stok tidak cukup setelah FEFO scan (sisa %)', v_remaining;
  end if;

  return;
end;
$$;

revoke all on function public._inv_deduct_stock_fefo(
  uuid, uuid, integer, public.inv_stock_movement_type, uuid, text, uuid, timestamptz, text
) from public, anon, authenticated;

-- ---------- 4. HELPER INTERNAL: RESTORE TRANSFER SOURCE --------------

create or replace function public._inv_restore_transfer_source(
  p_transfer_id uuid,
  p_label       text,
  p_user        uuid
) returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_t    record;
  v_item record;
  v_src  record;
begin
  select *
    into v_t
    from public.inv_transfers
   where id = p_transfer_id
   for update;

  if v_t.id is null then
    raise exception 'Transfer tidak ditemukan';
  end if;
  if v_t.status not in ('pending', 'in_transit') then
    raise exception 'Transfer tidak dalam status pending/in-transit';
  end if;

  for v_item in
    select *
      from public.inv_transfer_items
     where transfer_id = p_transfer_id
     order by source_batch_id, id
  loop
    select *
      into v_src
      from public.inv_stock_batches
     where id = v_item.source_batch_id
     for update;

    if v_src.id is null then
      raise exception 'Batch sumber sudah tidak ada — tidak dapat dipulihkan';
    end if;
    if exists (
      select 1
        from public.inv_stock_movements mv
       where mv.batch_id = v_src.id
         and mv.reference_type = 'production_void'
    ) then
      raise exception 'Batch sumber sudah di-void; stok tidak dapat dipulihkan';
    end if;
    if v_src.remaining_qty + v_item.quantity > v_src.initial_qty then
      raise exception 'Pengembalian melebihi initial_qty batch sumber';
    end if;

    update public.inv_stock_batches
       set remaining_qty = remaining_qty + v_item.quantity
     where id = v_src.id;

    insert into public.inv_stock_movements (
      batch_id, product_id, location_id, movement_type, quantity,
      occurred_at, reference_type, reference_id, notes, created_by
    ) values (
      v_src.id, v_item.product_id, v_t.from_location_id,
      'adjustment_in', v_item.quantity, now(),
      'transfer', p_transfer_id,
      p_label || ' ' || v_t.code, p_user
    );
  end loop;
end;
$$;

revoke all on function public._inv_restore_transfer_source(uuid, text, uuid)
  from public, anon, authenticated;

-- ---------- 5. RPC DISPOSAL ------------------------------------------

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
  if v_user is null then
    raise exception 'Tidak terotentikasi';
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

  return v_total;
end;
$$;

revoke all on function public.fn_inv_record_disposal(
  uuid, uuid, integer, public.inv_stock_movement_type, uuid, text, timestamptz
) from public, anon;
grant execute on function public.fn_inv_record_disposal(
  uuid, uuid, integer, public.inv_stock_movement_type, uuid, text, timestamptz
) to authenticated;

-- ---------- 6. RPC PENJUALAN STOK (FEFO + OVERRIDE) ------------------

create or replace function public.fn_inv_record_sale(
  p_location_id uuid,
  p_occurred_at timestamptz,
  p_notes       text,
  p_items       jsonb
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
  v_sale_id     uuid;
  v_item        jsonb;
  v_qty_num     numeric;
  v_qty         integer;
  v_pid         uuid;
  v_override    uuid;
begin
  if v_user is null then
    raise exception 'Tidak terotentikasi';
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

  -- Pre-lock seluruh batch aktif dalam urutan id deterministik (anti-deadlock 40P01)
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

  insert into public.inv_sales (location_id, occurred_at, notes, created_by)
  values (p_location_id, v_occurred_at, nullif(trim(coalesce(p_notes, '')), ''), v_user)
  returning id into v_sale_id;

  for v_item in
    select elem
      from jsonb_array_elements(p_items) as elem
     order by elem->>'product_id', elem->>'override_batch_id' nulls last
  loop
    v_pid := nullif(trim(coalesce(v_item->>'product_id', '')), '')::uuid;
    v_qty_num := nullif(trim(coalesce(v_item->>'quantity', '')), '')::numeric;
    v_override := nullif(trim(coalesce(v_item->>'override_batch_id', '')), '')::uuid;

    if v_pid is null or v_qty_num is null or v_qty_num <= 0 or v_qty_num <> trunc(v_qty_num) then
      raise exception 'Item penjualan tidak valid (kuantitas harus bilangan bulat >= 1)';
    end if;
    v_qty := v_qty_num::integer;

    if not exists (
      select 1 from public.inv_products where id = v_pid and is_active = true
    ) then
      raise exception 'Produk stok tidak ditemukan atau tidak aktif';
    end if;

    insert into public.inv_sale_items (sale_id, product_id, quantity, override_batch_id)
    values (v_sale_id, v_pid, v_qty, v_override);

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
  end loop;

  return v_sale_id;
end;
$$;

revoke all on function public.fn_inv_record_sale(uuid, timestamptz, text, jsonb)
  from public, anon;
grant execute on function public.fn_inv_record_sale(uuid, timestamptz, text, jsonb)
  to authenticated;

-- ---------- 7. RPC VOID PENJUALAN STOK -------------------------------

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
  if v_user is null then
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

-- ---------- 8. RPC CREATE TRANSFER (1-ARAH / 2-ARAH) -----------------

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
  if v_user is null then
    raise exception 'Tidak terotentikasi';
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

-- ---------- 9. RPC SHIP TRANSFER -------------------------------------

create or replace function public.fn_inv_ship_transfer(p_transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user        uuid := auth.uid();
  v_role        text;
  v_user_outlet uuid;
  v_t           record;
begin
  if v_user is null then
    raise exception 'Tidak terotentikasi';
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
         shipped_at = now()
   where id = p_transfer_id;
end;
$$;

revoke all on function public.fn_inv_ship_transfer(uuid) from public, anon;
grant execute on function public.fn_inv_ship_transfer(uuid) to authenticated;

-- ---------- 10. RPC CONFIRM TRANSFER (UTUH / PARSIAL) ----------------

create or replace function public.fn_inv_confirm_transfer(
  p_transfer_id uuid,
  p_items       jsonb default null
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
  v_item        record;
  v_src         record;
  v_dest        uuid;
  v_recv_num    numeric;
  v_received    integer;
  v_loss        integer;
  v_reason      text;
  v_override    jsonb;
  v_item_id     uuid;
  v_item_qty    integer;
  v_seen_ids    uuid[] := array[]::uuid[];
begin
  if v_user is null then
    raise exception 'Tidak terotentikasi';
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
    raise exception 'Transfer one-way tidak perlu konfirmasi';
  end if;
  if v_t.status not in ('pending', 'in_transit') then
    raise exception 'Transfer sudah selesai atau dibatalkan';
  end if;
  if v_role is distinct from 'super_admin' and v_user_outlet is distinct from v_t.to_location_id then
    raise exception 'Hanya lokasi penerima yang bisa konfirmasi';
  end if;
  if not exists (
    select 1 from public.outlets where id = v_t.to_location_id and is_active = true
  ) then
    raise exception 'Lokasi tujuan tidak aktif; aktifkan lokasi atau batalkan transfer';
  end if;

  if p_items is not null and jsonb_typeof(p_items) <> 'array' then
    raise exception 'Format p_items harus array';
  end if;

  if p_items is not null and jsonb_array_length(p_items) > 0 then
    for v_override in select * from jsonb_array_elements(p_items)
    loop
      v_item_id := (v_override->>'item_id')::uuid;
      if v_item_id is null then
        raise exception 'item_id wajib di setiap entry p_items';
      end if;
      if v_item_id = any(v_seen_ids) then
        raise exception 'Duplikat item_id % pada p_items', v_item_id;
      end if;
      v_seen_ids := array_append(v_seen_ids, v_item_id);

      select quantity
        into v_item_qty
        from public.inv_transfer_items
       where id = v_item_id
         and transfer_id = p_transfer_id;

      if v_item_qty is null then
        raise exception 'item_id % bukan milik transfer ini', v_item_id;
      end if;
      if v_override->>'received_qty' is null then
        raise exception 'received_qty wajib diisi untuk setiap entry p_items';
      end if;

      v_recv_num := (v_override->>'received_qty')::numeric;
      if v_recv_num < 0 or v_recv_num <> trunc(v_recv_num) then
        raise exception 'received_qty harus bilangan bulat >= 0';
      end if;
      if v_recv_num > v_item_qty then
        raise exception 'received_qty (%) melebihi quantity kirim (%)', v_recv_num, v_item_qty;
      end if;
    end loop;
  end if;

  for v_item in
    select *
      from public.inv_transfer_items
     where transfer_id = p_transfer_id
     order by id
  loop
    if v_item.destination_batch_id is not null then
      continue;
    end if;

    v_received := null;
    v_reason := null;

    if p_items is not null then
      select (e->>'received_qty')::integer, e->>'loss_reason'
        into v_received, v_reason
        from jsonb_array_elements(p_items) e
       where (e->>'item_id')::uuid = v_item.id
       limit 1;
    end if;

    if v_received is null then
      v_received := v_item.quantity;
      v_reason := null;
    end if;

    v_loss := v_item.quantity - v_received;

    select *
      into v_src
      from public.inv_stock_batches
     where id = v_item.source_batch_id;

    if v_src.id is null then
      raise exception 'Batch sumber pada item transfer tidak ditemukan';
    end if;

    if v_received > 0 then
      insert into public.inv_stock_batches (
        product_id, location_id, produced_at, expires_at,
        initial_qty, remaining_qty, source_batch_id, notes, created_by
      ) values (
        v_item.product_id, v_t.to_location_id,
        v_src.produced_at, v_src.expires_at,
        v_received, v_received, v_src.id,
        'Hasil transfer ' || v_t.code, v_user
      )
      returning id into v_dest;

      insert into public.inv_stock_movements (
        batch_id, product_id, location_id, movement_type, quantity,
        occurred_at, reference_type, reference_id, notes, created_by
      ) values (
        v_dest, v_item.product_id, v_t.to_location_id,
        'transfer_in', v_received, now(),
        'transfer', p_transfer_id,
        'Transfer ' || v_t.code, v_user
      );
    else
      v_dest := null;
    end if;

    if v_loss > 0 then
      insert into public.inv_stock_movements (
        batch_id, product_id, location_id, movement_type, quantity,
        occurred_at, reference_type, reference_id, notes, created_by
      ) values (
        v_src.id, v_item.product_id, v_t.from_location_id,
        'transfer_loss', v_loss, now(),
        'transfer', p_transfer_id,
        coalesce(nullif(trim(coalesce(v_reason, '')), ''), 'Susut transit') || ' — Transfer ' || v_t.code,
        v_user
      );
    end if;

    update public.inv_transfer_items
       set destination_batch_id = v_dest,
           received_qty = v_received,
           loss_reason  = nullif(trim(coalesce(v_reason, '')), '')
     where id = v_item.id;
  end loop;

  update public.inv_transfers
     set status = 'received',
         received_at = now(),
         confirmed_by = v_user,
         shipped_at = coalesce(shipped_at, now())
   where id = p_transfer_id;
end;
$$;

revoke all on function public.fn_inv_confirm_transfer(uuid, jsonb) from public, anon;
grant execute on function public.fn_inv_confirm_transfer(uuid, jsonb) to authenticated;

-- ---------- 11. RPC CANCEL TRANSFER ----------------------------------

create or replace function public.fn_inv_cancel_transfer(p_transfer_id uuid)
returns void
language plpgsql
security definer
set search_path = public, private
as $$
declare
  v_user        uuid := auth.uid();
  v_role        text;
  v_user_outlet uuid;
  v_t           record;
begin
  if v_user is null then
    raise exception 'Tidak terotentikasi';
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
  if v_t.status not in ('pending', 'in_transit') then
    raise exception 'Hanya transfer pending/in-transit yang bisa dibatalkan';
  end if;
  if v_role is distinct from 'super_admin' and v_user_outlet is distinct from v_t.from_location_id then
    raise exception 'Hanya pengirim yang bisa membatalkan';
  end if;

  perform public._inv_restore_transfer_source(p_transfer_id, 'Pembatalan transfer', v_user);

  update public.inv_transfers
     set status = 'cancelled'
   where id = p_transfer_id;
end;
$$;

revoke all on function public.fn_inv_cancel_transfer(uuid) from public, anon;
grant execute on function public.fn_inv_cancel_transfer(uuid) to authenticated;

-- ---------- 12. RPC REJECT TRANSFER ----------------------------------

create or replace function public.fn_inv_reject_transfer(
  p_transfer_id uuid,
  p_reason      text default null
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
  v_clean_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if v_user is null then
    raise exception 'Tidak terotentikasi';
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
    raise exception 'Transfer one-way tidak dapat ditolak';
  end if;
  if v_t.status not in ('pending', 'in_transit') then
    raise exception 'Transfer sudah selesai atau dibatalkan';
  end if;
  if v_role is distinct from 'super_admin' and v_user_outlet is distinct from v_t.to_location_id then
    raise exception 'Hanya lokasi penerima yang bisa menolak';
  end if;

  perform public._inv_restore_transfer_source(p_transfer_id, 'Penolakan transfer', v_user);

  update public.inv_transfers
     set status = 'rejected',
         notes = case
           when v_clean_reason is null then notes
           when coalesce(notes, '') = '' then 'Alasan tolak: ' || v_clean_reason
           else notes || E'\nAlasan tolak: ' || v_clean_reason
         end,
         confirmed_by = v_user
   where id = p_transfer_id;
end;
$$;

revoke all on function public.fn_inv_reject_transfer(uuid, text) from public, anon;
grant execute on function public.fn_inv_reject_transfer(uuid, text) to authenticated;

-- ---------- 13. RPC UPDATE TRANSFER ITEMS (PENDING) ------------------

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
  v_t           record;
  v_old         record;
  v_new         jsonb;
  v_src         record;
  v_qty_num     numeric;
  v_qty         integer;
begin
  if v_user is null then
    raise exception 'Tidak terotentikasi';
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

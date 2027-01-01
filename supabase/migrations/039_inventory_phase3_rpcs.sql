-- =====================================================================
-- 039_inventory_phase3_rpcs.sql
-- Fase 3 Integrasi Inventori & Produksi (Rajaklana Ops)
-- RPC opname stok, laporan EOD/WA (termasuk historis & cross-day void),
-- matriks stok harian, dan drilldown sel matriks.
-- =====================================================================

-- ---------- 1. COMPOSITE TYPE MATRIKS STOK -----------------------------

do $$
begin
  if not exists (
    select 1
      from pg_type t
      join pg_namespace n on n.oid = t.typnamespace
     where n.nspname = 'public'
       and t.typname = 'inv_matrix_row'
  ) then
    create type public.inv_matrix_row as (
      product_id     uuid,
      sku            text,
      product_name   text,
      unit           text,
      is_perishable  boolean,
      location_id    uuid,
      location_code  text,
      location_name  text,
      opening        integer,
      produced_in    integer,
      entered_in     integer,
      transfer_in    integer,
      transfer_out   integer,
      sold           integer,
      expired_out    integer,
      damage_out     integer,
      adjustment_in  integer,
      adjustment_out integer,
      closing        integer,
      compliment_out integer,
      tester_out     integer,
      transfer_loss  integer
    );
  end if;
end $$;

-- ---------- 2. RPC STOCK OPNAME --------------------------------------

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
    end if;
  end loop;

  return v_opname_id;
end;
$$;

revoke all on function public.fn_inv_record_stock_opname(uuid, jsonb, text, timestamptz)
  from public, anon;
grant execute on function public.fn_inv_record_stock_opname(uuid, jsonb, text, timestamptz)
  to authenticated;

-- ---------- 3. RPC LAPORAN EOD / WA ----------------------------------

create or replace function public.fn_inv_eod_report(
  p_location_id uuid,
  p_date        date
) returns jsonb
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  v_tz       text := 'Asia/Jakarta';
  v_today    date := (now() at time zone v_tz)::date;
  v_start    timestamptz;
  v_end      timestamptz;
  v_sold     jsonb;
  v_stock    jsonb;
  v_disposal jsonb;
begin
  if p_location_id is null or p_date is null then
    raise exception 'Lokasi dan tanggal wajib diisi';
  end if;

  v_start := (p_date::timestamp at time zone v_tz);
  v_end   := ((p_date + 1)::timestamp at time zone v_tz);

  select coalesce(jsonb_agg(j order by sort_ord asc, prod_name asc), '[]'::jsonb)
    into v_sold
  from (
    select p.sort_order as sort_ord,
           p.name as prod_name,
           jsonb_build_object(
             'product_id', m.product_id,
             'sku',  p.sku,
             'name', p.name,
             'unit', p.unit,
             'quantity', sum(m.quantity)::integer
           ) as j
      from public.inv_stock_movements m
      join public.inv_products p on p.id = m.product_id
      join public.inv_sales s on s.id = m.reference_id
                             and m.reference_type = 'sale'
     where m.location_id = p_location_id
       and m.movement_type = 'sale_out'
       and s.voided_at is null
       and m.occurred_at >= v_start
       and m.occurred_at <  v_end
     group by m.product_id, p.sku, p.name, p.unit, p.sort_order
     having sum(m.quantity) > 0
  ) s;

  select coalesce(
           jsonb_object_agg(category, items)
             filter (where items is not null),
           '{}'::jsonb
         )
    into v_disposal
  from (
    select category,
           coalesce(jsonb_agg(j order by sort_ord asc, prod_name asc), '[]'::jsonb) as items
      from (
        select case m.movement_type
                 when 'expired_out'    then 'expired'
                 when 'damage_out'     then 'damage'
                 when 'compliment_out' then 'compliment'
                 when 'tester_out'     then 'tester'
                 when 'adjustment_out' then 'adjustment'
               end as category,
               p.sort_order as sort_ord,
               p.name as prod_name,
               jsonb_build_object(
                 'product_id', m.product_id,
                 'sku',  p.sku,
                 'name', p.name,
                 'unit', p.unit,
                 'quantity', sum(m.quantity)::integer
               ) as j
          from public.inv_stock_movements m
          join public.inv_products p on p.id = m.product_id
         where m.location_id = p_location_id
           and m.movement_type in (
             'expired_out', 'damage_out', 'compliment_out',
             'tester_out', 'adjustment_out'
           )
           and m.occurred_at >= v_start
           and m.occurred_at <  v_end
         group by m.movement_type, m.product_id, p.sku, p.name, p.unit, p.sort_order
      ) per_movement
     group by category
  ) per_cat;

  if p_date >= v_today then
    with batch_dates as (
      select b.product_id, p.sku, p.name, p.unit, p.sort_order,
             (b.produced_at at time zone v_tz)::date as batch_date,
             sum(b.remaining_qty)::integer as qty
        from public.inv_stock_batches b
        join public.inv_products p on p.id = b.product_id
       where b.location_id = p_location_id
         and b.remaining_qty > 0
       group by b.product_id, p.sku, p.name, p.unit, p.sort_order, batch_date
    ),
    per_product as (
      select product_id, sku, name, unit, sort_order,
             sum(qty)::integer as total,
             jsonb_agg(
               jsonb_build_object('date', batch_date, 'qty', qty)
               order by batch_date desc
             ) as batches
        from batch_dates
       group by product_id, sku, name, unit, sort_order
    )
    select coalesce(jsonb_agg(
             jsonb_build_object(
               'product_id', product_id,
               'sku',  sku,
               'name', name,
               'unit', unit,
               'total', total,
               'batches', batches
             ) order by sort_order asc, name asc
           ), '[]'::jsonb)
      into v_stock
    from per_product;
  else
    with batch_as_of as (
      select m.batch_id,
             m.product_id,
             coalesce(
               (b.produced_at at time zone v_tz)::date,
               (min(m.occurred_at) at time zone v_tz)::date
             ) as batch_date,
             sum(case
                   when m.movement_type in (
                     'production_in', 'entry_in', 'transfer_in', 'adjustment_in', 'sale_void'
                   ) then m.quantity
                   when m.movement_type in (
                     'sale_out', 'expired_out', 'damage_out', 'compliment_out',
                     'tester_out', 'adjustment_out', 'transfer_out'
                   ) then -m.quantity
                   else 0
                 end)::integer as qty
        from public.inv_stock_movements m
        left join public.inv_stock_batches b on b.id = m.batch_id
       where m.location_id = p_location_id
         and (
           m.occurred_at < v_end
           or (
             m.reference_type in ('sale_void', 'production_void')
             and exists (
               select 1
                 from public.inv_sales s
                where s.id = m.reference_id
                  and s.occurred_at < v_end
             )
           )
         )
       group by m.batch_id, m.product_id, b.produced_at
      having sum(case
                   when m.movement_type in (
                     'production_in', 'entry_in', 'transfer_in', 'adjustment_in', 'sale_void'
                   ) then m.quantity
                   when m.movement_type in (
                     'sale_out', 'expired_out', 'damage_out', 'compliment_out',
                     'tester_out', 'adjustment_out', 'transfer_out'
                   ) then -m.quantity
                   else 0
                 end) > 0
    ),
    batch_dates as (
      select ba.product_id, p.sku, p.name, p.unit, p.sort_order,
             ba.batch_date,
             sum(ba.qty)::integer as qty
        from batch_as_of ba
        join public.inv_products p on p.id = ba.product_id
       group by ba.product_id, p.sku, p.name, p.unit, p.sort_order, ba.batch_date
    ),
    per_product as (
      select product_id, sku, name, unit, sort_order,
             sum(qty)::integer as total,
             jsonb_agg(
               jsonb_build_object('date', batch_date, 'qty', qty)
               order by batch_date desc
             ) as batches
        from batch_dates
       group by product_id, sku, name, unit, sort_order
    )
    select coalesce(jsonb_agg(
             jsonb_build_object(
               'product_id', product_id,
               'sku',  sku,
               'name', name,
               'unit', unit,
               'total', total,
               'batches', batches
             ) order by sort_order asc, name asc
           ), '[]'::jsonb)
      into v_stock
    from per_product;
  end if;

  return jsonb_build_object(
    'sold', v_sold,
    'disposal', v_disposal,
    'stock_now', v_stock
  );
end;
$$;

revoke all on function public.fn_inv_eod_report(uuid, date) from public, anon;
grant execute on function public.fn_inv_eod_report(uuid, date) to authenticated;

-- ---------- 4. RPC MATRIKS STOK HARIAN -------------------------------

create or replace function public.fn_inv_matrix(
  p_date         date,
  p_location_id  uuid default null
) returns setof public.inv_matrix_row
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  v_tz    text := 'Asia/Jakarta';
  v_start timestamptz;
  v_end   timestamptz;
begin
  if p_date is null then
    raise exception 'Tanggal wajib diisi';
  end if;

  v_start := (p_date::timestamp at time zone v_tz);
  v_end   := ((p_date + 1)::timestamp at time zone v_tz);

  return query
  with day_movs as (
    select m.product_id, m.location_id, m.movement_type, m.quantity
      from public.inv_stock_movements m
     where m.occurred_at >= v_start
       and m.occurred_at <  v_end
       and (p_location_id is null or m.location_id = p_location_id)
  ),
  before_movs as (
    select m.product_id, m.location_id,
           sum(case
                 when m.movement_type in (
                   'production_in', 'entry_in', 'transfer_in', 'adjustment_in',
                   'sale_void'
                 ) then m.quantity
                 when m.movement_type in (
                   'sale_out', 'expired_out', 'damage_out', 'compliment_out',
                   'tester_out', 'adjustment_out', 'transfer_out'
                 ) then -m.quantity
                 else 0
               end)::integer as net_before
      from public.inv_stock_movements m
     where m.occurred_at < v_start
       and (p_location_id is null or m.location_id = p_location_id)
     group by m.product_id, m.location_id
  ),
  agg_day as (
    select
      product_id, location_id,
      coalesce(sum(case when movement_type = 'production_in'  then quantity end), 0)::integer as produced_in,
      coalesce(sum(case when movement_type = 'entry_in'       then quantity end), 0)::integer as entered_in,
      coalesce(sum(case when movement_type = 'transfer_in'    then quantity end), 0)::integer as transfer_in,
      coalesce(sum(case when movement_type = 'transfer_out'   then quantity end), 0)::integer as transfer_out,
      coalesce(sum(case when movement_type = 'transfer_loss'  then quantity end), 0)::integer as transfer_loss,
      (
        coalesce(sum(case when movement_type = 'sale_out'   then quantity end), 0)
        - coalesce(sum(case when movement_type = 'sale_void' then quantity end), 0)
      )::integer as sold,
      coalesce(sum(case when movement_type = 'expired_out'    then quantity end), 0)::integer as expired_out,
      coalesce(sum(case when movement_type = 'damage_out'     then quantity end), 0)::integer as damage_out,
      coalesce(sum(case when movement_type = 'compliment_out' then quantity end), 0)::integer as compliment_out,
      coalesce(sum(case when movement_type = 'tester_out'     then quantity end), 0)::integer as tester_out,
      coalesce(sum(case when movement_type = 'adjustment_in'  then quantity end), 0)::integer as adjustment_in,
      coalesce(sum(case when movement_type = 'adjustment_out' then quantity end), 0)::integer as adjustment_out
    from day_movs
    group by product_id, location_id
  ),
  combined as (
    select coalesce(d.product_id, b.product_id)   as product_id,
           coalesce(d.location_id, b.location_id) as location_id,
           coalesce(b.net_before, 0)::integer     as opening,
           coalesce(d.produced_in, 0)::integer    as produced_in,
           coalesce(d.entered_in, 0)::integer     as entered_in,
           coalesce(d.transfer_in, 0)::integer    as transfer_in,
           coalesce(d.transfer_out, 0)::integer   as transfer_out,
           coalesce(d.transfer_loss, 0)::integer  as transfer_loss,
           coalesce(d.sold, 0)::integer           as sold,
           coalesce(d.expired_out, 0)::integer    as expired_out,
           coalesce(d.damage_out, 0)::integer     as damage_out,
           coalesce(d.compliment_out, 0)::integer as compliment_out,
           coalesce(d.tester_out, 0)::integer     as tester_out,
           coalesce(d.adjustment_in, 0)::integer  as adjustment_in,
           coalesce(d.adjustment_out, 0)::integer as adjustment_out
      from agg_day d
      full outer join before_movs b
        on d.product_id = b.product_id
       and d.location_id = b.location_id
  )
  select c.product_id,
         p.sku, p.name, p.unit, p.is_perishable,
         c.location_id, o.code, o.name,
         c.opening,
         c.produced_in, c.entered_in,
         c.transfer_in, c.transfer_out,
         c.sold,
         c.expired_out, c.damage_out,
         c.adjustment_in, c.adjustment_out,
         (c.opening
          + c.produced_in + c.entered_in
          + c.transfer_in + c.adjustment_in
          - c.transfer_out - c.sold
          - c.expired_out - c.damage_out
          - c.compliment_out - c.tester_out
          - c.adjustment_out)::integer as closing,
         c.compliment_out,
         c.tester_out,
         c.transfer_loss
    from combined c
    join public.inv_products p on p.id = c.product_id
    join public.outlets o on o.id = c.location_id
    left join public.inv_categories pc on pc.id = p.category_id
   where not (
        c.opening = 0
    and c.produced_in = 0 and c.entered_in = 0
    and c.transfer_in = 0 and c.transfer_out = 0
    and c.transfer_loss = 0
    and c.sold = 0
    and c.expired_out = 0 and c.damage_out = 0
    and c.compliment_out = 0 and c.tester_out = 0
    and c.adjustment_in = 0 and c.adjustment_out = 0
   )
   order by coalesce(pc.sort_order, 999999), p.sort_order, p.name, coalesce(o.code, o.name);
end;
$$;

revoke all on function public.fn_inv_matrix(date, uuid) from public, anon;
grant execute on function public.fn_inv_matrix(date, uuid) to authenticated;

-- ---------- 5. RPC DRILLDOWN SEL MATRIKS -----------------------------

create or replace function public.fn_inv_matrix_cell(
  p_product_id   uuid,
  p_location_id  uuid,
  p_date         date,
  p_kind         text
) returns table (
  movement_id    uuid,
  occurred_at    timestamptz,
  movement_type  public.inv_stock_movement_type,
  quantity       integer,
  batch_id       uuid,
  produced_at    timestamptz,
  reference_type text,
  reference_id   uuid,
  notes          text,
  created_by     uuid
)
language plpgsql
security invoker
set search_path = public, private
as $$
declare
  v_tz    text := 'Asia/Jakarta';
  v_start timestamptz := (p_date::timestamp at time zone v_tz);
  v_end   timestamptz := ((p_date + 1)::timestamp at time zone v_tz);
  v_types public.inv_stock_movement_type[];
begin
  case lower(p_kind)
    when 'produced'       then v_types := array['production_in']::public.inv_stock_movement_type[];
    when 'entered'        then v_types := array['entry_in']::public.inv_stock_movement_type[];
    when 'transfer_in'    then v_types := array['transfer_in']::public.inv_stock_movement_type[];
    when 'transfer_out'   then v_types := array['transfer_out']::public.inv_stock_movement_type[];
    when 'transfer_loss'  then v_types := array['transfer_loss']::public.inv_stock_movement_type[];
    when 'sold'           then v_types := array['sale_out', 'sale_void']::public.inv_stock_movement_type[];
    when 'expired'        then v_types := array['expired_out']::public.inv_stock_movement_type[];
    when 'damage'         then v_types := array['damage_out']::public.inv_stock_movement_type[];
    when 'compliment'     then v_types := array['compliment_out']::public.inv_stock_movement_type[];
    when 'tester'         then v_types := array['tester_out']::public.inv_stock_movement_type[];
    when 'adjustment_in'  then v_types := array['adjustment_in']::public.inv_stock_movement_type[];
    when 'adjustment_out' then v_types := array['adjustment_out']::public.inv_stock_movement_type[];
    when 'disposal'       then v_types := array['expired_out', 'damage_out', 'compliment_out', 'tester_out']::public.inv_stock_movement_type[];
    when 'in'             then v_types := array['production_in', 'entry_in', 'adjustment_in']::public.inv_stock_movement_type[];
    when 'out'            then v_types := array['sale_out', 'transfer_out', 'expired_out', 'damage_out', 'compliment_out', 'tester_out', 'adjustment_out']::public.inv_stock_movement_type[];
    else
      raise exception 'Jenis rincian tidak dikenal: %', p_kind;
  end case;

  return query
  select m.id, m.occurred_at, m.movement_type, m.quantity,
         b.id, b.produced_at,
         m.reference_type, m.reference_id, m.notes,
         m.created_by
    from public.inv_stock_movements m
    left join public.inv_stock_batches b on b.id = m.batch_id
   where m.product_id  = p_product_id
     and m.location_id = p_location_id
     and m.occurred_at >= v_start
     and m.occurred_at <  v_end
     and m.movement_type = any(v_types)
   order by m.occurred_at desc;
end;
$$;

revoke all on function public.fn_inv_matrix_cell(uuid, uuid, date, text) from public, anon;
grant execute on function public.fn_inv_matrix_cell(uuid, uuid, date, text) to authenticated;

-- =====================================================================
-- 026_product_statements.sql
-- Fitur Berita Acara / Surat Pernyataan Produk
-- (Expired, Rusak/Hama, Compliment, Cacat Produksi, dll.)
-- Termasuk tanda tangan digital canvas (Kasir & SPV), profil TTD SPV
-- tersimpan, multi-produk (master/manual), kategori dinamis, dan foto
-- bukti di private storage bucket.
-- =====================================================================

-- 1. SEQUENCE & NUMBER GENERATOR ---------------------------------------

create sequence if not exists public.product_statement_seq start 1;

create or replace function public.assign_product_statement_number()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_date date := coalesce(new.statement_date, (timezone('Asia/Jakarta', now()))::date);
begin
  if new.statement_number is null or btrim(new.statement_number) = '' then
    new.statement_number :=
      'BA/'
      || to_char(v_date, 'YYYY/MM')
      || '/'
      || lpad(nextval('public.product_statement_seq')::text, 4, '0');
  end if;
  return new;
end;
$$;

-- 2. TABLES ------------------------------------------------------------

create table if not exists public.product_statement_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  color text not null default '#64748b',
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_product_statement_categories_name_unique
  on public.product_statement_categories(lower(btrim(name)));
create index if not exists idx_product_statement_categories_active_order
  on public.product_statement_categories(is_active, sort_order, name);

create table if not exists public.spv_signature_profiles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  signer_name text not null,
  signature_data text not null check (
    signature_data like 'data:image/png;base64,%'
    and length(signature_data) <= 200000
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_statements (
  id uuid primary key default gen_random_uuid(),
  statement_number text not null unique,
  outlet_id uuid not null references public.outlets(id) on delete restrict,
  statement_date date not null default ((timezone('Asia/Jakarta', now()))::date),
  cashier_name text not null,
  division text not null,
  category_id uuid references public.product_statement_categories(id) on delete set null,
  description text not null,
  status text not null default 'pending_spv' check (status in ('pending_spv', 'approved', 'rejected')),
  cashier_signature_data text not null check (
    cashier_signature_data like 'data:image/png;base64,%'
    and length(cashier_signature_data) <= 200000
  ),
  cashier_signed_at timestamptz not null default now(),
  spv_user_id uuid references public.profiles(id) on delete set null,
  spv_name text,
  spv_signature_data text check (
    spv_signature_data is null
    or (
      spv_signature_data like 'data:image/png;base64,%'
      and length(spv_signature_data) <= 200000
    )
  ),
  spv_signed_at timestamptz,
  spv_notes text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_product_statements_outlet_date
  on public.product_statements(outlet_id, statement_date desc, created_at desc);
create index if not exists idx_product_statements_date
  on public.product_statements(statement_date desc, created_at desc);
create index if not exists idx_product_statements_status_date
  on public.product_statements(status, statement_date desc);
create index if not exists idx_product_statements_category_date
  on public.product_statements(category_id, statement_date desc);

create table if not exists public.product_statement_items (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references public.product_statements(id) on delete cascade,
  product_variant_id uuid references public.product_variants(id) on delete set null,
  product_name text not null,
  qty integer not null check (qty > 0),
  unit_hpp numeric(12,2) not null default 0 check (unit_hpp >= 0),
  total_hpp numeric(14,2) generated always as (qty * unit_hpp) stored,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_statement_items_statement
  on public.product_statement_items(statement_id, sort_order);
create index if not exists idx_product_statement_items_variant
  on public.product_statement_items(product_variant_id);

create table if not exists public.product_statement_photos (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references public.product_statements(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  file_size integer not null check (file_size > 0),
  caption text,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_statement_photos_statement
  on public.product_statement_photos(statement_id, created_at);

-- 3. TRIGGERS ----------------------------------------------------------

drop trigger if exists trg_product_statements_number on public.product_statements;
create trigger trg_product_statements_number
  before insert on public.product_statements
  for each row execute function public.assign_product_statement_number();

drop trigger if exists trg_product_statement_categories_updated_at on public.product_statement_categories;
create trigger trg_product_statement_categories_updated_at
  before update on public.product_statement_categories
  for each row execute function public.set_updated_at();

drop trigger if exists trg_spv_signature_profiles_updated_at on public.spv_signature_profiles;
create trigger trg_spv_signature_profiles_updated_at
  before update on public.spv_signature_profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_product_statements_updated_at on public.product_statements;
create trigger trg_product_statements_updated_at
  before update on public.product_statements
  for each row execute function public.set_updated_at();

-- 4. PRIVATE STORAGE BUCKET (accessed strictly via server API routes) --

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-statement-evidence',
  'product-statement-evidence',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

-- 5. RLS & POLICIES (InitPlan-optimized + split) -----------------------

alter table public.product_statement_categories enable row level security;
alter table public.spv_signature_profiles       enable row level security;
alter table public.product_statements           enable row level security;
alter table public.product_statement_items      enable row level security;
alter table public.product_statement_photos     enable row level security;

-- product_statement_categories: semua user login boleh baca; admin menulis
drop policy if exists "product_statement_categories_read" on public.product_statement_categories;
create policy "product_statement_categories_read" on public.product_statement_categories for select
  using ( (select auth.uid()) is not null );

drop policy if exists "product_statement_categories_admin_insert" on public.product_statement_categories;
create policy "product_statement_categories_admin_insert" on public.product_statement_categories for insert
  with check ( (select public.is_super_admin()) );

drop policy if exists "product_statement_categories_admin_update" on public.product_statement_categories;
create policy "product_statement_categories_admin_update" on public.product_statement_categories for update
  using ( (select public.is_super_admin()) )
  with check ( (select public.is_super_admin()) );

drop policy if exists "product_statement_categories_admin_delete" on public.product_statement_categories;
create policy "product_statement_categories_admin_delete" on public.product_statement_categories for delete
  using ( (select public.is_super_admin()) );

-- spv_signature_profiles: hanya pemilik super_admin
drop policy if exists "spv_signature_profiles_select" on public.spv_signature_profiles;
create policy "spv_signature_profiles_select" on public.spv_signature_profiles for select
  using ( user_id = (select auth.uid()) and (select public.is_super_admin()) );

drop policy if exists "spv_signature_profiles_insert" on public.spv_signature_profiles;
create policy "spv_signature_profiles_insert" on public.spv_signature_profiles for insert
  with check ( user_id = (select auth.uid()) and (select public.is_super_admin()) );

drop policy if exists "spv_signature_profiles_update" on public.spv_signature_profiles;
create policy "spv_signature_profiles_update" on public.spv_signature_profiles for update
  using ( user_id = (select auth.uid()) and (select public.is_super_admin()) )
  with check ( user_id = (select auth.uid()) and (select public.is_super_admin()) );

drop policy if exists "spv_signature_profiles_delete" on public.spv_signature_profiles;
create policy "spv_signature_profiles_delete" on public.spv_signature_profiles for delete
  using ( user_id = (select auth.uid()) and (select public.is_super_admin()) );

-- product_statements: admin semua; kasir outlet sendiri & hanya saat pending_spv untuk tulis
drop policy if exists "product_statements_select" on public.product_statements;
create policy "product_statements_select" on public.product_statements for select
  using (
    (select public.is_super_admin())
    or outlet_id = (select public.my_outlet_id())
  );

drop policy if exists "product_statements_insert" on public.product_statements;
create policy "product_statements_insert" on public.product_statements for insert
  with check (
    (select public.is_super_admin())
    or (
      outlet_id = (select public.my_outlet_id())
      and created_by = (select auth.uid())
      and status = 'pending_spv'
      and spv_user_id is null
      and spv_name is null
      and spv_signature_data is null
      and spv_signed_at is null
      and spv_notes is null
    )
  );

drop policy if exists "product_statements_update" on public.product_statements;
create policy "product_statements_update" on public.product_statements for update
  using (
    (select public.is_super_admin())
    or (
      outlet_id = (select public.my_outlet_id())
      and status = 'pending_spv'
    )
  )
  with check (
    (select public.is_super_admin())
    or (
      outlet_id = (select public.my_outlet_id())
      and status = 'pending_spv'
      and spv_user_id is null
      and spv_name is null
      and spv_signature_data is null
      and spv_signed_at is null
      and spv_notes is null
    )
  );

drop policy if exists "product_statements_delete" on public.product_statements;
create policy "product_statements_delete" on public.product_statements for delete
  using (
    (select public.is_super_admin())
    or (
      outlet_id = (select public.my_outlet_id())
      and status = 'pending_spv'
    )
  );

-- product_statement_items: ikuti scoping surat induk
drop policy if exists "product_statement_items_select" on public.product_statement_items;
create policy "product_statement_items_select" on public.product_statement_items for select
  using (
    exists (
      select 1 from public.product_statements s
      where s.id = statement_id
        and (
          (select public.is_super_admin())
          or s.outlet_id = (select public.my_outlet_id())
        )
    )
  );

drop policy if exists "product_statement_items_insert" on public.product_statement_items;
create policy "product_statement_items_insert" on public.product_statement_items for insert
  with check (
    exists (
      select 1 from public.product_statements s
      where s.id = statement_id
        and (
          (select public.is_super_admin())
          or (
            s.outlet_id = (select public.my_outlet_id())
            and s.status = 'pending_spv'
          )
        )
    )
  );

drop policy if exists "product_statement_items_update" on public.product_statement_items;
create policy "product_statement_items_update" on public.product_statement_items for update
  using (
    exists (
      select 1 from public.product_statements s
      where s.id = statement_id
        and (
          (select public.is_super_admin())
          or (
            s.outlet_id = (select public.my_outlet_id())
            and s.status = 'pending_spv'
          )
        )
    )
  )
  with check (
    exists (
      select 1 from public.product_statements s
      where s.id = statement_id
        and (
          (select public.is_super_admin())
          or (
            s.outlet_id = (select public.my_outlet_id())
            and s.status = 'pending_spv'
          )
        )
    )
  );

drop policy if exists "product_statement_items_delete" on public.product_statement_items;
create policy "product_statement_items_delete" on public.product_statement_items for delete
  using (
    exists (
      select 1 from public.product_statements s
      where s.id = statement_id
        and (
          (select public.is_super_admin())
          or (
            s.outlet_id = (select public.my_outlet_id())
            and s.status = 'pending_spv'
          )
        )
    )
  );

-- product_statement_photos: ikuti scoping surat induk
drop policy if exists "product_statement_photos_select" on public.product_statement_photos;
create policy "product_statement_photos_select" on public.product_statement_photos for select
  using (
    exists (
      select 1 from public.product_statements s
      where s.id = statement_id
        and (
          (select public.is_super_admin())
          or s.outlet_id = (select public.my_outlet_id())
        )
    )
  );

drop policy if exists "product_statement_photos_insert" on public.product_statement_photos;
create policy "product_statement_photos_insert" on public.product_statement_photos for insert
  with check (
    uploaded_by = (select auth.uid())
    and exists (
      select 1 from public.product_statements s
      where s.id = statement_id
        and (
          (select public.is_super_admin())
          or (
            s.outlet_id = (select public.my_outlet_id())
            and s.status = 'pending_spv'
          )
        )
    )
  );

drop policy if exists "product_statement_photos_delete" on public.product_statement_photos;
create policy "product_statement_photos_delete" on public.product_statement_photos for delete
  using (
    exists (
      select 1 from public.product_statements s
      where s.id = statement_id
        and (
          (select public.is_super_admin())
          or (
            s.outlet_id = (select public.my_outlet_id())
            and s.status = 'pending_spv'
          )
        )
    )
  );

-- 6. INITIAL DYNAMIC SEED CATEGORIES (editable/deletable from UI) -----

insert into public.product_statement_categories (name, description, color, sort_order)
values
  ('Expired / Kedaluwarsa', 'Produk melewati batas masa simpan atau layak konsumsi', '#d97706', 1),
  ('Rusak / Hama', 'Produk rusak kemasan, jatuh, basah, atau dimakan tikus/hama', '#dc2626', 2),
  ('Compliment / Promo', 'Pemberian produk gratis (review, kompensasi pelanggan, atau promo)', '#2563eb', 3),
  ('Cacat Produksi', 'Produk tidak memenuhi standar kualitas dari produksi', '#7c3aed', 4),
  ('Hilang / Selisih Stok', 'Kekurangan stok produk pada saat serah terima atau opname', '#475569', 5),
  ('Lainnya', 'Keterangan kondisi atau status produk lainnya', '#0f766e', 6)
on conflict do nothing;

-- 7. RPC: get_product_statement_report ---------------------------------

create or replace function public.get_product_statement_report(
  p_from date,
  p_to date,
  p_outlet uuid default null,
  p_category uuid default null,
  p_status text default null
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
  v_status text := case
    when p_status in ('pending_spv', 'approved', 'rejected') then p_status
    else null
  end;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized';
  end if;

  if not v_is_admin and v_outlet is null then
    return jsonb_build_object(
      'summary', jsonb_build_object(
        'totalStatements', 0,
        'pendingCount', 0,
        'approvedCount', 0,
        'rejectedCount', 0,
        'totalQty', 0,
        'totalEstimatedHpp', 0
      ),
      'byOutlet', '[]'::jsonb,
      'byCategory', '[]'::jsonb,
      'byProduct', '[]'::jsonb
    );
  end if;

  with
  filtered_statements as (
    select
      s.id,
      s.outlet_id,
      coalesce(o.name, '-') as outlet_name,
      s.category_id,
      coalesce(c.name, 'Tanpa Kategori') as category_name,
      coalesce(c.color, '#64748b') as category_color,
      s.status
    from public.product_statements s
    left join public.outlets o on o.id = s.outlet_id
    left join public.product_statement_categories c on c.id = s.category_id
    where s.statement_date >= v_from
      and s.statement_date <= v_to
      and (v_outlet is null or s.outlet_id = v_outlet)
      and (p_category is null or s.category_id = p_category)
      and (v_status is null or s.status = v_status)
  ),
  statement_item_totals as (
    select
      i.statement_id,
      coalesce(sum(i.qty), 0)::integer as total_qty,
      coalesce(sum(i.total_hpp), 0)::numeric as total_hpp
    from public.product_statement_items i
    join filtered_statements fs on fs.id = i.statement_id
    group by i.statement_id
  ),
  summary_agg as (
    select
      count(*)::integer as total_statements,
      count(*) filter (where fs.status = 'pending_spv')::integer as pending_count,
      count(*) filter (where fs.status = 'approved')::integer as approved_count,
      count(*) filter (where fs.status = 'rejected')::integer as rejected_count,
      coalesce(sum(sit.total_qty), 0)::integer as total_qty,
      case
        when v_is_admin then coalesce(sum(sit.total_hpp), 0)::numeric
        else 0::numeric
      end as total_estimated_hpp
    from filtered_statements fs
    left join statement_item_totals sit on sit.statement_id = fs.id
  ),
  outlet_agg as (
    select
      fs.outlet_id,
      fs.outlet_name,
      count(*)::integer as statements_count,
      count(*) filter (where fs.status = 'pending_spv')::integer as pending_count,
      count(*) filter (where fs.status = 'approved')::integer as approved_count,
      count(*) filter (where fs.status = 'rejected')::integer as rejected_count,
      coalesce(sum(sit.total_qty), 0)::integer as total_qty,
      case
        when v_is_admin then coalesce(sum(sit.total_hpp), 0)::numeric
        else 0::numeric
      end as total_estimated_hpp
    from filtered_statements fs
    left join statement_item_totals sit on sit.statement_id = fs.id
    group by fs.outlet_id, fs.outlet_name
  ),
  category_agg as (
    select
      fs.category_id,
      fs.category_name,
      fs.category_color,
      count(*)::integer as statements_count,
      coalesce(sum(sit.total_qty), 0)::integer as total_qty,
      case
        when v_is_admin then coalesce(sum(sit.total_hpp), 0)::numeric
        else 0::numeric
      end as total_estimated_hpp
    from filtered_statements fs
    left join statement_item_totals sit on sit.statement_id = fs.id
    group by fs.category_id, fs.category_name, fs.category_color
  ),
  product_agg as (
    select
      lower(btrim(i.product_name)) as product_key,
      max(btrim(i.product_name)) as product_name,
      count(distinct i.statement_id)::integer as statements_count,
      coalesce(sum(i.qty), 0)::integer as total_qty,
      case
        when v_is_admin then coalesce(sum(i.total_hpp), 0)::numeric
        else 0::numeric
      end as total_estimated_hpp
    from public.product_statement_items i
    join filtered_statements fs on fs.id = i.statement_id
    group by lower(btrim(i.product_name))
  )
  select jsonb_build_object(
    'summary', (
      select jsonb_build_object(
        'totalStatements', s.total_statements,
        'pendingCount', s.pending_count,
        'approvedCount', s.approved_count,
        'rejectedCount', s.rejected_count,
        'totalQty', s.total_qty,
        'totalEstimatedHpp', s.total_estimated_hpp
      )
      from summary_agg s
    ),
    'byOutlet', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'outletId', o.outlet_id,
          'outletName', o.outlet_name,
          'statementsCount', o.statements_count,
          'pendingCount', o.pending_count,
          'approvedCount', o.approved_count,
          'rejectedCount', o.rejected_count,
          'totalQty', o.total_qty,
          'totalEstimatedHpp', o.total_estimated_hpp
        )
        order by o.total_qty desc, o.statements_count desc, o.outlet_name asc
      )
      from outlet_agg o
    ), '[]'::jsonb),
    'byCategory', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'categoryId', c.category_id,
          'categoryName', c.category_name,
          'categoryColor', c.category_color,
          'statementsCount', c.statements_count,
          'totalQty', c.total_qty,
          'totalEstimatedHpp', c.total_estimated_hpp
        )
        order by c.statements_count desc, c.total_qty desc, c.category_name asc
      )
      from category_agg c
    ), '[]'::jsonb),
    'byProduct', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'productName', p.product_name,
          'statementsCount', p.statements_count,
          'totalQty', p.total_qty,
          'totalEstimatedHpp', p.total_estimated_hpp
        )
        order by p.total_qty desc, p.statements_count desc, p.product_name asc
      )
      from (select * from product_agg order by total_qty desc, statements_count desc, product_name asc limit 50) p
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

grant execute on function public.get_product_statement_report(date, date, uuid, uuid, text) to authenticated;

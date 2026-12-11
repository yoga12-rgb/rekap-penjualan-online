-- =====================================================================
-- Rajaklana Sales Recap - Supabase Schema
-- Jalankan di Supabase SQL Editor (urutkan dari atas ke bawah).
-- =====================================================================

-- 1. TABLES ------------------------------------------------------------

create table if not exists public.outlets (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.food_merchants (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  color text,
  created_at timestamptz not null default now()
);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  base_price numeric(12,2) not null check (base_price >= 0),
  hpp numeric(12,2) not null default 0 check (hpp >= 0),
  created_at timestamptz not null default now()
);

create table if not exists public.product_variant_prices (
  id uuid primary key default gen_random_uuid(),
  product_variant_id uuid not null references public.product_variants(id) on delete cascade,
  food_merchant_id uuid not null references public.food_merchants(id) on delete cascade,
  price numeric(12,2) not null check (price >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(product_variant_id, food_merchant_id)
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  role text not null check (role in ('super_admin','kasir')),
  outlet_id uuid references public.outlets(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null default gen_random_uuid(),
  order_number text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  outlet_id uuid not null references public.outlets(id) on delete restrict,
  food_merchant_id uuid not null references public.food_merchants(id) on delete restrict,
  product_variant_id uuid not null references public.product_variants(id) on delete restrict,
  transaction_date timestamptz not null default now(),
  qty integer not null check (qty > 0),
  initial_price numeric(12,2) not null check (initial_price >= 0), -- HARGA STATIS saat transaksi
  deduction_fee numeric(12,2) not null default 0 check (deduction_fee >= 0),
  is_fake boolean not null default false,
  company_expense numeric(12,2) not null default 0 check (company_expense >= 0),
  total_hpp numeric(14,2) not null default 0 check (total_hpp >= 0),
  net_profit numeric(14,2) generated always as ((qty * initial_price) - deduction_fee) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.daily_ad_costs (
  id uuid primary key default gen_random_uuid(),
  cost_date date not null,
  outlet_id uuid not null references public.outlets(id) on delete restrict,
  food_merchant_id uuid not null references public.food_merchants(id) on delete restrict,
  amount numeric(12,2) not null default 0 check (amount >= 0),
  note text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(cost_date, outlet_id, food_merchant_id)
);

create table if not exists public.user_presence (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  last_seen_at timestamptz not null default now(),
  ip_address text,
  country text,
  region text,
  city text,
  timezone text,
  user_agent text,
  path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.survey_questions (
  id uuid primary key default gen_random_uuid(),
  question_text text not null,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.survey_answers (
  id uuid primary key default gen_random_uuid(),
  label text not null unique,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.survey_question_answers (
  question_id uuid not null references public.survey_questions(id) on delete cascade,
  answer_id uuid not null references public.survey_answers(id) on delete cascade,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (question_id, answer_id)
);

create table if not exists public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.survey_questions(id) on delete restrict,
  answer_id uuid references public.survey_answers(id) on delete set null,
  outlet_id uuid not null references public.outlets(id) on delete restrict,
  created_by uuid not null references public.profiles(id) on delete restrict,
  other_text text,
  response_date date not null default ((timezone('Asia/Jakarta', now()))::date),
  created_at timestamptz not null default now(),
  constraint survey_responses_answer_or_other check (
    answer_id is not null or nullif(btrim(coalesce(other_text, '')), '') is not null
  )
);

create extension if not exists pg_trgm;

create index if not exists idx_tx_date on public.transactions(transaction_date desc);
create index if not exists idx_tx_order on public.transactions(order_id);
create index if not exists idx_tx_order_number on public.transactions(order_number);
create index if not exists idx_tx_outlet on public.transactions(outlet_id);
create index if not exists idx_tx_merchant on public.transactions(food_merchant_id);
create index if not exists idx_tx_variant on public.transactions(product_variant_id);
create index if not exists idx_tx_fake_date on public.transactions(is_fake, transaction_date desc);
create index if not exists idx_tx_outlet_fake_date on public.transactions(outlet_id, is_fake, transaction_date desc);
create index if not exists idx_tx_outlet_date on public.transactions(outlet_id, transaction_date desc);
create index if not exists idx_tx_order_number_trgm on public.transactions using gin (order_number gin_trgm_ops);
create index if not exists idx_ad_costs_date on public.daily_ad_costs(cost_date desc);
create index if not exists idx_ad_costs_outlet on public.daily_ad_costs(outlet_id);
create index if not exists idx_ad_costs_outlet_date on public.daily_ad_costs(outlet_id, cost_date desc);
create index if not exists idx_ad_costs_merchant on public.daily_ad_costs(food_merchant_id);
create index if not exists idx_user_presence_last_seen on public.user_presence(last_seen_at desc);
create index if not exists idx_variant_prices_product on public.product_variant_prices(product_variant_id);
create index if not exists idx_variant_prices_merchant on public.product_variant_prices(food_merchant_id);
create index if not exists idx_survey_questions_order on public.survey_questions(is_active, sort_order, question_text);
create index if not exists idx_survey_answers_order on public.survey_answers(is_active, sort_order, label);
create index if not exists idx_survey_question_answers_question on public.survey_question_answers(question_id, is_active, sort_order);
create index if not exists idx_survey_question_answers_answer on public.survey_question_answers(answer_id);
create index if not exists idx_survey_responses_date on public.survey_responses(response_date desc);
create index if not exists idx_survey_responses_outlet on public.survey_responses(outlet_id);
create index if not exists idx_survey_responses_outlet_date on public.survey_responses(outlet_id, response_date desc);
create index if not exists idx_survey_responses_question on public.survey_responses(question_id);
create index if not exists idx_survey_responses_answer on public.survey_responses(answer_id);

-- 2. UPDATED_AT TRIGGER -----------------------------------------------

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

drop trigger if exists trg_tx_updated_at on public.transactions;
create trigger trg_tx_updated_at before update on public.transactions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_variant_prices_updated_at on public.product_variant_prices;
create trigger trg_variant_prices_updated_at before update on public.product_variant_prices
  for each row execute function public.set_updated_at();

drop trigger if exists trg_ad_costs_updated_at on public.daily_ad_costs;
create trigger trg_ad_costs_updated_at before update on public.daily_ad_costs
  for each row execute function public.set_updated_at();

drop trigger if exists trg_user_presence_updated_at on public.user_presence;
create trigger trg_user_presence_updated_at before update on public.user_presence
  for each row execute function public.set_updated_at();

drop trigger if exists trg_survey_questions_updated_at on public.survey_questions;
create trigger trg_survey_questions_updated_at before update on public.survey_questions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_survey_answers_updated_at on public.survey_answers;
create trigger trg_survey_answers_updated_at before update on public.survey_answers
  for each row execute function public.set_updated_at();

drop trigger if exists trg_survey_question_answers_updated_at on public.survey_question_answers;
create trigger trg_survey_question_answers_updated_at before update on public.survey_question_answers
  for each row execute function public.set_updated_at();

-- 3. HELPER FUNCTIONS (untuk RLS) -------------------------------------

create or replace function public.is_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists(
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'super_admin'
  );
$$;

create or replace function public.my_outlet_id()
returns uuid language sql stable security definer set search_path = public as $$
  select outlet_id from public.profiles where id = (select auth.uid());
$$;

-- 4. ENABLE RLS --------------------------------------------------------

alter table public.profiles         enable row level security;
alter table public.outlets          enable row level security;
alter table public.food_merchants   enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_variant_prices enable row level security;
alter table public.transactions     enable row level security;
alter table public.daily_ad_costs   enable row level security;
alter table public.user_presence    enable row level security;
alter table public.survey_questions enable row level security;
alter table public.survey_answers   enable row level security;
alter table public.survey_question_answers enable row level security;
alter table public.survey_responses enable row level security;

-- 5. POLICIES ----------------------------------------------------------

-- profiles: tiap user bisa baca profile sendiri; super_admin baca semua
drop policy if exists "profiles_select_self_or_admin" on public.profiles;
create policy "profiles_select_self_or_admin" on public.profiles
  for select using ( id = (select auth.uid()) or (select public.is_super_admin()) );

drop policy if exists "profiles_admin_write" on public.profiles;
drop policy if exists "profiles_admin_insert" on public.profiles;
create policy "profiles_admin_insert" on public.profiles
  for insert with check ( (select public.is_super_admin()) );
drop policy if exists "profiles_admin_update" on public.profiles;
create policy "profiles_admin_update" on public.profiles
  for update using ( (select public.is_super_admin()) ) with check ( (select public.is_super_admin()) );
drop policy if exists "profiles_admin_delete" on public.profiles;
create policy "profiles_admin_delete" on public.profiles
  for delete using ( (select public.is_super_admin()) );

-- master tables: semua login bisa SELECT, hanya super_admin yang menulis
drop policy if exists "outlets_read" on public.outlets;
create policy "outlets_read" on public.outlets for select using ( (select auth.uid()) is not null );
drop policy if exists "outlets_admin_write" on public.outlets;
drop policy if exists "outlets_admin_insert" on public.outlets;
create policy "outlets_admin_insert" on public.outlets for insert with check ( (select public.is_super_admin()) );
drop policy if exists "outlets_admin_update" on public.outlets;
create policy "outlets_admin_update" on public.outlets for update using ( (select public.is_super_admin()) ) with check ( (select public.is_super_admin()) );
drop policy if exists "outlets_admin_delete" on public.outlets;
create policy "outlets_admin_delete" on public.outlets for delete using ( (select public.is_super_admin()) );

drop policy if exists "merchants_read" on public.food_merchants;
create policy "merchants_read" on public.food_merchants for select using ( (select auth.uid()) is not null );
drop policy if exists "merchants_admin_write" on public.food_merchants;
drop policy if exists "merchants_admin_insert" on public.food_merchants;
create policy "merchants_admin_insert" on public.food_merchants for insert with check ( (select public.is_super_admin()) );
drop policy if exists "merchants_admin_update" on public.food_merchants;
create policy "merchants_admin_update" on public.food_merchants for update using ( (select public.is_super_admin()) ) with check ( (select public.is_super_admin()) );
drop policy if exists "merchants_admin_delete" on public.food_merchants;
create policy "merchants_admin_delete" on public.food_merchants for delete using ( (select public.is_super_admin()) );

drop policy if exists "variants_read" on public.product_variants;
create policy "variants_read" on public.product_variants for select using ( (select auth.uid()) is not null );
drop policy if exists "variants_admin_write" on public.product_variants;
drop policy if exists "variants_admin_insert" on public.product_variants;
create policy "variants_admin_insert" on public.product_variants for insert with check ( (select public.is_super_admin()) );
drop policy if exists "variants_admin_update" on public.product_variants;
create policy "variants_admin_update" on public.product_variants for update using ( (select public.is_super_admin()) ) with check ( (select public.is_super_admin()) );
drop policy if exists "variants_admin_delete" on public.product_variants;
create policy "variants_admin_delete" on public.product_variants for delete using ( (select public.is_super_admin()) );

drop policy if exists "variant_prices_read" on public.product_variant_prices;
create policy "variant_prices_read" on public.product_variant_prices for select using ( (select auth.uid()) is not null );
drop policy if exists "variant_prices_admin_write" on public.product_variant_prices;
drop policy if exists "variant_prices_admin_insert" on public.product_variant_prices;
create policy "variant_prices_admin_insert" on public.product_variant_prices for insert with check ( (select public.is_super_admin()) );
drop policy if exists "variant_prices_admin_update" on public.product_variant_prices;
create policy "variant_prices_admin_update" on public.product_variant_prices for update using ( (select public.is_super_admin()) ) with check ( (select public.is_super_admin()) );
drop policy if exists "variant_prices_admin_delete" on public.product_variant_prices;
create policy "variant_prices_admin_delete" on public.product_variant_prices for delete using ( (select public.is_super_admin()) );

-- transactions:
--   super_admin: full access
--   kasir: hanya outlet miliknya
drop policy if exists "tx_select" on public.transactions;
create policy "tx_select" on public.transactions for select
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

drop policy if exists "tx_insert" on public.transactions;
create policy "tx_insert" on public.transactions for insert
  with check (
    (select public.is_super_admin())
    or (outlet_id = (select public.my_outlet_id()) and created_by = (select auth.uid()))
  );

drop policy if exists "tx_update" on public.transactions;
create policy "tx_update" on public.transactions for update
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) )
  with check ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

drop policy if exists "tx_delete" on public.transactions;
create policy "tx_delete" on public.transactions for delete
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

-- daily ad costs:
--   super_admin: full access
--   kasir: hanya outlet miliknya
drop policy if exists "ad_costs_select" on public.daily_ad_costs;
create policy "ad_costs_select" on public.daily_ad_costs for select
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

drop policy if exists "ad_costs_admin_write" on public.daily_ad_costs;
drop policy if exists "ad_costs_insert" on public.daily_ad_costs;
create policy "ad_costs_insert" on public.daily_ad_costs for insert
  with check (
    (select public.is_super_admin())
    or (outlet_id = (select public.my_outlet_id()) and created_by = (select auth.uid()))
  );

drop policy if exists "ad_costs_update" on public.daily_ad_costs;
create policy "ad_costs_update" on public.daily_ad_costs for update
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) )
  with check ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

drop policy if exists "ad_costs_delete" on public.daily_ad_costs;
create policy "ad_costs_delete" on public.daily_ad_costs for delete
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

-- user presence:
--   user: update heartbeat sendiri
--   super_admin: lihat semua status online
drop policy if exists "presence_select_self_or_admin" on public.user_presence;
create policy "presence_select_self_or_admin" on public.user_presence for select
  using ( user_id = (select auth.uid()) or (select public.is_super_admin()) );

drop policy if exists "presence_insert_self" on public.user_presence;
create policy "presence_insert_self" on public.user_presence for insert
  with check ( user_id = (select auth.uid()) );

drop policy if exists "presence_update_self_or_admin" on public.user_presence;
create policy "presence_update_self_or_admin" on public.user_presence for update
  using ( user_id = (select auth.uid()) or (select public.is_super_admin()) )
  with check ( user_id = (select auth.uid()) or (select public.is_super_admin()) );

drop policy if exists "presence_delete_admin" on public.user_presence;
create policy "presence_delete_admin" on public.user_presence for delete
  using ( (select public.is_super_admin()) );

-- survey:
--   master pertanyaan/jawaban: semua login bisa baca, hanya super_admin yang menulis
--   respon: super_admin semua outlet, kasir hanya outlet miliknya
drop policy if exists "survey_questions_read" on public.survey_questions;
create policy "survey_questions_read" on public.survey_questions for select
  using ( (select auth.uid()) is not null );

drop policy if exists "survey_questions_admin_write" on public.survey_questions;
drop policy if exists "survey_questions_admin_insert" on public.survey_questions;
create policy "survey_questions_admin_insert" on public.survey_questions for insert
  with check ( (select public.is_super_admin()) );
drop policy if exists "survey_questions_admin_update" on public.survey_questions;
create policy "survey_questions_admin_update" on public.survey_questions for update
  using ( (select public.is_super_admin()) ) with check ( (select public.is_super_admin()) );
drop policy if exists "survey_questions_admin_delete" on public.survey_questions;
create policy "survey_questions_admin_delete" on public.survey_questions for delete
  using ( (select public.is_super_admin()) );

drop policy if exists "survey_answers_read" on public.survey_answers;
create policy "survey_answers_read" on public.survey_answers for select
  using ( (select auth.uid()) is not null );

drop policy if exists "survey_answers_admin_write" on public.survey_answers;
drop policy if exists "survey_answers_admin_insert" on public.survey_answers;
create policy "survey_answers_admin_insert" on public.survey_answers for insert
  with check ( (select public.is_super_admin()) );
drop policy if exists "survey_answers_admin_update" on public.survey_answers;
create policy "survey_answers_admin_update" on public.survey_answers for update
  using ( (select public.is_super_admin()) ) with check ( (select public.is_super_admin()) );
drop policy if exists "survey_answers_admin_delete" on public.survey_answers;
create policy "survey_answers_admin_delete" on public.survey_answers for delete
  using ( (select public.is_super_admin()) );

drop policy if exists "survey_question_answers_read" on public.survey_question_answers;
create policy "survey_question_answers_read" on public.survey_question_answers for select
  using ( (select auth.uid()) is not null );

drop policy if exists "survey_question_answers_admin_write" on public.survey_question_answers;
drop policy if exists "survey_question_answers_admin_insert" on public.survey_question_answers;
create policy "survey_question_answers_admin_insert" on public.survey_question_answers for insert
  with check ( (select public.is_super_admin()) );
drop policy if exists "survey_question_answers_admin_update" on public.survey_question_answers;
create policy "survey_question_answers_admin_update" on public.survey_question_answers for update
  using ( (select public.is_super_admin()) ) with check ( (select public.is_super_admin()) );
drop policy if exists "survey_question_answers_admin_delete" on public.survey_question_answers;
create policy "survey_question_answers_admin_delete" on public.survey_question_answers for delete
  using ( (select public.is_super_admin()) );

drop policy if exists "survey_responses_select" on public.survey_responses;
create policy "survey_responses_select" on public.survey_responses for select
  using ( (select public.is_super_admin()) or outlet_id = (select public.my_outlet_id()) );

drop policy if exists "survey_responses_insert" on public.survey_responses;
create policy "survey_responses_insert" on public.survey_responses for insert
  with check (
    (select public.is_super_admin())
    or (outlet_id = (select public.my_outlet_id()) and created_by = (select auth.uid()))
  );

drop policy if exists "survey_responses_admin_delete" on public.survey_responses;
create policy "survey_responses_admin_delete" on public.survey_responses for delete
  using ( (select public.is_super_admin()) );

-- 6. DASHBOARD SUMMARY RPC --------------------------------------------

create or replace function public.get_dashboard_summary(
  p_from date,
  p_to date,
  p_previous_from date,
  p_previous_to date,
  p_outlet uuid default null,
  p_merchant uuid default null,
  p_variant uuid default null
)
returns jsonb
language sql
stable
set search_path = public
as $$
with
current_range_tx as (
  select
    t.order_id,
    t.outlet_id,
    t.food_merchant_id,
    t.product_variant_id,
    t.transaction_date,
    t.qty::numeric as qty,
    t.initial_price::numeric as initial_price,
    t.deduction_fee::numeric as deduction_fee,
    t.net_profit::numeric as net_profit,
    t.company_expense::numeric as company_expense,
    t.total_hpp::numeric as total_hpp,
    t.is_fake
  from public.transactions t
  where t.transaction_date >= (p_from::text || ' 00:00:00+07')::timestamptz
    and t.transaction_date <= (p_to::text || ' 23:59:59.999+07')::timestamptz
    and (p_outlet is null or t.outlet_id = p_outlet)
    and (p_merchant is null or t.food_merchant_id = p_merchant)
    and (p_variant is null or t.product_variant_id = p_variant)
),
fake_totals as (
  select
    coalesce(sum(company_expense), 0) as company_expense,
    coalesce(sum(net_profit), 0) as net,
    coalesce(sum(total_hpp), 0) as hpp,
    coalesce(sum(company_expense), 0) + coalesce(sum(total_hpp), 0) - coalesce(sum(net_profit), 0) as loss
  from current_range_tx
  where is_fake = true
),
current_tx as (
  select
    order_id,
    outlet_id,
    food_merchant_id,
    product_variant_id,
    qty,
    deduction_fee,
    net_profit,
    total_hpp,
    (qty * initial_price) as gross,
    ((transaction_date at time zone 'Asia/Jakarta')::date)::text as date_key,
    extract(hour from (transaction_date at time zone 'Asia/Jakarta'))::int as hour_key,
    extract(isodow from (transaction_date at time zone 'Asia/Jakarta'))::int - 1 as dow_key
  from current_range_tx
  where is_fake = false
),
previous_tx as (
  select
    t.order_id,
    t.food_merchant_id,
    t.product_variant_id,
    t.qty::numeric as qty,
    t.net_profit::numeric as net_profit,
    t.total_hpp::numeric as total_hpp,
    (t.qty::numeric * t.initial_price::numeric) as gross,
    t.deduction_fee::numeric as deduction_fee
  from public.transactions t
  where not (p_previous_from = date '1970-01-01' and p_previous_to = date '1970-01-01')
    and t.transaction_date >= (p_previous_from::text || ' 00:00:00+07')::timestamptz
    and t.transaction_date <= (p_previous_to::text || ' 23:59:59.999+07')::timestamptz
    and t.is_fake = false
    and (p_outlet is null or t.outlet_id = p_outlet)
    and (p_merchant is null or t.food_merchant_id = p_merchant)
    and (p_variant is null or t.product_variant_id = p_variant)
),
current_ad as (
  select
    a.cost_date::text as date_key,
    (extract(isodow from a.cost_date)::int - 1) as dow_key,
    a.outlet_id,
    a.food_merchant_id,
    a.amount::numeric as amount
  from public.daily_ad_costs a
  where p_variant is null
    and a.cost_date >= p_from
    and a.cost_date <= p_to
    and (p_outlet is null or a.outlet_id = p_outlet)
    and (p_merchant is null or a.food_merchant_id = p_merchant)
),
previous_ad_total as (
  select coalesce(sum(a.amount::numeric), 0) as total
  from public.daily_ad_costs a
  where p_variant is null
    and not (p_previous_from = date '1970-01-01' and p_previous_to = date '1970-01-01')
    and a.cost_date >= p_previous_from
    and a.cost_date <= p_previous_to
    and (p_outlet is null or a.outlet_id = p_outlet)
    and (p_merchant is null or a.food_merchant_id = p_merchant)
),
current_ad_total as (
  select coalesce(sum(amount), 0) as total from current_ad
),
current_tx_totals as (
  select
    coalesce(sum(gross), 0) as gross,
    coalesce(sum(deduction_fee), 0) as fee,
    coalesce(sum(net_profit), 0) as net,
    coalesce(sum(total_hpp), 0) as hpp,
    coalesce(sum(qty), 0) as qty,
    count(distinct order_id)::numeric as transaction_count
  from current_tx
),
previous_tx_totals as (
  select
    coalesce(sum(gross), 0) as gross,
    coalesce(sum(deduction_fee), 0) as fee,
    coalesce(sum(net_profit), 0) as net,
    coalesce(sum(total_hpp), 0) as hpp,
    coalesce(sum(qty), 0) as qty,
    count(distinct order_id)::numeric as transaction_count
  from previous_tx
),
current_totals as (
  select
    t.gross,
    t.fee,
    case when t.gross > 0 then (t.fee / t.gross) * 100 else 0 end as fee_percent,
    t.net,
    t.hpp,
    ca.total as ad_cost,
    t.net - ca.total - t.hpp as clean_profit,
    t.qty,
    t.transaction_count,
    case when t.transaction_count > 0 then t.gross / t.transaction_count else 0 end as avg_gross,
    case when t.transaction_count > 0 then t.qty / t.transaction_count else 0 end as avg_qty,
    case when t.transaction_count > 0 then (t.net - t.hpp) / t.transaction_count else 0 end as avg_net
  from current_tx_totals t
  cross join current_ad_total ca
),
previous_totals as (
  select
    t.gross,
    t.fee,
    case when t.gross > 0 then (t.fee / t.gross) * 100 else 0 end as fee_percent,
    t.net,
    t.hpp,
    pa.total as ad_cost,
    t.net - pa.total - t.hpp as clean_profit,
    t.qty,
    t.transaction_count,
    case when t.transaction_count > 0 then t.gross / t.transaction_count else 0 end as avg_gross,
    case when t.transaction_count > 0 then t.qty / t.transaction_count else 0 end as avg_qty,
    case when t.transaction_count > 0 then (t.net - t.hpp) / t.transaction_count else 0 end as avg_net
  from previous_tx_totals t
  cross join previous_ad_total pa
),
comparison_rows as (
  select item.*
  from current_totals c
  cross join previous_totals p
  cross join lateral (
    values
      ('Omset', c.gross, p.gross, 'currency'),
      ('Net Profit', c.net, p.net, 'currency'),
      ('Profit Bersih', c.clean_profit, p.clean_profit, 'currency'),
      ('Qty', c.qty, p.qty, 'number'),
      ('Rata-rata Qty', c.avg_qty, p.avg_qty, 'number'),
      ('Transaksi', c.transaction_count, p.transaction_count, 'number')
  ) as item(label, current_value, previous_value, format)
),
daily_tx as (
  select date_key, sum(gross) as gross, sum(deduction_fee) as fee, sum(net_profit) as net, sum(total_hpp) as hpp
  from current_tx
  group by date_key
),
daily_ad as (
  select date_key, sum(amount) as ad_cost
  from current_ad
  group by date_key
),
daily as (
  select
    coalesce(t.date_key, a.date_key) as date,
    coalesce(t.gross, 0) as gross,
    coalesce(t.fee, 0) as fee,
    coalesce(t.net, 0) as net,
    coalesce(a.ad_cost, 0) as ad_cost,
    coalesce(t.net, 0) - coalesce(a.ad_cost, 0) - coalesce(t.hpp, 0) as clean_profit
  from daily_tx t
  full outer join daily_ad a on a.date_key = t.date_key
),
leaderboard_agg as (
  select
    product_variant_id,
    sum(qty) as qty,
    sum(gross) as gross,
    sum(net_profit) as net
  from current_tx
  group by product_variant_id
  order by sum(qty) desc
  limit 10
),
leaderboard as (
  select
    coalesce(v.name, '-') as name,
    l.qty,
    l.gross,
    l.net
  from leaderboard_agg l
  left join public.product_variants v on v.id = l.product_variant_id
),
merchant_tx as (
  select
    food_merchant_id,
    sum(net_profit) as net,
    sum(total_hpp) as hpp
  from current_tx
  group by food_merchant_id
),
merchant_ad as (
  select
    food_merchant_id,
    sum(amount) as ad_cost
  from current_ad
  group by food_merchant_id
),
merchant_breakdown as (
  select
    coalesce(t.food_merchant_id, a.food_merchant_id) as id,
    coalesce(m.name, '-') as name,
    coalesce(t.net, 0) as net,
    coalesce(a.ad_cost, 0) as ad_cost,
    coalesce(t.net, 0) - coalesce(a.ad_cost, 0) - coalesce(t.hpp, 0) as clean_profit,
    m.color as color
  from merchant_tx t
  full outer join merchant_ad a on a.food_merchant_id = t.food_merchant_id
  left join public.food_merchants m on m.id = coalesce(t.food_merchant_id, a.food_merchant_id)
),
outlet_tx as (
  select
    outlet_id,
    sum(gross) as gross,
    sum(net_profit) as net,
    sum(qty) as qty,
    sum(total_hpp) as hpp,
    count(distinct order_id)::numeric as transaction_count
  from current_tx
  group by outlet_id
),
outlet_ad as (
  select
    outlet_id,
    sum(amount) as ad_cost
  from current_ad
  group by outlet_id
),
outlet_breakdown as (
  select
    coalesce(t.outlet_id, a.outlet_id) as id,
    coalesce(o.name, '-') as name,
    coalesce(t.gross, 0) as gross,
    coalesce(t.net, 0) as net,
    coalesce(a.ad_cost, 0) as ad_cost,
    coalesce(t.net, 0) - coalesce(a.ad_cost, 0) - coalesce(t.hpp, 0) as clean_profit,
    coalesce(t.qty, 0) as qty,
    coalesce(t.transaction_count, 0) as transaction_count
  from outlet_tx t
  full outer join outlet_ad a on a.outlet_id = t.outlet_id
  left join public.outlets o on o.id = coalesce(t.outlet_id, a.outlet_id)
),
hourly_tx as (
  select
    hour_key,
    sum(gross) as gross,
    sum(net_profit) as net,
    sum(qty) as qty,
    count(distinct order_id)::numeric as transaction_count
  from current_tx
  group by hour_key
),
hourly as (
  select
    h.hour as hour,
    lpad(h.hour::text, 2, '0') || ':00' as label,
    coalesce(t.gross, 0) as gross,
    coalesce(t.net, 0) as net,
    coalesce(t.qty, 0) as qty,
    coalesce(t.transaction_count, 0) as transaction_count
  from generate_series(0, 23) as h(hour)
  left join hourly_tx t on t.hour_key = h.hour
),
dow_labels as (
  select * from (values
    (0, 'Senin'),
    (1, 'Selasa'),
    (2, 'Rabu'),
    (3, 'Kamis'),
    (4, 'Jumat'),
    (5, 'Sabtu'),
    (6, 'Minggu')
  ) as d(day_index, label)
),
dow_tx as (
  select
    dow_key,
    sum(gross) as gross,
    sum(net_profit) as net,
    sum(total_hpp) as hpp,
    sum(qty) as qty,
    count(distinct order_id)::numeric as transaction_count
  from current_tx
  group by dow_key
),
dow_ad as (
  select
    dow_key,
    sum(amount) as ad_cost
  from current_ad
  group by dow_key
),
day_of_week as (
  select
    d.day_index,
    d.label,
    coalesce(t.gross, 0) as gross,
    coalesce(t.net, 0) as net,
    coalesce(a.ad_cost, 0) as ad_cost,
    coalesce(t.net, 0) - coalesce(a.ad_cost, 0) - coalesce(t.hpp, 0) as clean_profit,
    coalesce(t.qty, 0) as qty,
    coalesce(t.transaction_count, 0) as transaction_count
  from dow_labels d
  left join dow_tx t on t.dow_key = d.day_index
  left join dow_ad a on a.dow_key = d.day_index
),
product_current as (
  select product_variant_id as key, sum(qty) as value
  from current_tx
  group by product_variant_id
),
product_previous as (
  select product_variant_id as key, sum(qty) as value
  from previous_tx
  group by product_variant_id
),
product_declines_raw as (
  select
    coalesce(c.key, p.key) as variant_id,
    coalesce(c.value, 0) as current,
    coalesce(p.value, 0) as previous,
    coalesce(c.value, 0) - coalesce(p.value, 0) as delta
  from product_current c
  full outer join product_previous p on p.key = c.key
  where coalesce(c.value, 0) - coalesce(p.value, 0) < 0
    and coalesce(p.value, 0) > 0
  order by coalesce(c.value, 0) - coalesce(p.value, 0)
  limit 5
),
product_declines as (
  select
    r.variant_id::text as key,
    coalesce(v.name, '-') as name,
    r.current,
    r.previous,
    r.delta
  from product_declines_raw r
  left join public.product_variants v on v.id = r.variant_id
),
merchant_current as (
  select food_merchant_id as key, sum(net_profit) - sum(total_hpp) as value
  from current_tx
  group by food_merchant_id
),
merchant_previous as (
  select food_merchant_id as key, sum(net_profit) - sum(total_hpp) as value
  from previous_tx
  group by food_merchant_id
),
merchant_declines_raw as (
  select
    coalesce(c.key, p.key) as merchant_id,
    coalesce(c.value, 0) as current,
    coalesce(p.value, 0) as previous,
    coalesce(c.value, 0) - coalesce(p.value, 0) as delta
  from merchant_current c
  full outer join merchant_previous p on p.key = c.key
  where coalesce(c.value, 0) - coalesce(p.value, 0) < 0
    and coalesce(p.value, 0) > 0
  order by coalesce(c.value, 0) - coalesce(p.value, 0)
  limit 5
),
merchant_declines as (
  select
    r.merchant_id::text as key,
    coalesce(m.name, '-') as name,
    r.current,
    r.previous,
    r.delta
  from merchant_declines_raw r
  left join public.food_merchants m on m.id = r.merchant_id
),
merchant_increases_raw as (
  select
    coalesce(c.key, p.key) as merchant_id,
    coalesce(c.value, 0) as current,
    coalesce(p.value, 0) as previous,
    coalesce(c.value, 0) - coalesce(p.value, 0) as delta
  from merchant_current c
  full outer join merchant_previous p on p.key = c.key
  where coalesce(c.value, 0) - coalesce(p.value, 0) > 0
  order by coalesce(c.value, 0) - coalesce(p.value, 0) desc
  limit 5
),
merchant_increases as (
  select
    r.merchant_id::text as key,
    coalesce(m.name, '-') as name,
    r.current,
    r.previous,
    r.delta
  from merchant_increases_raw r
  left join public.food_merchants m on m.id = r.merchant_id
)
select jsonb_build_object(
  'totals', (
    select jsonb_build_object(
      'gross', gross,
      'fee', fee,
      'feePercent', fee_percent,
      'net', net,
      'adCost', ad_cost,
      'cleanProfit', clean_profit,
      'qty', qty,
      'transactionCount', transaction_count,
      'avgGross', avg_gross,
      'avgQty', avg_qty,
      'avgNet', avg_net
    )
    from current_totals
  ),
  'comparison', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'label', label,
        'current', current_value,
        'previous', previous_value,
        'delta', current_value - previous_value,
        'percentChange',
          case
            when previous_value <> 0 then ((current_value - previous_value) / abs(previous_value)) * 100
            when current_value > 0 then 100
            when current_value < 0 then -100
            else 0
          end,
        'format', format
      )
    )
    from comparison_rows
  ), '[]'::jsonb),
  'daily', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'date', date,
        'gross', gross,
        'fee', fee,
        'net', net,
        'adCost', ad_cost,
        'cleanProfit', clean_profit
      )
      order by date
    )
    from daily
  ), '[]'::jsonb),
  'leaderboard', coalesce((
    select jsonb_agg(
      jsonb_build_object('name', name, 'qty', qty, 'gross', gross, 'net', net)
      order by qty desc
    )
    from leaderboard
  ), '[]'::jsonb),
  'merchantBreakdown', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'name', name,
        'net', net,
        'adCost', ad_cost,
        'cleanProfit', clean_profit,
        'color', color
      )
      order by clean_profit desc
    )
    from merchant_breakdown
  ), '[]'::jsonb),
  'outletBreakdown', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'name', name,
        'gross', gross,
        'net', net,
        'adCost', ad_cost,
        'cleanProfit', clean_profit,
        'qty', qty,
        'transactionCount', transaction_count
      )
      order by clean_profit desc
    )
    from outlet_breakdown
  ), '[]'::jsonb),
  'hourly', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'hour', hour,
        'label', label,
        'gross', gross,
        'net', net,
        'qty', qty,
        'transactionCount', transaction_count
      )
      order by hour
    )
    from hourly
  ), '[]'::jsonb),
  'dayOfWeek', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'dayIndex', day_index,
        'label', label,
        'gross', gross,
        'net', net,
        'adCost', ad_cost,
        'cleanProfit', clean_profit,
        'qty', qty,
        'transactionCount', transaction_count
      )
      order by day_index
    )
    from day_of_week
  ), '[]'::jsonb),
  'productDeclines', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'key', key,
        'name', name,
        'current', current,
        'previous', previous,
        'delta', delta,
        'percentChange', case when previous > 0 then (delta / previous) * 100 else 0 end
      )
      order by delta
    )
    from product_declines
  ), '[]'::jsonb),
  'merchantDeclines', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'key', key,
        'name', name,
        'current', current,
        'previous', previous,
        'delta', delta,
        'percentChange', case when previous > 0 then (delta / previous) * 100 else 0 end
      )
      order by delta
    )
    from merchant_declines
  ), '[]'::jsonb),
  'merchantIncreases', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'key', key,
        'name', name,
        'current', current,
        'previous', previous,
        'delta', delta,
        'percentChange', case when previous > 0 then (delta / previous) * 100 else 0 end
      )
      order by delta desc
    )
    from merchant_increases
  ), '[]'::jsonb),
  'insights', '[]'::jsonb,
  'fakeOrder', (
    select jsonb_build_object(
      'expense', company_expense,
      'net', net,
      'loss', loss
    )
    from fake_totals
  )
);
$$;

grant execute on function public.get_dashboard_summary(date, date, date, date, uuid, uuid, uuid) to authenticated;

-- 7. TRANSACTIONS SUMMARY RPC -------------------------------------------

create or replace function public.get_transactions_summary(
  p_from date,
  p_to date,
  p_outlet uuid default null,
  p_merchant uuid default null,
  p_variant uuid default null,
  p_q text default null,
  p_is_fake text default 'all'
)
returns jsonb
language sql
stable
set search_path = public
as $$
with filtered_tx as (
  select
    t.order_id,
    t.qty::numeric as qty,
    t.initial_price::numeric as initial_price,
    t.deduction_fee::numeric as deduction_fee,
    t.net_profit::numeric as net_profit,
    t.total_hpp::numeric as total_hpp
  from public.transactions t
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
      nullif(trim(coalesce(p_q, '')), '') is null
      or t.order_number ilike '%' || trim(p_q) || '%'
      or exists (
        select 1 from public.outlets o
        where o.id = t.outlet_id and o.name ilike '%' || trim(p_q) || '%'
      )
      or exists (
        select 1 from public.food_merchants m
        where m.id = t.food_merchant_id and m.name ilike '%' || trim(p_q) || '%'
      )
      or exists (
        select 1 from public.product_variants v
        where v.id = t.product_variant_id and v.name ilike '%' || trim(p_q) || '%'
      )
    )
)
select jsonb_build_object(
  'orderCount', count(distinct order_id),
  'qty', coalesce(sum(qty), 0),
  'gross', coalesce(sum(qty * initial_price), 0),
  'fee', coalesce(sum(deduction_fee), 0),
  'net', coalesce(sum(net_profit), 0),
  'hpp', coalesce(sum(total_hpp), 0),
  'cleanProfit', coalesce(sum(net_profit), 0) - coalesce(sum(total_hpp), 0)
)
from filtered_tx;
$$;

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
filtered_tx as (
  select
    t.id,
    t.order_id,
    t.order_number,
    t.transaction_date,
    t.qty::numeric as qty,
    t.initial_price::numeric as initial_price,
    t.deduction_fee::numeric as deduction_fee,
    t.net_profit::numeric as net_profit,
    t.total_hpp::numeric as total_hpp,
    t.outlet_id,
    t.food_merchant_id,
    t.product_variant_id,
    t.is_fake,
    t.company_expense
  from public.transactions t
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
      nullif(trim(coalesce(p_q, '')), '') is null
      or t.order_number ilike '%' || trim(p_q) || '%'
      or exists (
        select 1 from public.outlets o
        where o.id = t.outlet_id and o.name ilike '%' || trim(p_q) || '%'
      )
      or exists (
        select 1 from public.food_merchants m
        where m.id = t.food_merchant_id and m.name ilike '%' || trim(p_q) || '%'
      )
      or exists (
        select 1 from public.product_variants v
        where v.id = t.product_variant_id and v.name ilike '%' || trim(p_q) || '%'
      )
    )
),
order_totals as (
  select
    order_id,
    max(transaction_date) as sort_date,
    max(order_number) as order_number,
    bool_or(is_fake) as is_fake,
    sum(qty) as qty,
    sum(qty * initial_price) as gross,
    sum(deduction_fee) as fee,
    sum(net_profit) as net,
    sum(company_expense) as company_expense
  from filtered_tx
  group by order_id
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
        'qty', tx.qty,
        'initial_price', tx.initial_price,
        'deduction_fee', tx.deduction_fee,
        'net_profit', tx.net_profit,
        'total_hpp', tx.total_hpp,
        'is_fake', tx.is_fake,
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
  join filtered_tx tx on tx.order_id = po.order_id
  left join public.outlets o on o.id = tx.outlet_id
  left join public.food_merchants m on m.id = tx.food_merchant_id
  left join public.product_variants v on v.id = tx.product_variant_id
  group by
    po.order_id,
    po.sort_date,
    po.order_number,
    po.is_fake,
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

grant execute on function public.get_transactions_summary(date, date, uuid, uuid, uuid, text, text) to authenticated;
grant execute on function public.get_transaction_order_page(date, date, uuid, uuid, uuid, text, integer, integer, text) to authenticated;


-- 021_add_daily_matrix.sql
create or replace function public.get_revenue_matrix(
  p_from date,
  p_to date,
  p_group_by text default 'day',
  p_outlet uuid default null,
  p_merchant uuid default null
)
returns jsonb
language sql
stable
set search_path = public
as $$
with filtered_tx as (
  select
    t.id,
    t.outlet_id,
    t.food_merchant_id,
    t.qty::numeric as qty,
    t.initial_price::numeric as initial_price,
    t.deduction_fee::numeric as deduction_fee,
    t.net_profit::numeric as net_profit,
    case
      when p_group_by = 'month' then to_char(t.transaction_date at time zone 'Asia/Jakarta', 'YYYY-MM')
      when p_group_by = 'year' then to_char(t.transaction_date at time zone 'Asia/Jakarta', 'YYYY')
      else to_char(t.transaction_date at time zone 'Asia/Jakarta', 'YYYY-MM-DD')
    end as time_key
  from public.transactions t
  where t.transaction_date >= (p_from::text || ' 00:00:00+07')::timestamptz
    and t.transaction_date <= (p_to::text || ' 23:59:59.999+07')::timestamptz
    and (p_outlet is null or t.outlet_id = p_outlet)
    and (p_merchant is null or t.food_merchant_id = p_merchant)
    and t.is_fake = false
),
outlet_merchant_time as (
  select
    outlet_id,
    food_merchant_id,
    time_key,
    sum(qty * initial_price) as gross,
    sum(net_profit) as net
  from filtered_tx
  group by outlet_id, food_merchant_id, time_key
),
outlet_merchant_agg as (
  select
    outlet_id,
    food_merchant_id,
    sum(gross) as total_gross,
    sum(net) as total_net,
    jsonb_object_agg(
      time_key,
      jsonb_build_object('gross', gross, 'net', net)
    ) as time_data
  from outlet_merchant_time
  group by outlet_id, food_merchant_id
),
merchant_groups as (
  select
    oma.food_merchant_id,
    m.name as merchant_name,
    m.color as merchant_color,
    jsonb_agg(
      jsonb_build_object(
        'outlet_id', oma.outlet_id,
        'outlet_name', coalesce(o.name, 'Unknown'),
        'total_gross', oma.total_gross,
        'total_net', oma.total_net,
        'time_data', coalesce(oma.time_data, '{}'::jsonb)
      )
      order by o.name
    ) as outlets
  from outlet_merchant_agg oma
  left join public.outlets o on o.id = oma.outlet_id
  left join public.food_merchants m on m.id = oma.food_merchant_id
  group by oma.food_merchant_id, m.name, m.color
)
select coalesce(jsonb_agg(
  jsonb_build_object(
    'merchant_id', mg.food_merchant_id,
    'merchant_name', coalesce(mg.merchant_name, 'Unknown'),
    'merchant_color', mg.merchant_color,
    'outlets', mg.outlets
  )
  order by mg.merchant_name
), '[]'::jsonb)
from merchant_groups mg;
$$;

grant execute on function public.get_revenue_matrix(date, date, text, uuid, uuid) to authenticated;

-- 9. SURVEY REPORT RPC --------------------------------------------------

create or replace function public.get_survey_report(
  p_from date,
  p_to date,
  p_outlet uuid default null
)
returns jsonb
language sql
stable
set search_path = public
as $$
with filtered_responses as (
  select
    r.question_id,
    r.answer_id,
    nullif(r.other_text, '') as other_text,
    r.outlet_id,
    r.response_date,
    r.created_at
  from public.survey_responses r
  where r.response_date >= p_from
    and r.response_date <= p_to
    and (p_outlet is null or r.outlet_id = p_outlet)
),
question_totals as (
  select
    question_id,
    count(*)::integer as total
  from filtered_responses
  group by question_id
),
answer_counts as (
  select
    question_id,
    answer_id,
    count(*)::integer as cnt
  from filtered_responses
  group by question_id, answer_id
),
other_examples_ranked as (
  select
    question_id,
    other_text,
    row_number() over (
      partition by question_id
      order by response_date desc, created_at desc
    ) as rn
  from filtered_responses
  where answer_id is null
    and other_text is not null
),
other_examples as (
  select
    question_id,
    jsonb_agg(other_text order by rn) as examples
  from other_examples_ranked
  where rn <= 5
  group by question_id
),
answers_by_question as (
  select
    ac.question_id,
    jsonb_agg(
      jsonb_build_object(
        'label',
          case
            when ac.answer_id is not null then coalesce(a.label, 'Jawaban dihapus')
            else 'Lainnya'
          end,
        'count', ac.cnt,
        'examples',
          case
            when ac.answer_id is null then coalesce(oe.examples, '[]'::jsonb)
            else '[]'::jsonb
          end
      )
      order by ac.cnt desc
    ) as answers
  from answer_counts ac
  left join public.survey_answers a on a.id = ac.answer_id
  left join other_examples oe on oe.question_id = ac.question_id
  group by ac.question_id
),
groups_agg as (
  select
    coalesce(q.question_text, 'Pertanyaan tidak ditemukan') as question,
    qt.total,
    coalesce(abq.answers, '[]'::jsonb) as answers
  from question_totals qt
  left join public.survey_questions q on q.id = qt.question_id
  left join answers_by_question abq on abq.question_id = qt.question_id
),
outlet_agg as (
  select
    outlet_id,
    count(*)::integer as cnt
  from filtered_responses
  group by outlet_id
),
outlet_counts_agg as (
  select
    oa.outlet_id as "outletId",
    coalesce(o.name, 'Outlet dihapus') as "outletName",
    oa.cnt as count
  from outlet_agg oa
  left join public.outlets o on o.id = oa.outlet_id
)
select jsonb_build_object(
  'totalResponses', coalesce((select count(*)::integer from filtered_responses), 0),
  'groups', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'question', g.question,
        'total', g.total,
        'answers', g.answers
      )
      order by g.total desc
    )
    from groups_agg g
  ), '[]'::jsonb),
  'outletCounts', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'outletId', oc."outletId",
        'outletName', oc."outletName",
        'count', oc.count
      )
      order by oc.count desc
    )
    from outlet_counts_agg oc
  ), '[]'::jsonb)
);
$$;

grant execute on function public.get_survey_report(date, date, uuid) to authenticated;

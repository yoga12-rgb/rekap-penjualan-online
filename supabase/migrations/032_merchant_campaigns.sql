-- =====================================================================
-- 032_merchant_campaigns.sql
-- Campaign Aktif & Penawaran Platform per outlet/merchant + screenshot
-- =====================================================================

-- 1. MERCHANT CAMPAIGNS (campaign aktif & penawaran platform) ----------

create table if not exists public.merchant_campaigns (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id) on delete cascade,
  food_merchant_id uuid not null references public.food_merchants(id) on delete restrict,
  entry_type text not null check (entry_type in ('active_campaign', 'platform_offer')),
  title text not null check (char_length(trim(title)) between 2 and 160),
  promo_category text not null default 'discount' check (
    promo_category in ('discount', 'free_delivery', 'flash_sale', 'ads', 'voucher', 'other')
  ),
  promo_scheme text,
  start_date date,
  end_date date,
  offer_deadline date,
  status text not null,
  notes text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint merchant_campaigns_status_by_type_check check (
    (entry_type = 'active_campaign' and status in ('active', 'scheduled', 'paused', 'ended'))
    or (entry_type = 'platform_offer' and status in ('available', 'joined', 'missed'))
  ),
  constraint merchant_campaigns_date_range_check check (
    start_date is null or end_date is null or start_date <= end_date
  )
);

create index if not exists idx_merchant_campaigns_outlet_type_status
  on public.merchant_campaigns(outlet_id, entry_type, status);

create index if not exists idx_merchant_campaigns_merchant_type
  on public.merchant_campaigns(food_merchant_id, entry_type);

create index if not exists idx_merchant_campaigns_type_updated
  on public.merchant_campaigns(entry_type, updated_at desc);

drop trigger if exists trg_merchant_campaigns_updated_at on public.merchant_campaigns;
create trigger trg_merchant_campaigns_updated_at
  before update on public.merchant_campaigns
  for each row execute function public.set_updated_at();

alter table public.merchant_campaigns enable row level security;

drop policy if exists "merchant_campaigns_select" on public.merchant_campaigns;
create policy "merchant_campaigns_select" on public.merchant_campaigns for select
  using ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

drop policy if exists "merchant_campaigns_insert" on public.merchant_campaigns;
create policy "merchant_campaigns_insert" on public.merchant_campaigns for insert
  with check (
    (select private.is_super_admin())
    or (outlet_id = (select private.my_outlet_id()) and created_by = (select auth.uid()))
  );

drop policy if exists "merchant_campaigns_update" on public.merchant_campaigns;
create policy "merchant_campaigns_update" on public.merchant_campaigns for update
  using ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) )
  with check ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

drop policy if exists "merchant_campaigns_delete" on public.merchant_campaigns;
create policy "merchant_campaigns_delete" on public.merchant_campaigns for delete
  using ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

-- 2. MERCHANT CAMPAIGN SCREENSHOTS (bucket privat: merchant-campaign-screenshots)

create table if not exists public.merchant_campaign_screenshots (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.merchant_campaigns(id) on delete cascade,
  outlet_id uuid not null references public.outlets(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  file_size integer not null check (file_size > 0),
  caption text,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create index if not exists idx_merchant_campaign_screenshots_campaign
  on public.merchant_campaign_screenshots(campaign_id, created_at);

create index if not exists idx_merchant_campaign_screenshots_outlet
  on public.merchant_campaign_screenshots(outlet_id);

alter table public.merchant_campaign_screenshots enable row level security;

drop policy if exists "merchant_campaign_screenshots_select" on public.merchant_campaign_screenshots;
create policy "merchant_campaign_screenshots_select" on public.merchant_campaign_screenshots for select
  using ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

drop policy if exists "merchant_campaign_screenshots_insert" on public.merchant_campaign_screenshots;
create policy "merchant_campaign_screenshots_insert" on public.merchant_campaign_screenshots for insert
  with check (
    (select private.is_super_admin())
    or (outlet_id = (select private.my_outlet_id()) and uploaded_by = (select auth.uid()))
  );

drop policy if exists "merchant_campaign_screenshots_delete" on public.merchant_campaign_screenshots;
create policy "merchant_campaign_screenshots_delete" on public.merchant_campaign_screenshots for delete
  using ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

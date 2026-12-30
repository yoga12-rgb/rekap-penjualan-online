-- =====================================================================
-- 033_transfer_proofs.sql
-- Bukti Transfer (POS & WhatsApp) + Master Rekening + Dual Foto + RLS
-- =====================================================================

-- 1. MASTER REKENING PENERIMAAN TRANSFER ------------------------------

create table if not exists public.transfer_bank_accounts (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(trim(label)) between 2 and 100),
  bank_name text not null check (char_length(trim(bank_name)) between 2 and 60),
  account_number text not null check (char_length(trim(account_number)) between 3 and 60),
  account_holder text not null check (char_length(trim(account_holder)) between 2 and 120),
  outlet_id uuid references public.outlets(id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_transfer_bank_accounts_active
  on public.transfer_bank_accounts(is_active, label);

drop trigger if exists trg_transfer_bank_accounts_updated_at on public.transfer_bank_accounts;
create trigger trg_transfer_bank_accounts_updated_at
  before update on public.transfer_bank_accounts
  for each row execute function public.set_updated_at();

alter table public.transfer_bank_accounts enable row level security;

drop policy if exists "transfer_bank_accounts_select" on public.transfer_bank_accounts;
create policy "transfer_bank_accounts_select" on public.transfer_bank_accounts for select
  using ( (select auth.uid()) is not null );

drop policy if exists "transfer_bank_accounts_insert" on public.transfer_bank_accounts;
create policy "transfer_bank_accounts_insert" on public.transfer_bank_accounts for insert
  with check ( (select private.is_super_admin()) );

drop policy if exists "transfer_bank_accounts_update" on public.transfer_bank_accounts;
create policy "transfer_bank_accounts_update" on public.transfer_bank_accounts for update
  using ( (select private.is_super_admin()) )
  with check ( (select private.is_super_admin()) );

drop policy if exists "transfer_bank_accounts_delete" on public.transfer_bank_accounts;
create policy "transfer_bank_accounts_delete" on public.transfer_bank_accounts for delete
  using ( (select private.is_super_admin()) );

-- 2. BUKTI TRANSFER (POS & ORDER WHATSAPP) ----------------------------

create table if not exists public.transfer_proofs (
  id uuid primary key default gen_random_uuid(),
  outlet_id uuid not null references public.outlets(id) on delete cascade,
  bank_account_id uuid references public.transfer_bank_accounts(id) on delete set null,
  order_source text not null default 'pos' check (order_source in ('pos', 'whatsapp')),
  transfer_date date not null,
  transfer_time text,
  transfer_amount integer not null check (transfer_amount >= 0),
  order_amount integer not null default 0 check (order_amount >= 0),
  shipping_fee integer not null default 0 check (shipping_fee >= 0),
  sender_name text,
  sender_bank text,
  reference_number text,
  receipt_number text,
  receipt_items jsonb not null default '[]'::jsonb,
  notes text,
  status text not null default 'pending' check (status in ('pending', 'verified', 'issue')),
  verification_note text,
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  created_by uuid not null references public.profiles(id) on delete restrict,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_transfer_proofs_date_outlet
  on public.transfer_proofs(transfer_date desc, outlet_id);

create index if not exists idx_transfer_proofs_outlet_status_date
  on public.transfer_proofs(outlet_id, status, transfer_date desc);

create index if not exists idx_transfer_proofs_bank_date
  on public.transfer_proofs(bank_account_id, transfer_date desc);

create index if not exists idx_transfer_proofs_reference_norm
  on public.transfer_proofs(lower(trim(reference_number)))
  where reference_number is not null and btrim(reference_number) <> '';

drop trigger if exists trg_transfer_proofs_updated_at on public.transfer_proofs;
create trigger trg_transfer_proofs_updated_at
  before update on public.transfer_proofs
  for each row execute function public.set_updated_at();

alter table public.transfer_proofs enable row level security;

drop policy if exists "transfer_proofs_select" on public.transfer_proofs;
create policy "transfer_proofs_select" on public.transfer_proofs for select
  using ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

drop policy if exists "transfer_proofs_insert" on public.transfer_proofs;
create policy "transfer_proofs_insert" on public.transfer_proofs for insert
  with check (
    (select private.is_super_admin())
    or (
      outlet_id = (select private.my_outlet_id())
      and created_by = (select auth.uid())
      and status = 'pending'
    )
  );

drop policy if exists "transfer_proofs_update" on public.transfer_proofs;
create policy "transfer_proofs_update" on public.transfer_proofs for update
  using (
    (select private.is_super_admin())
    or (outlet_id = (select private.my_outlet_id()) and status <> 'verified')
  )
  with check (
    (select private.is_super_admin())
    or (outlet_id = (select private.my_outlet_id()) and status <> 'verified')
  );

drop policy if exists "transfer_proofs_delete" on public.transfer_proofs;
create policy "transfer_proofs_delete" on public.transfer_proofs for delete
  using (
    (select private.is_super_admin())
    or (outlet_id = (select private.my_outlet_id()) and status = 'pending')
  );

-- 3. FILE BUKTI TRANSFER & STRUK POS (bucket privat: transfer-proof-files)

create table if not exists public.transfer_proof_files (
  id uuid primary key default gen_random_uuid(),
  transfer_proof_id uuid not null references public.transfer_proofs(id) on delete cascade,
  outlet_id uuid not null references public.outlets(id) on delete cascade,
  file_kind text not null check (file_kind in ('transfer_proof', 'pos_receipt')),
  storage_path text not null,
  file_name text not null,
  mime_type text not null,
  file_size integer not null check (file_size > 0),
  file_sha256 text not null,
  uploaded_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_transfer_proof_files_proof_kind
  on public.transfer_proof_files(transfer_proof_id, file_kind);

create index if not exists idx_transfer_proof_files_sha256
  on public.transfer_proof_files(file_sha256);

create index if not exists idx_transfer_proof_files_outlet
  on public.transfer_proof_files(outlet_id);

alter table public.transfer_proof_files enable row level security;

drop policy if exists "transfer_proof_files_select" on public.transfer_proof_files;
create policy "transfer_proof_files_select" on public.transfer_proof_files for select
  using ( (select private.is_super_admin()) or outlet_id = (select private.my_outlet_id()) );

drop policy if exists "transfer_proof_files_insert" on public.transfer_proof_files;
create policy "transfer_proof_files_insert" on public.transfer_proof_files for insert
  with check (
    (select private.is_super_admin())
    or (
      outlet_id = (select private.my_outlet_id())
      and uploaded_by = (select auth.uid())
      and exists (
        select 1 from public.transfer_proofs tp
        where tp.id = transfer_proof_id
          and tp.status <> 'verified'
      )
    )
  );

drop policy if exists "transfer_proof_files_delete" on public.transfer_proof_files;
create policy "transfer_proof_files_delete" on public.transfer_proof_files for delete
  using (
    (select private.is_super_admin())
    or (
      outlet_id = (select private.my_outlet_id())
      and exists (
        select 1 from public.transfer_proofs tp
        where tp.id = transfer_proof_id
          and tp.status <> 'verified'
      )
    )
  );

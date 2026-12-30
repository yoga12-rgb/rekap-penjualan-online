-- =====================================================================
-- 034_transfer_shipping_receipt.sql
-- Tambah kolom ongkir aktual ekspedisi (courier_name, tracking_number,
-- actual_shipping_fee) & jenis file ke-3 'shipping_receipt'
-- =====================================================================

alter table public.transfer_proofs
  add column if not exists actual_shipping_fee integer
    check (actual_shipping_fee is null or actual_shipping_fee >= 0),
  add column if not exists courier_name text,
  add column if not exists tracking_number text;

do $$
declare
  c record;
begin
  for c in
    select conname
    from pg_constraint
    where conrelid = 'public.transfer_proof_files'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%file_kind%'
  loop
    execute format('alter table public.transfer_proof_files drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.transfer_proof_files
  add constraint transfer_proof_files_file_kind_check
  check (file_kind in ('transfer_proof', 'pos_receipt', 'shipping_receipt'));

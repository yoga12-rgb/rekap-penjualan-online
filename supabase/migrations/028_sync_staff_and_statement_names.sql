-- =====================================================================
-- 028_sync_staff_and_statement_names.sql
-- Sinkronisasi jangka panjang nama staf/kasir/SPV antara:
--   - public.tiktok_editors
--   - public.bundling_cashiers
--   - public.spv_signature_profiles
--   - public.product_statements
-- =====================================================================

BEGIN;

-- 1. SCHEMA ADDITIONS & INDEXES ---------------------------------------

ALTER TABLE public.bundling_cashiers
  ADD COLUMN IF NOT EXISTS editor_id uuid REFERENCES public.tiktok_editors(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bundling_cashiers_editor_id_unique
  ON public.bundling_cashiers(editor_id)
  WHERE editor_id IS NOT NULL;

ALTER TABLE public.product_statements
  ADD COLUMN IF NOT EXISTS cashier_id uuid REFERENCES public.bundling_cashiers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_product_statements_cashier_id
  ON public.product_statements(cashier_id)
  WHERE cashier_id IS NOT NULL;

-- 2. BACKFILL 27 EXISTING bundling_cashiers -> tiktok_editors ---------
-- Mempertahankan seluruh FK bundling_sales.cashier_id.

WITH mapping(bc_id, te_id) AS (
  VALUES
    -- Ciledug
    ('826baf3c-406e-4ccb-8790-ab7d7b99aa4e'::uuid, 'fc509d1e-b7ff-4eeb-9f91-560de0602202'::uuid),
    ('26665493-ae6d-4db8-a44d-465da55450a4'::uuid, '175cc580-9343-4856-a823-96ce63e1cc08'::uuid),
    ('4ee157cb-b308-4530-bc8f-73b86a5b715b'::uuid, '6e335cb1-7091-405c-b797-9e659645b86a'::uuid),
    -- Ciputat
    ('27f54c04-107a-483e-913a-86d3947ba57a'::uuid, '2883bf36-7ead-4fb1-add6-2a451a925fd1'::uuid),
    ('b1a67017-cdb9-4715-9a1a-6864044b7a99'::uuid, 'bf24fd62-fbdf-4646-a64a-1c7c02f6c3d7'::uuid),
    ('099b79cb-8e5e-4912-b75f-5a96c4f25976'::uuid, 'b9cd8963-5350-4f1b-8e5f-dcbc9738e376'::uuid),
    -- Dago
    ('fe8af406-02de-4216-ad24-c7f4755a772b'::uuid, '7b407974-aea9-4fb3-aa6e-9e76a28b00d5'::uuid),
    ('97665aac-a220-46ec-a67b-f1e3bd372178'::uuid, '1266d1fe-b949-4767-8c4b-6f8dd9ec7085'::uuid),
    ('53ff8b87-e8f3-44cf-b041-39bbb2333fa3'::uuid, '065438d4-0a6e-4061-863f-9c71b748147b'::uuid),
    -- Jombang
    ('13b54c67-2617-4381-80a3-e8434102276f'::uuid, '9d6c4e62-d040-462e-8513-43718f4f1207'::uuid),
    ('8d711f5b-7726-4d8e-ba51-c180ea037a5e'::uuid, '9dcfa0f6-21f4-4a5d-ba44-98a9355f9da2'::uuid),
    ('593aaac2-54fb-40db-9997-e1da099c4c6a'::uuid, 'f98854c4-8821-467b-9ccd-eb4e5db4002a'::uuid),
    ('20ab130f-a52d-423a-8e5d-9efa0978ed5e'::uuid, '457240d8-1033-46c1-a2ba-dbb8bc4f64e7'::uuid),
    -- Pahlawan
    ('c94b2924-6e2b-407a-8d40-afc034766134'::uuid, 'c3754b62-dc17-459f-90f9-5b2078fc0617'::uuid),
    ('5a70d6b8-844d-43ae-be2d-0fe4a4569758'::uuid, '84da54eb-3196-4028-be32-65a89970f467'::uuid),
    ('fc96d74c-4b6d-4fd7-930b-9392e2935110'::uuid, 'fcfd70e6-6067-44e3-80ac-e1e73f356830'::uuid),
    -- Pajajaran
    ('6388ec6e-d0c0-44fd-84ee-36d34d972c0b'::uuid, '92dc3d06-db4e-4b11-bdc6-8d8c1f40d921'::uuid),
    ('da82bd98-1202-462e-99c4-c242b48a3924'::uuid, 'c270f642-c2ca-4bab-a93c-37660bdd20ac'::uuid),
    ('e0b38da1-073c-42f2-97bd-a6290a55ac44'::uuid, 'ef034acb-d1aa-4c4a-b220-7f24f6950d32'::uuid),
    -- Pamulang
    ('9fd3d85b-3d03-4298-8d62-9b76493a6707'::uuid, 'f3dd6e80-51a8-45c4-ab5c-20bc271c8d4b'::uuid),
    ('fef93235-fb17-4601-93fd-72058118bf01'::uuid, 'ed98621a-f8f9-44a0-93be-7de09b2de49a'::uuid),
    ('648757bf-c077-4141-b7d4-7822cd15cb17'::uuid, '780cb01a-8039-4333-b4b6-138d5d0e0fb0'::uuid),
    ('6d645749-27f7-4b3c-bdd8-febc2f6ffe8f'::uuid, 'b3f052d7-a448-4e84-9c09-5199fb19de29'::uuid),
    -- Sawangan
    ('97b52a79-0501-4c39-96c1-1032fd9346a3'::uuid, '06a9e878-1563-4b63-88c1-8886e0852d02'::uuid),
    ('32b621df-e038-4d2d-940f-18fc035f8e38'::uuid, 'e4394e65-588c-44d5-9447-681832dfcae0'::uuid),
    ('7cc9d865-5741-429d-ab26-3eb25cee501b'::uuid, '4ff739b2-7006-4646-8ae7-12271211384d'::uuid),
    ('63f58489-4385-4b5d-b682-67e4319e3c24'::uuid, '50473925-527d-4320-9d9c-56bd4a4ae2e0'::uuid)
)
UPDATE public.bundling_cashiers bc
SET
  editor_id = te.id,
  name = te.name
FROM mapping m
JOIN public.tiktok_editors te ON te.id = m.te_id
WHERE bc.id = m.bc_id;

-- Tambah staf aktif yang belum ada di bundling_cashiers (ALFI FITRIYANI - Jombang)
-- Sengaja tidak memasukkan akun login outlet "Pajajaran" (d87dc5b1).
INSERT INTO public.bundling_cashiers (outlet_id, name, profile_id, editor_id, is_active, created_by)
SELECT
  e.outlet_id,
  e.name,
  e.profile_id,
  e.id,
  e.is_active,
  e.created_by
FROM public.tiktok_editors e
WHERE e.id = 'cd9f967e-fad7-4f89-a0c7-d5cd4f50dad9'::uuid
ON CONFLICT DO NOTHING;

-- 3. BACKFILL 3 EXISTING product_statements ROWS ----------------------

WITH statement_mapping(ps_id, bc_id) AS (
  VALUES
    ('f2793fa4-15bf-47be-8e40-472a9f8d0399'::uuid, 'fc96d74c-4b6d-4fd7-930b-9392e2935110'::uuid), -- BA/2026/12/0001 -> PRAMETA NESTIA NURAFFI
    ('6f865d1b-e31e-4fa4-bad2-bc5690d1c532'::uuid, '8d711f5b-7726-4d8e-ba51-c180ea037a5e'::uuid), -- BA/2026/12/0002 -> BAEBY FAIRUZ HASIBUAN
    ('a9b913cb-b802-4c3e-9935-fa270c3c6d30'::uuid, 'fef93235-fb17-4601-93fd-72058118bf01'::uuid)  -- BA/2026/12/0003 -> NURUL LUTFIAH
)
UPDATE public.product_statements ps
SET
  cashier_id = bc.id,
  cashier_name = bc.name
FROM statement_mapping sm
JOIN public.bundling_cashiers bc ON bc.id = sm.bc_id
WHERE ps.id = sm.ps_id;

UPDATE public.product_statements ps
SET spv_name = sp.signer_name
FROM public.spv_signature_profiles sp
WHERE ps.spv_user_id = sp.user_id
  AND ps.spv_name IS DISTINCT FROM sp.signer_name;

-- 4. SYNC TRIGGER FUNCTIONS (SECURITY DEFINER, hardened search_path) --

CREATE OR REPLACE FUNCTION public.sync_name_from_tiktok_editor()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF pg_trigger_depth() = 1 AND NEW.name IS DISTINCT FROM OLD.name THEN
    UPDATE public.bundling_cashiers bc
    SET name = NEW.name
    WHERE bc.editor_id = NEW.id
      AND bc.name IS DISTINCT FROM NEW.name
      AND NOT EXISTS (
        SELECT 1
        FROM public.bundling_cashiers other
        WHERE other.outlet_id = bc.outlet_id
          AND other.id <> bc.id
          AND lower(btrim(other.name)) = lower(btrim(NEW.name))
      );
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_name_from_bundling_cashier()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.name IS DISTINCT FROM OLD.name THEN
    UPDATE public.product_statements ps
    SET cashier_name = NEW.name
    WHERE ps.cashier_id = NEW.id
      AND ps.cashier_name IS DISTINCT FROM NEW.name;

    IF pg_trigger_depth() = 1 AND NEW.editor_id IS NOT NULL THEN
      UPDATE public.tiktok_editors te
      SET name = NEW.name
      WHERE te.id = NEW.editor_id
        AND te.name IS DISTINCT FROM NEW.name
        AND NOT EXISTS (
          SELECT 1
          FROM public.tiktok_editors other
          WHERE other.outlet_id = te.outlet_id
            AND other.id <> te.id
            AND lower(btrim(other.name)) = lower(btrim(NEW.name))
        );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.sync_name_from_spv_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.signer_name IS DISTINCT FROM OLD.signer_name THEN
    UPDATE public.product_statements ps
    SET spv_name = NEW.signer_name
    WHERE ps.spv_user_id = NEW.user_id
      AND ps.spv_name IS DISTINCT FROM NEW.signer_name;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_name_from_tiktok_editor() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_name_from_bundling_cashier() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_name_from_spv_profile() FROM PUBLIC, anon, authenticated;

-- 5. ATTACH TRIGGERS --------------------------------------------------

DROP TRIGGER IF EXISTS trg_tiktok_editors_sync_name ON public.tiktok_editors;
CREATE TRIGGER trg_tiktok_editors_sync_name
  AFTER UPDATE OF name ON public.tiktok_editors
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_name_from_tiktok_editor();

DROP TRIGGER IF EXISTS trg_bundling_cashiers_sync_name ON public.bundling_cashiers;
CREATE TRIGGER trg_bundling_cashiers_sync_name
  AFTER UPDATE OF name ON public.bundling_cashiers
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_name_from_bundling_cashier();

DROP TRIGGER IF EXISTS trg_spv_signature_profiles_sync_name ON public.spv_signature_profiles;
CREATE TRIGGER trg_spv_signature_profiles_sync_name
  AFTER INSERT OR UPDATE OF signer_name ON public.spv_signature_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_name_from_spv_profile();

COMMIT;

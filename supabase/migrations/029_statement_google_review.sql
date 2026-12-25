-- =====================================================================
-- 029_statement_google_review.sql
-- Dukungan Link Google Review + Snapshot Komentar Hybrid + Anti-Duplikat
-- pada public.product_statements.
-- =====================================================================

BEGIN;

ALTER TABLE public.product_statements
  ADD COLUMN IF NOT EXISTS google_review_url text,
  ADD COLUMN IF NOT EXISTS google_review_normalized_url text,
  ADD COLUMN IF NOT EXISTS google_review_snapshot jsonb;

ALTER TABLE public.product_statements
  DROP CONSTRAINT IF EXISTS chk_product_statements_google_review_url_len;
ALTER TABLE public.product_statements
  ADD CONSTRAINT chk_product_statements_google_review_url_len
  CHECK (google_review_url IS NULL OR length(google_review_url) <= 1000);

CREATE UNIQUE INDEX IF NOT EXISTS idx_product_statements_google_review_unique
  ON public.product_statements(google_review_normalized_url)
  WHERE google_review_normalized_url IS NOT NULL
    AND status <> 'rejected';

COMMIT;

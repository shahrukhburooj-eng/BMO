-- ============================================================================
-- BUROOJ WORKSPACE - MIGRATION 0009: CALLMEBOT FREE WHATSAPP API KEY
-- ============================================================================

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS callmebot_apikey text;

NOTIFY pgrst, 'reload schema';

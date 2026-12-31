-- ============================================================================
-- FIX: "value too long for type character varying(20)"
--      when saving a package / اشتراك from Services & prices
--
-- CAUSE
--   services.unit_label (the "اسم الوحدة" field) is VARCHAR(20).
--   It is a free-text label, and an Arabic phrase passes 20 characters fast:
--   "جلسات بكيني و اندر ارم" is 22 characters, so Postgres rejects the INSERT.
--
-- WHY EVERY COLUMN BELOW
--   The same 20-character limit is repeated on every table that COPIES the
--   label out of the catalog when the package is sold or consumed. Widening
--   only services.unit_label would move the same error from "save the package"
--   to "sell the package", so all of them are widened to VARCHAR(60) together.
--
-- SAFETY
--   * Widens only, never narrows: a column already wider (or TEXT) is skipped.
--   * Widening a varchar does not rewrite the table; existing rows keep their
--     values, and no constraint or index is dropped.
--   * client_balance_summary reads service_purchases.unit_label, and Postgres
--     refuses to change a column a view depends on. The view is saved,
--     dropped, and recreated with its own definition, owner and grants.
--   * Everything runs in one transaction: if any step fails, nothing changes.
--
-- Run once in the Supabase SQL Editor.
-- ============================================================================

BEGIN;

DO $$
DECLARE
  t           text;
  cur         int;
  v_has       boolean;
  v_def       text;
  v_opts      text[];
  v_grants    text[];
  v_owner     text;
  grant_item  text;
BEGIN
  -- 1) Park the dependent view -------------------------------------------
  SELECT EXISTS (
    SELECT 1
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE n.nspname = 'public'
       AND c.relname = 'client_balance_summary'
       AND c.relkind = 'v'
  ) INTO v_has;

  IF v_has THEN
    SELECT pg_get_viewdef('public.client_balance_summary'::regclass, true) INTO v_def;
    SELECT reloptions, pg_get_userbyid(relowner)
      INTO v_opts, v_owner
      FROM pg_class WHERE oid = 'public.client_balance_summary'::regclass;
    SELECT array_agg(grantee || '|' || privilege_type) INTO v_grants
      FROM information_schema.role_table_grants
     WHERE table_schema = 'public'
       AND table_name   = 'client_balance_summary';
    DROP VIEW public.client_balance_summary;
    RAISE NOTICE 'client_balance_summary: saved and dropped (it depends on unit_label)';
  END IF;

  -- 2) Widen every unit_label that is still short -------------------------
  FOREACH t IN ARRAY ARRAY[
    'services',
    'service_variants',
    'invoice_items',
    'service_purchases',
    'service_consumptions',
    'balance_adjustments',
    'visit_logs'
  ]
  LOOP
    cur := NULL;
    SELECT character_maximum_length
      INTO cur
      FROM information_schema.columns
     WHERE table_schema = 'public'
       AND table_name   = t
       AND column_name  = 'unit_label';

    IF cur IS NOT NULL AND cur < 60 THEN
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN unit_label TYPE varchar(60)', t);
      RAISE NOTICE 'widened %.unit_label: varchar(%) -> varchar(60)', t, cur;
    ELSIF cur IS NULL THEN
      RAISE NOTICE 'skipped %: no varchar unit_label (missing, or already unbounded)', t;
    ELSE
      RAISE NOTICE 'skipped %: unit_label is already varchar(%)', t, cur;
    END IF;
  END LOOP;

  -- 3) Put the view back exactly as it was --------------------------------
  IF v_has THEN
    EXECUTE 'CREATE VIEW public.client_balance_summary AS ' || rtrim(v_def, E' \n\t;');

    IF v_owner IS NOT NULL THEN
      EXECUTE format('ALTER VIEW public.client_balance_summary OWNER TO %I', v_owner);
    END IF;

    IF v_opts IS NOT NULL AND array_length(v_opts, 1) > 0 THEN
      EXECUTE format('ALTER VIEW public.client_balance_summary SET (%s)', array_to_string(v_opts, ', '));
    END IF;

    IF v_grants IS NOT NULL THEN
      FOREACH grant_item IN ARRAY v_grants LOOP
        EXECUTE format(
          'GRANT %s ON public.client_balance_summary TO %I',
          split_part(grant_item, '|', 2),
          split_part(grant_item, '|', 1)
        );
      END LOOP;
    END IF;

    RAISE NOTICE 'client_balance_summary: recreated with its grants';
  END IF;
END $$;

COMMIT;

-- ============================================================================
-- CHECK AFTERWARDS (optional)
--
--   SELECT table_name, character_maximum_length
--     FROM information_schema.columns
--    WHERE table_schema = 'public' AND column_name = 'unit_label'
--    ORDER BY table_name;
--   -- every row should read 60
--
--   SELECT count(*) FROM public.client_balance_summary;
--   -- must still run
--
-- One thing this script cannot see: the sale function copies the label into
-- its own variable. The current complete_sale declares it unbounded
-- (v_unit VARCHAR), so nothing to change. A much older copy declared it
-- VARCHAR(20) and would fail on the same long label. Check with:
--
--   SELECT pg_get_functiondef(p.oid) LIKE '%v_unit VARCHAR(20)%' AS still_tight
--     FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
--    WHERE n.nspname = 'public' AND p.proname = 'complete_sale';
--   -- false = nothing to do
-- ============================================================================

-- ============================================================================
-- CLIENT MONEY OWED  (money the client still has to pay the salon)
-- ============================================================================
-- Nothing here exists in the current schema. "remaining" on service purchases
-- is sessions already paid for and not yet delivered; it is not money owed.
-- This migration adds the missing concept:
--
--   1. clients.balance_due  - the running total, for reading and sorting
--   2. client_dues          - the ledger that produces that total
--   3. a trigger that keeps 1 equal to the sum of 2
--
-- Nothing is backfilled. There is no history of money owed anywhere in the
-- database, and inventing one would put numbers in front of the owner that no
-- sale ever produced. Every existing client starts at 0.00.
--
-- The app reads balance_due only when the column is present, so it keeps
-- working if this has not been run yet.
--
-- Rollback (run by hand if needed):
--   DROP TRIGGER IF EXISTS trg_client_dues_balance ON client_dues;
--   DROP FUNCTION IF EXISTS refresh_client_balance_due();
--   DROP TABLE IF EXISTS client_dues;
--   ALTER TABLE clients DROP COLUMN IF EXISTS balance_due;
-- ============================================================================

BEGIN;

-- 1. the running total -------------------------------------------------------
ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS balance_due DECIMAL(10, 2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN clients.balance_due IS
  'Money the client still owes the salon. Positive = owed by the client, negative = credit. Kept in sync by client_dues.';

CREATE INDEX IF NOT EXISTS idx_clients_balance_due
  ON clients(clinic_id, balance_due DESC);

-- 2. the ledger --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS client_dues (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id UUID NOT NULL REFERENCES clinic(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  -- 'charge'   : the client took a service and owes money
  -- 'payment'  : the client paid part or all of it
  -- 'write_off' : the owner cancelled the debt (forgiven, not paid)
  kind VARCHAR(20) NOT NULL CHECK (kind IN ('charge', 'payment', 'write_off')),
  amount DECIMAL(10, 2) NOT NULL CHECK (amount > 0),
  transaction_id UUID REFERENCES transactions(id) ON DELETE SET NULL,
  note TEXT,
  -- the admin who recorded the entry, matching admin_auth.auth_user_id
  created_by UUID,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_client_dues_client
  ON client_dues(client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_client_dues_clinic
  ON client_dues(clinic_id, created_at DESC);

COMMENT ON TABLE client_dues IS
  'Ledger of money owed. charges add to clients.balance_due, payments and write-offs subtract from it.';

-- 3. keep the total in sync --------------------------------------------------
CREATE OR REPLACE FUNCTION refresh_client_balance_due()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  target_client UUID;
BEGIN
  target_client := COALESCE(NEW.client_id, OLD.client_id);

  UPDATE clients c
     SET balance_due = COALESCE((
           SELECT SUM(CASE WHEN d.kind = 'charge' THEN d.amount ELSE -d.amount END)
             FROM client_dues d
            WHERE d.client_id = target_client
         ), 0),
         updated_at = NOW()
   WHERE c.id = target_client;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_client_dues_balance ON client_dues;
CREATE TRIGGER trg_client_dues_balance
  AFTER INSERT OR UPDATE OR DELETE ON client_dues
  FOR EACH ROW EXECUTE FUNCTION refresh_client_balance_due();

-- 4. access ------------------------------------------------------------------
-- Same rule the other clinic tables use: the signed-in admin of that clinic.
ALTER TABLE client_dues ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "client_dues_select_clinic" ON client_dues;
CREATE POLICY "client_dues_select_clinic" ON client_dues FOR SELECT
  USING (auth.uid() IN (SELECT auth_user_id FROM admin_auth WHERE clinic_id = client_dues.clinic_id));

DROP POLICY IF EXISTS "client_dues_insert_clinic" ON client_dues;
CREATE POLICY "client_dues_insert_clinic" ON client_dues FOR INSERT
  WITH CHECK (auth.uid() IN (SELECT auth_user_id FROM admin_auth WHERE clinic_id = client_dues.clinic_id));

DROP POLICY IF EXISTS "client_dues_update_clinic" ON client_dues;
CREATE POLICY "client_dues_update_clinic" ON client_dues FOR UPDATE
  USING (auth.uid() IN (SELECT auth_user_id FROM admin_auth WHERE clinic_id = client_dues.clinic_id));

DROP POLICY IF EXISTS "client_dues_delete_clinic" ON client_dues;
CREATE POLICY "client_dues_delete_clinic" ON client_dues FOR DELETE
  USING (auth.uid() IN (SELECT auth_user_id FROM admin_auth WHERE clinic_id = client_dues.clinic_id));

COMMIT;

-- ============================================================================
-- Checks to run after the migration
-- ============================================================================
-- Every client should start at zero:
--   SELECT count(*) FROM clients WHERE balance_due <> 0;
--
-- The total should always equal the ledger:
--   SELECT c.id, c.name, c.balance_due, COALESCE(SUM(
--            CASE WHEN d.kind = 'charge' THEN d.amount ELSE -d.amount END), 0) AS ledger
--     FROM clients c LEFT JOIN client_dues d ON d.client_id = c.id
--    GROUP BY c.id, c.name, c.balance_due
--   HAVING c.balance_due <> COALESCE(SUM(
--            CASE WHEN d.kind = 'charge' THEN d.amount ELSE -d.amount END), 0);
-- That second query should return no rows.

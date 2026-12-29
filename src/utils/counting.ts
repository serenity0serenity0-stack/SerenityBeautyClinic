/**
 * One rule for "does this row count?", used by every page that shows money or
 * clients. Two mistakes were being made in different places:
 *   - unpaid invoices (is_completed === false, or status 'pending') were added
 *     to revenue and to the average ticket;
 *   - `new Set(rows.map(r => r.client_id)).size` counted a missing client as a
 *     client, so every walk-in inflated the count by one.
 */
import type { Transaction } from '@/db/supabase'

export const isCountableTransaction = (tx: Pick<Transaction, 'is_completed' | 'status'>): boolean =>
  tx.is_completed !== false && tx.status !== 'pending'

/** The calendar day of a stored date, whatever the column holds. */
export const dayOf = (value: unknown): string => String(value ?? '').slice(0, 10)

/** Distinct clients, ignoring rows that have no client attached. */
export const distinctClientCount = (rows: Array<{ client_id?: string | null }>): number =>
  new Set(rows.map((row) => row.client_id).filter((id): id is string => Boolean(id))).size

/** Last day of a YYYY-MM month, as a YYYY-MM-DD string. */
export const lastDayOfMonth = (month: string): string => {
  const [year, monthNumber] = month.split('-').map(Number)
  const day = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return `${month}-${String(day).padStart(2, '0')}`
}

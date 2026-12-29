/**
 * One rule for "does this row count?", used by every page that shows money or
 * clients.
 *
 * What the data actually means (traced through complete_sale in
 * COMPLETE_SALE_CREATOR_MIGRATION.sql):
 *   - Payment is always taken at the sale. Every transaction is written with
 *     status 'completed' and a payment_method. There is no unpaid invoice.
 *   - is_completed = false means the sessions are not delivered yet: either the
 *     cashier chose "لاحقاً للرصيد", or the sale created a package with unused
 *     sessions. The money is already in.
 * So money and work are two different questions:
 *   countsAsRevenue  - every transaction (the money was taken)
 *   isDelivered      - is_completed !== false (the service was performed)
 * Conflating them understated the clinic's income.
 */
import type { Transaction } from '@/db/supabase'

/** Every sale is money taken; kept as a named rule so no page filters it out. */
export const countsAsRevenue = (tx: Pick<Transaction, 'total'>): boolean =>
  Number.isFinite(Number(tx.total))

/** The service was actually performed (not a package waiting to be used). */
export const isDelivered = (tx: Pick<Transaction, 'is_completed'>): boolean =>
  tx.is_completed !== false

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

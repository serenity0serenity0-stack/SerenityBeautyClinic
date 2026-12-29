/**
 * Analytics aggregation.
 *
 * One shape (`AnalyticsModel`) feeds every chart, and it can be built two ways:
 *   buildModel()        - from the transaction/expense rows the app already
 *                         fetches (works today, but capped at 1000 rows by
 *                         Supabase's default response limit)
 *   modelFromSummary()  - from the `analytics_summary` RPC in
 *                         ANALYTICS_SUMMARY_RPC.sql, which aggregates in the
 *                         database and has no row cap
 * Both paths must produce identical numbers; see analyticsData.test fixtures.
 */
import type { Expense, Transaction } from '@/db/supabase'
import { eachDay, weekdayOf } from './analyticsRange'
import { countsAsRevenue, distinctClientCount, isDelivered } from './counting'

export interface Totals {
  revenue: number
  expenses: number
  net: number
  /** Every invoice: payment is taken at the sale. */
  invoices: number
  /** Invoices whose service was actually performed. */
  delivered: number
  clients: number
  avgTicket: number
}

export interface DailyRow {
  date: string
  revenue: number
  expenses: number
  invoices: number
}

export interface Slice {
  key: string
  /** Raw value (service name, staff name, category key, payment method). */
  label: string
  amount: number
  count: number
  percent: number
}

export interface HourCell {
  dow: number
  hour: number
  invoices: number
  revenue: number
}

export interface AnalyticsModel {
  totals: Totals
  daily: DailyRow[]
  payments: Slice[]
  services: Slice[]
  expensesByCategory: Slice[]
  staff: Slice[]
  clients: Slice[]
  hours: HourCell[]
  /** True when the row fetch hit the provider row cap, so totals are a floor. */
  truncated: boolean
}

/** Supabase/PostgREST returns at most this many rows unless paginated. */
export const ROW_CAP = 1000

const toNumber = (value: unknown): number => {
  const n = Number(value)
  return Number.isFinite(n) ? n : 0
}

/**
 * A transaction counts toward revenue only when the work is done.
 * `is_completed === false` means the service was not performed yet; a
 * `pending` status is an invoice that has not been settled. Both used to be
 * included, which inflated revenue, net profit and the average ticket.
 */
/** An invoice whose service has been performed. */
export const isCountable = isDelivered

/** Hours 0-23 from any stored time format ("9:05", "09:05", ISO timestamp). */
export const parseHour = (time?: string | null): number | null => {
  if (!time) return null
  const match = String(time).match(/(\d{1,2}):\d{2}/)
  if (!match) return null
  const hour = Number(match[1])
  return hour >= 0 && hour <= 23 ? hour : null
}

const emptyTotals = (): Totals => ({
  revenue: 0,
  expenses: 0,
  net: 0,
  invoices: 0,
  delivered: 0,
  clients: 0,
  avgTicket: 0,
})

const withPercent = (rows: Slice[], total: number): Slice[] =>
  rows.map((row) => ({
    ...row,
    percent: total > 0 ? Math.round((row.amount / total) * 1000) / 10 : 0,
  }))

const sortByAmount = (rows: Slice[]): Slice[] =>
  [...rows].sort((a, b) => b.amount - a.amount || b.count - a.count)

/** Group rows into slices keyed by `keyOf`, summing amount and counting rows. */
const groupSlices = <T,>(
  rows: T[],
  keyOf: (row: T) => string | null | undefined,
  amountOf: (row: T) => number,
): Map<string, Slice> => {
  const map = new Map<string, Slice>()
  for (const row of rows) {
    const key = keyOf(row)
    if (!key) continue
    const existing = map.get(key)
    if (existing) {
      existing.amount += amountOf(row)
      existing.count += 1
    } else {
      map.set(key, { key, label: key, amount: amountOf(row), count: 1, percent: 0 })
    }
  }
  return map
}

export interface BuildModelInput {
  transactions: Transaction[]
  expenses: Expense[]
  from: string
  to: string
}

export const buildModel = ({ transactions, expenses, from, to }: BuildModelInput): AnalyticsModel => {
  // Rows are filtered by the query, but filter again here so a row outside the
  // range can never land in the totals while the daily series drops it.
  const inRange = (date: unknown): boolean => {
    const day = String(date ?? '').slice(0, 10)
    return day !== '' && day >= from && day <= to
  }
  const rangeTransactions = transactions.filter((tx) => inRange(tx.date))
  const rangeExpenses = expenses.filter((ex) => inRange(ex.date))

  // Money: every invoice. Work: only the delivered ones. See counting.ts.
  const money = rangeTransactions.filter(countsAsRevenue)
  const deliveredCount = rangeTransactions.filter(isDelivered).length
  const revenue = money.reduce((sum, tx) => sum + toNumber(tx.total), 0)
  const expenseTotal = rangeExpenses.reduce((sum, ex) => sum + toNumber(ex.amount), 0)
  const clients = distinctClientCount(money)

  const totals: Totals = {
    revenue,
    expenses: expenseTotal,
    net: revenue - expenseTotal,
    invoices: money.length,
    delivered: deliveredCount,
    clients,
    avgTicket: money.length > 0 ? revenue / money.length : 0,
  }

  // Revenue per day, zero-filled across the range so the line has no gaps.
  const revenueByDay = new Map<string, { revenue: number; invoices: number }>()
  for (const tx of money) {
    const day = String(tx.date ?? '').slice(0, 10)
    if (!day) continue
    const bucket = revenueByDay.get(day) ?? { revenue: 0, invoices: 0 }
    bucket.revenue += toNumber(tx.total)
    bucket.invoices += 1
    revenueByDay.set(day, bucket)
  }
  const expensesByDay = new Map<string, number>()
  for (const ex of rangeExpenses) {
    const day = String(ex.date ?? '').slice(0, 10)
    if (!day) continue
    expensesByDay.set(day, (expensesByDay.get(day) ?? 0) + toNumber(ex.amount))
  }
  const daily: DailyRow[] = eachDay(from, to).map((date) => ({
    date,
    revenue: revenueByDay.get(date)?.revenue ?? 0,
    expenses: expensesByDay.get(date) ?? 0,
    invoices: revenueByDay.get(date)?.invoices ?? 0,
  }))

  const payments = withPercent(
    sortByAmount(
      [...groupSlices(money, (tx) => tx.payment_method ?? 'unspecified', (tx) => toNumber(tx.total)).values()],
    ),
    revenue,
  )

  const serviceRows: Slice[] = []
  for (const tx of money) {
    const items = Array.isArray(tx.items) ? tx.items : []
    if (items.length === 0) {
      const label = (tx.description || '').trim()
      if (label) serviceRows.push({ key: label, label, amount: toNumber(tx.total), count: 1, percent: 0 })
      continue
    }
    for (const item of items) {
      const name = (item?.name || '').trim()
      if (!name) continue
      serviceRows.push({ key: name, label: name, amount: toNumber(item.price), count: 1, percent: 0 })
    }
  }
  const serviceTotals = new Map<string, Slice>()
  for (const row of serviceRows) {
    const existing = serviceTotals.get(row.key)
    if (existing) {
      existing.amount += row.amount
      existing.count += 1
    } else {
      serviceTotals.set(row.key, { ...row })
    }
  }
  const services = withPercent(
    sortByAmount([...serviceTotals.values()]).slice(0, 8),
    [...serviceTotals.values()].reduce((sum, row) => sum + row.amount, 0),
  )

  const expensesByCategory = withPercent(
    sortByAmount(
      [...groupSlices(rangeExpenses, (ex) => ex.category ?? 'other', (ex) => toNumber(ex.amount)).values()],
    ),
    expenseTotal,
  )

  const staff = withPercent(
    sortByAmount(
      [...groupSlices(money, (tx) => tx.barber_name ?? 'unspecified', (tx) => toNumber(tx.total)).values()],
    ),
    revenue,
  )

  const hourMap = new Map<string, HourCell>()
  for (const tx of money) {
    const hour = parseHour(tx.time)
    const day = String(tx.date ?? '').slice(0, 10)
    if (hour === null || !day) continue
    const dow = weekdayOf(day)
    const key = `${dow}-${hour}`
    const cell = hourMap.get(key) ?? { dow, hour, invoices: 0, revenue: 0 }
    cell.invoices += 1
    cell.revenue += toNumber(tx.total)
    hourMap.set(key, cell)
  }

  return {
    totals,
    daily,
    payments,
    services,
    expensesByCategory,
    staff,
    clients: clientSlices(money, revenue),
    hours: [...hourMap.values()],
    truncated: rangeTransactions.length >= ROW_CAP,
  }
}

// ── RPC path ────────────────────────────────────────────────────────────────

export interface SummarySliceRow {
  name?: string
  method?: string
  category?: string
  amount?: number
  revenue?: number
  invoices?: number
  count?: number
}

export interface AnalyticsSummaryResponse {
  totals?: { revenue?: number; invoices?: number; clients?: number; delivered?: number }
  daily?: Array<{ date: string; revenue?: number; invoices?: number }>
  expenses?: { total?: number; by_category?: SummarySliceRow[] }
  payments?: SummarySliceRow[]
  services?: SummarySliceRow[]
  staff?: SummarySliceRow[]
  hours?: Array<{ dow?: number; hour?: number; invoices?: number; revenue?: number }>
}

const sliceFrom = (row: SummarySliceRow, label: string): Slice => ({
  key: label,
  label,
  amount: toNumber(row.amount ?? row.revenue),
  count: toNumber(row.count ?? row.invoices),
  percent: 0,
})


/** Revenue per client, from the loaded transactions (the summary RPC has no client list). */
export const clientSlices = (transactions: any[], revenue: number): Slice[] => {
  const grouped = groupSlices(
    transactions ?? [],
    (tx) => tx.client_name || tx.client_id || 'unspecified',
    (tx) => toNumber(tx.total),
  )
  return withPercent(sortByAmount([...grouped.values()]), revenue)
}

/** Maps the `analytics_summary` RPC payload onto the same model. */
export const modelFromSummary = (
  summary: AnalyticsSummaryResponse,
  from: string,
  to: string,
  transactions: any[] = [],
): AnalyticsModel => {
  const revenue = toNumber(summary.totals?.revenue)
  const expenseTotal = toNumber(summary.expenses?.total)
  const invoices = toNumber(summary.totals?.invoices)

  const totals: Totals = {
    revenue,
    expenses: expenseTotal,
    net: revenue - expenseTotal,
    invoices,
    delivered: toNumber(summary.totals?.delivered),
    clients: toNumber(summary.totals?.clients),
    avgTicket: invoices > 0 ? revenue / invoices : 0,
  }

  const dailyMap = new Map(
    (summary.daily ?? []).map((row) => [
      String(row.date).slice(0, 10),
      { revenue: toNumber(row.revenue), invoices: toNumber(row.invoices) },
    ]),
  )
  const daily: DailyRow[] = eachDay(from, to).map((date) => ({
    date,
    revenue: dailyMap.get(date)?.revenue ?? 0,
    expenses: 0,
    invoices: dailyMap.get(date)?.invoices ?? 0,
  }))

  const hours: HourCell[] = (summary.hours ?? [])
    .filter((row) => typeof row.dow === 'number' && typeof row.hour === 'number')
    .map((row) => ({
      dow: row.dow as number,
      hour: row.hour as number,
      invoices: toNumber(row.invoices),
      revenue: toNumber(row.revenue),
    }))

  return {
    totals,
    daily,
    payments: withPercent(
      sortByAmount((summary.payments ?? []).map((row) => sliceFrom(row, row.method ?? 'unspecified'))),
      revenue,
    ),
    services: withPercent(
      sortByAmount((summary.services ?? []).map((row) => sliceFrom(row, row.name ?? '')).filter((s) => s.label)).slice(0, 8),
      revenue,
    ),
    expensesByCategory: withPercent(
      sortByAmount((summary.expenses?.by_category ?? []).map((row) => sliceFrom(row, row.category ?? 'other'))),
      expenseTotal,
    ),
    staff: withPercent(
      sortByAmount((summary.staff ?? []).map((row) => sliceFrom(row, row.name ?? 'unspecified'))),
      revenue,
    ),
    clients: clientSlices(transactions, revenue),
    hours,
    truncated: false,
  }
}

export const emptyModel = (from: string, to: string): AnalyticsModel => ({
  totals: emptyTotals(),
  daily: eachDay(from, to).map((date) => ({ date, revenue: 0, expenses: 0, invoices: 0 })),
  payments: [],
  services: [],
  expensesByCategory: [],
  staff: [],
  clients: [],
  hours: [],
  truncated: false,
})

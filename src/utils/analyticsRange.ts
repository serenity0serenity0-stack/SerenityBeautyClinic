/**
 * Analytics date-range math.
 *
 * Every boundary is computed from the Cairo date string the rest of the app
 * uses (YYYY-MM-DD), with pure UTC arithmetic on that string. No `new Date()`
 * local-time setters, so a device in another timezone or a run just after
 * midnight cannot shift the window by a day.
 *
 * Presets are calendar-aligned: month = 1st of this month, quarter = start of
 * this quarter, year = 1 Jan. The rolling window survives as its own option.
 */
import { getEgyptDateString } from './egyptTime'

export type RangeKey = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'last30' | 'custom'

export const PRESET_RANGES: RangeKey[] = ['day', 'week', 'month', 'quarter', 'year', 'last30']

const MS_PER_DAY = 86_400_000

/** YYYY-MM-DD -> UTC ms at midnight (no local timezone involved). */
const toUtcMs = (iso: string): number => {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, (m || 1) - 1, d || 1)
}

const toIso = (ms: number): string => new Date(ms).toISOString().slice(0, 10)

export const isIsoDate = (value: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(toUtcMs(value))

export const todayCairo = (): string => getEgyptDateString()

export const addDays = (iso: string, days: number): string => toIso(toUtcMs(iso) + days * MS_PER_DAY)

/** 0 = Sunday … 6 = Saturday, read from the date string itself. */
export const weekdayOf = (iso: string): number => new Date(toUtcMs(iso)).getUTCDay()

export const startOfMonth = (iso: string): string => `${iso.slice(0, 7)}-01`

export const startOfQuarter = (iso: string): string => {
  const month = Number(iso.slice(5, 7))
  const quarterStartMonth = Math.floor((month - 1) / 3) * 3 + 1
  return `${iso.slice(0, 4)}-${String(quarterStartMonth).padStart(2, '0')}-01`
}

export const startOfYear = (iso: string): string => `${iso.slice(0, 4)}-01-01`

/** Egyptian week starts on Saturday. */
export const startOfWeek = (iso: string): string => {
  const daysSinceSaturday = (weekdayOf(iso) + 1) % 7
  return addDays(iso, -daysSinceSaturday)
}

export interface ResolvedRange {
  from: string
  to: string
  /** Set when a custom range cannot be used as entered. */
  error: 'invalid' | null
}

export const resolveRange = (
  range: RangeKey,
  opts: { day: string; customFrom: string; customTo: string; today?: string },
): ResolvedRange => {
  const today = opts.today ?? todayCairo()

  switch (range) {
    case 'day': {
      const day = isIsoDate(opts.day) ? opts.day : today
      return { from: day, to: day, error: null }
    }
    case 'week':
      return { from: startOfWeek(today), to: today, error: null }
    case 'month':
      return { from: startOfMonth(today), to: today, error: null }
    case 'quarter':
      return { from: startOfQuarter(today), to: today, error: null }
    case 'year':
      return { from: startOfYear(today), to: today, error: null }
    case 'last30':
      return { from: addDays(today, -29), to: today, error: null }
    case 'custom': {
      const { customFrom, customTo } = opts
      if (!isIsoDate(customFrom) || !isIsoDate(customTo) || customFrom > customTo) {
        return { from: customFrom, to: customTo, error: 'invalid' }
      }
      return { from: customFrom, to: customTo, error: null }
    }
    default:
      return { from: startOfMonth(today), to: today, error: null }
  }
}

/** Every day in the range, inclusive. Guards against a pathological span. */
export const eachDay = (from: string, to: string, maxDays = 400): string[] => {
  if (!isIsoDate(from) || !isIsoDate(to) || from > to) return []
  const days: string[] = []
  const end = toUtcMs(to)
  for (let ms = toUtcMs(from); ms <= end && days.length < maxDays; ms += MS_PER_DAY) {
    days.push(toIso(ms))
  }
  return days
}

export const dayCount = (from: string, to: string): number =>
  isIsoDate(from) && isIsoDate(to) && from <= to
    ? Math.round((toUtcMs(to) - toUtcMs(from)) / MS_PER_DAY) + 1
    : 0

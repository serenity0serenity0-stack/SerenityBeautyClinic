export const formatCurrency = (amount: number, currency: string = 'EGP', locale: string = 'ar-EG-u-nu-latn'): string => {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export const formatNumber = (num: number, locale: string = 'ar-EG-u-nu-latn'): string => {
  return new Intl.NumberFormat(locale).format(num)
}

export const formatDate = (date: string | Date, locale: string = 'ar-EG-u-nu-latn'): string => {
  const d = typeof date === 'string' ? new Date(date) : date
  return new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(d)
}

export const formatTime = (time: string): string => {
  if (!time) return ''
  const [hours, minutes] = time.split(':')
  return `${hours}:${minutes}`
}

export const formatPhoneNumber = (phone: string): string => {
  // Egyptian phone format: 01X-XXXX-XXXX
  const cleaned = phone.replace(/\D/g, '')
  if (cleaned.length === 11) {
    return `${cleaned.slice(0, 3)}-${cleaned.slice(3, 7)}-${cleaned.slice(7)}`
  }
  return phone
}

export const validatePhoneNumber = (phone: string): boolean => {
  // Egyptian phone validation (01X-XXXX-XXXX or 01XXXXXXXXX)
  const regex = /^(01)[0-9]{9}$/
  const cleaned = phone.replace(/\D/g, '')
  return regex.test(cleaned)
}

export const toArabicIndic = (num: string | number): string => {
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩']
  return String(num).replace(/\d/g, (d) => arabicDigits[parseInt(d)])
}

export const fromArabicIndic = (num: string): string => {
  const arabicToWestern = {
    '٠': '0',
    '١': '1',
    '٢': '2',
    '٣': '3',
    '٤': '4',
    '٥': '5',
    '٦': '6',
    '٧': '7',
    '٨': '8',
    '٩': '9',
  }
  return num.replace(/[٠-٩]/g, (d) => arabicToWestern[d as keyof typeof arabicToWestern])
}

// ============================================
// Egypt Timezone Formatting
// ============================================

/**
 * Format date with Egypt timezone
 */
export const formatDateEgypt = (date: string | Date, locale: 'ar' | 'en' = 'ar'): string => {
  const d = typeof date === 'string' ? new Date(date) : date
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-EG', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Africa/Cairo',
  }).format(d)
}

/**
 * Format time with Egypt timezone
 */
export const formatTimeEgypt = (date: string | Date, locale: 'ar' | 'en' = 'ar'): string => {
  const d = typeof date === 'string' ? new Date(date) : date
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-EG', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Africa/Cairo',
  }).format(d)
}

/**
 * Format date and time together with Egypt timezone
 */
export const formatDateTimeEgypt = (date: string | Date, locale: 'ar' | 'en' = 'ar'): string => {
  const d = typeof date === 'string' ? new Date(date) : date
  return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-EG', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Africa/Cairo',
  }).format(d)
}

// ============================================
// Language-aware helpers (analytics)
// ============================================
// One place decides how money, counts and dates look, so a page cannot drift
// into hardcoded "ج.م" or Western digits in Arabic mode.

/**
 * Arabic mode keeps Arabic words and the ج.م label but prints Latin digits
 * (0-9), which is the owner's choice: -u-nu-latn switches the numbering system
 * only. English mode is untouched.
 */
export const localeForLanguage = (language?: string): string =>
  language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-EG'

export const formatMoney = (amount: number, language?: string, currency = 'EGP'): string =>
  formatCurrency(Number.isFinite(amount) ? amount : 0, currency, localeForLanguage(language))

export const formatCount = (value: number, language?: string): string =>
  new Intl.NumberFormat(localeForLanguage(language)).format(Number.isFinite(value) ? value : 0)

export const formatPercent = (value: number, language?: string): string =>
  `${new Intl.NumberFormat(localeForLanguage(language), { maximumFractionDigits: 1 }).format(
    Number.isFinite(value) ? value : 0,
  )}%`

const utcDate = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y || 1970, (m || 1) - 1, d || 1))
}

/** "5 Dec" / "٥ ديسمبر" for an axis tick. */
export const formatDayShort = (iso: string, language?: string): string =>
  new Intl.DateTimeFormat(localeForLanguage(language), {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(utcDate(iso))

/** "5 December 2026" for the range summary line. */
export const formatDayLong = (iso: string, language?: string): string =>
  new Intl.DateTimeFormat(localeForLanguage(language), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcDate(iso))

// ============================================
// Clocks: one rule for the whole app
// ============================================
// 12-hour everywhere, with ص/م in Arabic and AM/PM in English, Latin digits in
// both. Staff read 24-hour times wrong ("14:30" looks like 4:30 to them), so no
// screen prints a raw "HH:MM" any more.
//
// The database stores Cairo wall-clock times without a zone (transactions.date /
// transactions.time, bookings.booking_time, client_dues.created_at). A naive
// value is therefore read literally, not converted: converting it would shift it
// by the browser's offset. Only an instant that carries a zone (a Date, or an ISO
// string with Z / +hh:mm) is converted to Cairo time.

const clockSuffix = (hours24: number, language?: string): string =>
  hours24 >= 12 ? (language === 'ar' ? 'م' : 'PM') : (language === 'ar' ? 'ص' : 'AM')

const clockFromParts = (hours24: number, minute: number, second?: number, language?: string): string => {
  const h12 = hours24 % 12 || 12
  const mm = String(minute).padStart(2, '0')
  const ss = typeof second === 'number' ? `:${String(second).padStart(2, '0')}` : ''
  return `${h12}:${mm}${ss} ${clockSuffix(hours24, language)}`
}

/** Wall-clock parts of an instant, in Cairo time, as plain numbers. */
const cairoClockParts = (date: Date): { h: number; m: number; s: number } => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'Africa/Cairo',
  }).formatToParts(date)
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0)
  return { h: get('hour') % 24, m: get('minute'), s: get('second') }
}

const hasZone = (text: string): boolean => /[zZ]$|[+-]\d{2}:?\d{2}$/.test(text)

/** A naive timestamp read as wall clock: "2026-12-29T14:30:00" -> 14:30, untouched. */
const naiveClockParts = (text: string): { h: number; m: number; s: number } | null => {
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(text)
  if (!match) return null
  return { h: Number(match[2]) % 24, m: Number(match[3]), s: Number(match[4] ?? 0) }
}

/**
 * "3:05 م" / "3:05 PM". Accepts a bare clock ("14:30" or "14:30:00"), a naive
 * timestamp (read as wall clock), a Date, or a zoned ISO string (read in Cairo
 * time). Anything unparseable comes back untouched.
 */
export const formatClock = (
  value: string | number | Date | null | undefined,
  language?: string,
  opts: { seconds?: boolean } = {},
): string => {
  if (value === null || value === undefined || value === '') return ''
  const seconds = opts.seconds

  if (typeof value === 'number') {
    return clockFromParts(((Math.round(value) % 24) + 24) % 24, 0, seconds ? 0 : undefined, language)
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return ''
    const { h, m, s } = cairoClockParts(value)
    return clockFromParts(h, m, seconds ? s : undefined, language)
  }

  const text = String(value).trim()

  // Postgres hands back time columns with microseconds ("21:40:11.542594");
  // the fraction is dropped, the clock is kept.
  const bare = /^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(text)
  if (bare) {
    const hours = Number(bare[1])
    if (!Number.isFinite(hours) || hours > 23) return text
    return clockFromParts(hours, Number(bare[2]), seconds ? Number(bare[3] ?? 0) : undefined, language)
  }

  if (!hasZone(text)) {
    const naive = naiveClockParts(text)
    if (naive) return clockFromParts(naive.h, naive.m, seconds ? naive.s : undefined, language)
  }

  const parsed = new Date(text)
  if (Number.isNaN(parsed.getTime())) return text
  const { h, m, s } = cairoClockParts(parsed)
  return clockFromParts(h, m, seconds ? s : undefined, language)
}

/** "29 ديسمبر 2026، 3:05 م" — a dated row in a ledger or a log. */
export const formatStamp = (value: string | Date | null | undefined, language?: string): string => {
  if (!value) return ''
  const text = value instanceof Date ? null : String(value).trim()

  // A naive timestamp is Cairo wall clock: format its date part as written.
  if (text && !hasZone(text)) {
    const match = /^(\d{4})-(\d{2})-(\d{2})[T ]/.exec(text)
    if (match) {
      const day = new Intl.DateTimeFormat(localeForLanguage(language), {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
      }).format(utcDate(`${match[1]}-${match[2]}-${match[3]}`))
      const clock = formatClock(text, language)
      return language === 'ar' ? `${day}، ${clock}` : `${day}, ${clock}`
    }
  }

  const date = value instanceof Date ? value : new Date(String(value))
  if (Number.isNaN(date.getTime())) return String(value)
  const day = new Intl.DateTimeFormat(localeForLanguage(language), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Cairo',
  }).format(date)
  const clock = formatClock(date, language)
  return language === 'ar' ? `${day}، ${clock}` : `${day}, ${clock}`
}

/** A single hour as a clock label: 15 -> "3 م" / "3 PM". */
export const formatHour = (hour: number, language?: string): string =>
  clockFromParts(((Math.round(hour) % 24) + 24) % 24, 0, undefined, language)

/** Short weekday for a 0-6 index, Sunday = 0. */
export const formatWeekdayShort = (dow: number, language?: string): string => {
  const base = Date.UTC(2024, 0, 7) // a Sunday
  return new Intl.DateTimeFormat(localeForLanguage(language), {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(new Date(base + dow * 86_400_000))
}

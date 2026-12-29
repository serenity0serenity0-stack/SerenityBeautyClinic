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

/** Short weekday for a 0-6 index, Sunday = 0. */
export const formatWeekdayShort = (dow: number, language?: string): string => {
  const base = Date.UTC(2024, 0, 7) // a Sunday
  return new Intl.DateTimeFormat(localeForLanguage(language), {
    weekday: 'short',
    timeZone: 'UTC',
  }).format(new Date(base + dow * 86_400_000))
}

import { useMemo } from 'react'
import { getEgyptDateString, getEgyptTimeString } from '../utils/egyptTime'
import { bookingDateOf, bookingMinutesOf, timeToMinutes } from '../utils/bookingAvailability'

export interface GroupedDay {
  date: string
  bookings: any[]
}

export type BookingTab = 'today' | 'upcoming' | 'previous'

/** How far the list reaches from today, in days. 'all' means no ceiling. */
export type BookingPeriod = 'all' | '30' | '90'

export const PERIOD_DAYS: Record<Exclude<BookingPeriod, 'all'>, number> = { '30': 30, '90': 90 }

export interface GroupedBookingsResult {
  days: GroupedDay[]
  totalCount: number
  statusCounts: Record<string, number>
  counts: Record<BookingTab, number>
}

/** The shortest window the period control offers. */
export const UPCOMING_HORIZON_DAYS = 30

/** Cairo date string N days from today. */
const plusDays = (n: number): string => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' })
}

/**
 * A booking still to come: not cancelled, and not already past today. No ceiling: the
 * period control decides how far the list reaches, not this rule.
 * A completed appointment keeps its place: مكتمل means confirmed and coming, so it must
 * stay visible (and editable) on its own day until the day arrives.
 */
export const isUpcomingBooking = (b: any, today: string, nowMinutes: number): boolean => {
  const d = bookingDateOf(b.booking_time)
  if (!d) return false
  if (b.status === 'cancelled') return false
  if (d < today) return false
  if (d === today && bookingMinutesOf(b.booking_time) < nowMinutes) return false
  return true
}

/**
 * Group bookings by day for the active tab.
 * Every date decision goes through the Cairo calendar (getEgyptDateString), never the
 * browser's UTC date, so "today" means the same thing in the tabs, the groups and the
 * day strip. Tab counts are computed from the same filtered set the list renders.
 */
export const useGroupedBookings = (
  bookings: any[],
  tab: BookingTab,
  search: string,
  statusFilter: string,
  staffFilter: string,
  serviceFilter: string,
  selectedDate: string | null,
  period: BookingPeriod = 'all'
): GroupedBookingsResult => {
  return useMemo(() => {
    const today = getEgyptDateString()
    const nowMinutes = timeToMinutes(getEgyptTimeString())
    const q = search.trim().toLowerCase()
    // A search is a deliberate exception to the period: a name or a phone number must
    // reach every loaded booking, even one months outside the chosen window.
    const searchActive = q.length > 0
    const periodDays = period === 'all' ? null : PERIOD_DAYS[period]

    /** Inside the chosen window, both directions. Always true while searching. */
    const withinPeriod = (b: any): boolean => {
      if (periodDays === null || searchActive) return true
      const d = bookingDateOf(b.booking_time)
      if (!d) return false
      if (d > today) return d <= plusDays(periodDays)
      if (d < today) return d >= plusDays(-periodDays)
      return true
    }

    const matchesFilters = (b: any) => {
      if (q) {
        const name = (b.client_name || '').toLowerCase()
        const phone = (b.client_phone || '').toLowerCase()
        if (!name.includes(q) && !phone.includes(q)) return false
      }
      if (statusFilter && statusFilter !== 'all' && b.status !== statusFilter) return false
      if (staffFilter && staffFilter !== 'all' && (b.barber_id || b.barber_name) !== staffFilter) return false
      if (serviceFilter && serviceFilter !== 'all') {
        const svc = b.service_type || b.service_name || ''
        if (svc !== serviceFilter) return false
      }
      return true
    }

    const inTab = (b: any, which: BookingTab): boolean => {
      const d = bookingDateOf(b.booking_time)
      if (!withinPeriod(b)) return false
      if (which === 'today') return d === today
      if (which === 'upcoming') return isUpcomingBooking(b, today, nowMinutes)
      return d !== '' && d < today
    }

    const visible = (bookings || []).filter(matchesFilters)

    const counts: Record<BookingTab, number> = {
      today: visible.filter((b) => inTab(b, 'today')).length,
      upcoming: visible.filter((b) => inTab(b, 'upcoming')).length,
      previous: visible.filter((b) => inTab(b, 'previous')).length,
    }

    const filtered = visible.filter((b) => {
      if (!inTab(b, tab)) return false
      if (selectedDate && bookingDateOf(b.booking_time) !== selectedDate) return false
      return true
    })

    const groups: Record<string, any[]> = {}
    for (const b of filtered) {
      const d = bookingDateOf(b.booking_time)
      if (!groups[d]) groups[d] = []
      groups[d].push(b)
    }
    for (const d of Object.keys(groups)) {
      groups[d].sort((a, b) => bookingMinutesOf(a.booking_time) - bookingMinutesOf(b.booking_time))
    }
    const dayKeys = Object.keys(groups)
    if (tab === 'previous') {
      dayKeys.sort((a, b) => b.localeCompare(a))
    } else {
      dayKeys.sort((a, b) => a.localeCompare(b))
    }
    const days: GroupedDay[] = dayKeys.map((d) => ({ date: d, bookings: groups[d] }))

    const statusCounts: Record<string, number> = {}
    for (const b of filtered) {
      const s = b.status || 'unknown'
      statusCounts[s] = (statusCounts[s] || 0) + 1
    }

    return { days, totalCount: filtered.length, statusCounts, counts }
  }, [bookings, tab, search, statusFilter, staffFilter, serviceFilter, selectedDate, period])
}

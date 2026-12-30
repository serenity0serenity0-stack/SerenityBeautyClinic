import React, { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { getEgyptDateString, getEgyptTimeString } from '../../utils/egyptTime'
import { formatClock } from '../../utils/formatCurrency'
import { useQueueStatus } from '../../db/hooks/useQueueStatus'
import { useBarbers } from '../../db/hooks/useBarbers'
import {
  getBarberWorkingWindow,
  isBarberOffOnDate,
  minutesToTime,
  nextAvailableStart,
  timeToMinutes,
} from '../../utils/bookingAvailability'

/** The length the free-slot figure is computed for, shown on the label itself. */
const SLOT_DURATION = 30

/** Round a clock time up to the next step, so the figure is a slot and not the second hand. */
const roundUp = (time: string, step = 5): string => {
  const m = timeToMinutes(time)
  return minutesToTime(Math.ceil(m / step) * step)
}

const cairoDatePlus = (days: number): string => {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' })
}

export interface TodayGlanceProps {
  bookings: any[]
}

/**
 * The two numbers the desk actually needs, and nothing else.
 *
 *   free slot — the earliest free start today for a 30-minute appointment, across the
 *               doctors who are on duty, computed in memory from the bookings the page
 *               already holds. No query, no RPC. When the day is full it says so and
 *               offers the first slot of the next day instead of a blank.
 *   turn      — the queue position the clinic is at, from the same figure the old queue
 *               card used (people still to be served).
 *
 * The supporting facts sit beside them: the next turn time, the expected wait, and who
 * is next on the list. Replaces the seven-tile queue card on the bookings page.
 */
export const TodayGlance: React.FC<TodayGlanceProps> = ({ bookings }) => {
  const { t, i18n } = useTranslation()
  const { queueInfo } = useQueueStatus(bookings)
  const { barbers } = useBarbers()

  const free = useMemo(() => {
    const active = (barbers || []).filter((b: any) => b.active !== false)

    const earliest = (date: string, after: string): { time: string; doctor: string } | null => {
      let best: { time: string; doctor: string } | null = null
      for (const b of active) {
        if (isBarberOffOnDate(b, date)) continue
        const workingWindow = getBarberWorkingWindow(b, { start: 9 * 60, end: 21 * 60, active: true })
        if (!workingWindow.active) continue
        const start = nextAvailableStart({
          date,
          barberId: b.id,
          bookings,
          duration: SLOT_DURATION,
          workingWindow,
          after,
        })
        if (!start) continue
        if (!best || timeToMinutes(start) < timeToMinutes(best.time)) {
          best = { time: start, doctor: b.name || '' }
        }
      }
      return best
    }

    const todaySlot = earliest(getEgyptDateString(), roundUp(getEgyptTimeString()))
    if (todaySlot) return { kind: 'today' as const, ...todaySlot }

    const nextDay = cairoDatePlus(1)
    const nextDaySlot = earliest(nextDay, '00:00')
    if (nextDaySlot) return { kind: 'later' as const, date: nextDay, ...nextDaySlot }

    return { kind: 'none' as const }
  }, [barbers, bookings])

  const turnNumber = queueInfo.peopleAhead
  const nextBooking = queueInfo.nextBooking
  const nextTime = nextBooking ? formatClock(nextBooking.booking_time, i18n.language) : ''

  // Minutes are readable up to an hour and a half; past that nobody parses "1036 دقيقة",
  // so the wait turns into hours and minutes.
  const formatWait = (minutes: number): string => {
    if (minutes < 90) {
      return `${minutes} ${t('bookings.minute', { count: minutes, defaultValue: 'دقيقة' })}`
    }
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    const hoursLabel = `${hours} ${t('bookings.hour', { count: hours, defaultValue: 'ساعة' })}`
    if (rest === 0) return hoursLabel
    return `${hoursLabel} ${t('bookings.and', 'و')}${rest} ${t('bookings.minute', { count: rest, defaultValue: 'دقيقة' })}`
  }

  const bigNumber = (value: string) => (
    <div className="text-3xl md:text-4xl font-extrabold leading-none text-white">
      {value} <span className="text-base font-semibold text-[var(--ds-text-muted)]">{t('bookings.hour_suffix', 'م')}</span>
    </div>
  )

  return (
    <div className="mb-6 flex flex-wrap items-stretch gap-x-6 gap-y-4 rounded-[var(--ds-radius)] border border-[var(--ds-border)] bg-[var(--ds-surface)] px-5 py-4">
      {/* Free slot, or the honest fallback */}
      <div className="pe-6 border-e border-[var(--ds-border)]">
        {free.kind === 'today' && (
          <>
            <div className="mb-1 text-[11px] text-[var(--ds-text-muted)]">
              {t('bookings.free_slot_today', 'أقرب ميعاد فاضي النهاردة')} ·{' '}
              {t('bookings.free_slot_duration', 'لمدة {{minutes}} دقيقة', { minutes: SLOT_DURATION })}
            </div>
            {bigNumber(formatClock(free.time, i18n.language).replace(/\s*[صم]\s*$/, ''))}
          </>
        )}
        {free.kind === 'later' && (
          <>
            <div className="mb-1 text-[11px] text-[var(--ds-text-muted)]">
              {t('bookings.free_slot_today', 'أقرب ميعاد فاضي النهاردة')} ·{' '}
              {t('bookings.free_slot_duration', 'لمدة {{minutes}} دقيقة', { minutes: SLOT_DURATION })}
            </div>
            <div className="text-lg md:text-xl font-bold leading-tight text-red-300">
              {t('bookings.free_slot_none_today', 'لا يوجد ميعاد فاضي النهاردة')}
            </div>
            <div className="mt-1 text-xs text-[var(--ds-text-muted)]">
              {t('bookings.free_slot_next_day', 'أقرب ميعاد بكرة')}{' '}
              <span className="font-semibold text-white">
                {formatClock(free.time, i18n.language)}
                {free.doctor ? ` · ${free.doctor}` : ''}
              </span>
            </div>
          </>
        )}
        {free.kind === 'none' && (
          <>
            <div className="mb-1 text-[11px] text-[var(--ds-text-muted)]">
              {t('bookings.free_slot_today', 'أقرب ميعاد فاضي النهاردة')}
            </div>
            <div className="text-lg md:text-xl font-bold leading-tight text-red-300">
              {t('bookings.free_slot_none_at_all', 'لا يوجد ميعاد فاضي قريب')}
            </div>
          </>
        )}
      </div>

      {/* Turn */}
      <div className="pe-6 border-e border-[var(--ds-border)]">
        <div className="mb-1 text-[11px] text-[var(--ds-text-muted)]">
          {t('bookings.current_turn', 'الدور الحالي')}
        </div>
        <div className="text-3xl md:text-4xl font-extrabold leading-none text-pink-300">#{turnNumber}</div>
      </div>

      {/* The facts that used to be five more tiles */}
      <div className="ms-auto self-end text-xs leading-relaxed text-[var(--ds-text-muted)]">
        {nextBooking && (
          <div>
            {t('bookings.next_in_line', 'التالي في القائمة')}:{' '}
            <span className="font-semibold text-[var(--ds-text)]">
              {nextBooking.client_name} · {nextTime}
            </span>
          </div>
        )}
        <div>
          {t('bookings.next_turn_at', 'الدور التالي')}:{' '}
          <span className="font-semibold text-[var(--ds-text)]">{queueInfo.estimatedTime}</span>
        </div>
        <div>
          {t('bookings.expected_wait', 'الانتظار المتوقع')}:{' '}
          <span className="font-semibold text-[var(--ds-text)]">{formatWait(queueInfo.waitingMinutes)}</span>
        </div>
        {free.kind === 'today' && free.doctor && (
          <div>
            {t('bookings.free_slot_doctor', 'الطبيب')}:{' '}
            <span className="font-semibold text-[var(--ds-text)]">{free.doctor}</span>
          </div>
        )}
      </div>
    </div>
  )
}

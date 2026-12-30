import React, { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { X, Clock } from 'lucide-react'
import { formatClock } from '../../utils/formatCurrency'
import {
  bookingDateOf,
  bookingMinutesOf,
  generateSlots,
  getBarberWorkingWindow,
  minutesToTime,
} from '../../utils/bookingAvailability'

export interface RestoreSlotPickerProps {
  booking: any
  bookings: any[]
  barbers: any[]
  onPick: (time: string) => void
  onClose: () => void
}

/**
 * Shown when a cancelled booking is being put back but its original slot has been taken.
 * Same slot rules as the new-booking form (generateSlots), restricted to that doctor and
 * that day, and only the free slots are selectable. Picking one moves the booking and
 * confirms it in a single write, which is also what makes the database re-check overlaps.
 */
export const RestoreSlotPicker: React.FC<RestoreSlotPickerProps> = ({ booking, bookings, barbers, onPick, onClose }) => {
  const { t, i18n } = useTranslation()

  const date = bookingDateOf(booking.booking_time)
  const originalTime = minutesToTime(bookingMinutesOf(booking.booking_time))

  const slots = useMemo(() => {
    const barber = (barbers || []).find((b: any) => b.id === booking.barber_id) || null
    const workingWindow = getBarberWorkingWindow(barber, { start: 9 * 60, end: 21 * 60, active: true })
    return generateSlots({
      date,
      barberId: booking.barber_id,
      // The cancelled row never blocks its own slot, but leaving it out keeps the
      // grid identical to what the new-booking form would show.
      bookings: (bookings || []).filter((b: any) => b.id !== booking.id),
      duration: booking.duration || 30,
      workingWindow,
      skipPast: true,
    })
  }, [booking, bookings, barbers, date])

  const free = slots.filter((s) => s.available)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={onClose}>
      <div
        className="w-full max-w-2xl rounded-[var(--ds-radius)] border border-[var(--ds-border)] bg-[var(--ds-surface)] p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-1 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-white">{t('bookings.restore_pick_title', 'الموعد الأصلي بقى محجوز — اختار ميعاد تاني')}</h3>
            <p className="mt-1 text-xs text-[var(--ds-text-muted)]">
              {booking.client_name} · {booking.barber_name || ''} · {date} ·{' '}
              {t('bookings.restore_original', 'الأصلي')} {formatClock(originalTime, i18n.language)}
            </p>
          </div>
          <button onClick={onClose} className="rounded-lg bg-white/10 p-1.5 text-white" aria-label={t('common.close', 'إغلاق')}>
            <X size={16} />
          </button>
        </div>

        <p className="mt-2 flex items-center gap-1.5 text-xs text-[var(--ds-text-muted)]">
          <Clock size={12} />
          {t('bookings.restore_pick_hint', 'الميعاد المتاح بس هو اللي هيتقبل، والحجز هيرجع مؤكد على الميعاد الجديد')}
        </p>

        {free.length === 0 ? (
          <p className="mt-4 text-sm text-red-300">
            {t('bookings.restore_no_slots', 'مفيش ميعاد فاضي في اليوم ده — جرّب تعدّل التاريخ من تعديل الحجز')}
          </p>
        ) : (
          <div className="mt-4 grid max-h-72 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-5">
            {slots.map((s) => {
              const taken = !s.available
              return (
                <button
                  key={s.time}
                  type="button"
                  disabled={taken}
                  onClick={() => onPick(s.time)}
                  className={
                    taken
                      ? 'cursor-not-allowed rounded-lg border border-white/10 bg-white/5 px-2 py-2 text-xs text-gray-500 line-through'
                      : 'rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2 py-2 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/20'
                  }
                  title={taken ? t('bookings.slot_taken', 'محجوز') : undefined}
                >
                  {formatClock(s.time, i18n.language)}
                </button>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

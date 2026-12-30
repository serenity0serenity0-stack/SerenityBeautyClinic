import React, { memo } from 'react'
import { ChevronDown, ChevronRight, Stethoscope, Sparkles, Clock, XCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { StatusBadge } from './StatusBadge'
import { formatClock } from '../../utils/formatCurrency'

export interface BookingRowProps {
  booking: any
  isOpen: boolean
  onToggle: (id: string) => void
  highlightedText?: string
}

const BookingRowInner: React.FC<BookingRowProps> = ({ booking, isOpen, onToggle }) => {
  const { t, i18n } = useTranslation()
  const time = formatClock(booking.booking_time, i18n.language)
  const phone = booking.client_phone || ''
  const doctor = booking.barber_name || ''
  const service = booking.service_type || booking.service_name || ''
  const duration = booking.duration || 0

  return (
    <div
      role="button"
      tabIndex={0}
      aria-expanded={isOpen}
      aria-controls={`details-${booking.id}`}
      onClick={() => onToggle(booking.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onToggle(booking.id)
        }
      }}
      className={`px-3 py-2 border-b border-white/5 cursor-pointer transition-colors ${
        isOpen ? 'bg-pink-500/5 border-s-2 border-s-pink-500' : 'hover:bg-white/5'
      }`}
      style={{ minHeight: 44 }}
    >
      <div className="flex items-center gap-2">
        <span className="text-gray-400 shrink-0">
          {isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
        </span>
        <span className="text-white font-mono text-sm shrink-0 w-16">{time}</span>
        <span className="text-white font-medium truncate flex-1 min-w-0">{booking.client_name || '—'}</span>
        {phone && (
          <a
            href={`tel:${phone}`}
            onClick={(e) => e.stopPropagation()}
            className="text-gray-400 text-xs shrink-0 hover:text-pink-400 hidden sm:inline"
            dir="ltr"
          >
            {phone}
          </a>
        )}
        <StatusBadge status={booking.status} />
      </div>

      {/* Doctor, service and duration stay on the row: two bookings at the same
          minute for different doctors used to look identical until opened. */}
      {(doctor || service || duration > 0) && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 ms-6 mt-0.5 text-xs text-gray-400">
          {doctor && (
            <span className="flex items-center gap-1 min-w-0">
              <Stethoscope size={12} className="shrink-0" />
              <span className="truncate">{doctor}</span>
            </span>
          )}
          {service && (
            <span className="flex items-center gap-1 min-w-0">
              <Sparkles size={12} className="shrink-0" />
              <span className="truncate">{service}</span>
            </span>
          )}
          {duration > 0 && (
            <span className="flex items-center gap-1 shrink-0">
              <Clock size={12} className="shrink-0" />
              {duration} {t('bookings.minute', { count: duration, defaultValue: 'min' })}
            </span>
          )}
        </div>
      )}

      {/* Why it was cancelled, on the row itself: the reason is what the staff look for later. */}
      {booking.status === 'cancelled' && booking.cancel_reason && (
        <div className="flex items-start gap-1 ms-6 mt-0.5 text-xs text-red-300/90">
          <XCircle size={12} className="shrink-0 mt-0.5" />
          <span className="truncate">
            {t('bookings.cancel_reason', 'سبب الإلغاء')}: {booking.cancel_reason}
          </span>
        </div>
      )}
    </div>
  )
}

export const BookingRow = memo(BookingRowInner)

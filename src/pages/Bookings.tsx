import React, { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useBookings, translateBookingError } from '../db/hooks/useBookings'
import { useClients } from '../db/hooks/useClients'
import { useGroupedBookings, type BookingPeriod } from '../hooks/useGroupedBookings'
import { useBarbers } from '../db/hooks/useBarbers'
import { useSettings } from '../db/hooks/useSettings'
import { useWaitingList } from '../db/hooks/useWaitingList'
import { Booking, Client } from '../db/supabase'
import { getEgyptDateString } from '../utils/egyptTime'
import { formatClock, formatHour } from '../utils/formatCurrency'
import {
  buildBookingTime,
  bookingDateOf,
  bookingMinutesOf,
  timeToMinutes,
  getBarberWorkingWindow,
  isBarberOffOnDate,
  generateSlots,
  nextAvailableStart,
  minutesToTime,
} from '../utils/bookingAvailability'
import { motion, AnimatePresence } from 'framer-motion'
import { BookingDayGroup } from '../components/bookings/BookingDayGroup'
import { BookingsToolbar, type ActiveFilter } from '../components/bookings/BookingsToolbar'
import { DateJumpStrip } from '../components/bookings/DateJumpStrip'
import {
  Clock,
  Plus,
  X,
  Search,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { TodayGlance } from '../components/bookings/TodayGlance'
import { RestoreSlotPicker } from '../components/bookings/RestoreSlotPicker'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'

interface NewBooking {
  searchQuery: string
  client_id: string | null
  client_name: string
  client_phone: string
  barber_id: string | null
  service_type: string
  booking_date: string
  booking_time: string
  duration: number
}

interface TimeSlot {
  time: string
  available: boolean
  reason?: string
  bookingCount?: number
  hasCompletedBooking?: boolean  // True if a completed booking exists at this time
  hasPendingBooking?: boolean     // True if a pending booking exists at this time
}

export const Bookings: React.FC = () => {
  const { t, i18n } = useTranslation()
  const { loading, bookings, addBooking, updateBooking, deleteBooking, isTimeSlotAvailable } = useBookings()
  const { searchClients } = useClients()
  const { barbers } = useBarbers()
  const { settings, updateSetting } = useSettings()
  const { waiting, fetchWaitingList } = useWaitingList()

  const [showModal, setShowModal] = React.useState(false)
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [tab, setTab] = React.useState<'today' | 'upcoming' | 'previous'>('today')
  const [search, setSearch] = React.useState('')
  const [statusFilter, setStatusFilter] = React.useState('all')
  const [staffFilter, setStaffFilter] = React.useState('all')
  const [serviceFilter, setServiceFilter] = React.useState('all')
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('asc')
  const [period, setPeriod] = React.useState<BookingPeriod>('all')
  const [restoring, setRestoring] = React.useState<Booking | null>(null)
  const [selectedDate, setSelectedDate] = React.useState<string | null>(null)
  const [openBookingId, setOpenBookingId] = React.useState<string | null>(null)
  const [expandedDays, setExpandedDays] = React.useState<Set<string>>(new Set())

  const [showWaitingList, setShowWaitingList] = React.useState(false)
  const [searchResults, setSearchResults] = React.useState<Client[]>([])
  const [showSearchResults, setShowSearchResults] = React.useState(false)
  const [workingHours, setWorkingHours] = React.useState({ start: 9, end: 20 }) // 9 AM to 8 PM
  const [showWorkingHoursModal, setShowWorkingHoursModal] = React.useState(false)
  const [bookingToDelete, setBookingToDelete] = React.useState<Booking | null>(null)

  // Load clinic-wide working hours from settings (fallback to defaults).
  React.useEffect(() => {
    const saved = settings['working_hours']
    if (saved && typeof saved.start === 'number' && typeof saved.end === 'number') {
      setWorkingHours({ start: saved.start, end: saved.end })
    }
  }, [settings])

  const [formData, setFormData] = React.useState<NewBooking>({
    searchQuery: '',
    client_id: null,
    client_name: '',
    client_phone: '',
    barber_id: null,
    service_type: '',
    booking_date: getEgyptDateString(),
    booking_time: '10:00',
    duration: 30,
  })

  // Tab rules live in useGroupedBookings so the counts and the list cannot disagree.

  /**
   * Compute available/blocked time slots for a date + doctor.
   * Uses the shared availability util: per-doctor working hours, days off,
   * vacations, continuous duration-aware scheduling, and Cairo-local past guard.
   */
  const computeSlots = (date: string, selectedbarber_id?: string, duration = 30): TimeSlot[] => {
    const barber = barbers?.find((b) => b.id === selectedbarber_id)

    // Per-doctor working window, falling back to the clinic-wide hours.
    const workingWindow = getBarberWorkingWindow(barber, {
      start: workingHours.start * 60,
      end: workingHours.end * 60,
      active: true,
    })

    // Doctor is off duty (day off / vacation) -> no slots.
    if (isBarberOffOnDate(barber, date)) return []

    // When editing, the appointment being edited must not block its own slot.
    const visibleBookings = editingId ? bookings.filter((b) => b.id !== editingId) : bookings

    const slots = generateSlots({
      date,
      barberId: selectedbarber_id,
      bookings: visibleBookings,
      duration,
      workingWindow,
      skipPast: true,
    })

    // Pre-compute per-hour booking counts (UI badges) in one pass.
    const hourCounts = new Map<number, number>()
    const hourPending = new Set<number>()
    for (const b of bookings) {
      if (bookingDateOf(b.booking_time) !== date) continue
      if (b.barber_id && selectedbarber_id && b.barber_id !== selectedbarber_id) continue
      if (b.status === 'cancelled') continue
      const hour = Math.floor(bookingMinutesOf(b.booking_time) / 60)
      hourCounts.set(hour, (hourCounts.get(hour) || 0) + 1)
      if (b.status !== 'completed') hourPending.add(hour)
    }

    return slots.map((s) => {
      const hour = parseInt(s.time.split(':')[0], 10)
      return {
        time: s.time,
        available: s.available,
        reason: s.reason,
        bookingCount: hourCounts.get(hour) || 0,
        hasCompletedBooking: false,
        hasPendingBooking: hourPending.has(hour),
      }
    })
  }

  // Memoized slots for the currently selected doctor/date/duration
  const availableSlots = useMemo<TimeSlot[]>(
    () =>
      formData.booking_date
        ? computeSlots(formData.booking_date, formData.barber_id || undefined, formData.duration)
        : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      bookings,
      barbers,
      editingId,
      formData.booking_date,
      formData.barber_id,
      formData.duration,
      workingHours.start,
      workingHours.end,
    ]
  )

  // Keep the selected time valid when the duration/date/doctor changes the grid.
  // Never touches the database — this only fixes the in-progress form.
  // While editing an existing booking we keep its saved start time as-is.
  React.useEffect(() => {
    if (editingId) return
    if (!availableSlots.length) return
    const current = availableSlots.find((s) => s.time === formData.booking_time && s.available)
    if (current) return
    const first = availableSlots.find((s) => s.available)
    if (first) {
      setFormData((prev) => ({ ...prev, booking_time: first.time }))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availableSlots, editingId])

  // Memoized booking preview info (queue, wait, start/end, next available)
  const previewInfo = useMemo(() => {
    if (!formData.booking_time || !formData.booking_date) return null
    const duration =
      Number.isFinite(formData.duration) && formData.duration >= 5 ? Math.floor(formData.duration) : 30
    const startMinutes = timeToMinutes(formData.booking_time)
    const endMinutes = startMinutes + duration

    const barber = barbers?.find((b) => b.id === formData.barber_id)
    const workingWindow = getBarberWorkingWindow(barber, {
      start: workingHours.start * 60,
      end: workingHours.end * 60,
      active: true,
    })
    const visibleBookings = editingId ? bookings.filter((b) => b.id !== editingId) : bookings

    const dayBookings = visibleBookings.filter(
      (b: any) => bookingDateOf(b.booking_time) === formData.booking_date && b.status !== 'cancelled'
    )
    const before = dayBookings.filter(
      (b: any) => bookingMinutesOf(b.booking_time) < startMinutes
    )
    const queue_number = before.length + 1
    const totalWaitMinutes = before.reduce((sum, b: any) => sum + (b.duration || 30), 0)

    const nextStart = nextAvailableStart({
      date: formData.booking_date,
      barberId: formData.barber_id || undefined,
      bookings: visibleBookings,
      duration,
      workingWindow,
      after: minutesToTime(endMinutes),
    })

    return {
      queue_number,
      estimatedWait: totalWaitMinutes,
      duration,
      startTime: formData.booking_time,
      endTime: minutesToTime(endMinutes),
      nextStart,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    bookings,
    barbers,
    editingId,
    formData.booking_time,
    formData.booking_date,
    formData.barber_id,
    formData.duration,
    workingHours.start,
    workingHours.end,
  ])


  // Search for clients (server-side, debounced, with stale-request guard)
  const searchRequestRef = React.useRef(0)
  const searchDebounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleClientSearch = (query: string) => {
    setFormData({ ...formData, searchQuery: query })

    if (query.length < 2) {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
      setShowSearchResults(false)
      return
    }

    const requestId = ++searchRequestRef.current
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current)
    searchDebounceRef.current = setTimeout(async () => {
      try {
        const results = await searchClients(query)
        if (requestId !== searchRequestRef.current) return
        setSearchResults(results || [])
        setShowSearchResults(true)
      } catch {
        if (requestId === searchRequestRef.current) {
          setSearchResults([])
          setShowSearchResults(true)
        }
      }
    }, 250)
  }

  const selectClient = (client: Client) => {
    setFormData({
      ...formData,
      searchQuery: '',
      client_id: client.id || null,
      client_name: client.name,
      client_phone: client.phone,
    })
    setShowSearchResults(false)
  }

  const resetForm = () => {
    setFormData({
      searchQuery: '',
      client_id: null,
      client_name: '',
      client_phone: '',
      barber_id: null,
      service_type: '',
      booking_date: getEgyptDateString(),
      booking_time: '10:00',
      duration: 30,
    })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // Order: Doctor → Client → Date/Time
    if (!formData.barber_id) {
      toast.error(t('bookings.auto_1'))
      return
    }

    if (!formData.client_id) {
      toast.error(t('bookings.auto_2'))
      return
    }

    if (!formData.booking_date || formData.booking_date.trim() === '') {
      toast.error(t('bookings.auto_3'))
      return
    }

    if (!formData.booking_time || formData.booking_time.trim() === '') {
      toast.error(t('bookings.auto_4'))
      return
    }

    // فحص صيغة التاريخ والوقت
    const dateRegex = /^\d{4}-\d{2}-\d{2}$/
    const timeRegex = /^\d{2}:\d{2}$/

    if (!dateRegex.test(formData.booking_date)) {
      toast.error(t('bookings.auto_5'))
      return
    }

    if (!timeRegex.test(formData.booking_time)) {
      toast.error(t('bookings.auto_6'))
      return
    }

    // فحص المدة
    const safeDuration =
      Number.isFinite(formData.duration) && formData.duration >= 5
        ? Math.floor(formData.duration)
        : 0

    if (safeDuration < 5) {
      toast.error(t('bookings.auto_7'))
      return
    }

    // فحص إذا كان الوقت متاحاً في الشبكة المحسوبة (المدة الحالية)
    if (!editingId) {
      const selectedSlot = availableSlots.find((s) => s.time === formData.booking_time)
      if (!selectedSlot || !selectedSlot.available) {
        toast.error(
          selectedSlot?.reason
            ? t('bookings.slot_taken', { reason: selectedSlot.reason })
            : t('bookings.auto_8')
        )
        return
      }
    }

    try {
      const booking_time = buildBookingTime(formData.booking_date, formData.booking_time)

      // تحقق نهائي من صحة الوقت قبل الإرسال
      if (!booking_time || booking_time.trim() === '') {
        toast.error(t('bookings.auto_9'))
        return
      }

      if (editingId) {
        // تعديل الحجز
        const updates: Partial<Booking> = {
          client_id: formData.client_id,
          client_name: formData.client_name,
          client_phone: formData.client_phone,
          barber_id: formData.barber_id || undefined,
          service_type: formData.service_type || undefined,
          booking_time: booking_time,
          duration: safeDuration,
        }

        await updateBooking(editingId, updates)
        setEditingId(null)
        toast.success(t('bookings.auto_10'))
      } else {
        // إنشاء حجز جديد
        await addBooking({
          client_id: formData.client_id,
          client_name: formData.client_name,
          client_phone: formData.client_phone,
          barber_id: formData.barber_id || undefined,
          barber_name: formData.barber_id
            ? barbers?.find((b) => b.id === formData.barber_id)?.name
            : undefined,
          service_type: formData.service_type || undefined,
          booking_time: booking_time,
          duration: safeDuration,
          status: 'pending',
          queue_number: 0, // Will be calculated by addBooking
        } as any)
        toast.success(t('bookings.auto_11'))
      }

      // إعادة تعيين النموذج
      resetForm()
      setShowModal(false)
    } catch (error: any) {
      console.error('Error saving booking:', error)

      // معالجة أخطاء قاعدة البيانات برسائل واضحة
      if (error.message?.includes('booking_time') || error.message?.includes('NOT NULL')) {
        toast.error(t('bookings.auto_12'))
      } else {
        toast.error(`❌ ${translateBookingError(error.message)}`)
      }
    }
  }

  const handleEdit = (booking: any) => {
    const booking_date = booking.booking_time.split('T')[0]
    const booking_time = booking.booking_time.split('T')[1]?.substring(0, 5) || '10:00'

    setFormData({
      searchQuery: '',
      client_id: booking.client_id,
      client_name: booking.client_name,
      client_phone: booking.client_phone,
      barber_id: booking.barber_id || null,
      service_type: booking.service_type || '',
      booking_date,
      booking_time,
      duration: booking.duration || 30,
    })
    setEditingId(booking.id || null)
    setShowModal(true)
  }

  const handleDelete = async (id: string) => {
    const target = bookings.find((b) => b.id === id) || null
    setBookingToDelete(target)
  }

  const handleConfirmDelete = async () => {
    if (!bookingToDelete?.id) return
    try {
      await deleteBooking(bookingToDelete.id)
      toast.success(t('bookings.auto_13'))
    } catch (err) {
      toast.error(`❌ ${(err as Error)?.message || t('bookings.auto_14')}`)
    } finally {
      setBookingToDelete(null)
    }
  }

  // Restoring a cancelled booking puts it back to confirmed. The database trigger does not
  // re-check overlaps on a status-only update, so this check is the only guard: without it a
  // restore could silently double-book the doctor's slot.
  const handleRestore = async (id: string) => {
    const booking = bookings.find((b) => b.id === id)
    if (!booking) return
    if (isTimeSlotAvailable(booking.booking_time, booking.barber_id, booking.duration)) {
      await updateBooking(id, { status: 'confirmed' })
      return
    }
    // The original slot is gone. Rather than refuse, let her pick a free one for the same
    // doctor and day; the restore then moves the time, which is also what makes the
    // database re-run its overlap guard on the write.
    setRestoring(booking)
  }

  const handleRestoreAt = async (time: string) => {
    if (!restoring || !restoring.id) return
    const date = bookingDateOf(restoring.booking_time)
    await updateBooking(restoring.id, {
      status: 'confirmed',
      booking_time: buildBookingTime(date, time),
    })
    setRestoring(null)
  }

  const handleStatusChange = async (id: string, status: Booking['status'], cancelReason?: string) => {
    // The reason travels with the status in one write; an empty one is simply left off.
    await updateBooking(
      id,
      status === 'cancelled' && cancelReason ? { status, cancel_reason: cancelReason } : { status }
    )
    // Available slots recompute automatically when bookings refresh
  }

  const clearAllFilters = () => {
    setSearch('')
    setStatusFilter('all')
    setStaffFilter('all')
    setServiceFilter('all')
    setSelectedDate(null)
    setPeriod('all')
  }

  const activeFilters: ActiveFilter[] = []
  if (search.trim()) activeFilters.push({ key: 'search', label: `"${search.trim()}"`, onClear: () => setSearch('') })
  if (statusFilter !== 'all') activeFilters.push({ key: 'status', label: t(`bookings.status.${statusFilter}`, { defaultValue: statusFilter }), onClear: () => setStatusFilter('all') })
  if (staffFilter !== 'all') activeFilters.push({ key: 'staff', label: staffFilter, onClear: () => setStaffFilter('all') })
  if (serviceFilter !== 'all') activeFilters.push({ key: 'service', label: serviceFilter, onClear: () => setServiceFilter('all') })
  if (selectedDate) activeFilters.push({ key: 'day', label: selectedDate, onClear: () => setSelectedDate(null) })
  if (period !== 'all') activeFilters.push({
    key: 'period',
    label: t(period === '30' ? 'bookings.period_30' : 'bookings.period_90', period === '30' ? 'خلال 30 يوم' : 'خلال 3 شهور'),
    onClear: () => setPeriod('all'),
  })

  const statusOptions = Array.from(new Set((bookings || []).map((b: any) => b.status).filter(Boolean)))
  const staffOptions = Array.from(new Set((bookings || []).map((b: any) => b.barber_name || b.barber_id).filter(Boolean)))
  const serviceOptions = Array.from(new Set((bookings || []).map((b: any) => b.service_type || b.service_name).filter(Boolean)))

  const grouped = useGroupedBookings(bookings, tab, search, statusFilter, staffFilter, serviceFilter, selectedDate, period)
  const days = sortOrder === 'desc' ? [...grouped.days].reverse() : grouped.days

  React.useEffect(() => {
    if (selectedDate && days.length === 0) {
      setSelectedDate(null)
    }
  }, [selectedDate, days.length])

  return (
    <div className="min-h-screen py-6">
      {/* Two numbers and the facts that matter, in place of the old seven-tile queue card */}
      <TodayGlance bookings={bookings} />

      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-3 mb-8">
        <h1 className="ds-page-title">{t('bookings.page_title')}</h1>
        <div className="flex flex-wrap gap-2">
          <motion.button
            onClick={() => setShowWorkingHoursModal(true)}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            className="flex items-center gap-2 bg-blue-500/20 text-blue-300 px-4 py-2 rounded-[var(--ds-radius-sm)] font-semibold hover:bg-blue-500/30 transition border border-blue-500/30"
            title={t('bookings.set_hours')}
          >
            <Clock size={18} />
            <span className="whitespace-nowrap">{formatHour(workingHours.start, i18n.language)} - {formatHour(workingHours.end, i18n.language)}</span>
          </motion.button>
          <motion.button
            onClick={() => {
              setShowWaitingList((v) => !v)
              if (!showWaitingList) fetchWaitingList()
            }}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            className="flex items-center gap-2 bg-amber-500/20 text-amber-300 px-4 py-2 rounded-[var(--ds-radius-sm)] font-semibold hover:bg-amber-500/30 transition border border-amber-500/30"
            title={t('bookings.waitlist')}
          >
            <Clock size={18} />
            <span className="whitespace-nowrap">{t('bookings.waitlist')} ({waiting.length})</span>
          </motion.button>
          <motion.button
            onClick={() => {
              setEditingId(null)
              resetForm()
              setShowModal(true)
            }}
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            className="flex items-center gap-2 ds-btn ds-btn--primary px-4 sm:px-6"
          >
            <Plus size={20} />{t('bookings.auto_19')}</motion.button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 mb-4">
        {(['today', 'upcoming', 'previous'] as const).map((tabKey) => (
          <button
            key={tabKey}
            onClick={() => { setTab(tabKey); setSelectedDate(null) }}
            className={`px-4 py-2 rounded-[var(--ds-radius-sm)] font-semibold text-sm transition ${tab === tabKey ? 'bg-gradient-to-r from-pink-600 to-pink-700 text-white' : 'bg-[var(--ds-surface-raised)] text-gray-300 hover:bg-[var(--ds-surface-raised)]'}`}
          >
            {tabKey === 'today' ? t('bookings.auto_15') : tabKey === 'upcoming' ? t('bookings.auto_16') : t('bookings.auto_17')} ({grouped.counts[tabKey]})
          </button>
        ))}
      </div>

      <BookingsToolbar
        search={search}
        onSearchChange={setSearch}
        statusFilter={statusFilter}
        onStatusFilterChange={setStatusFilter}
        staffFilter={staffFilter}
        onStaffFilterChange={setStaffFilter}
        serviceFilter={serviceFilter}
        onServiceFilterChange={setServiceFilter}
        statusOptions={statusOptions}
        staffOptions={staffOptions}
        serviceOptions={serviceOptions}
        sortOrder={sortOrder}
        onSortOrderChange={setSortOrder}
        period={period}
        onPeriodChange={setPeriod}
        onExpandAll={() => setExpandedDays(new Set(days.map((d) => d.date)))}
        onCollapseAll={() => setExpandedDays(new Set())}
        lang={i18n.language === 'ar' ? 'ar' : 'en'}
        totalCount={grouped.totalCount}
        dayCount={days.length}
        statusCounts={grouped.statusCounts}
        activeFilters={activeFilters}
        onClearAll={clearAllFilters}
      />

      {/* The period is deliberately skipped while searching, and the screen has to say so,
          otherwise a result from outside the window contradicts the filter above it. */}
      {search.trim() && period !== 'all' && (
        <p className="mb-3 text-xs text-amber-300/90">
          {t('bookings.search_ignores_period', 'البحث بيشوف كل الحجوزات، حتى اللي خارج الفترة المختارة')}
        </p>
      )}

      <DateJumpStrip
        days={days}
        selectedDate={selectedDate}
        onJump={(d) => setSelectedDate((prev) => (prev === d ? null : d))}
        onClear={() => setSelectedDate(null)}
        lang={i18n.language === 'ar' ? 'ar' : 'en'}
      />

      {/* Bookings Grid */}
      {loading ? (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="glass-dark rounded-[var(--ds-radius-sm)] p-4 border border-[var(--ds-border)] animate-pulse h-12" />
          ))}
        </div>
      ) : days.length === 0 ? (
        <div className="text-center py-12 text-gray-400">
          <AlertCircle className="mx-auto mb-4 text-pink-400/50" size={40} />
          <p>
            {activeFilters.length > 0
              ? t('bookings.empty_filtered')
              : tab === 'today'
              ? t('bookings.empty_today')
              : tab === 'upcoming'
              ? t('bookings.empty_upcoming', 'لا توجد حجوزات قادمة')
              : t('bookings.empty_previous')}
          </p>
          {activeFilters.length > 0 && (
          <button
            onClick={clearAllFilters}
            className="mt-4 px-4 py-2 bg-[var(--ds-surface-raised)] text-white rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)] text-sm hover:bg-[var(--ds-surface-raised)]"
          >
            {t('bookings.clear_filters')}
          </button>
          )}
        </div>
      ) : (
        days.map((day) => (
          <BookingDayGroup
            key={day.date}
            date={day.date}
            bookings={day.bookings}
            lang={i18n.language === 'ar' ? 'ar' : 'en'}
            expanded={expandedDays.has(day.date) || (expandedDays.size === 0 && day.date === days[0]?.date)}
            onToggleExpand={(d) => setExpandedDays((prev) => {
              const next = new Set(prev)
              if (next.has(d)) { next.delete(d) } else { next.add(d) }
              return next
            })}
            openBookingId={openBookingId}
            onToggleBooking={(id) => setOpenBookingId((prev) => (prev === id ? null : id))}
            onConfirm={(id) => handleStatusChange(id, 'completed')}
            onEdit={handleEdit}
            onCancel={(id, reason) => handleStatusChange(id, 'cancelled', reason)}
            onRestore={handleRestore}
            onDelete={handleDelete}
          />
        ))
      )}

      {/* Modal */}
      <AnimatePresence>
        {showModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/60 backdrop-blur z-50 flex items-center justify-center p-4"
            onClick={() => setShowModal(false)}
          >
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="glass-dark rounded-[var(--ds-radius-sm)] p-6 sm:p-8 w-full max-w-2xl max-h-[90vh] overflow-y-auto border border-pink-500/20"
              role="dialog"
              aria-modal="true"
              aria-label={editingId ? t('bookings.auto_18') : t('bookings.auto_19')}
            >
              <div className="flex justify-between items-center mb-6">
                <h2 className="ds-section-title">
                  {editingId ? t('bookings.auto_18') : t('bookings.auto_19')}
                </h2>
                <button
                  onClick={() => setShowModal(false)}
                  className="p-2 hover:bg-[var(--ds-surface-raised)] rounded-[var(--ds-radius-sm)] transition"
                  aria-label={t('common.close')}
                >
                  <X size={20} className="text-gray-400" />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6">
                {/* Barber Selection - FIRST STEP */}
                <div>
                  <label className="block text-sm font-semibold text-white mb-2">
                    💼 {t('bookings.choose_doctor')} *
                  </label>
                  <div className="space-y-2">
                    <select
                      value={formData.barber_id || ''}
                      onChange={(e) => {
                        if (e.target.value) {
                          setFormData({ ...formData, barber_id: e.target.value })
                        }
                      }}
                      className="w-full bg-[var(--ds-surface-raised)] text-white px-4 py-2 rounded-[var(--ds-radius-sm)] border-2 border-[var(--ds-border-strong)] focus:border-pink-500 focus:outline-none focus:bg-[var(--ds-surface-raised)] transition"
                    >
                      <option value="">{t('bookings.choose_doctor_option')}</option>
                      {barbers
                        ?.filter((b) => b.active)
                        .map((barber) => (
                          <option key={barber.id} value={barber.id}>
                            💼 {barber.name}
                          </option>
                        ))}
                    </select>

                  </div>

                  {formData.barber_id && (
                    <div className="mt-2 p-3 bg-green-500/10 border border-green-500/30 rounded-[var(--ds-radius-sm)]">
                      <p className="text-green-400 text-sm font-semibold">
                        ✓ {barbers?.find((b) => b.id === formData.barber_id)?.name}
                      </p>
                    </div>
                  )}
                </div>

                {/* Client Search */}
                <div>
                  <label className="block text-sm font-semibold text-white mb-2">
                    {t('bookings.search_client')} *
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      placeholder={t('bookings.search_client_ph')}
                      value={formData.searchQuery}
                      onChange={(e) => handleClientSearch(e.target.value)}
                      className="w-full bg-[var(--ds-surface-raised)] text-white px-4 py-2 rounded-[var(--ds-radius-sm)] border-2 border-white/30 focus:border-pink-500 focus:outline-none focus:bg-white/20 transition placeholder-gray-300 pe-10"
                    />
                    <Search className="absolute end-3 top-1/2 -translate-y-1/2 text-gray-400" size={18} />

                    {/* Search Results Dropdown */}
                    {showSearchResults && searchResults.length > 0 && (
                      <div className="absolute top-full start-0 w-full mt-1 bg-gray-900 border-2 border-pink-500 rounded-[var(--ds-radius-sm)] shadow-2xl z-50 max-h-48 overflow-y-auto">
                        {searchResults.map((client) => (
                          <motion.button
                            key={client.id}
                            type="button"
                            onClick={() => selectClient(client)}
                            whileHover={{ backgroundColor: '#8A5FB0' }}
                            className="w-full text-start px-4 py-3 text-white hover:bg-gradient-to-r from-pink-600 to-pink-700 hover:text-dark transition border-b border-gray-700 last:border-b-0 font-medium"
                          >
                            <div className="font-semibold text-base">{client.name}</div>
                            <div className="text-xs text-gray-300">{client.phone}</div>
                          </motion.button>
                        ))}
                      </div>
                    )}
                  </div>

                  {formData.client_id && (
                    <div className="mt-2 p-3 bg-green-500/10 border border-green-500/30 rounded-[var(--ds-radius-sm)]">
                      <p className="text-green-400 text-sm font-semibold">
                        ✓ {formData.client_name} ({formData.client_phone})
                      </p>
                    </div>
                  )}
                </div>

                {/* Date & Time Selection */}
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-white mb-2">
                        📅 {t('bookings.date')} *
                      </label>
                      <input
                        type="date"
                        value={formData.booking_date}
                        onChange={(e) => setFormData({ ...formData, booking_date: e.target.value })}
                        className="w-full bg-[var(--ds-surface-raised)] text-white px-4 py-2 rounded-[var(--ds-radius-sm)] border-2 border-[var(--ds-border-strong)] focus:border-pink-500 focus:outline-none focus:bg-[var(--ds-surface-raised)] transition"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-white mb-2">
                        ⏰ {t('bookings.time_pick')} *
                      </label>
                      <select
                        value={formData.booking_time || ''}
                        onChange={(e) => {
                          if (e.target.value) {
                            setFormData({ ...formData, booking_time: e.target.value })
                          }
                        }}
                        className="w-full bg-[var(--ds-surface-raised)] text-white px-4 py-2 rounded-[var(--ds-radius-sm)] border-2 border-[var(--ds-border-strong)] focus:border-pink-500 focus:outline-none focus:bg-[var(--ds-surface-raised)] transition"
                      >
                        {availableSlots.length === 0 ? (
                          <option value="">{t('bookings.pick_date_first')}</option>
                        ) : (
                          <>
                            <option value="" disabled>{t('bookings.pick_time')}</option>
                            {availableSlots.map((slot) => (
                              <option
                                key={slot.time}
                                value={slot.time}
                                disabled={!slot.available}
                              >
                                {formatClock(slot.time, i18n.language)} {slot.available ? t('bookings.auto_21') : t('bookings.auto_22')}
                              </option>
                            ))}
                          </>
                        )}
                      </select>
                    </div>
                  </div>

                  {/* Available Times Grid */}
                  <div className="bg-[var(--ds-surface-raised)] rounded-[var(--ds-radius-sm)] p-4 border border-[var(--ds-border)]">
                    <p className="text-xs text-gray-400 mb-3">
                      {t('bookings.legend')}
                    </p>
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-40 overflow-y-auto">
                      {availableSlots.map((slot) => (
                        <motion.button
                          key={slot.time}
                          type="button"
                          onClick={() => {
                            if (slot.available || slot.hasCompletedBooking) {
                              setFormData({ ...formData, booking_time: slot.time })
                            }
                          }}
                          whileHover={slot.available && !slot.hasCompletedBooking ? { scale: 1.05 } : {}}
                          className={`py-2 px-1 rounded-[var(--ds-radius-sm)] text-xs font-semibold text-center transition ${
                            slot.hasCompletedBooking
                              ? 'bg-green-500/40 text-green-300 border border-green-500/70 font-bold'
                              : slot.available
                              ? formData.booking_time === slot.time
                                ? 'bg-gradient-to-r from-pink-600 to-pink-700 text-dark border-2 border-pink-500'
                                : 'bg-gray-500/20 text-gray-300 border border-gray-500/30'
                              : 'bg-red-500/40 text-red-300 border border-red-500/70 cursor-not-allowed opacity-75'
                          }`}
                          disabled={!slot.available && !slot.hasCompletedBooking}
                          title={
                            slot.hasCompletedBooking
                              ? t('bookings.auto_23')
                              : !slot.available
                              ? slot.reason
                              : t('bookings.auto_24')
                          }
                        >
                          {slot.hasCompletedBooking ? '✅' : slot.available ? formatClock(slot.time, i18n.language) : '❌'}
                        </motion.button>
                      ))}
                    </div>
                  </div>

                  {/* Preview Info */}
                  {previewInfo && formData.booking_time && (
                    <motion.div
                      initial={{ opacity: 0, y: -10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="bg-blue-500/10 border-2 border-blue-500/30 rounded-[var(--ds-radius-sm)] p-4"
                    >
                      <div className="flex items-center gap-2 mb-2">
                        <CheckCircle2 size={18} className="text-blue-400" />
                        <p className="text-sm font-semibold text-blue-300">{t('bookings.preview')}</p>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-sm">
                        <div>
                          <span className="text-gray-400">{t('bookings.starts')}:</span>
                          <p className="text-lg font-bold text-white">{formatClock(previewInfo.startTime, i18n.language)}</p>
                        </div>
                        <div>
                          <span className="text-gray-400">{t('bookings.ends')}:</span>
                          <p className="text-lg font-bold text-white">{formatClock(previewInfo.endTime, i18n.language)}</p>
                        </div>
                        <div>
                          <span className="text-gray-400">{t('bookings.duration_label')}:</span>
                          <p className="text-lg font-bold text-pink-300">{previewInfo.duration} {t('pos.minutes')}</p>
                        </div>
                        <div>
                          <span className="text-gray-400">{t('bookings.queue_number')}:</span>
                          <p className="text-lg font-bold text-pink-400">#{previewInfo.queue_number}</p>
                        </div>
                        <div>
                          <span className="text-gray-400">{t('bookings.expected_wait')}:</span>
                          <p className="text-lg font-bold text-white">{previewInfo.estimatedWait} {t('pos.minutes')}</p>
                        </div>
                        <div>
                          <span className="text-gray-400">{t('bookings.next_free')}:</span>
                          <p className="text-lg font-bold text-emerald-300">
                            {previewInfo.nextStart ? formatClock(previewInfo.nextStart, i18n.language) : t('bookings.auto_25')}
                          </p>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </div>

                {/* Duration */}
                <div>
                  <label className="block text-sm font-semibold text-white mb-2">
                    {t('bookings.duration_minutes')}
                  </label>
                  <input
                    type="number"
                    min="5"
                    step="5"
                    inputMode="numeric"
                    value={Number.isFinite(formData.duration) && formData.duration > 0 ? formData.duration : ''}
                    onChange={(e) => {
                      const raw = e.target.value
                      setFormData({ ...formData, duration: raw === '' ? 0 : parseInt(raw, 10) })
                    }}
                    className="w-full bg-[var(--ds-surface-raised)] text-white px-4 py-2 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)] focus:border-pink-500 focus:outline-none focus:bg-[var(--ds-surface-raised)] transition"
                  />
                  <p className="text-xs text-gray-400 mt-1">
                    {t('bookings.duration_hint')}
                  </p>
                </div>

                {/* Service Type (Optional) */}
                <div>
                  <label className="block text-sm font-semibold text-white mb-2">
                    💇 {t('bookings.service_type')}
                  </label>
                  <input
                    type="text"
                    placeholder={t('bookings.service_type_ph')}
                    value={formData.service_type}
                    onChange={(e) => setFormData({ ...formData, service_type: e.target.value })}
                    className="w-full bg-[var(--ds-surface-raised)] text-white px-4 py-2 rounded-[var(--ds-radius-sm)] border-2 border-[var(--ds-border-strong)] focus:border-pink-500 focus:outline-none focus:bg-[var(--ds-surface-raised)] transition"
                  />
                </div>

                {/* Submit */}
                <div className="flex flex-col sm:flex-row gap-4 pt-4">
                  <motion.button
                    type="submit"
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    className="ds-btn ds-btn--primary flex-1 px-6 py-3"
                  >
                    {editingId ? t('bookings.auto_26') : t('bookings.auto_27')}
                  </motion.button>
                  <motion.button
                    type="button"
                    onClick={() => setShowModal(false)}
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    className="flex-1 bg-[var(--ds-surface-raised)] text-white px-6 py-3 rounded-[var(--ds-radius-sm)] font-semibold hover:bg-[var(--ds-surface-raised)] transition"
                  >
                    {t('common.cancel')}
                  </motion.button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Working Hours Configuration Modal */}
      <AnimatePresence>
        {showWorkingHoursModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4"
            onClick={() => setShowWorkingHoursModal(false)}
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="force-dark bg-gradient-to-br from-gray-900 to-gray-800 rounded-[var(--ds-radius-lg)] p-8 shadow-2xl max-w-md w-full border border-[var(--ds-border)]"
              role="dialog"
              aria-modal="true"
              aria-label={t('bookings.working_hours')}
            >
              <div className="flex justify-between items-center mb-6">
                <h2 className="ds-section-title">⏰ {t('bookings.working_hours')}</h2>
                <button
                  onClick={() => setShowWorkingHoursModal(false)}
                  className="p-2 hover:bg-[var(--ds-surface-raised)] rounded-[var(--ds-radius-sm)] transition"
                  aria-label={t('common.close')}
                >
                  <X size={20} className="text-gray-400" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-semibold text-white mb-2">
                    {t('bookings.start_time')}
                  </label>
                  <select
                    value={workingHours.start}
                    onChange={(e) =>
                      setWorkingHours({
                        ...workingHours,
                        start: Math.min(parseInt(e.target.value), workingHours.end),
                      })
                    }
                    className="w-full bg-[var(--ds-surface-raised)] text-white px-4 py-2 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)] focus:border-pink-500 focus:outline-none"
                  >
                    {Array.from({ length: 24 }, (_, i) => (
                      <option key={i} value={i}>
                        {formatHour(i, i18n.language)}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-semibold text-white mb-2">
                    {t('bookings.end_time')}
                  </label>
                  <select
                    value={workingHours.end}
                    onChange={(e) =>
                      setWorkingHours({
                        ...workingHours,
                        end: Math.max(parseInt(e.target.value), workingHours.start),
                      })
                    }
                    className="w-full bg-[var(--ds-surface-raised)] text-white px-4 py-2 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)] focus:border-pink-500 focus:outline-none"
                  >
                    {Array.from({ length: 24 }, (_, i) => (
                      <option key={i} value={i}>
                        {formatHour(i, i18n.language)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="bg-blue-500/10 border border-blue-500/30 rounded-[var(--ds-radius-sm)] p-4 text-sm text-blue-300">
                  💡 {t('bookings.hours_summary', {
                    from: formatHour(workingHours.start, i18n.language),
                    to: formatHour(workingHours.end, i18n.language),
                    count: workingHours.end - workingHours.start,
                  })}
                </div>

                <motion.button
                  type="button"
                  onClick={() => {
                    updateSetting('working_hours', {
                      start: workingHours.start,
                      end: workingHours.end,
                    }).catch(() => {})
                    toast.success(
                      t('bookings.hours_saved', { from: formatHour(workingHours.start, i18n.language), to: formatHour(workingHours.end, i18n.language) })
                    )
                    setShowWorkingHoursModal(false)
                  }}
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.98 }}
                  className="ds-btn ds-btn--primary w-full px-6 py-3 mt-6"
                >
                  {t('bookings.save_hours')}
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Delete Booking Confirmation */}
      {restoring && (
        <RestoreSlotPicker
          booking={restoring}
          bookings={bookings}
          barbers={barbers || []}
          onPick={handleRestoreAt}
          onClose={() => setRestoring(null)}
        />
      )}

      <ConfirmDialog
        isOpen={!!bookingToDelete}
        onClose={() => setBookingToDelete(null)}
        onConfirm={handleConfirmDelete}
        title={t('bookings.delete_booking')}
        description={
          bookingToDelete
            ? t('bookings.delete_confirm', { name: bookingToDelete.client_name || t('bookings.auto_28') })
            : ''
        }
        confirmText={t('common.delete')}
        cancelText={t('common.cancel')}
        variant="danger"
      />
    </div>
  )
}

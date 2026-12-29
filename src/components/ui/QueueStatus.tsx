import React, { useState, useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Clock, Users, AlertCircle, Zap } from 'lucide-react'
import { motion } from 'framer-motion'
import { useBookings } from '../../db/hooks/useBookings'
import { getEgyptDateString } from '../../utils/egyptTime'
import { bookingDateOf } from '../../utils/bookingAvailability'
import { Booking } from '../../db/supabase'

interface QueueInfo {
  peopleAhead: number
  waitingMinutes: number
  currentTime: string
  estimatedTime: string
  nextAvailablebarber_id?: string
  isWaiting: boolean
}

interface QueueStatusProps {
  bookings?: Booking[]
}

export const QueueStatus: React.FC<QueueStatusProps> = ({ bookings: propBookings }) => {
  const { t, i18n } = useTranslation()
  const clockLocale = i18n.language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB'
  const { bookings: hookBookings } = useBookings()
  const bookings = propBookings || hookBookings
  const [currentTime, setCurrentTime] = useState(() => new Date())

  // Update current time every second for real-time display
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrentTime(new Date())
    }, 1000)
    return () => clearInterval(interval)
  }, [])

  // Today's active bookings, pre-sorted once per bookings change
  const todayBookings = useMemo(() => {
    const today = getEgyptDateString()
    return bookings
      .filter((b) => {
        const bookingDate = bookingDateOf(b.booking_time)
        return (
          bookingDate === today &&
          (b.status === 'pending' ||
            b.status === 'confirmed' ||
            b.status === 'checked_in' ||
            b.status === 'ongoing')
        )
      })
      .sort((a, b) => a.booking_time.localeCompare(b.booking_time))
  }, [bookings])

  // Queue status computed in real-time from the pre-sorted list (O(n) per tick)
  const queueInfo = useMemo<QueueInfo>(() => {
    if (todayBookings.length === 0) {
      return {
        peopleAhead: 0,
        waitingMinutes: 0,
        currentTime: currentTime.toLocaleTimeString(clockLocale, {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }),
        estimatedTime: currentTime.toLocaleTimeString(clockLocale, {
          hour: '2-digit',
          minute: '2-digit',
          hour12: true,
        }),
        isWaiting: false,
      }
    }

    // Wait time from the bookings still in front of this client.
    // A booking that has started but not finished is in service, whether or not
    // someone remembered to mark it 'ongoing' — it used to be dropped entirely,
    // which is how "0 ahead" appeared while a client was still in the chair.
    let totalWaitMinutes = 0
    let peopleAhead = 0
    let inService = false
    const nowMs = currentTime.getTime()

    todayBookings.forEach((booking) => {
      const startMs = new Date(booking.booking_time).getTime()
      const duration = booking.duration || 30 // default 30 minutes if not specified
      const endMs = startMs + duration * 60000

      if (startMs > nowMs) {
        peopleAhead++
        totalWaitMinutes += duration
        return
      }
      if (endMs > nowMs) {
        inService = true
        totalWaitMinutes += Math.ceil((endMs - nowMs) / 60000)
      }
    })

    // Add total wait time to current time to get estimated completion
    const finalEstimatedTime = new Date(
      currentTime.getTime() + totalWaitMinutes * 60000
    )

    return {
      peopleAhead,
      waitingMinutes: Math.max(0, totalWaitMinutes),
      currentTime: currentTime.toLocaleTimeString(clockLocale, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
      }),
      estimatedTime: finalEstimatedTime.toLocaleTimeString(clockLocale, {
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      }),
      isWaiting: peopleAhead > 0 || inService,
    }
  }, [todayBookings, currentTime])

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5 }}
      className="w-full"
    >
      {/* Main Queue Status Card */}
      <div className="force-dark bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 rounded-xl border border-slate-700 p-6 shadow-2xl">
        {/* Header Section */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* People Ahead */}
          <motion.div
            whileHover={{ scale: 1.05 }}
            className="bg-gradient-to-br from-blue-600 to-blue-700 rounded-lg p-4 cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-blue-200 text-sm font-medium">
                {t('bookings.queueAhead') || 'أمامك في الدور'}
              </span>
              <Users className="w-4 h-4 text-blue-200" />
            </div>
            <motion.div
              key={queueInfo.peopleAhead}
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="text-3xl font-bold text-white"
            >
              {queueInfo.peopleAhead}
            </motion.div>
            <p className="text-blue-200 text-xs mt-1">
              {queueInfo.peopleAhead === 0
                ? t('bookings.yourTurn') || 'دورك الآن'
                : `${queueInfo.peopleAhead} ${t('bookings.person') || 'شخص'}`}
            </p>
          </motion.div>

          {/* Expected Wait Time */}
          <motion.div
            whileHover={{ scale: 1.05 }}
            className="bg-gradient-to-br from-amber-600 to-amber-700 rounded-lg p-4 cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-amber-200 text-sm font-medium">
                {t('bookings.expectedWait') || 'الانتظار المتوقع'}
              </span>
              <Clock className="w-4 h-4 text-amber-200" />
            </div>
            <motion.div
              key={queueInfo.waitingMinutes}
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              className="text-3xl font-bold text-white"
            >
              {queueInfo.waitingMinutes}
            </motion.div>
            <p className="text-amber-200 text-xs mt-1">
              {t('bookings.minute', { count: queueInfo.waitingMinutes })}
            </p>
          </motion.div>

          {/* Expected Time */}
          <motion.div
            whileHover={{ scale: 1.05 }}
            className="bg-gradient-to-br from-green-600 to-green-700 rounded-lg p-4 cursor-pointer transition-all"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="text-green-200 text-sm font-medium">
                {t('bookings.expectedTime') || 'الوقت المتوقع'}
              </span>
              <Zap className="w-4 h-4 text-green-200" />
            </div>
            <motion.div
              key={queueInfo.estimatedTime}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="text-3xl font-bold text-white font-mono"
            >
              {queueInfo.estimatedTime}
            </motion.div>
            <p className="text-green-200 text-xs mt-1">
              {t('bookings.completionTime') || 'وقت الانتهاء'}
            </p>
          </motion.div>
        </div>

        {/* Current Time Footer */}
        <div className="mt-6 pt-6 border-t border-slate-700 flex items-center justify-between">
          <div className="flex items-center gap-2 text-slate-400">
            <Clock className="w-4 h-4" />
            <span className="text-sm">
              {t('bookings.currentTime') || 'الوقت الحالي'}:
            </span>
          </div>
          <motion.div
            key={currentTime.getSeconds()}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="text-lg font-mono font-bold text-white"
          >
            {currentTime.toLocaleTimeString(clockLocale, {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
              hour12: true,
            })}
          </motion.div>
        </div>

        {/* Status Alert */}
        <div aria-live="polite">
          {queueInfo.isWaiting && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-4 p-3 bg-blue-900/50 border border-blue-500/50 rounded-lg flex items-start gap-3"
            >
              <AlertCircle className="w-5 h-5 text-blue-400 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-blue-200">
                {t('bookings.queueMessage') ||
                  `هناك ${queueInfo.peopleAhead} أشخاص أمامك. الوقت المتوقع للانتظار حوالي ${queueInfo.waitingMinutes} دقيقة.`}
              </div>
            </motion.div>
          )}

          {!queueInfo.isWaiting && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mt-4 p-3 bg-green-900/50 border border-green-500/50 rounded-lg flex items-start gap-3"
            >
              <Zap className="w-5 h-5 text-green-400 flex-shrink-0 mt-0.5" />
              <div className="text-sm text-green-200">
                {t('bookings.noQueue') || 'لا يوجد انتظار حالياً. دورك الآن!'}
              </div>
            </motion.div>
          )}
        </div>
      </div>

      {/* Compact Mode - Optional Smaller Widget */}
      <div className="force-dark mt-6 grid grid-cols-2 md:grid-cols-4 gap-4">
        <motion.div
          whileHover={{ scale: 1.02 }}
          className="bg-slate-800 border border-slate-700 rounded-lg p-3 text-center"
        >
          <div className="text-xs text-slate-400 mb-1">{t('bookings.queue') || 'الدور'}</div>
          <div className="text-2xl font-bold text-blue-400">
            #{queueInfo.peopleAhead}
          </div>
        </motion.div>

        <motion.div
          whileHover={{ scale: 1.02 }}
          className="bg-slate-800 border border-slate-700 rounded-lg p-3 text-center"
        >
          <div className="text-xs text-slate-400 mb-1">
            {t('bookings.wait') || 'انتظار'}
          </div>
          <div className="text-2xl font-bold text-amber-400">
            {t('bookings.wait_value', { count: queueInfo.waitingMinutes })}
          </div>
        </motion.div>

        <motion.div
          whileHover={{ scale: 1.02 }}
          className="bg-slate-800 border border-slate-700 rounded-lg p-3 text-center"
        >
          <div className="text-xs text-slate-400 mb-1">
            {t('bookings.now') || 'الآن'}
          </div>
          <div className="text-lg font-bold text-green-400 font-mono">
            {currentTime.toLocaleTimeString(clockLocale, {
              hour: '2-digit',
              minute: '2-digit',
              hour12: true,
            })}
          </div>
        </motion.div>

        <motion.div
          whileHover={{ scale: 1.02 }}
          className="bg-slate-800 border border-slate-700 rounded-lg p-3 text-center"
        >
          <div className="text-xs text-slate-400 mb-1">
            {t('bookings.ready') || 'جاهز'}
          </div>
          <div className="text-lg font-bold text-green-400 font-mono">
            {queueInfo.estimatedTime}
          </div>
        </motion.div>
      </div>
    </motion.div>
  )
}

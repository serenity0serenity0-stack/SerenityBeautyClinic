import React, { useState, useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { formatMoney as formatMoneyShared } from '../utils/formatCurrency'
import { useQueryClient } from '@tanstack/react-query'
import { Card } from '../components/ui/ds/Card'
import { Modal } from '../components/ui/Modal'
import { Badge } from '../components/ui/Badge'
import { useBarbers } from '../db/hooks/useBarbers'
import { useTransactions } from '../db/hooks/useTransactions'
import { useAuth } from '../hooks/useAuth'
import { distinctClientCount, isDelivered } from '../utils/counting'
import { motion } from 'framer-motion'
import { Trash2, Edit2, Plus, DollarSign, Users, TrendingUp, UserX, Calendar, Clock, User } from 'lucide-react'
import toast from 'react-hot-toast'
import { appEmitter } from '../utils/eventEmitter'
import { getEgyptDateString, getEgyptYearMonth } from '../utils/egyptTime'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { DoctorShiftPanel } from '../components/DoctorShiftPanel'
import { Skeleton, KpiValueSkeleton, CardGridSkeleton, DoctorCardSkeleton } from '../components/skeletons'

interface StaffStats {
  clientCount: number
  monthlyRevenue: number
  totalRevenue: number
  lastVisit?: string
}

const lastDayOfMonth = (ym: string): string => {
  const [year, month] = ym.split('-').map(Number)
  const last = new Date(year, month, 0).getDate()
  return `${ym}-${String(last).padStart(2, '0')}`
}

export const Staff: React.FC = () => {
  const { t, i18n } = useTranslation()
  const { clinicId } = useAuth()
  const queryClient = useQueryClient()
  const { barbers, loading: barbersLoading, addBarber, updateBarber, deleteBarber } = useBarbers()

  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingBarberId, setEditingBarberId] = useState<string | null>(null)
  const [formData, setFormData] = useState<{
    name: string
    phone: string
    working_hours_start: string
    working_hours_end: string
    days_off: number[]
    vacation_start: string
    vacation_end: string
  }>({
    name: '',
    phone: '',
    working_hours_start: '09:00',
    working_hours_end: '21:00',
    days_off: [],
    vacation_start: '',
    vacation_end: '',
  })
  const [selectedMonth, setSelectedMonth] = useState(getEgyptYearMonth())
  const { transactions, loading: transactionsLoading } = useTransactions({
    dateFrom: `${selectedMonth}-01`,
    dateTo: selectedMonth === getEgyptDateString().slice(0, 7) ? getEgyptDateString() : lastDayOfMonth(selectedMonth),
  })

  // Derived synchronously so the summary never paints stale zeros for a frame
  // after the transactions query resolves. Calculations are unchanged.
  const staffStats = useMemo(() => {
    const stats: { [barberId: string]: StaffStats } = {}

    barbers.forEach(barber => {
      const barberTransactions = transactions.filter(
        t => t.barber_id === barber.id && String(t.date).startsWith(selectedMonth)
      )

      // All unique clients in the selected month (a walk-in is not a client)
      const uniqueClients = distinctClientCount(barberTransactions)

      // Revenue in the selected month
      const monthRevenue = barberTransactions.reduce((sum, t) => sum + t.total, 0)

      // Last visit in the selected month
      const lastTransaction = barberTransactions[0]

      stats[barber.id!] = {
        clientCount: uniqueClients,
        monthlyRevenue: monthRevenue,
        totalRevenue: monthRevenue,
        lastVisit: lastTransaction?.date
      }
    })

    return stats
  }, [barbers, transactions, selectedMonth])
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  const [selectedBarberForDetail, setSelectedBarberForDetail] = useState<any>(null)
  const [historyLimit, setHistoryLimit] = useState(20)
  const [barberToDelete, setBarberToDelete] = useState<string | null>(null)

  // React Query auto-fetches on mount; no manual call needed.

  // Listen for new transactions — invalidate so React Query refreshes when a
  // mounted consumer needs the data, without forcing redundant refetches.
  useEffect(() => {
    const handleNewTransaction = () => {
      console.log('New transaction detected, invalidating queries...')
      queryClient.invalidateQueries({ queryKey: ['transactions', clinicId] })
    }

    appEmitter.on('transaction:created', handleNewTransaction)

    return () => {
      appEmitter.off('transaction:created', handleNewTransaction)
    }
  }, [queryClient, clinicId])

  // Calculate staff statistics for the selected month.
  // Doctor totals are scoped to the selected month so the numbers reset
  // at the start of each month.

  const handleEditClick = (barber: any) => {
    setEditingBarberId(barber.id)
    setFormData({
      name: barber.name,
      phone: barber.phone || '',
      working_hours_start: barber.working_hours_start || '09:00',
      working_hours_end: barber.working_hours_end || '21:00',
      days_off: Array.isArray(barber.days_off) ? barber.days_off : [],
      vacation_start: barber.vacation_start || '',
      vacation_end: barber.vacation_end || '',
    })
    setIsModalOpen(true)
  }

  const handleSaveStaff = async () => {
    if (!formData.name) {
      toast.error(t('errors.required_field'))
      return
    }

    const schedule = {
      working_hours_start: formData.working_hours_start || null,
      working_hours_end: formData.working_hours_end || null,
      days_off: formData.days_off.length > 0 ? formData.days_off : null,
      vacation_start: formData.vacation_start || null,
      vacation_end: formData.vacation_end || null,
    }

    try {
      if (editingBarberId) {
        await updateBarber(editingBarberId, {
          name: formData.name,
          phone: formData.phone,
          ...schedule,
        })
      } else {
        await addBarber({
          name: formData.name,
          phone: formData.phone,
          active: true,
          ...schedule,
        })
      }
      setFormData({
        name: '',
        phone: '',
        working_hours_start: '09:00',
        working_hours_end: '21:00',
        days_off: [],
        vacation_start: '',
        vacation_end: '',
      })
      setIsModalOpen(false)
      setEditingBarberId(null)
    } catch (err) {
      toast.error(t('errors.database_error'))
    }
  }

  const handleDelete = async (id: string) => {
    setBarberToDelete(id)
  }

  const handleConfirmDelete = async () => {
    if (!barberToDelete) return
    try {
      await deleteBarber(barberToDelete)
      toast.success(t('staff.ok_deleted'))
    } catch (err) {
      toast.error(t('errors.database_error'))
    } finally {
      setBarberToDelete(null)
    }
  }

  const handleToggleActive = async (id: string, currentActive: boolean) => {
    try {
      await updateBarber(id, { active: !currentActive })
      toast.success(!currentActive ? t('staff.ok_activated') : t('staff.ok_deactivated'))
    } catch (err) {
      toast.error(t('errors.database_error'))
    }
  }

  const handleViewDetails = (barber: any) => {
    setSelectedBarberForDetail(barber)
    setHistoryLimit(20)
    setIsDetailModalOpen(true)
  }

  const getTransactionServiceNames = (t: any): string[] => {
    if (Array.isArray(t.items)) {
      return (t.items as any[]).map((it: any) => it?.name).filter(Boolean)
    }
    return t.service_type ? [t.service_type] : []
  }

  const formatMoney = (amount: number): string => formatMoneyShared(amount, i18n.language)

  const formatArabicDate = (date: string): string => {
    try {
      return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
        day: '2-digit',
        month: 'long',
        year: 'numeric',
      }).format(new Date(`${date}T12:00:00`))
    } catch {
      return date
    }
  }

  const formatArabicTime = (time: string | undefined): string => {
    const parts = (time || '').split(':')
    if (parts.length < 2) return time || ''
    let hours = parseInt(parts[0], 10)
    if (isNaN(hours)) return time || ''
    const suffix = hours >= 12 ? t('staff.pm') : t('staff.am')
    hours = hours % 12 || 12
    return `${String(hours).padStart(2, '0')}:${parts[1]} ${suffix}`
  }

  const openAddModal = () => {
    setEditingBarberId(null)
    setFormData({
      name: '',
      phone: '',
      working_hours_start: '09:00',
      working_hours_end: '21:00',
      days_off: [],
      vacation_start: '',
      vacation_end: '',
    })
    setIsModalOpen(true)
  }

  const DAYS_LABELS = [0, 1, 2, 3, 4, 5, 6].map((d) => t(`staff.day_${d}`))

  const toggleDayOff = (day: number) => {
    setFormData((prev) => ({
      ...prev,
      days_off: prev.days_off.includes(day)
        ? prev.days_off.filter((d) => d !== day)
        : [...prev.days_off, day],
    }))
  }

  const totalMonthlyRevenue = Object.values(staffStats).reduce((sum, s) => sum + s.monthlyRevenue, 0)
  // "عمليات الشهر" counts delivered services; the revenue beside it counts money.
  const monthTransactionCount = transactions.filter(t => String(t.date).startsWith(selectedMonth) && isDelivered(t)).length
  const activeBarbers = barbers.filter(b => b.active).length

  const selectedDoctorTransactions = selectedBarberForDetail?.id
    ? transactions
        .filter((t) => t.barber_id === selectedBarberForDetail.id)
        .sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''))
    : []
  const visibleDoctorHistory = selectedDoctorTransactions.slice(0, historyLimit)
  const doctorMonthRevenue = selectedDoctorTransactions
    .filter((t) => String(t.date).startsWith(selectedMonth))
    .reduce((sum, t) => sum + (t.total || 0), 0)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="ds-page-title">{t('pages.staff_title')}</h1>
        <button
          onClick={openAddModal}
          className="ds-btn ds-btn--primary"
        >
          <Plus size={20} />
          {t('common.add')} {t('pages.staff_title')}
        </button>
      </div>

      {/* Month Filter - totals reset at the start of each month */}
      <div className="flex items-center gap-3 flex-wrap">
        <label className="text-sm text-gray-400">{t('staff.filter_month')}</label>
        <input
          type="month"
          value={selectedMonth}
          onChange={(e) => setSelectedMonth(e.target.value)}
          className="px-3 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] text-white text-sm focus:outline-none focus:border-pink-400/40"
        />
        <span className="text-xs text-gray-500">
          {t('staff.month_note')}
        </span>
      </div>

      {/* Summary Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="bg-[var(--ds-surface-raised)]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-400 text-sm">{t('pages.staff_count')}</p>
              <div className="text-3xl font-bold text-white mt-2">
                <Skeleton loading={barbersLoading} skeleton={<KpiValueSkeleton />}>
                  {barbers.length}
                </Skeleton>
              </div>
              <p className="text-xs text-gray-500 mt-1">{t('staff.active_count', { count: activeBarbers })}</p>
            </div>
            <Users size={40} className="text-pink-400" />
          </div>
        </Card>

        <Card className="bg-[var(--ds-surface-raised)]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-400 text-sm">{t('staff.month_revenue')}</p>
              <div className="text-3xl font-bold text-white mt-2">
                <Skeleton loading={barbersLoading || transactionsLoading} skeleton={<KpiValueSkeleton />}>
                  {totalMonthlyRevenue.toLocaleString('en-US')}
                </Skeleton>
              </div>
              <p className="text-xs text-gray-500 mt-1">{t('common.currency')} - {selectedMonth}</p>
            </div>
            <DollarSign size={40} className="text-green-400" />
          </div>
        </Card>

        <Card className="bg-[var(--ds-surface-raised)]">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-gray-400 text-sm">{t('staff.month_ops')}</p>
              <div className="text-3xl font-bold text-white mt-2">
                <Skeleton loading={transactionsLoading} skeleton={<KpiValueSkeleton />}>
                  {monthTransactionCount}
                </Skeleton>
              </div>
              <p className="text-xs text-gray-500 mt-1">{selectedMonth}</p>
            </div>
            <TrendingUp size={40} className="text-blue-400" />
          </div>
        </Card>
      </div>

      {/* Staff Grid */}
      <Skeleton
        loading={barbersLoading}
        skeleton={
          <CardGridSkeleton cards={6} className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <DoctorCardSkeleton />
          </CardGridSkeleton>
        }
      >
      {barbers.length === 0 ? (
        <Card>
          <div className="text-center py-12">
            <p className="text-gray-400">{t('staff.empty')}</p>
            <button
              onClick={openAddModal}
              className="ds-btn ds-btn--primary mt-4"
            >
              {t('staff.add_now')}
            </button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {barbers.map((barber, idx) => {
            const stats = staffStats[barber.id!] || {
              clientCount: 0,
              monthlyRevenue: 0,
              totalRevenue: 0,
            }
            
            return (
              <motion.div
                key={barber.id || idx}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.05 }}
              >
                <Card
                  className={!barber.active ? 'opacity-75' : ''}
                  onClick={() => handleViewDetails(barber)}
                >
                  <div className="space-y-4">
                    {/* Header */}
                    <div className="flex items-start justify-between">
                      <div className="flex-1">
                        <h3 className="ds-section-title">{barber.name}</h3>
                        {barber.phone && (
                          <p className="text-gray-400 text-sm mt-1">📱 {barber.phone}</p>
                        )}
                        {barber.working_hours_start && barber.working_hours_end && (
                          <p className="text-gray-500 text-xs mt-1">
                            🕐 {barber.working_hours_start.slice(0, 5)} - {barber.working_hours_end.slice(0, 5)}
                          </p>
                        )}
                        {Array.isArray(barber.days_off) && barber.days_off.length > 0 && (
                          <p className="text-amber-400/80 text-xs mt-1">
                            {t('staff.day_off')} {barber.days_off.map((d) => DAYS_LABELS[d]).filter(Boolean).join(i18n.language === 'ar' ? '، ' : ', ')}
                          </p>
                        )}
                        {barber.vacation_start && barber.vacation_end && (
                          <p className="text-amber-400/80 text-xs mt-1">
                            🏖 {t('staff.vacation_from_to', { from: barber.vacation_start, to: barber.vacation_end })}
                          </p>
                        )}
                      </div>
                      <div 
                        onClick={(e) => {
                          e.stopPropagation()
                          handleToggleActive(barber.id!, barber.active)
                        }}
                        title={t('staff.toggle_title')}
                        className={`px-2.5 py-1 rounded-[var(--ds-radius-sm)] text-xs font-semibold whitespace-nowrap cursor-pointer transition hover:opacity-80 ${
                          barber.active 
                            ? 'bg-green-500/20 text-green-300'
                            : 'bg-red-500/20 text-red-300'
                        }`}>
                        {barber.active ? t('staff.active') : t('staff.inactive')}
                      </div>
                    </div>

                    {/* Inactive banner */}
                    {!barber.active && (
                      <div className="bg-red-500/15 border border-red-500/30 text-red-300 text-xs font-semibold rounded-[var(--ds-radius-sm)] px-3 py-2 flex items-center gap-2">
                        <UserX size={14} className="shrink-0" />
                        {t('staff.inactive_note')}
                      </div>
                    )}

                    {/* Stats */}
                    <div className="space-y-3 border-t border-[var(--ds-border)] pt-3">
                      <div className="flex items-center justify-between">
                        <span className="text-gray-400 text-sm">{t('staff.clients_count')}</span>
                        <span className="text-white font-bold">{stats.clientCount}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-gray-400 text-sm">{t('staff.month_revenue')}</span>
                        <span className="text-green-400 font-bold">
                          {formatMoneyShared(stats.monthlyRevenue, i18n.language)}
                        </span>
                      </div>
                      {stats.lastVisit && (
                        <div className="flex items-center justify-between">
                          <span className="text-gray-400 text-sm">{t('staff.last_op')}</span>
                          <span className="text-gray-300 text-sm">{stats.lastVisit}</span>
                        </div>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="flex gap-2 pt-3 border-t border-[var(--ds-border)]">
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          handleEditClick(barber)
                        }}
                        className="flex-1 px-3 py-2 bg-blue-500/20 text-blue-300 border border-blue-400/50 rounded-[var(--ds-radius-sm)] hover:bg-blue-500/30 transition flex items-center justify-center gap-2 text-sm"
                      >
                        <Edit2 size={16} />
                        {t('staff.edit')}
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDelete(barber.id!)
                        }}
                        className="flex-1 px-3 py-2 bg-red-500/20 text-red-300 border border-red-400/50 rounded-[var(--ds-radius-sm)] hover:bg-red-500/30 transition flex items-center justify-center gap-2 text-sm"
                      >
                        <Trash2 size={16} />
                        {t('staff.delete')}
                      </button>
                    </div>
                  </div>
                </Card>
              </motion.div>
            )
          })}
        </div>
      )}
      </Skeleton>

      {/* Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false)
          setEditingBarberId(null)
          setFormData({
            name: '',
            phone: '',
            working_hours_start: '09:00',
            working_hours_end: '21:00',
            days_off: [],
            vacation_start: '',
            vacation_end: '',
          })
        }}
        title={editingBarberId ? t('staff.edit_title') : t('staff.add_title')}
      >
        <div className="space-y-4">
          <div>
            <label className="block text-sm text-gray-300 mb-2">{t('staff.name')}</label>
            <input
              type="text"
              placeholder={t('staff.name_ph')}
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              className="w-full px-4 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white placeholder-gray-500 focus:outline-none focus:border-pink-500"
            />
          </div>

          <div>
            <label className="block text-sm text-gray-300 mb-2">{t('staff.phone')}</label>
            <input
              type="tel"
              placeholder={t('staff.phone_ph')}
              value={formData.phone}
              onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
              className="w-full px-4 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white placeholder-gray-500 focus:outline-none focus:border-pink-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-300 mb-2">{t('staff.start')}</label>
              <input
                type="time"
                value={formData.working_hours_start}
                onChange={(e) => setFormData({ ...formData, working_hours_start: e.target.value })}
                className="w-full px-4 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white focus:outline-none focus:border-pink-500"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-300 mb-2">{t('staff.end')}</label>
              <input
                type="time"
                value={formData.working_hours_end}
                onChange={(e) => setFormData({ ...formData, working_hours_end: e.target.value })}
                className="w-full px-4 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white focus:outline-none focus:border-pink-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm text-gray-300 mb-2">{t('staff.days_off')}</label>
            <div className="flex flex-wrap gap-2">
              {DAYS_LABELS.map((label, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => toggleDayOff(i)}
                  className={`px-3 py-1.5 rounded-[var(--ds-radius-sm)] text-xs font-semibold border transition ${
                    formData.days_off.includes(i)
                      ? 'bg-amber-500/30 text-amber-300 border-amber-500/50'
                      : 'bg-[var(--ds-surface-raised)] text-gray-300 border-[var(--ds-border-strong)] hover:bg-white/15'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm text-gray-300 mb-2">{t('staff.vac_start')}</label>
              <input
                type="date"
                value={formData.vacation_start}
                onChange={(e) => setFormData({ ...formData, vacation_start: e.target.value })}
                className="w-full px-4 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white focus:outline-none focus:border-pink-500"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-300 mb-2">{t('staff.vac_end')}</label>
              <input
                type="date"
                value={formData.vacation_end}
                onChange={(e) => setFormData({ ...formData, vacation_end: e.target.value })}
                className="w-full px-4 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white focus:outline-none focus:border-pink-500"
              />
            </div>
          </div>

          <div className="flex gap-3 pt-4">
            <button
              onClick={handleSaveStaff}
              className="ds-btn ds-btn--primary flex-1"
            >
              {editingBarberId ? t('staff.save_edits') : t('staff.add')}
            </button>
            <button
              onClick={() => {
                setIsModalOpen(false)
                setEditingBarberId(null)
                setFormData({
                  name: '',
                  phone: '',
                  working_hours_start: '09:00',
                  working_hours_end: '21:00',
                  days_off: [],
                  vacation_start: '',
                  vacation_end: '',
                })
              }}
              className="ds-btn ds-btn--secondary flex-1"
            >
              {t('staff.cancel')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Doctor Detail Modal with Appointment History */}
      <Modal
        isOpen={isDetailModalOpen}
        onClose={() => {
          setIsDetailModalOpen(false)
          setSelectedBarberForDetail(null)
        }}
        title={`${selectedBarberForDetail?.name} - ${t('clients.visit_history')}`}
        size="wide"
      >
        {selectedBarberForDetail && (
          <div className="space-y-6">
            {/* Doctor Summary */}
            <div className="grid grid-cols-3 gap-4">
              <div className="bg-[var(--ds-surface-raised)] p-4 rounded-[var(--ds-radius-sm)]">
                <p className="text-xs text-gray-400 mb-1">{t('staff.status')}</p>
                <p className={`text-2xl font-bold ${selectedBarberForDetail.active ? 'text-green-400' : 'text-red-400'}`}>
                  {selectedBarberForDetail.active ? t('staff.active') : t('staff.inactive')}
                </p>
              </div>
              <div className="bg-[var(--ds-surface-raised)] p-4 rounded-[var(--ds-radius-sm)]">
                <p className="text-xs text-gray-400 mb-1">{t('staff.ops_count')}</p>
                <p className="text-2xl font-bold text-pink-400">{selectedDoctorTransactions.length}</p>
              </div>
              <div className="bg-[var(--ds-surface-raised)] p-4 rounded-[var(--ds-radius-sm)]">
                <p className="text-xs text-gray-400 mb-1">{t('staff.revenue_month', { month: selectedMonth })}</p>
                <p className="text-2xl font-bold text-pink-400">{formatMoney(doctorMonthRevenue)}</p>
              </div>
            </div>

            {/* Doctor Information */}
            <div className="bg-[var(--ds-surface-raised)] p-4 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)] space-y-2">
              <h3 className="ds-section-title mb-3">{t('staff.info_title')}</h3>
              <div className="flex items-center justify-between">
                <span className="text-gray-400 text-sm">{t('staff.phone')}</span>
                <span className="text-white font-semibold">{selectedBarberForDetail.phone || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-400 text-sm">{t('staff.hours')}</span>
                <span className="text-white font-semibold">
                  {selectedBarberForDetail.working_hours_start && selectedBarberForDetail.working_hours_end
                    ? `${selectedBarberForDetail.working_hours_start.slice(0, 5)} - ${selectedBarberForDetail.working_hours_end.slice(0, 5)}`
                    : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-400 text-sm">{t('staff.days_off_label')}</span>
                <span className="text-white font-semibold">
                  {Array.isArray(selectedBarberForDetail.days_off) && selectedBarberForDetail.days_off.length > 0
                    ? selectedBarberForDetail.days_off.map((d: number) => DAYS_LABELS[d]).filter(Boolean).join(i18n.language === 'ar' ? '، ' : ', ')
                    : '—'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-400 text-sm">{t('staff.vac_start')}</span>
                <span className="text-white font-semibold">{selectedBarberForDetail.vacation_start || '—'}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-gray-400 text-sm">{t('staff.vac_end')}</span>
                <span className="text-white font-semibold">{selectedBarberForDetail.vacation_end || '—'}</span>
              </div>
            </div>

            {/* Shifts & pulses */}
            <DoctorShiftPanel doctor={selectedBarberForDetail} />

            {/* Appointment History */}
            <div>
              <h3 className="ds-section-title mb-4">{t('staff.history_title')}</h3>
              {visibleDoctorHistory.length > 0 ? (
                <div className="space-y-3 max-h-80 overflow-y-auto">
                  {visibleDoctorHistory.map((tx, idx) => {
                    const serviceNames = getTransactionServiceNames(tx)
                    const patientName = tx.client_name
                    const paid = tx.status !== 'pending'
                    const bookingStatusLabel =
                      tx.status === 'completed' ? t('staff.st_completed')
                      : tx.status === 'pending' ? t('staff.st_pending')
                      : tx.status === 'cancelled' ? t('staff.st_cancelled')
                      : tx.status || t('staff.st_completed')

                    return (
                      <div key={tx.id || idx} className="bg-[var(--ds-surface-raised)] p-4 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)]">
                        <div className="flex items-start justify-between mb-2 flex-wrap gap-2">
                          <div className="flex items-center gap-2">
                            <Calendar size={16} className="text-pink-400" />
                            <span className="text-white font-semibold">{formatArabicDate(tx.date)}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <Clock size={16} className="text-pink-400" />
                            <span className="text-gray-300">{formatArabicTime(tx.time)}</span>
                          </div>
                        </div>

                        {patientName && (
                          <div className="flex items-center gap-2 text-sm mb-2">
                            <User size={14} className="text-pink-400" />
                            <span className="text-gray-400">{t('staff.client')}</span>
                            <span className="text-white font-semibold">{patientName}</span>
                          </div>
                        )}

                        <div className="mb-2">
                          {serviceNames.length === 1 ? (
                            <p className="text-sm text-gray-200">{serviceNames[0]}</p>
                          ) : serviceNames.length > 1 ? (
                            <>
                              <p className="text-sm text-gray-200 font-semibold">{t('staff.services_count', { count: serviceNames.length })}</p>
                              <ul className="mt-1 space-y-0.5">
                                {serviceNames.map((s, i) => (
                                  <li key={i} className="text-sm text-gray-300">• {s}</li>
                                ))}
                              </ul>
                            </>
                          ) : (
                            <p className="text-sm text-gray-500">{t('staff.no_services')}</p>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-[var(--ds-border)]">
                          <span className="text-lg font-bold text-pink-400">{formatMoney(tx.total)}</span>
                          <div className="flex gap-2 flex-wrap">
                            <Badge label={paid ? t('staff.paid') : t('staff.unpaid')} variant={paid ? 'success' : 'danger'} size="sm" />
                            <Badge label={bookingStatusLabel} variant="info" size="sm" />
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="text-center py-8 text-gray-400">
                  <p>{t('staff.no_history')}</p>
                </div>
              )}

              {/* Load more */}
              {selectedDoctorTransactions.length > historyLimit && (
                <button
                  onClick={() => setHistoryLimit((prev) => prev + 20)}
                  className="mt-3 w-full px-4 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] text-gray-300 text-sm hover:bg-white/20 transition"
                >
                  {t('staff.load_more', { count: selectedDoctorTransactions.length - historyLimit })}
                </button>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Doctor Confirmation */}
      <ConfirmDialog
        isOpen={!!barberToDelete}
        onClose={() => setBarberToDelete(null)}
        onConfirm={handleConfirmDelete}
        title={t('staff.delete_title')}
        description={t('staff.delete_desc')}
        confirmText={t('staff.delete')}
        cancelText={t('staff.cancel')}
        variant="danger"
      />
    </div>
  )
}

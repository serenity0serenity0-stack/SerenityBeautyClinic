import React, { useMemo, useState, useEffect } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import toast from 'react-hot-toast'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Card } from '../components/ui/ds/Card'
import { Skeleton, ActivityRowSkeleton } from '../components/skeletons'
import {
  useDailyRecords,
  computeSummary,
  type DailyTransaction,
  type DailyVisit,
  type DailyAdjustment,
  type ActivityType,
  type DailyInvoiceLine,
  type DailyDuesEntry,
} from '../db/hooks/useDailyRecords'
import { getEgyptDateString, getEgyptFormattedDate } from '../utils/egyptTime'
import { useAuth } from '../hooks/useAuth'
import { useTranslation } from 'react-i18next'
import { formatMoney } from '../utils/formatCurrency'
import { formatClock, formatStamp } from '../utils/formatCurrency'
import { useTransactions } from '../db/hooks/useTransactions'
import {
  ShoppingCart,
  CalendarCheck,
  Droplets,
  CreditCard,
  FileText,
  Scale,
  HandCoins,
  Undo2,
  Search,
  Filter,
  X,
  User,
  Phone,
  Stethoscope,
  Package,
  ArrowLeftRight,
  Clock,
  Receipt,
  Wallet,
  CheckCircle2,
  XCircle,
  Hash,
  ListChecks,
  ClipboardList,
  Trash2,
} from 'lucide-react'

type TabKey = 'all' | 'sales' | 'visits' | 'consumption' | 'payments' | 'invoices' | 'adjustments'

interface TabDef {
  key: TabKey
  label: string
  icon: React.ComponentType<{ size?: number | string; className?: string }>
  accent: string
}

const TABS: TabDef[] = [
  { key: 'all', label: 'dailylogs.tab_all', icon: ClipboardList, accent: 'text-white' },
  { key: 'sales', label: 'dailylogs.tab_sales', icon: ShoppingCart, accent: 'text-emerald-400' },
  { key: 'visits', label: 'dailylogs.tab_visits', icon: CalendarCheck, accent: 'text-cyan-400' },
  { key: 'consumption', label: 'dailylogs.tab_consumption', icon: Droplets, accent: 'text-sky-400' },
  { key: 'payments', label: 'dailylogs.tab_payments', icon: CreditCard, accent: 'text-amber-400' },
  { key: 'invoices', label: 'dailylogs.tab_invoices', icon: FileText, accent: 'text-violet-400' },
  { key: 'adjustments', label: 'dailylogs.tab_adjustments', icon: Scale, accent: 'text-orange-400' },
]

const PAYMENT_LABELS: Record<string, string> = {
  cash: 'dailylogs.cash',
  card: 'dailylogs.card',
  wallet: 'dailylogs.wallet',
}

const unitLabel = (l: string | null | undefined, t: (k: string) => string) => l || t('dailylogs.session')

export const DailyLogs: React.FC = () => {
  const { t, i18n } = useTranslation()
  const [selectedDate, setSelectedDate] = useState(getEgyptDateString())
  const [activeTab, setActiveTab] = useState<TabKey>('all')
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [doctorFilter, setDoctorFilter] = useState<string>('')
  const [paymentFilter, setPaymentFilter] = useState<string>('')
  const [invoiceFilter, setInvoiceFilter] = useState<string>('')
  const [showFilters, setShowFilters] = useState(false)
  const [detail, setDetail] = useState<{
    type: ActivityType | 'duePayment' | 'writeOff'
    tx?: DailyTransaction
    visit?: DailyVisit
    adj?: DailyAdjustment
    due?: DailyDuesEntry
  } | null>(null)
  const [pendingDelete, setPendingDelete] = useState<{ type: 'transaction' | 'consumption' | 'due'; id: string } | null>(null)

  // Writing off a debt lives here, not in the client sheet: it is an adjustment
  // to a day's record, and it has to be editable and deletable like one.
  const [writeOffForm, setWriteOffForm] = useState<{ clientId: string; amount: string; note: string } | null>(null)
  const [savingWriteOff, setSavingWriteOff] = useState(false)
  const [editingWriteOff, setEditingWriteOff] = useState<DailyDuesEntry | null>(null)
  const [editWriteOffForm, setEditWriteOffForm] = useState({ amount: '', note: '' })
  const [clientOptions, setClientOptions] = useState<{ id: string; name: string }[]>([])


  const [deleting, setDeleting] = useState(false)
  const [editingSale, setEditingSale] = useState<DailyTransaction | null>(null)
  const [editForm, setEditForm] = useState({ total: '', payment_method: 'cash', description: '' })
  const [savingEdit, setSavingEdit] = useState(false)

  const { user, clinicId } = useAuth()
  // Names for the write-off picker. Loaded once, only when the picker is opened.
  useEffect(() => {
    if (!writeOffForm || clientOptions.length > 0 || !clinicId) return
    import('../db/supabase').then(({ supabase }) => {
      supabase
        .from('clients')
        .select('id, name')
        .eq('clinic_id', clinicId)
        .order('name', { ascending: true })
        .limit(500)
        .then(({ data }) => {
          if (data) setClientOptions(data as { id: string; name: string }[])
        })
    }).catch(() => {})
  }, [writeOffForm, clientOptions.length, clinicId])
  const { updateTransaction } = useTransactions()
  const ADMIN_ID = '9bf6605a-db64-4024-9245-f23ef16cae37'
  const [isAdmin, setIsAdmin] = useState(false)
  useEffect(() => {
    if (!user?.id) return
    if (user.id === ADMIN_ID) { setIsAdmin(true); return }
    import('../db/supabase').then(({ supabase }) => {
      supabase.from('admin_auth').select('id').eq('auth_user_id', user.id).single().then(({ data }) => {
        if (data?.id === ADMIN_ID) setIsAdmin(true)
      })
    }).catch(() => {})
  }, [user])

  const {
    sales, visits, consumptions, adjustments, duesPayments, duesWriteOffs,
    loading, error, fetchRecords, clientNames, deleteRecord,
    createWriteOff, updateWriteOff, deleteWriteOff,
  } = useDailyRecords()

  // Debounce search
  useEffect(() => {
    const id = setTimeout(() => setDebouncedSearch(search), 400)
    return () => clearTimeout(id)
  }, [search])

  // Auto-set date range when an invoice number is entered (invoice format: YYYYMMDD + seq)
  useEffect(() => {
    const inv = invoiceFilter.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    const m = inv.match(/(\d{4})(\d{2})(\d{2})/)
    if (m) {
      const y = parseInt(m[1], 10)
      const mo = parseInt(m[2], 10)
      const d = parseInt(m[3], 10)
      if (y >= 2000 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) {
        const dateStr = `${m[1]}-${m[2]}-${m[3]}`
        setSelectedDate(dateStr)
      }
    }
  }, [invoiceFilter])

  // Reload day when date changes
  useEffect(() => {
    fetchRecords(selectedDate)
  }, [selectedDate, fetchRecords])

  // Client-side filtering so search / filters apply consistently to EVERY tab
  // and the KPI cards — matches client name, phone, service name, invoice # and
  // doctor/employee across sales, visits and adjustments.
  const filtered = useMemo(() => {
    const inv = invoiceFilter.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    const q = debouncedSearch.trim().toLowerCase()
    const dm = (s?: string | null) => (s || '').toLowerCase()

    let fSales = sales
    if (q) fSales = fSales.filter((s: any) =>
      [s.client_name, s.client_phone, invoiceNoText(s.invoice_no)].some((x) => dm(x).includes(q))
    )
    if (inv) fSales = fSales.filter((s: any) => invoiceNoText(s.invoice_no).includes(inv))

    let fVisits = visits
    if (q) fVisits = fVisits.filter((v: any) =>
      [clientName(v.client_id), v.service_name, v.doctor_name, v.employee_name].some((x) => dm(x).includes(q))
    )

    let fConsumptions = consumptions.filter((v) =>
      fVisits.some((fv) => fv.id === v.id)
    )

    let fAdjustments = adjustments
    if (q) fAdjustments = fAdjustments.filter((a: any) =>
      [clientName(a.client_id), a.service_name].some((x) => dm(x).includes(q))
    )

    // doctor / payment filters (applied across relevant types)
    if (doctorFilter) {
      fVisits = fVisits.filter((v: any) => v.doctor_name === doctorFilter || v.employee_name === doctorFilter)
      fConsumptions = fConsumptions.filter((v) => fVisits.some((fv) => fv.id === v.id))
      fSales = fSales.filter((s: any) => s.barber_name === doctorFilter)
    }
    if (paymentFilter) {
      fSales = fSales.filter((s: any) => s.payment_method === paymentFilter)
    }

    const fInvoices = fSales
    const fPayments = fSales

    // Money received against a balance, and debts written off that day.
    let fDuesPayments = duesPayments
    let fDuesWriteOffs = duesWriteOffs
    if (q) {
      fDuesPayments = fDuesPayments.filter((d: any) => [clientName(d.client_id), d.note].some((x) => dm(x).includes(q)))
      fDuesWriteOffs = fDuesWriteOffs.filter((d: any) => [clientName(d.client_id), d.note].some((x) => dm(x).includes(q)))
    }

    const summary = computeSummary(fSales, fVisits, fDuesPayments)

    return { fSales, fVisits, fConsumptions, fAdjustments, fInvoices, fPayments, fDuesPayments, fDuesWriteOffs, summary }
  }, [sales, visits, consumptions, adjustments, duesPayments, duesWriteOffs, debouncedSearch, invoiceFilter, doctorFilter, paymentFilter, clientNames])

  const { fSales, fVisits, fConsumptions, fAdjustments, fInvoices, fPayments, fDuesPayments, fDuesWriteOffs, summary } = filtered

  const money = (n?: number | null) => formatMoney(n ?? 0, i18n.language)
  const fmtTime = (t?: string | null) => (t ? formatClock(t, i18n.language) : '—')

  // Build unified feed for "all" tab (filtered)
  const allItems = useMemo(() => {
    const items: { key: string; ts: number }[] = []
    fSales.forEach((s) => items.push({ key: `sale:${s.id}`, ts: new Date(s.created_at || 0).getTime() }))
    if (!invoiceFilter.trim()) {
      fVisits.forEach((v) => items.push({ key: `visit:${v.id}`, ts: new Date(v.created_at || 0).getTime() }))
      fAdjustments.forEach((a) =>
        items.push({ key: `adj:${a.id}`, ts: new Date(a.created_at || 0).getTime() })
      )
      fDuesPayments.forEach((d) =>
        items.push({ key: `duepay:${d.id}`, ts: new Date(d.created_at || 0).getTime() })
      )
      fDuesWriteOffs.forEach((d) =>
        items.push({ key: `dueoff:${d.id}`, ts: new Date(d.created_at || 0).getTime() })
      )
    }
    return items.sort((a, b) => b.ts - a.ts)
  }, [fSales, fVisits, fAdjustments, fDuesPayments, fDuesWriteOffs, invoiceFilter])

  const hasActiveFilters = search !== '' || doctorFilter !== '' || paymentFilter !== '' || invoiceFilter !== ''

  const clearFilters = () => {
    setSearch('')
    setDoctorFilter('')
    setPaymentFilter('')
    setInvoiceFilter('')
  }

  const saveWriteOff = async () => {
    if (!writeOffForm?.clientId) { toast.error(t('dailylogs.pick_client_error')); return }
    const amount = parseFloat(writeOffForm.amount)
    if (!Number.isFinite(amount) || amount <= 0) { toast.error(t('dailylogs.amount_error')); return }
    setSavingWriteOff(true)
    try {
      await createWriteOff({
        clientId: writeOffForm.clientId,
        amount,
        note: writeOffForm.note,
        day: selectedDate,
      })
      toast.success(t('dailylogs.write_off_saved'))
      setWriteOffForm(null)
      fetchRecords(selectedDate)
    } catch (err: any) {
      toast.error(err?.message || t('dailylogs.write_off_error'))
    } finally {
      setSavingWriteOff(false)
    }
  }

  const saveWriteOffEdit = async () => {
    if (!editingWriteOff) return
    const amount = parseFloat(editWriteOffForm.amount)
    if (!Number.isFinite(amount) || amount <= 0) { toast.error(t('dailylogs.amount_error')); return }
    try {
      await updateWriteOff(editingWriteOff.id, { amount, note: editWriteOffForm.note.trim() || null })
      toast.success(t('dailylogs.write_off_updated'))
      setEditingWriteOff(null)
      fetchRecords(selectedDate)
    } catch (err: any) {
      toast.error(err?.message || t('dailylogs.write_off_error'))
    }
  }

  const confirmDelete = async () => {
    if (!pendingDelete) return
    setDeleting(true)
    try {
      if (pendingDelete.type === 'due') await deleteWriteOff(pendingDelete.id)
      else await deleteRecord(pendingDelete.type, pendingDelete.id)
      toast.success(t('dailylogs.deleted_reversed'))
      setDetail(null)
      setPendingDelete(null)
      fetchRecords(selectedDate)
    } catch (err: any) {
      toast.error(err?.message || t('dailylogs.delete_error'))
      setPendingDelete(null)
    } finally {
      setDeleting(false)
    }
  }

  const saveEdit = async () => {
    if (!editingSale) return
    setSavingEdit(true)
    try {
      const total = parseFloat(editForm.total) || 0
      await updateTransaction(editingSale.id, {
        total,
        amount: total,
        payment_method: editForm.payment_method as any,
        description: editForm.description,
      })
      toast.success(t('dailylogs.sale_updated'))
      setEditingSale(null)
      fetchRecords(selectedDate)
    } catch (err: any) {
      toast.error(err?.message || t('dailylogs.update_error'))
    } finally {
      setSavingEdit(false)
    }
  }

  const renderInvoicesTab = () => (
    <div className="space-y-3">
      {(fInvoices || []).length === 0 && (
        <EmptyState text={t('dailylogs.no_invoices')} />
      )}
      {(fInvoices || []).map((tx) => (
        <ActivityRow
          key={tx.id}
          icon={FileText}
          accent="text-violet-400"
          badge={t('dailylogs.badge_invoice')}
          badgeClass="bg-violet-500/20 text-violet-300 border-violet-400/30"
          title={tx.client_name || t('dailylogs.client')}
          time={fmtTime(tx.time) || (tx.created_at ? formatClock(tx.created_at, i18n.language) : '')}
          subtitle={invoiceLineSummary(tx.lines || [])}
          trailing={
            <div className="text-left">
              <p className="text-gold-400 font-bold">{money(tx.total)}</p>
              <p className="text-xs text-gray-400">#{tx.invoice_no}</p>
            </div>
          }
          status={tx.is_completed === false ? t('dailylogs.status_incomplete') : t('dailylogs.status_complete')}
          statusOk={tx.is_completed !== false}
          onClick={() => setDetail({ type: 'invoice', tx })}
          onDelete={() => setPendingDelete({ type: 'transaction', id: tx.id })}
        />
      ))}
    </div>
  )

  return (
    <div className="space-y-6">
      {/* Title */}
      <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
        <h1 className="ds-page-title">{t('dailylogs.title')}</h1>
        <p className="text-gray-400 text-sm mt-1">{getEgyptFormattedDate(new Date(selectedDate + 'T12:00:00'), i18n.language === 'ar' ? 'ar' : 'en')}</p>
      </motion.div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
        <KpiCard label={t('dailylogs.kpi_total_sales')} value={money(summary.totalSales)} icon={ShoppingCart} accent="text-emerald-400" />
        <KpiCard label={t('dailylogs.kpi_sale_count')} value={`${summary.saleCount}`} icon={Receipt} accent="text-teal-400" />
        <KpiCard label={t('dailylogs.kpi_collected')} value={money(summary.totalCollected)} icon={Wallet} accent="text-amber-400" />
        <KpiCard label={t('dailylogs.kpi_visit_count')} value={`${summary.visitCount}`} icon={CalendarCheck} accent="text-cyan-400" />
        <KpiCard label={t('dailylogs.kpi_services')} value={`${summary.servicesPerformed}`} icon={ListChecks} accent="text-sky-400" />
        <KpiCard label={t('dailylogs.kpi_sessions')} value={`${summary.sessionsConsumed}`} icon={Droplets} accent="text-blue-400" />
      </div>

      {/* Controls: date + filters */}
      <Card className="cursor-default">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-gray-300 font-semibold whitespace-nowrap">{t('dailylogs.date_label')}</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full sm:w-auto bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] px-3 py-2 text-white focus:outline-none focus:border-gold-400/40"
            />
          </div>

          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" style={{ left: 'auto', right: '0.75rem' }} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('dailylogs.search_ph')}
              className="w-full bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] ps-10 px-4 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-gold-400/40 text-sm"
            />
          </div>

          <button
            onClick={() => setShowFilters((v) => !v)}
            className={`flex items-center gap-2 px-4 py-2 rounded-[var(--ds-radius-sm)] border text-sm transition ${
              showFilters || hasActiveFilters
                ? 'bg-gold-400/20 border-gold-400/40 text-gold-400'
                : 'bg-[var(--ds-surface-raised)] border-[var(--ds-border)] text-gray-300 hover:bg-[var(--ds-surface-raised)]'
            }`}
          >
            <Filter size={16} />
            {t('dailylogs.filter')}
            {hasActiveFilters && <span className="w-2 h-2 rounded-full bg-gold-400" />}
          </button>

          <button
            onClick={() => setWriteOffForm({ clientId: '', amount: '', note: '' })}
            className="flex items-center gap-2 px-4 py-2 rounded-[var(--ds-radius-sm)] border border-amber-400/40 bg-amber-500/15 text-amber-300 text-sm hover:bg-amber-500/25 transition"
          >
            <Undo2 size={16} />
            {t('dailylogs.write_off_action')}
          </button>
        </div>

        <AnimatePresence>
          {showFilters && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
            >
              <div className="pt-4 mt-4 border-t border-[var(--ds-border)] grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-gray-300 text-xs mb-1">{t('dailylogs.invoice_no')}</label>
                  <input
                    value={invoiceFilter}
                    onChange={(e) => setInvoiceFilter(e.target.value)}
                    placeholder={t('dailylogs.invoice_ph')}
                    className="w-full bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-gold-400/40 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-gray-300 text-xs mb-1">{t('dailylogs.doctor_staff')}</label>
                  <select
                    value={doctorFilter}
                    onChange={(e) => setDoctorFilter(e.target.value)}
                    className="w-full bg-slate-900 border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] px-3 py-2 text-white focus:outline-none focus:border-gold-400/40 text-sm"
                  >
                    <option value="">{t('dailylogs.tab_all')}</option>
                    {uniqueDoctors().map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-gray-300 text-xs mb-1">{t('dailylogs.payment_method')}</label>
                  <select
                    value={paymentFilter}
                    onChange={(e) => setPaymentFilter(e.target.value)}
                    className="w-full bg-slate-900 border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] px-3 py-2 text-white focus:outline-none focus:border-gold-400/40 text-sm"
                  >
                    <option value="">{t('dailylogs.tab_all')}</option>
                    <option value="cash">{t('dailylogs.cash')}</option>
                    <option value="card">{t('dailylogs.card')}</option>
                    <option value="wallet">{t('dailylogs.wallet')}</option>
                  </select>
                </div>
                {hasActiveFilters && (
                  <button
                    onClick={clearFilters}
                    className="sm:col-span-3 flex items-center gap-2 px-3 py-2 rounded-[var(--ds-radius-sm)] text-red-400 text-sm hover:bg-red-500/10 w-fit"
                  >
                    <X size={14} /> {t('dailylogs.clear_filters')}
                  </button>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </Card>

      {/* Error / loading */}
      {error && (
        <div className="p-4 bg-red-500/15 border border-red-400/40 rounded-[var(--ds-radius-md)] text-red-300 text-sm">{error}</div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto pb-1 border-b border-[var(--ds-border)] scrollbar-none">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key)}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-t-lg text-sm font-semibold transition border-b-2 whitespace-nowrap ${
              activeTab === tab.key
                ? 'border-gold-400 text-gold-400'
                : 'border-transparent text-gray-400 hover:text-white'
            }`}
          >
            <tab.icon size={16} className={activeTab === tab.key ? 'text-gold-400' : tab.accent} />
            {t(tab.label)}
            <span className="text-xs bg-[var(--ds-surface-raised)] rounded-full px-2 py-0.5">
              {countForTab(tab.key)}
            </span>
          </button>
        ))}
      </div>

      {/* Content */}
      <Skeleton
        loading={loading}
        skeleton={
          <div className="space-y-3">
            {[0, 1, 2, 3, 4].map((row) => (
              <ActivityRowSkeleton key={row} />
            ))}
          </div>
        }
      >
        <div>
          {activeTab === 'all' && (
            <div className="space-y-3">
              {allItems.length === 0 && <EmptyState text={t('dailylogs.no_activity')} />}
              {allItems.map((item) => {
                const [type, id] = item.key.split(':')
                if (type === 'sale') {
                  const tx = fSales.find((s) => s.id === id)
                  if (!tx) return null
                  return (
                    <ActivityRow
                      key={item.key}
                      icon={ShoppingCart}
                      accent="text-emerald-400"
                      badge={t('dailylogs.badge_sale')}
                      badgeClass="bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                      title={tx.client_name || t('dailylogs.client')}
                      time={fmtTime(tx.time) || timeFromIso(tx.created_at)}
                      subtitle={invoiceLineSummary(tx.lines || [])}
                      trailing={<p className="text-gold-400 font-bold">{money(tx.total)}</p>}
                      onClick={() => setDetail({ type: 'sale', tx })}
                      onDelete={() => setPendingDelete({ type: 'transaction', id: tx.id })}
                    />
                  )
                }
                if (type === 'visit') {
                  const v = fVisits.find((vv) => vv.id === id)
                  if (!v) return null
                  const isConsumption = v.visit_type === 'consumption'
                  return (
                    <ActivityRow
                      key={item.key}
                      icon={isConsumption ? Droplets : CalendarCheck}
                      accent={isConsumption ? 'text-sky-400' : 'text-cyan-400'}
                      badge={isConsumption ? t('dailylogs.badge_consumption') : t('dailylogs.badge_visit')}
                      badgeClass={
                        isConsumption
                          ? 'bg-sky-500/15 text-sky-300 border-sky-400/30'
                          : 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30'
                      }
                      title={clientName(v.client_id)}
                      time={fmtTime(v.visitTime) || v.start_time || timeFromIso(v.created_at)}
                      subtitle={`${v.service_name || t('dailylogs.service')} · ${v.quantity ?? 1} ${unitLabel(v.unit_label, t)}`}
                      trailing={
                        v.visit_type === 'consumption' ? (
                          <div className="text-left">
                            <p className="text-sky-400 font-semibold text-sm">{v.quantity ?? 1} {unitLabel(v.unit_label, t)}</p>
                            <p className="text-[11px] text-gray-500">
                              {t('dailylogs.balance_arrow')} {v.balance_before ?? '—'} ← {v.balance_after ?? '—'}
                            </p>
                          </div>
                        ) : (
                          <p className="text-cyan-400 font-semibold text-sm">{t('dailylogs.badge_visit')}</p>
                        )
                      }
                      onClick={() => setDetail({ type: isConsumption ? 'consumption' : 'visit', visit: v })}
                      onDelete={isConsumption ? () => setPendingDelete({ type: 'consumption', id: v.id }) : undefined}
                    />
                  )
                }
                if (type === 'duepay') {
                  const d = fDuesPayments.find((x) => x.id === id)
                  if (!d) return null
                  return (
                    <ActivityRow
                      key={item.key}
                      icon={HandCoins}
                      accent="text-emerald-400"
                      badge={t('dailylogs.badge_due_payment')}
                      badgeClass="bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                      title={t('dailylogs.due_payment_title', { name: clientName(d.client_id) })}
                      time={formatClock(d.created_at, i18n.language)}
                      subtitle={d.note || t('dailylogs.due_payment_sub')}
                      trailing={<p className="text-emerald-400 font-bold">{money(d.amount)}</p>}
                      onClick={() => setDetail({ type: 'duePayment', due: d })}
                    />
                  )
                }
                if (type === 'dueoff') {
                  const d = fDuesWriteOffs.find((x) => x.id === id)
                  if (!d) return null
                  return (
                    <ActivityRow
                      key={item.key}
                      icon={Undo2}
                      accent="text-amber-400"
                      badge={t('dailylogs.badge_write_off')}
                      badgeClass="bg-amber-500/15 text-amber-300 border-amber-400/30"
                      title={t('dailylogs.write_off_title', { name: clientName(d.client_id) })}
                      time={formatClock(d.created_at, i18n.language)}
                      subtitle={d.note || t('dailylogs.write_off_sub')}
                      trailing={<p className="text-amber-300 font-bold">{money(d.amount)}</p>}
                      onClick={() => setDetail({ type: 'writeOff', due: d })}
                      onDelete={() => setPendingDelete({ type: 'due', id: d.id })}
                    />
                  )
                }
                const adj = fAdjustments.find((a) => a.id === id)
                if (!adj) return null
                return (
                  <ActivityRow
                    key={item.key}
                    icon={Scale}
                    accent="text-orange-400"
                    badge={t('dailylogs.badge_adjustment')}
                    badgeClass="bg-orange-500/15 text-orange-300 border-orange-400/30"
                    title={clientName(adj.client_id)}
                    time={formatClock(adj.created_at, i18n.language)}
                    subtitle={`${adj.service_name || t('dailylogs.balance')} · ${adj.delta > 0 ? '+' : ''}${adj.delta}`}
                    trailing={
                      <p className={`font-bold ${adj.delta > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                        {adj.delta > 0 ? '+' : ''}{adj.delta}
                      </p>
                    }
                    onClick={() => setDetail({ type: 'adjustment', adj })}
                  />
                )
              })}
            </div>
          )}

          {activeTab === 'sales' && (
            <div className="space-y-3">
              {fSales.length === 0 && <EmptyState text={t('dailylogs.no_sales')} />}
              {fSales.map((tx) => (
                <ActivityRow
                  key={tx.id}
                  icon={ShoppingCart}
                  accent="text-emerald-400"
                  badge={t('dailylogs.badge_sale')}
                  badgeClass="bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                  title={tx.client_name || t('dailylogs.client')}
                  time={fmtTime(tx.time) || timeFromIso(tx.created_at)}
                  subtitle={invoiceLineSummary(tx.lines || [])}
                  trailing={<p className="text-gold-400 font-bold">{money(tx.total)}</p>}
                  status={tx.is_completed === false ? t('dailylogs.status_incomplete') : undefined}
                  statusOk={tx.is_completed !== false}
                  onClick={() => setDetail({ type: 'sale', tx })}
                  onDelete={() => setPendingDelete({ type: 'transaction', id: tx.id })}
                />
              ))}
            </div>
          )}

          {activeTab === 'visits' && (
            <div className="space-y-3">
              {fVisits.length === 0 && <EmptyState text={t('dailylogs.no_visits')} />}
              {fVisits.map((v) => {
                const isConsumption = v.visit_type === 'consumption'
                return (
                  <ActivityRow
                    key={v.id}
                    icon={isConsumption ? Droplets : CalendarCheck}
                    accent={isConsumption ? 'text-sky-400' : 'text-cyan-400'}
                    badge={isConsumption ? t('dailylogs.badge_consumption') : t('dailylogs.badge_visit')}
                    badgeClass={
                      isConsumption
                        ? 'bg-sky-500/15 text-sky-300 border-sky-400/30'
                        : 'bg-cyan-500/15 text-cyan-300 border-cyan-400/30'
                    }
                    title={clientName(v.client_id)}
                    time={fmtTime(v.visitTime) || v.start_time || timeFromIso(v.created_at)}
                    subtitle={`${v.service_name || t('dailylogs.service')} · ${v.quantity ?? 1} ${unitLabel(v.unit_label, t)}`}
                    trailing={
                      isConsumption ? (
                        <p className="text-sky-400 font-semibold text-sm">{v.quantity ?? 1} {unitLabel(v.unit_label, t)}</p>
                      ) : (
                        <p className="text-cyan-400 font-semibold text-sm">{t('dailylogs.badge_visit')}</p>
                      )
                    }
                    doctor={v.doctor_name || undefined}
                    onClick={() => setDetail({ type: isConsumption ? 'consumption' : 'visit', visit: v })}
                    onDelete={isConsumption ? () => setPendingDelete({ type: 'consumption', id: v.id }) : undefined}
                  />
                )
              })}
            </div>
          )}

          {activeTab === 'consumption' && (
            <div className="space-y-3">
              {fConsumptions.length === 0 && <EmptyState text={t('dailylogs.no_consumption')} />}
              {fConsumptions.map((v) => (
                <ActivityRow
                  key={v.id}
                  icon={Droplets}
                  accent="text-sky-400"
                  badge={t('dailylogs.badge_consumption')}
                  badgeClass="bg-sky-500/15 text-sky-300 border-sky-400/30"
                  title={clientName(v.client_id)}
                  time={fmtTime(v.visitTime) || v.start_time || timeFromIso(v.created_at)}
                  subtitle={`${v.service_name || t('dailylogs.service')} · ${v.quantity ?? 1} ${unitLabel(v.unit_label, t)}`}
                  trailing={
                    <div className="text-left">
                      <p className="text-sky-400 font-semibold text-sm">{v.quantity ?? 1} {unitLabel(v.unit_label, t)}</p>
                      <p className="text-[11px] text-gray-500">
                        {v.balance_before ?? '—'} ← {v.balance_after ?? '—'}
                      </p>
                    </div>
                  }
                  doctor={v.doctor_name || undefined}
                  onClick={() => setDetail({ type: 'consumption', visit: v })}
                  onDelete={() => setPendingDelete({ type: 'consumption', id: v.id })}
                />
              ))}
            </div>
          )}

          {activeTab === 'payments' && (
            <div className="space-y-3">
              {fDuesPayments.map((d) => (
                <ActivityRow
                  key={`p-due-${d.id}`}
                  icon={HandCoins}
                  accent="text-emerald-400"
                  badge={t('dailylogs.badge_due_payment')}
                  badgeClass="bg-emerald-500/15 text-emerald-300 border-emerald-400/30"
                  title={t('dailylogs.due_payment_title', { name: clientName(d.client_id) })}
                  time={formatClock(d.created_at, i18n.language)}
                  subtitle={d.note || t('dailylogs.due_payment_sub')}
                  trailing={<p className="text-emerald-400 font-bold">{money(d.amount)}</p>}
                  onClick={() => setDetail({ type: 'duePayment', due: d })}
                />
              ))}
            </div>
          )}
          {activeTab === 'payments' && (
            <div className="space-y-3">
              {(fPayments || []).length === 0 && <EmptyState text={t('dailylogs.no_payments')} />}
              {(fPayments || []).map((tx) => (
                <ActivityRow
                  key={tx.id}
                  icon={CreditCard}
                  accent="text-amber-400"
                  badge={t(PAYMENT_LABELS[tx.payment_method || 'cash']) || tx.payment_method || t('dailylogs.payment')}
                  badgeClass="bg-amber-500/15 text-amber-300 border-amber-400/30"
                  title={tx.client_name || t('dailylogs.client')}
                  time={fmtTime(tx.time) || timeFromIso(tx.created_at)}
                  subtitle={invoiceLineSummary(tx.lines || [])}
                  trailing={<p className="text-gold-400 font-bold">{money(tx.total)}</p>}
                  onClick={() => setDetail({ type: 'payment', tx })}
                  onDelete={() => setPendingDelete({ type: 'transaction', id: tx.id })}
                />
              ))}
            </div>
          )}

          {activeTab === 'invoices' && renderInvoicesTab()}

          {activeTab === 'adjustments' && (
            <div className="space-y-3">
              {fDuesWriteOffs.map((d) => (
                <ActivityRow
                  key={`w-due-${d.id}`}
                  icon={Undo2}
                  accent="text-amber-400"
                  badge={t('dailylogs.badge_write_off')}
                  badgeClass="bg-amber-500/15 text-amber-300 border-amber-400/30"
                  title={t('dailylogs.write_off_title', { name: clientName(d.client_id) })}
                  time={formatClock(d.created_at, i18n.language)}
                  subtitle={d.note || t('dailylogs.write_off_sub')}
                  trailing={<p className="text-amber-300 font-bold">{money(d.amount)}</p>}
                  onClick={() => setDetail({ type: 'writeOff', due: d })}
                  onDelete={() => setPendingDelete({ type: 'due', id: d.id })}
                />
              ))}
            </div>
          )}
          {activeTab === 'adjustments' && (
            <div className="space-y-3">
              {fAdjustments.length === 0 && <EmptyState text={t('dailylogs.no_adjustments')} />}
              {fAdjustments.map((adj) => (
                <ActivityRow
                  key={adj.id}
                  icon={Scale}
                  accent="text-orange-400"
                  badge={t('dailylogs.badge_adjustment')}
                  badgeClass="bg-orange-500/15 text-orange-300 border-orange-400/30"
                  title={clientName(adj.client_id)}
                  time={formatClock(adj.created_at, i18n.language)}
                  subtitle={`${adj.service_name || t('dailylogs.balance')} · ${adj.delta > 0 ? t('dailylogs.added') : t('dailylogs.deducted')}`}
                  trailing={
                    <p className={`font-bold ${adj.delta > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {adj.delta > 0 ? '+' : ''}{adj.delta}
                    </p>
                  }
                  onClick={() => setDetail({ type: 'adjustment', adj })}
                />
              ))}
            </div>
          )}
        </div>
      </Skeleton>

      {/* Detail Drawer / Bottom Sheet */}
      <DetailPanel
        detail={detail}
        onClose={() => setDetail(null)}
        clientName={clientName}
        isAdmin={isAdmin}
        onEditSale={(tx) => { setEditingSale(tx); setEditForm({ total: String(tx.total ?? 0), payment_method: tx.payment_method || 'cash', description: tx.description || '' }); setDetail(null) }}
        onEditWriteOff={(due) => { setEditingWriteOff(due); setEditWriteOffForm({ amount: String(due.amount), note: due.note || '' }); setDetail(null) }}
        onDeleteWriteOff={(due) => { setPendingDelete({ type: 'due', id: due.id }); setDetail(null) }}
      />

      {/* Write off a debt: created here, editable and deletable like any other day's entry */}
      {writeOffForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-[var(--ds-border)] rounded-[var(--ds-radius-lg)] p-6 w-full max-w-md space-y-4">
            <h3 className="text-lg font-bold text-white">{t('dailylogs.write_off_action')}</h3>
            <p className="text-xs text-gray-400">{t('dailylogs.write_off_hint')}</p>
            <div>
              <label className="block text-gray-300 text-xs mb-1">{t('dailylogs.f_client')}</label>
              <select
                value={writeOffForm.clientId}
                onChange={(e) => setWriteOffForm({ ...writeOffForm, clientId: e.target.value })}
                className="w-full bg-slate-900 border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] px-3 py-2 text-white text-sm"
              >
                <option value="">{t('dailylogs.pick_client')}</option>
                {clientOptions.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-gray-300 text-xs mb-1">{t('dailylogs.f_value')}</label>
              <input
                value={writeOffForm.amount}
                onChange={(e) => setWriteOffForm({ ...writeOffForm, amount: e.target.value })}
                inputMode="decimal"
                className="w-full bg-slate-900 border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] px-3 py-2 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-gray-300 text-xs mb-1">{t('dailylogs.f_note')}</label>
              <input
                value={writeOffForm.note}
                onChange={(e) => setWriteOffForm({ ...writeOffForm, note: e.target.value })}
                className="w-full bg-slate-900 border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] px-3 py-2 text-white text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setWriteOffForm(null)} className="px-4 py-2 rounded-[var(--ds-radius-sm)] bg-white/10 text-white text-sm">
                {t('dailylogs.cancel')}
              </button>
              <button
                onClick={saveWriteOff}
                disabled={savingWriteOff}
                className="px-4 py-2 rounded-[var(--ds-radius-sm)] bg-amber-600 hover:bg-amber-500 disabled:opacity-40 text-white text-sm font-semibold"
              >
                {savingWriteOff ? t('dailylogs.saving') : t('dailylogs.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit an existing write-off */}
      {editingWriteOff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-[var(--ds-border)] rounded-[var(--ds-radius-lg)] p-6 w-full max-w-md space-y-4">
            <h3 className="text-lg font-bold text-white">{t('dailylogs.write_off_edit')}</h3>
            <div>
              <label className="block text-gray-300 text-xs mb-1">{t('dailylogs.f_value')}</label>
              <input
                value={editWriteOffForm.amount}
                onChange={(e) => setEditWriteOffForm({ ...editWriteOffForm, amount: e.target.value })}
                inputMode="decimal"
                className="w-full bg-slate-900 border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] px-3 py-2 text-white text-sm"
              />
            </div>
            <div>
              <label className="block text-gray-300 text-xs mb-1">{t('dailylogs.f_note')}</label>
              <input
                value={editWriteOffForm.note}
                onChange={(e) => setEditWriteOffForm({ ...editWriteOffForm, note: e.target.value })}
                className="w-full bg-slate-900 border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] px-3 py-2 text-white text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button onClick={() => setEditingWriteOff(null)} className="px-4 py-2 rounded-[var(--ds-radius-sm)] bg-white/10 text-white text-sm">
                {t('dailylogs.cancel')}
              </button>
              <button
                onClick={saveWriteOffEdit}
                className="px-4 py-2 rounded-[var(--ds-radius-sm)] bg-amber-600 hover:bg-amber-500 text-white text-sm font-semibold"
              >
                {t('dailylogs.save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={!!pendingDelete}
        onClose={() => setPendingDelete(null)}
        onConfirm={confirmDelete}
        title={t('dailylogs.delete_title')}
        description={t('dailylogs.delete_confirm')}
        variant="danger"
        confirmText={t('dailylogs.delete')}
        cancelText={t('dailylogs.cancel')}
        loading={deleting}
      />

      {/* Edit Sale Modal */}
      {editingSale && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-slate-900 border border-[var(--ds-border)] rounded-[var(--ds-radius-lg)] p-6 w-full max-w-md space-y-4">
            <h3 className="ds-section-title">{t('dailylogs.edit_sale')}</h3>
            <div>
              <label className="block text-sm text-gray-400 mb-1">{t('dailylogs.amount_total')}</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={editForm.total}
                onChange={(e) => setEditForm({ ...editForm, total: e.target.value })}
                className="w-full bg-[var(--ds-surface-raised)] text-white px-3 py-2 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)]"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">{t('dailylogs.payment_method')}</label>
              <select
                value={editForm.payment_method}
                onChange={(e) => setEditForm({ ...editForm, payment_method: e.target.value })}
                className="w-full bg-[var(--ds-surface-raised)] text-white px-3 py-2 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)]"
              >
                <option value="cash">{t('dailylogs.cash_m')}</option>
                <option value="card">{t('dailylogs.card')}</option>
                <option value="wallet">{t('dailylogs.wallet')}</option>
              </select>
            </div>
            <div>
              <label className="block text-sm text-gray-400 mb-1">{t('dailylogs.sale_details')}</label>
              <input
                type="text"
                value={editForm.description}
                onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                className="w-full bg-[var(--ds-surface-raised)] text-white px-3 py-2 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)]"
              />
            </div>
            <div className="flex gap-3 pt-2">
              <button
                onClick={saveEdit}
                disabled={savingEdit}
                className="flex-1 bg-blue-600 text-white py-2 rounded-[var(--ds-radius-sm)] font-semibold disabled:opacity-50"
              >
                {savingEdit ? t('dailylogs.saving') : t('dailylogs.save')}
              </button>
              <button
                onClick={() => setEditingSale(null)}
                className="flex-1 bg-[var(--ds-surface-raised)] text-white py-2 rounded-[var(--ds-radius-sm)] font-semibold"
              >
                {t('dailylogs.cancel')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )

  function countForTab(tab: TabKey): number {
    switch (tab) {
      case 'all': return allItems.length
      case 'sales': return fSales.length
      case 'visits': return fVisits.length
      case 'consumption': return fConsumptions.length
      case 'payments': return fPayments.length + fDuesPayments.length
      case 'invoices': return fInvoices.length
      case 'adjustments': return fAdjustments.length + fDuesWriteOffs.length
      default: return 0
    }
  }

  function clientName(id?: string | null): string {
    if (!id) return t('dailylogs.client')
    const fromTx = sales.find((x) => x.client_id === id)?.client_name
    if (fromTx) return fromTx
    return clientNames[id] || t('dailylogs.client')
  }

  function uniqueDoctors(): string[] {
    const set = new Set<string>()
    visits.forEach((v) => v.doctor_name && set.add(v.doctor_name))
    sales.forEach((s) => s.barber_name && set.add(s.barber_name))
    return Array.from(set)
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function invoiceNoText(n?: number | null): string {
  if (n == null) return ''
  return String(n)
}

function invoiceLineSummary(lines: DailyInvoiceLine[]): string {
  if (!lines || lines.length === 0) return '—'
  return lines
    .map((l) => `${l.service_name} × ${l.quantity}${l.bonus_quantity ? ` (+${l.bonus_quantity})` : ''}`)
    .join(' · ')
}

function timeFromIso(iso?: string | null, language?: string): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return formatClock(d, language)
}

function EmptyState({ text }: { text: string }) {
  return (
    <Card className="cursor-default">
      <p className="text-center text-gray-400 py-10">{text}</p>
    </Card>
  )
}

function KpiCard({
  label,
  value,
  icon: Icon,
  accent,
}: {
  label: string
  value: string
  icon: React.ComponentType<{ size?: number | string; className?: string }>
  accent: string
}) {
  return (
    <Card className="cursor-default p-3 sm:p-4">
      <div className="flex items-center gap-2 sm:gap-3">
        <Icon size={20} className={`${accent} shrink-0`} />
        <div className="min-w-0">
          <p className="text-[11px] text-[var(--ds-text-muted)] truncate">{label}</p>
          <p className="font-bold text-sm sm:text-base text-[var(--ds-text-strong)] tabular-nums whitespace-nowrap">
            {value}
          </p>
        </div>
      </div>
    </Card>
  )
}

function ActivityRow({
  icon: Icon,
  accent,
  badge,
  badgeClass,
  title,
  time,
  subtitle,
  trailing,
  status,
  statusOk = true,
  doctor,
  onClick,
  onDelete,
}: {
  icon: React.ComponentType<{ size?: number | string; className?: string }>
  accent: string
  badge: string
  badgeClass: string
  title: string
  time?: string
  subtitle?: string
  trailing?: React.ReactNode
  status?: string
  statusOk?: boolean
  doctor?: string
  onClick?: () => void
  onDelete?: () => void
}) {
  const { t } = useTranslation()
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
      <Card onClick={onClick} className="cursor-pointer py-3.5 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className={`w-11 h-11 rounded-[var(--ds-radius-md)] bg-[var(--ds-surface-raised)] flex items-center justify-center shrink-0`}>
            <Icon size={22} className={accent} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${badgeClass}`}>{badge}</span>
              <p className="text-white font-semibold truncate">{title}</p>
              {doctor && (
                <span className="flex items-center gap-1 text-[11px] text-gray-400">
                  <Stethoscope size={12} /> {doctor}
                </span>
              )}
            </div>
            {time && <p className="text-xs text-gray-500 mt-0.5">{time}</p>}
            {subtitle && <p className="text-sm text-gray-300 mt-1 truncate">{subtitle}</p>}
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {status && (
              <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${
                statusOk ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' : 'bg-amber-500/15 text-amber-300 border-amber-400/30'
              }`}>
                {status}
              </span>
            )}
            {trailing}
            {onDelete && (
              <button
                onClick={(e) => { e.stopPropagation(); onDelete() }}
                title={t('dailylogs.delete')}
                className="p-2 rounded-[var(--ds-radius-sm)] text-red-400 hover:bg-red-500/15 transition"
              >
                <Trash2 size={18} />
              </button>
            )}
          </div>
        </div>
      </Card>
    </motion.div>
  )
}

// ---------------------------------------------------------------------------
// Detail Panel (side drawer on desktop, bottom sheet on mobile) + full content
// ---------------------------------------------------------------------------

function DetailPanel({
  detail,
  onClose,
  clientName,
  isAdmin,
  onEditSale,
  onEditWriteOff,
  onDeleteWriteOff,
}: {
  detail: { type: ActivityType | 'duePayment' | 'writeOff'; tx?: DailyTransaction; visit?: DailyVisit; adj?: DailyAdjustment; due?: DailyDuesEntry } | null
  onClose: () => void
  clientName: (id?: string | null) => string
  isAdmin?: boolean
  onEditSale?: (tx: DailyTransaction) => void
  onEditWriteOff?: (due: DailyDuesEntry) => void
  onDeleteWriteOff?: (due: DailyDuesEntry) => void
}) {
  const { t, i18n } = useTranslation()
  if (!detail) return null
  const isDrawer = typeof window !== 'undefined' && window.innerWidth >= 1024

  return (
    <AnimatePresence>
      {detail && (
        <>
          <motion.div
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            className={`fixed z-50 bg-slate-950 border-[var(--ds-border)] shadow-2xl ${
              isDrawer
                ? 'inset-y-0 right-0 w-full max-w-lg border-l'
                : 'inset-x-0 bottom-0 max-h-[92vh] rounded-t-3xl border-t overflow-y-auto'
            }`}
            initial={isDrawer ? { x: '100%' } : { y: '100%' }}
            animate={isDrawer ? { x: 0 } : { y: 0 }}
            exit={isDrawer ? { x: '100%' } : { y: '100%' }}
            transition={{ type: 'spring', damping: 30, stiffness: 300 }}
          >
            <div className="p-6">
              <div className="flex items-center justify-between mb-5">
                <h2 className="ds-section-title">{titleFor(detail.type as ActivityType, t)}</h2>
                <button onClick={onClose} className="p-2 hover:bg-[var(--ds-surface-raised)] rounded-full transition">
                  <X size={20} className="text-gray-400" />
                </button>
              </div>

              <div className="space-y-6 text-sm">
                {detail.tx && <SaleDetail tx={detail.tx} clientName={clientName} isAdmin={isAdmin} onEdit={onEditSale} />}
                {detail.visit && <VisitDetail visit={detail.visit} clientName={clientName} />}
                {detail.due && (
                  <div className="grid grid-cols-2 gap-4">
                    <Field label={t('dailylogs.f_client')}>{clientName(detail.due.client_id)}</Field>
                    <Field label={t('dailylogs.f_value')}>
                      <span className={`font-bold ${detail.due.kind === 'payment' ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {formatMoney(detail.due.amount, i18n.language)}
                      </span>
                    </Field>
                    <Field label={t('dailylogs.f_date')}>{formatStamp(detail.due.created_at, i18n.language)}</Field>
                    <Field label={t('dailylogs.f_direction')}>
                      {detail.due.kind === 'payment' ? t('dailylogs.due_payment_kind') : t('dailylogs.write_off_kind')}
                    </Field>
                    {detail.due.note && (
                      <div className="col-span-2">
                        <Field label={t('dailylogs.f_note')}>{detail.due.note}</Field>
                      </div>
                    )}
                    {detail.type === 'writeOff' && (
                      <div className="col-span-2 flex items-center gap-2 pt-3 border-t border-[var(--ds-border)]">
                        <button
                          onClick={() => onEditWriteOff?.(detail.due!)}
                          className="px-3 py-1.5 rounded-[var(--ds-radius-sm)] bg-white/10 text-white text-xs"
                        >
                          {t('dailylogs.edit')}
                        </button>
                        <button
                          onClick={() => onDeleteWriteOff?.(detail.due!)}
                          className="px-3 py-1.5 rounded-[var(--ds-radius-sm)] bg-red-600/80 text-white text-xs"
                        >
                          {t('dailylogs.delete')}
                        </button>
                      </div>
                    )}
                  </div>
                )}
                {detail.adj && <AdjustmentDetail adj={detail.adj} clientName={clientName} />}
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}

function titleFor(type: ActivityType, t: (k: string) => string): string {
  switch (type) {
    case 'sale': return t('dailylogs.sale_details')
    case 'visit': return t('dailylogs.details_visit')
    case 'consumption': return t('dailylogs.details_consumption')
    case 'payment': return t('dailylogs.details_payment')
    case 'invoice': return t('dailylogs.details_invoice')
    case 'adjustment': return t('dailylogs.details_adjustment')
  }
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] text-gray-500 mb-0.5">{label}</p>
      <p className="text-white font-medium">{children}</p>
    </div>
  )
}

function SaleDetail({ tx, clientName, isAdmin, onEdit }: { tx: DailyTransaction; clientName: (id?: string | null) => string; isAdmin?: boolean; onEdit?: (tx: DailyTransaction) => void }) {
  const { t, i18n } = useTranslation()
  const money = (n?: number | null) => formatMoney(n ?? 0, i18n.language)
  const lines = tx.lines || []
  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t('dailylogs.f_client')}><span className="flex items-center gap-1"><User size={14} />{clientName(tx.client_id) || tx.client_name}</span></Field>
        <Field label={t('dailylogs.f_phone')}><span className="flex items-center gap-1"><Phone size={14} />{tx.client_phone || '—'}</span></Field>
        <Field label={t('dailylogs.f_date')}><span className="flex items-center gap-1"><CalendarCheck size={14} />{tx.date}</span></Field>
        <Field label={t('dailylogs.f_time')}><span className="flex items-center gap-1"><Clock size={14} />{tx.time || '—'}</span></Field>
        <Field label={t('dailylogs.f_cashier')}><span className="flex items-center gap-1"><User size={14} />{tx.description || '—'}</span></Field>
        <Field label={t('dailylogs.f_doctor')}>{tx.barber_name || '—'}</Field>
        <Field label={t('dailylogs.invoice_no')}><span className="flex items-center gap-1"><Hash size={14} />{tx.invoice_no || '—'}</span></Field>
        <Field label={t('dailylogs.f_tx_no')}>{tx.visit_number || '—'}</Field>
        <Field label={t('dailylogs.payment_method')}>{t(PAYMENT_LABELS[tx.payment_method || 'cash']) || tx.payment_method || '—'}</Field>
        <Field label={t('dailylogs.f_status')}>
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border ${
            tx.is_completed === false ? 'bg-amber-500/15 text-amber-300 border-amber-400/30' : 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
          }`}>
            {tx.is_completed === false ? <XCircle size={12} /> : <CheckCircle2 size={12} />}
            {tx.is_completed === false ? t('dailylogs.status_incomplete') : t('dailylogs.status_complete')}
          </span>
        </Field>
      </div>

      <div className="pt-4 border-t border-[var(--ds-border)]">
        <p className="text-gray-300 font-semibold mb-3 flex items-center gap-2">
          <Package size={16} className="text-gold-400" /> {t('dailylogs.f_services')} ({lines.length})
        </p>
        {lines.length === 0 ? (
          <p className="text-gray-500 text-sm">{t('dailylogs.no_lines')}</p>
        ) : (
          <div className="space-y-2">
            {lines.map((l, i) => (
              <div key={i} className="flex items-center justify-between bg-[var(--ds-surface-raised)] rounded-[var(--ds-radius-sm)] px-3 py-2">
                <div>
                  <p className="text-white font-medium">{l.service_name}</p>
                  <p className="text-[11px] text-gray-400">{t('dailylogs.unit_price')}: {money(l.unit_price)} · {t('dailylogs.type_label')}: {l.service_type === 'package' ? t('dailylogs.package') : t('dailylogs.service')}</p>
                </div>
                <div className="text-left">
                  <p className="text-gold-400 font-semibold">{l.quantity} × {money(l.unit_price)}</p>
                  <p className="text-xs text-gray-400">{t('dailylogs.f_total')}: {money(l.line_total)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="pt-4 border-t border-[var(--ds-border)] grid grid-cols-3 gap-4">
        <Field label="Subtotal">{money(tx.subtotal)}</Field>
        <Field label={t('dailylogs.f_discount')}><span className="text-red-400">- {money(tx.discount)}</span></Field>
        <Field label={t('dailylogs.f_total')}><span className="text-gold-400 font-bold">{money(tx.total)}</span></Field>
      </div>
      {isAdmin && onEdit && (
        <button
          onClick={() => onEdit(tx)}
          className="w-full mt-4 py-2 rounded-[var(--ds-radius-sm)] bg-blue-500/20 text-blue-300 border border-blue-500/30 font-semibold"
        >
          {t('dailylogs.edit_sale')}
        </button>
      )}
    </>
  )
}

function VisitDetail({ visit, clientName }: { visit: DailyVisit; clientName: (id?: string | null) => string }) {
  const { t } = useTranslation()
  const isConsumption = visit.visit_type === 'consumption'
  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t('dailylogs.f_client')}>{clientName(visit.client_id)}</Field>
        <Field label={t('dailylogs.activity_type')}>{isConsumption ? t('dailylogs.activity_consumption') : t('dailylogs.badge_visit')}</Field>
        <Field label={t('dailylogs.f_service')}>{visit.service_name || '—'}</Field>
        <Field label={t('dailylogs.f_unit')}>{unitLabel(visit.unit_label, t)}</Field>
        <Field label={t('dailylogs.qty_used')}>{visit.quantity ?? 0}</Field>
        <Field label={t('dailylogs.f_visit_date')}>{visit.visit_date || '—'}</Field>
        <Field label={t('dailylogs.start_time')}>{visit.start_time || visit.visitTime || '—'}</Field>
        <Field label={t('dailylogs.end_time')}>{visit.end_time || '—'}</Field>
        <Field label={t('dailylogs.f_doctor')}>{visit.doctor_name || '—'}</Field>
        <Field label={t('dailylogs.f_staff')}>{visit.employee_name || '—'}</Field>
        <Field label={t('dailylogs.f_visit_no')}>{visit.visit_number || '—'}</Field>
        <Field label={t('dailylogs.f_booking_no')}>{visit.booking_id || '—'}</Field>
      </div>

      {isConsumption && (
        <div className="pt-4 border-t border-[var(--ds-border)]">
          <p className="text-gray-300 font-semibold mb-3 flex items-center gap-2">
            <ArrowLeftRight size={16} className="text-sky-400" /> {t('dailylogs.balance_ba')}
          </p>
          <div className="flex items-center justify-around bg-[var(--ds-surface-raised)] rounded-[var(--ds-radius-md)] px-4 py-3">
            <div className="text-center">
              <p className="text-[11px] text-gray-500">{t('dailylogs.before')}</p>
              <p className="text-white font-bold text-xl">{visit.balance_before ?? '—'}</p>
            </div>
            <ArrowLeftRight className="text-gold-400" />
            <div className="text-center">
              <p className="text-[11px] text-gray-500">{t('dailylogs.after')}</p>
              <p className="text-sky-400 font-bold text-xl">{visit.balance_after ?? '—'}</p>
            </div>
          </div>
          <p className="text-[11px] text-gray-500 mt-2">{t('dailylogs.purchase_ref')}: {visit.purchase_id || '—'}</p>
        </div>
      )}

      {visit.notes && (
        <div className="pt-4 border-t border-[var(--ds-border)]">
          <Field label={t('dailylogs.f_notes')}>{visit.notes}</Field>
        </div>
      )}
    </>
  )
}

function AdjustmentDetail({ adj, clientName }: { adj: DailyAdjustment; clientName: (id?: string | null) => string }) {
  const { t, i18n } = useTranslation()
  return (
    <>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t('dailylogs.f_client')}>{clientName(adj.client_id)}</Field>
        <Field label={t('dailylogs.f_service')}>{adj.service_name || '—'}</Field>
        <Field label={t('dailylogs.f_unit')}>{unitLabel(adj.unit_label, t)}</Field>
        <Field label={t('dailylogs.f_value')}>
          <span className={`font-bold ${adj.delta > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
            {adj.delta > 0 ? '+' : ''}{adj.delta} {unitLabel(adj.unit_label, t)}
          </span>
        </Field>
        <Field label={t('dailylogs.f_direction')}>{adj.delta > 0 ? t('dailylogs.added_to_balance') : t('dailylogs.deducted_from_balance')}</Field>
        <Field label={t('dailylogs.f_date')}>{adj.created_at ? formatStamp(adj.created_at, i18n.language) : '—'}</Field>
      </div>
      {adj.reason && (
        <div className="pt-4 border-t border-[var(--ds-border)]">
          <Field label={t('dailylogs.f_reason')}>{adj.reason}</Field>
        </div>
      )}
    </>
  )
}



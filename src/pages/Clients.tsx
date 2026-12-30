import React, { useState, useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { formatMoney as formatMoneyShared, formatClock, formatStamp } from '../utils/formatCurrency'
import { Card } from '../components/ui/ds/Card'
import { Modal } from '../components/ui/Modal'
import { Badge } from '../components/ui/Badge'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { ConsumeBalanceDialog } from '../components/ui/ConsumeBalanceDialog'
import { useClients } from '../db/hooks/useClients'
import { useClientDues } from '../db/hooks/useClientDues'
import { useAuth } from '../hooks/useAuth'
import { useTransactions } from '../db/hooks/useTransactions'
import { useBarbers } from '../db/hooks/useBarbers'
import { useCustomerNotes } from '../db/hooks/useCustomerNotes'
import { useBalanceData } from '../db/hooks/useBalanceData'
import { useSales } from '../db/hooks/useSales'
import { getEgyptDateString } from '../utils/egyptTime'
import type { Client, ServiceConsumption, BalanceAdjustment, ClientBalanceSummary } from '../db/supabase'
import { motion } from 'framer-motion'
import { Trash2, Edit2, Plus, Calendar, Clock, Filter, User, MessageSquare, Save, X, Receipt, MinusCircle, RefreshCw, CheckCircle2 } from 'lucide-react'
import { Skeleton, CardGridSkeleton, ClientCardSkeleton, DetailHistorySkeleton } from '../components/skeletons'
import toast from 'react-hot-toast'

type SortBy = 'name' | 'visits' | 'spent' | 'owed' | 'recent'

export const Clients: React.FC = () => {
  const { t, i18n } = useTranslation()
  const { clinicId } = useAuth()
  const { clients, loading: clientsLoading, duesSupported, totalCount, page, totalPages, setPage, addClient, updateClient, deleteClient, searchClients } = useClients()
  const { ledger: clientDues, supported: duesTableSupported, fetchDues, recordPayment, recordCharge } = useClientDues()
  const { getTransactionsByclient_id } = useTransactions()
  const { barbers, fetchBarbers } = useBarbers()
  const { notes, fetchNotes, addNote, updateNote, deleteNote } = useCustomerNotes()
  const { getBalanceSummaryByClient, getConsumptionsByClient, getAdjustmentsByClient, getPurchasesByClientAndVariant } = useBalanceData()
  const { consumeService, markTransactionCompleted } = useSales()
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false)
  const [selectedClientForDetail, setSelectedClientForDetail] = useState<any>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [clientTransactions, setClientTransactions] = useState<any[]>([])
  const [clientBalance, setClientBalance] = useState<ClientBalanceSummary[]>([])
  const [clientConsumptions, setClientConsumptions] = useState<ServiceConsumption[]>([])
  const [clientAdjustments, setClientAdjustments] = useState<BalanceAdjustment[]>([])
  const [editingclient_id, setEditingclient_id] = useState<string | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [dueAmount, setDueAmount] = useState('')
  const [dueNote, setDueNote] = useState('')
  const [savingPayment, setSavingPayment] = useState(false)
  const [showChargeForm, setShowChargeForm] = useState(false)
  const [formData, setFormData] = useState({ name: '', phone: '', email: '', birthday: '', is_vip: false })
  const [editFormData, setEditFormData] = useState({ name: '', phone: '', email: '', birthday: '', is_vip: false })

  // Notes state
  const [newNoteText, setNewNoteText] = useState('')
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null)
  const [editingNoteText, setEditingNoteText] = useState('')
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null)
  const [isDeleteNoteConfirmOpen, setIsDeleteNoteConfirmOpen] = useState(false)
  const [isAddingNote, setIsAddingNote] = useState(false)

  // Client deletion confirmation
  const [clientToDelete, setClientToDelete] = useState<string | null>(null)

  // Balance consumption (custom quantity prompt)
  const [consumeTarget, setConsumeTarget] = useState<ClientBalanceSummary | null>(null)
  const [isConsuming, setIsConsuming] = useState(false)
  const [expandedBalanceKey, setExpandedBalanceKey] = useState<string | null>(null)
  const [balancePurchases, setBalancePurchases] = useState<Record<string, any[]>>({})

  // Approve a pending invoice as مكتملة
  const [approvingTxId, setApprovingTxId] = useState<string | null>(null)

  // Filter states
  const [vipFilter, setVipFilter] = useState<'all' | 'vip' | 'regular'>('all')
  const [birthdayMonth, setBirthdayMonth] = useState<string>('')
  const [sortBy, setSortBy] = useState<SortBy>('recent')
  // "Who owes": every client with a balance above zero, biggest debt first, so he
  // can ring them in one go. Fetched separately because the list below is paged.
  const [owedOnly, setOwedOnly] = useState(false)
  const [owingClients, setOwingClients] = useState<any[]>([])
  const [owingLoading, setOwingLoading] = useState(false)

  // Server-side client search (debounced). null = no active search, show the
  // bounded most-recent list; otherwise show the search results overlay.
  const [searchResults, setSearchResults] = useState<Client[] | null>(null)
  const searchRequestRef = useRef(0)

  useEffect(() => {
    const q = searchQuery.trim()
    if (!q) {
      setSearchResults(null)
      return
    }

    const requestId = ++searchRequestRef.current
    const timer = setTimeout(async () => {
      try {
        const results = await searchClients(q)
        if (requestId !== searchRequestRef.current) return
        setSearchResults(results || [])
      } catch {
        if (requestId === searchRequestRef.current) setSearchResults([])
      }
    }, 280)

    return () => clearTimeout(timer)
  }, [searchQuery, searchClients])

  // Fetch the client's paid appointments (transactions carry the real
  // service names, doctor, price, payment and booking status).
  useEffect(() => {
    if (!isDetailModalOpen || !selectedClientForDetail?.id) return

    let cancelled = false
    setDetailLoading(true)

    const fetchHistory = async () => {
      try {
        if (barbers.length === 0) {
          await fetchBarbers()
        }

        const clientId = selectedClientForDetail.id
const [txs, balance, consumptions, adjustments] = await Promise.all([
          getTransactionsByclient_id(clientId),
          getBalanceSummaryByClient(clientId),
          getConsumptionsByClient(clientId),
          getAdjustmentsByClient(clientId),
        ])

        if (cancelled) return

        setClientTransactions(txs || [])
        setClientBalance(balance || [])
        setClientConsumptions(consumptions || [])
        setClientAdjustments(adjustments || [])
        await fetchNotes(clientId)
        await fetchDues(clientId)
      } catch (err) {
        if (!cancelled) toast.error('Failed to load visit history')
      } finally {
        if (!cancelled) setDetailLoading(false)
      }
    }
    fetchHistory()

    return () => { cancelled = true }
  }, [isDetailModalOpen, selectedClientForDetail?.id])

  // Newest first, each row showing the balance right after it. The ledger is the
  // whole story of the debt, so walking it from the newest entry reproduces the
  // running balance the trigger keeps on clients.balance_due.
  const ledgerRows = React.useMemo(() => {
    let running = 0
    // clientDues arrives newest first; walk it oldest first so each row carries the
    // balance as it stood right after that entry, then flip back for display.
    const oldestFirst = [...clientDues].reverse().map((entry) => {
      running += entry.kind === 'charge' ? entry.amount : -entry.amount
      return { ...entry, balanceAfter: running }
    })
    return oldestFirst.reverse()
  }, [clientDues])

  const handleRecordPayment = async () => {
    const amount = parseFloat(dueAmount)
    if (!selectedClientForDetail?.id || !Number.isFinite(amount) || amount <= 0) {
      toast.error(t('clients.err_amount'))
      return
    }
    setSavingPayment(true)
    try {
      await recordPayment({ clientId: selectedClientForDetail.id, amount, note: dueNote })
      setDueAmount('')
      setDueNote('')
      setSelectedClientForDetail((prev: any) =>
        prev ? { ...prev, balance_due: Math.max(0, (prev.balance_due || 0) - amount) } : prev,
      )
      toast.success(t('clients.payment_saved'))
    } catch (err: any) {
      toast.error(err?.message === 'dues_not_available' ? t('clients.owed_unavailable') : err?.message)
    } finally {
      setSavingPayment(false)
    }
  }

  const handleAddCharge = async () => {
    const amount = parseFloat(dueAmount)
    if (!selectedClientForDetail?.id || !Number.isFinite(amount) || amount <= 0) {
      toast.error(t('clients.err_amount'))
      return
    }
    setSavingPayment(true)
    try {
      await recordCharge({ clientId: selectedClientForDetail.id, amount, note: dueNote })
      setDueAmount('')
      setDueNote('')
      setSelectedClientForDetail((prev: any) =>
        prev ? { ...prev, balance_due: (prev.balance_due || 0) + amount } : prev,
      )
      toast.success(t('clients.charge_saved'))
    } catch (err: any) {
      toast.error(err?.message === 'dues_not_available' ? t('clients.owed_unavailable') : err?.message)
    } finally {
      setSavingPayment(false)
    }
  }

  const handleAddClient = async () => {
    if (!formData.name.trim()) {
      toast.error(t('clients.err_name'))
      return
    }
    if (!formData.phone.trim()) {
      toast.error(t('clients.err_phone'))
      return
    }

    try {
      await addClient({
        name: formData.name,
        phone: formData.phone,
        email: formData.email || null,
        birthday: formData.birthday,
        total_visits: 0,
        total_spent: 0,
        is_vip: formData.is_vip,
      })
      toast.success(t('notifications.client_added'))
      setFormData({ name: '', phone: '', email: '', birthday: '', is_vip: false })
      setIsModalOpen(false)
    } catch (err: any) {
      // Check if error is due to duplicate phone number
      if (err.message && err.message.includes('unique')) {
        toast.error(t('clients.err_phone_taken'))
      } else {
        toast.error(t('errors.database_error'))
      }
    }
  }

  const handleEditClick = (client: Client) => {
    setEditingclient_id(client.id!)
    setEditFormData({
      name: client.name,
      phone: client.phone,
      email: client.email || '',
      birthday: client.birthday || '',
      is_vip: client.is_vip || false,
    })
    setIsEditModalOpen(true)
  }

  const handleUpdateClient = async () => {
    if (!editFormData.name.trim()) {
      toast.error(t('clients.err_name'))
      return
    }
    if (!editFormData.phone.trim()) {
      toast.error(t('clients.err_phone'))
      return
    }

    try {
      await updateClient(editingclient_id!, {
        name: editFormData.name,
        phone: editFormData.phone,
        email: editFormData.email || null,
        birthday: editFormData.birthday,
        is_vip: editFormData.is_vip,
      })
      toast.success(t('notifications.client_updated'))
      setEditingclient_id(null)
      setEditFormData({ name: '', phone: '', email: '', birthday: '', is_vip: false })
      setIsEditModalOpen(false)
    } catch (err) {
      toast.error(t('errors.database_error'))
    }
  }

  const handleDelete = (id: string) => setClientToDelete(id)

  const handleConfirmDelete = async () => {
    if (!clientToDelete) return
    try {
      await deleteClient(clientToDelete)
      toast.success(t('notifications.client_deleted'))
    } catch (err) {
      toast.error(t('errors.database_error'))
    } finally {
      setClientToDelete(null)
    }
  }

  React.useEffect(() => {
    if (!owedOnly || !clinicId) return
    let cancelled = false
    setOwingLoading(true)
    import('../db/supabase').then(({ supabase }) => {
      supabase
        .from('clients')
        .select('id, name, phone, is_vip, total_visits, total_spent, balance_due')
        .eq('clinic_id', clinicId)
        .gt('balance_due', 0)
        .order('balance_due', { ascending: false })
        .limit(500)
        .then(({ data, error }) => {
          if (cancelled) return
          setOwingClients(error ? [] : (data || []))
          setOwingLoading(false)
        })
    }).catch(() => { if (!cancelled) { setOwingClients([]); setOwingLoading(false) } })
    return () => { cancelled = true }
  }, [owedOnly, clinicId])

  const owingTotal = owingClients.reduce((sum, c) => sum + Number(c.balance_due || 0), 0)

  // A client who owes nothing gets no payment box: nothing to pay against.
  const owesBalance = (selectedClientForDetail?.balance_due || 0) > 0

  const handleViewDetails = (client: any) => {
    setSelectedClientForDetail(client)
    setShowChargeForm(false)
    setIsDetailModalOpen(true)
  }

  const getTransactionServiceNames = (t: any): string[] => {
    if (Array.isArray(t.items)) {
      return (t.items as any[]).map((it: any) => it?.name).filter(Boolean)
    }
    return t.service_type ? [t.service_type] : []
  }

  const getDoctorName = (t: any): string => {
    if (t.barber_name) return t.barber_name
    const barber = barbers.find((b) => b.id === t.barber_id)
    return barber?.name || ''
  }

  const formatMoney = (amount: number): string =>
    formatMoneyShared(amount, i18n.language)

  // Named for its origin, but it follows the app language: an English screen
  // was printing "30 2026 نوفمبر".
  const formatArabicDate = (date: string): string => {
    try {
      return new Intl.DateTimeFormat(i18n.language === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      }).format(new Date(`${date}T12:00:00`))
    } catch {
      return date
    }
  }

  const formatArabicTime = (time: string): string => formatClock(time, i18n.language)

  const formatNoteDateTime = (dateStr: string): string => {
    try {
      let normalized = dateStr.trim().replace(' ', 'T')
      if (normalized && !/[zZ]|([+-]\d{2}:?\d{2})$/.test(normalized)) normalized += 'Z'
      return formatStamp(normalized, i18n.language)
    } catch {
      return dateStr
    }
  }

  const handleAddNote = async () => {
    if (!newNoteText.trim() || !selectedClientForDetail?.id) return
    setIsAddingNote(true)
    try {
      await addNote(selectedClientForDetail.id, newNoteText.trim())
      setNewNoteText('')
    } catch {
      // error already toasted
    } finally {
      setIsAddingNote(false)
    }
  }

  const handleStartEditNote = (noteId: string, currentText: string) => {
    setEditingNoteId(noteId)
    setEditingNoteText(currentText)
  }

  const handleSaveEditNote = async (noteId: string) => {
    if (!editingNoteText.trim() || !selectedClientForDetail?.id) return
    try {
      await updateNote(noteId, editingNoteText.trim(), selectedClientForDetail.id)
      setEditingNoteId(null)
      setEditingNoteText('')
    } catch {
      // error already toasted
    }
  }

  const handleCancelEditNote = () => {
    setEditingNoteId(null)
    setEditingNoteText('')
  }

  const handleDeleteNoteConfirm = async () => {
    if (!deletingNoteId || !selectedClientForDetail?.id) return
    try {
      await deleteNote(deletingNoteId, selectedClientForDetail.id)
    } catch {
      // error already toasted
    } finally {
      setDeletingNoteId(null)
      setIsDeleteNoteConfirmOpen(false)
    }
  }

  const handleConsumeBalance = (b: ClientBalanceSummary) => {
    if (!selectedClientForDetail?.id || !b || (b.remaining || 0) <= 0) return
    setConsumeTarget(b)
  }

  const handleConfirmConsume = async (value: string, doctorId?: string | null, doctorName?: string | null) => {
    if (!selectedClientForDetail?.id || !consumeTarget) return
    const num = parseInt(value, 10)
    if (isNaN(num) || num <= 0) {
      toast.error(t('clients.err_qty'))
      return
    }
    if (num > (consumeTarget.remaining || 0)) {
      toast.error(t('clients.err_qty_over', { remaining: consumeTarget.remaining, unit: consumeTarget.unit_label || '' }))
      return
    }
    const note = doctorName
      ? t('clients.manual_note_doctor', { name: doctorName })
      : t('clients.manual_note')
    setIsConsuming(true)
    try {
      await consumeService(
        selectedClientForDetail.id,
        consumeTarget.service_id,
        num,
        note,
        consumeTarget.variant_id,
        doctorId || null
      )
      const [bal, cons] = await Promise.all([
        getBalanceSummaryByClient(selectedClientForDetail.id),
        getConsumptionsByClient(selectedClientForDetail.id),
      ])
      setClientBalance(bal || [])
      setClientConsumptions(cons || [])
    } catch {
      // error already toasted
    } finally {
      setIsConsuming(false)
      setConsumeTarget(null)
    }
  }

  const handleApproveTransaction = async (txId: string) => {
    if (!txId || !selectedClientForDetail?.id) return
    setApprovingTxId(txId)
    try {
      await markTransactionCompleted(txId)
      toast.success(t('clients.ok_invoice_approved'))
      const [txs, balance, consumptions, adjustments] = await Promise.all([
        getTransactionsByclient_id(selectedClientForDetail.id),
        getBalanceSummaryByClient(selectedClientForDetail.id),
        getConsumptionsByClient(selectedClientForDetail.id),
        getAdjustmentsByClient(selectedClientForDetail.id),
      ])
      setClientTransactions(txs || [])
      setClientBalance(balance || [])
      setClientConsumptions(consumptions || [])
      setClientAdjustments(adjustments || [])
    } catch (err: any) {
      toast.error(err.message || t('clients.err_generic'))
    } finally {
      setApprovingTxId(null)
    }
  }

  const baseClients = searchResults !== null ? searchResults : clients

  // A search is pending only while it is the first non-empty query with no
  // results yet; later keystrokes keep showing the previous results, exactly
  // like the original debounced behaviour.
  const searchPending = searchQuery.trim().length > 0 && searchResults === null

  const filteredClients = baseClients
    .filter((c) => {
      // In-memory search filter only applies to the unbounded list; server-side
      // results already matched the (normalized) query.
      if (searchQuery && searchResults === null) {
        const matchesSearch = c.name.toLowerCase().includes(searchQuery.toLowerCase()) || c.phone.includes(searchQuery)
        if (!matchesSearch) return false
      }

      // VIP filter
      if (vipFilter === 'vip' && !c.is_vip) return false
      if (vipFilter === 'regular' && c.is_vip) return false

      // Birthday month filter
      if (birthdayMonth) {
        if (!c.birthday) return false
        const birthMonth = new Date(c.birthday).getMonth() + 1
        if (birthMonth !== parseInt(birthdayMonth)) return false
      }

      return true
    })
    .sort((a, b) => {
      switch (sortBy) {
        case 'name':
          return a.name.localeCompare(b.name)
        case 'visits':
          return b.total_visits - a.total_visits
        case 'spent':
          return b.total_spent - a.total_spent
        case 'owed':
          // Nothing owed is the default until the money-owed migration is run,
          // so this order is simply unchanged in that case.
          return (b.balance_due || 0) - (a.balance_due || 0)
        case 'recent':
          return 0 // Keep original order
      }
    })

  return (
    <div className="space-y-6">
      <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="ds-page-title">{t('clients.title')}</h1>
        <span className="text-gray-400 text-sm order-3 sm:order-none w-full sm:w-auto">
          {t('clients.summary', { total: totalCount, shown: filteredClients.length })}
        </span>
        <motion.button
          onClick={() => setIsModalOpen(true)}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          className="ds-btn ds-btn--primary whitespace-nowrap"
        >
          <Plus size={20} />
          {t('clients.add_client')}
        </motion.button>
      </motion.div>

      {/* Search */}
      <Card>
        <input
          type="text"
          placeholder={t('common.search')}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full"
        />
      </Card>

      {/* Filters */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] p-4 space-y-4"
      >
        <div className="flex items-center gap-2 text-white font-bold mb-3">
          <Filter size={20} />
          {t('clients.filter_title')}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          {/* VIP Filter */}
          <div>
            <label className="block text-sm text-gray-400 mb-2">{t('clients.status')}</label>
            <select
              value={vipFilter}
              onChange={(e) => setVipFilter(e.target.value as any)}
              className="w-full px-3 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white text-sm"
            >
              <option value="all">{t('clients.all')}</option>
              <option value="vip">{t('clients.vip_only')}</option>
              <option value="regular">{t('clients.regular_only')}</option>
            </select>
          </div>

          {/* Birthday Month Filter */}
          <div>
            <label className="block text-sm text-gray-400 mb-2">{t('clients.birth_month')}</label>
            <select
              value={birthdayMonth}
              onChange={(e) => setBirthdayMonth(e.target.value)}
              className="w-full px-3 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white text-sm"
            >
              <option value="">{t('clients.all_months')}</option>
              <option value="1">{t('clients.month_1')}</option>
              <option value="2">{t('clients.month_2')}</option>
              <option value="3">{t('clients.month_3')}</option>
              <option value="4">{t('clients.month_4')}</option>
              <option value="5">{t('clients.month_5')}</option>
              <option value="6">{t('clients.month_6')}</option>
              <option value="7">{t('clients.month_7')}</option>
              <option value="8">{t('clients.month_8')}</option>
              <option value="9">{t('clients.month_9')}</option>
              <option value="10">{t('clients.month_10')}</option>
              <option value="11">{t('clients.month_11')}</option>
              <option value="12">{t('clients.month_12')}</option>
            </select>
          </div>

          {/* Sort By */}
          <div>
            <label className="block text-sm text-gray-400 mb-2">{t('clients.sort_by')}</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortBy)}
              className="w-full px-3 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white text-sm"
            >
              <option value="recent">{t('clients.recent')}</option>
              <option value="name">{t('clients.sort_name')}</option>
              <option value="visits">{t('clients.visits')}</option>
              <option value="spent">{t('clients.spent')}</option>
              <option value="owed">{t('clients.sort_owed')}</option>
            </select>
          </div>

          {/* Who owes */}
          <div className="flex items-end">
            <button
              onClick={() => setOwedOnly((v) => !v)}
              className={`px-4 py-2 rounded-[var(--ds-radius-sm)] border text-sm transition ${
                owedOnly
                  ? 'bg-red-500/20 border-red-400/40 text-red-200'
                  : 'bg-[var(--ds-surface-raised)] border-[var(--ds-border-strong)] text-gray-300 hover:bg-white/20'
              }`}
            >
              {t('clients.owed_only')}
            </button>
          </div>

          {/* Clear Filters */}
          <div className="flex items-end">
            {(vipFilter !== 'all' || birthdayMonth || sortBy !== 'recent') && (
              <button
                onClick={() => {
                  setVipFilter('all')
                  setBirthdayMonth('')
                  setSortBy('recent')
                  setSearchQuery('')
                }}
                className="w-full px-3 py-2 bg-[var(--ds-surface-raised)] hover:bg-white/20 border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white text-sm transition"
              >
                {t('clients.clear_filters')}
              </button>
            )}
          </div>
        </div>
      </motion.div>

      {/* Who owes: total across the filtered set, same money the analytics tile shows */}
      {owedOnly && (
        <div className="bg-red-500/10 border border-red-400/30 rounded-[var(--ds-radius-sm)] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs text-red-200/80">{t('clients.owed_total')}</p>
            <p className="text-2xl font-bold text-red-200">{formatMoneyShared(owingTotal, i18n.language)}</p>
          </div>
          <p className="text-sm text-red-200/80">
            {t('clients.owed_count', { count: owingClients.length })}
          </p>
        </div>
      )}

      {owedOnly ? (
        <Skeleton loading={owingLoading} skeleton={<CardGridSkeleton cards={3}><ClientCardSkeleton /></CardGridSkeleton>}>
          <div className="grid gap-3">
            {owingClients.length === 0 && (
              <p className="text-center text-gray-400 py-10">{t('clients.owed_none')}</p>
            )}
            {owingClients.map((client) => (
              <Card key={client.id} onClick={() => handleViewDetails(client)} className="cursor-pointer">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-white font-semibold">{client.name}</p>
                    <a
                      href={`tel:${client.phone || ''}`}
                      onClick={(e) => e.stopPropagation()}
                      dir="ltr"
                      className="text-sm text-gray-300 hover:text-pink-400"
                    >
                      {client.phone || '—'}
                    </a>
                    <div className="flex gap-2 mt-2 flex-wrap">
                      {client.is_vip && <Badge label="VIP" variant="gold" />}
                      <Badge label={t('clients.visits_badge', { count: client.total_visits || 0 })} variant="info" />
                    </div>
                  </div>
                  <p className="text-lg font-bold text-red-300 whitespace-nowrap">
                    {formatMoneyShared(client.balance_due || 0, i18n.language)}
                  </p>
                </div>
              </Card>
            ))}
          </div>
        </Skeleton>
      ) : (
      <Skeleton
        loading={clientsLoading || searchPending}
        skeleton={
          <CardGridSkeleton cards={5} className="grid gap-3">
            <ClientCardSkeleton />
          </CardGridSkeleton>
        }
      >
        <div className="grid gap-3">
          {filteredClients.map((client, idx) => (
            <motion.div
              key={client.id || idx}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: idx * 0.05}}
            >
              <Card
                onClick={() => handleViewDetails(client)}
                className="cursor-pointer"
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1">
                    <p className="text-white font-semibold hover:text-pink-400 transition">{client.name}</p>
                    <p className="text-xs text-gray-400">{client.phone}</p>
                    <div className="flex gap-2 mt-2 flex-wrap">
                      {client.is_vip && <Badge label="VIP" variant="gold" />}
                      <Badge label={t('clients.visits_badge', { count: client.total_visits })} variant="info" />
                      <Badge label={formatMoneyShared(client.total_spent, i18n.language)} variant="success" />
                      {(client.balance_due || 0) > 0 && (
                        <Badge
                          label={`${t('clients.owed')}: ${formatMoneyShared(client.balance_due || 0, i18n.language)}`}
                          variant="danger"
                        />
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        handleEditClick(client)
                      }}
                      className="p-2 hover:bg-white/20 rounded-[var(--ds-radius-sm)] transition"
                      title="Edit"
                    >
                      <Edit2 size={18} className="text-gray-400" />
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation()
                        handleDelete(client.id!)
                      }}
                      className="p-2 hover:bg-red-500/10 rounded-[var(--ds-radius-sm)] transition"
                      title="Delete"
                    >
                      <Trash2 size={18} className="text-red-400" />
                    </button>
                  </div>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      </Skeleton>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-center gap-3 mt-4">
        <button
          onClick={() => setPage(Math.max(0, page - 1))}
          disabled={page <= 0}
          className="px-3 py-1.5 bg-[var(--ds-surface-raised)] text-white rounded-[var(--ds-radius-sm)] disabled:opacity-40"
        >
          {t('clients.prev')}
        </button>
        <span className="text-gray-400 text-sm">
          {t('clients.page_of', { page: page + 1, total: totalPages })}
        </span>
        <button
          onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
          disabled={page >= totalPages - 1}
          className="px-3 py-1.5 bg-[var(--ds-surface-raised)] text-white rounded-[var(--ds-radius-sm)] disabled:opacity-40"
        >
          {t('clients.next')}
        </button>
      </div>

      {/* Add Client Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={t('clients.add_client')}
      >
        <div className="space-y-4">
          <input
            type="text"
            placeholder={t('common.name')}
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          />
          <input
            type="tel"
            placeholder={t('common.phone')}
            value={formData.phone}
            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
          />
          <input
            type="email"
            placeholder={t('clients.email_ph')}
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
          />
          <div>
            <input
              type="date"
              value={formData.birthday}
              onChange={(e) => setFormData({ ...formData, birthday: e.target.value })}
            />
            <div className="text-center text-gray-400 text-xs mt-1">{t('clients.birth_ph')}</div>
          </div>
          <div className="flex items-center gap-3 p-3 bg-[var(--ds-surface-raised)] rounded-[var(--ds-radius-sm)]">
            <label className="text-white text-sm font-medium">{t('clients.vip_client')}</label>
            <button
              type="button"
              onClick={() => setFormData({ ...formData, is_vip: !formData.is_vip })}
              style={{
                position: 'relative',
                display: 'inline-flex',
                height: '24px',
                width: '44px',
                borderRadius: '12px',
                border: 'none',
                cursor: 'pointer',
                padding: '0',
                overflow: 'hidden',
                backgroundColor: formData.is_vip ? '#22c55e' : '#4b5563',
                transition: 'background-color 0.2s',
                flexShrink: 0
              }}
            >
              <span style={{
                position: 'absolute',
                top: '3px',
                left: formData.is_vip ? '23px' : '3px',
                height: '18px',
                width: '18px',
                borderRadius: '50%',
                backgroundColor: 'white',
                transition: 'left 0.2s ease',
                boxShadow: '0 1px 3px rgba(0,0,0,0.4)'
              }} />
            </button>
          </div>
          <div className="flex gap-3 pt-4">
            <button
              onClick={() => setIsModalOpen(false)}
              className="flex-1 px-4 py-3 border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] hover:bg-[var(--ds-surface-raised)] transition font-medium text-gray-300"
            >
              {t('common.cancel')}
            </button>
            <button
              onClick={handleAddClient}
              className="flex-1 px-4 py-3 bg-gradient-to-r from-pink-600 to-pink-700/20 text-pink-400 border border-pink-500/30 rounded-[var(--ds-radius-sm)] hover:bg-gradient-to-r from-pink-600 to-pink-700/30 transition font-bold"
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Edit Client Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false)
          setEditingclient_id(null)
          setEditFormData({ name: '', phone: '', email: '', birthday: '', is_vip: false })
        }}
        title={t('clients.edit_client')}
      >
        <div className="space-y-4">
          <input
            type="text"
            placeholder={t('common.name')}
            value={editFormData.name}
            onChange={(e) => setEditFormData({ ...editFormData, name: e.target.value })}
          />
          <input
            type="tel"
            placeholder={t('common.phone')}
            value={editFormData.phone}
            onChange={(e) => setEditFormData({ ...editFormData, phone: e.target.value })}
          />
          <input
            type="email"
            placeholder={t('clients.email_ph')}
            value={editFormData.email}
            onChange={(e) => setEditFormData({ ...editFormData, email: e.target.value })}
          />
          <div>
            <input
              type="date"
              value={editFormData.birthday}
              onChange={(e) => setEditFormData({ ...editFormData, birthday: e.target.value })}
            />
            <div className="text-center text-gray-400 text-xs mt-1">{t('clients.birth_ph')}</div>
          </div>
          <div className="flex items-center gap-3 p-3 bg-[var(--ds-surface-raised)] rounded-[var(--ds-radius-sm)]">
            <label className="text-white text-sm font-medium">{t('clients.vip_client')}</label>
            <button
              type="button"
              onClick={() => setEditFormData({ ...editFormData, is_vip: !editFormData.is_vip })}
              style={{
                position: 'relative',
                display: 'inline-flex',
                height: '24px',
                width: '44px',
                borderRadius: '12px',
                border: 'none',
                cursor: 'pointer',
                padding: '0',
                overflow: 'hidden',
                backgroundColor: editFormData.is_vip ? '#22c55e' : '#4b5563',
                transition: 'background-color 0.2s',
                flexShrink: 0
              }}
            >
              <span style={{
                position: 'absolute',
                top: '3px',
                left: editFormData.is_vip ? '23px' : '3px',
                height: '18px',
                width: '18px',
                borderRadius: '50%',
                backgroundColor: 'white',
                transition: 'left 0.2s ease',
                boxShadow: '0 1px 3px rgba(0,0,0,0.4)'
              }} />
            </button>
          </div>
          <div className="flex gap-3 pt-4">
            <button
              onClick={() => {
                setIsEditModalOpen(false)
                setEditingclient_id(null)
                setEditFormData({ name: '', phone: '', email: '', birthday: '', is_vip: false })
              }}
              className="flex-1 px-4 py-3 border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] hover:bg-[var(--ds-surface-raised)] transition font-medium text-gray-300"
            >
              {t('common.cancel')}
            </button>
            <button
              onClick={handleUpdateClient}
              className="flex-1 px-4 py-3 bg-gradient-to-r from-pink-600 to-pink-700/20 text-pink-400 border border-pink-500/30 rounded-[var(--ds-radius-sm)] hover:bg-gradient-to-r from-pink-600 to-pink-700/30 transition font-bold"
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Client Detail Modal with Appointment History */}
      <Modal
        isOpen={isDetailModalOpen}
        onClose={() => {
          setIsDetailModalOpen(false)
          setSelectedClientForDetail(null)
          setClientTransactions([])
          setNewNoteText('')
          setEditingNoteId(null)
          setEditingNoteText('')
        }}
        title={`${selectedClientForDetail?.name} - ${t('clients.visit_history')}`}
        size="wide"
      >
        {selectedClientForDetail && (
          <div className="space-y-6">
            {/* Client Summary */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[var(--ds-surface-raised)] p-4 rounded-[var(--ds-radius-sm)]">
                <p className="text-xs text-gray-400 mb-1">{t('clients.visits')}</p>
                <p className="text-2xl font-bold text-pink-400">{selectedClientForDetail.total_visits}</p>
              </div>
              <div className="bg-[var(--ds-surface-raised)] p-4 rounded-[var(--ds-radius-sm)]">
                <p className="text-xs text-gray-400 mb-1">{t('clients.total_spent')}</p>
                <p className="text-2xl font-bold text-pink-400">{formatMoneyShared(selectedClientForDetail.total_spent, i18n.language)}</p>
              </div>
              <div className="bg-[var(--ds-surface-raised)] p-4 rounded-[var(--ds-radius-sm)]">
                <p className="text-xs text-gray-400 mb-1">{t('clients.status')}</p>
                <p className="text-2xl font-bold text-pink-400">
                  {selectedClientForDetail.is_vip ? `VIP ⭐` : t('clients.status_regular')}
                </p>
              </div>
              <div className="bg-[var(--ds-surface-raised)] p-4 rounded-[var(--ds-radius-sm)]">
                <p className="text-xs text-gray-400 mb-1">{t('clients.owed')}</p>
                <p className={`text-2xl font-bold ${(selectedClientForDetail.balance_due || 0) > 0 ? 'text-red-300' : 'text-green-300'}`}>
                  {duesSupported ? formatMoneyShared(selectedClientForDetail.balance_due || 0, i18n.language) : '—'}
                </p>
              </div>
            </div>

            {/* Money owed: record a payment against the ledger */}
            <div className="bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-md)] p-4">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h3 className="ds-section-title">{owesBalance ? t('clients.record_payment') : t('clients.owed')}</h3>
                {!duesSupported && (
                  <span className="text-[11px] font-semibold text-amber-300/90">{t('clients.owed_unavailable')}</span>
                )}
              </div>

              {duesSupported ? (
                <div className="mt-3 flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:items-center">
                  {/* Nothing owed: no payment box. Adding a charge is still one tap away,
                      because that is how a balance gets created in the first place. */}
                  {(owesBalance || showChargeForm) && (
                    <>
                      <input
                        value={dueAmount}
                        onChange={(e) => setDueAmount(e.target.value)}
                        inputMode="decimal"
                        placeholder={t('clients.payment_amount')}
                        className="w-full sm:w-32 px-3 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white text-sm placeholder:text-gray-500"
                      />
                      <input
                        value={dueNote}
                        onChange={(e) => setDueNote(e.target.value)}
                        placeholder={t('clients.payment_note')}
                        className="flex-1 px-3 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white text-sm placeholder:text-gray-500"
                      />
                    </>
                  )}
                  {owesBalance && (
                    <button
                      onClick={handleRecordPayment}
                      disabled={savingPayment || !(parseFloat(dueAmount) > 0)}
                      className="px-4 py-2 bg-green-600/80 hover:bg-green-600 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-[var(--ds-radius-sm)] transition"
                    >
                      {t('clients.record_payment')}
                    </button>
                  )}
                  {owesBalance || showChargeForm ? (
                    <button
                      onClick={handleAddCharge}
                      disabled={savingPayment || !(parseFloat(dueAmount) > 0)}
                      className="px-4 py-2 bg-red-600/70 hover:bg-red-600 disabled:opacity-40 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-[var(--ds-radius-sm)] transition"
                    >
                      {t('clients.add_charge')}
                    </button>
                  ) : (
                    <button
                      onClick={() => setShowChargeForm(true)}
                      className="px-4 py-2 bg-red-600/70 hover:bg-red-600 text-white text-sm font-semibold rounded-[var(--ds-radius-sm)] transition"
                    >
                      {t('clients.add_charge')}
                    </button>
                  )}
                  {!owesBalance && showChargeForm && (
                    <button
                      onClick={() => { setShowChargeForm(false); setDueAmount(''); setDueNote('') }}
                      className="px-4 py-2 bg-white/10 text-white text-sm rounded-[var(--ds-radius-sm)]"
                    >
                      {t('common.cancel')}
                    </button>
                  )}
                  {owesBalance && (
                    <span className="text-xs text-gray-500">{t('clients.write_off_moved')}</span>
                  )}
                  {!owesBalance && !showChargeForm && (
                    <span className="text-xs text-gray-500">{t('clients.no_balance_hint')}</span>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-xs text-gray-400">{t('clients.owed_hint')}</p>
              )}

              {duesTableSupported && (
                <div className="mt-4">
                  <h4 className="ds-section-title mb-2">{t('clients.owed_ledger')}</h4>
                  {ledgerRows.length === 0 ? (
                    <p className="text-xs text-gray-500">{t('clients.owed_ledger_empty')}</p>
                  ) : (
                    <div className="hidden sm:block overflow-x-auto rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)]">
                      <table className="w-full text-xs">
                        <thead className="bg-black/30 text-gray-400">
                          <tr>
                            <th className="px-3 py-2 text-start font-medium whitespace-nowrap">{t('clients.ledger_when')}</th>
                            <th className="px-3 py-2 text-start font-medium">{t('clients.ledger_kind')}</th>
                            <th className="px-3 py-2 text-start font-medium">{t('clients.ledger_note')}</th>
                            <th className="px-3 py-2 text-start font-medium whitespace-nowrap">{t('clients.ledger_amount')}</th>
                            <th className="px-3 py-2 text-start font-medium whitespace-nowrap">{t('clients.ledger_balance')}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ledgerRows.map((entry) => (
                            <tr key={entry.id} className="border-t border-[var(--ds-border)]">
                              <td className="px-3 py-2 text-gray-300 whitespace-nowrap">{formatStamp(entry.created_at, i18n.language)}</td>
                              <td className="px-3 py-2">
                                <span
                                  className={
                                    entry.kind === 'charge'
                                      ? 'text-red-300'
                                      : entry.kind === 'write_off'
                                        ? 'text-amber-300'
                                        : 'text-green-300'
                                  }
                                >
                                  {entry.kind === 'payment'
                                    ? t('clients.due_payment')
                                    : entry.kind === 'write_off'
                                      ? t('clients.due_write_off')
                                      : t('clients.due_charge')}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-gray-400 break-words">{entry.note || '—'}</td>
                              <td className={`px-3 py-2 font-semibold tabular-nums whitespace-nowrap ${entry.kind === 'charge' ? 'text-red-300' : entry.kind === 'write_off' ? 'text-amber-300' : 'text-green-300'}`}>
                                {entry.kind === 'charge' ? '+' : '−'} {formatMoneyShared(entry.amount, i18n.language)}
                              </td>
                              <td className="px-3 py-2 text-white font-semibold tabular-nums whitespace-nowrap">
                                {formatMoneyShared(entry.balanceAfter, i18n.language)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {/* Phone: the same ledger as stacked rows, so no column is cut off. */}
                  {ledgerRows.length > 0 && (
                    <div className="sm:hidden rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)] divide-y divide-[var(--ds-border)]">
                      {ledgerRows.map((entry) => (
                        <div key={`m-${entry.id}`} className="px-3 py-2 flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-[11px] text-gray-400">{formatStamp(entry.created_at, i18n.language)}</p>
                            <p className="text-xs text-gray-200 break-words">
                              <span className={entry.kind === 'charge' ? 'text-red-300' : entry.kind === 'write_off' ? 'text-amber-300' : 'text-green-300'}>
                                {entry.kind === 'payment'
                                  ? t('clients.due_payment')
                                  : entry.kind === 'write_off'
                                    ? t('clients.due_write_off')
                                    : t('clients.due_charge')}
                              </span>
                              {entry.note ? ` — ${entry.note}` : ''}
                            </p>
                          </div>
                          <div className="text-end shrink-0">
                            <p className={`text-xs font-semibold tabular-nums ${entry.kind === 'charge' ? 'text-red-300' : entry.kind === 'write_off' ? 'text-amber-300' : 'text-green-300'}`}>
                              {entry.kind === 'charge' ? '+' : '−'} {formatMoneyShared(entry.amount, i18n.language)}
                            </p>
                            <p className="text-[11px] text-gray-400 tabular-nums">
                              {t('clients.ledger_balance')}: {formatMoneyShared(entry.balanceAfter, i18n.language)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Client Balance (sessions/pulses) — desktop workspace with per-variant cards */}
            {clientBalance.length > 0 && (() => {
              const totalPurchased = clientBalance.reduce((s, b) => s + (b.purchased || 0), 0)
              const totalBonus    = clientBalance.reduce((s, b) => s + (b.bonus || 0), 0)
              const totalRemaining = clientBalance.reduce((s, b) => s + (b.remaining || 0), 0)
              const totalExpired   = clientBalance.reduce((s, b) => s + (b.expired_quantity || 0), 0)
              const totalLots     = clientBalance.reduce((s, b) => s + (b.total_purchases || b.active_purchases || 0), 0)
              return (
                <div>
                  <h3 className="ds-section-title">
                    <RefreshCw size={20} className="text-purple-400" />
                    {t('clients.balances')}
                  </h3>

                  {/* Totals summary row */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
                    {[
                      { label: t('clients.total_purchased'), value: totalPurchased, color: 'text-white' },
                      { label: t('clients.bonus'), value: totalBonus, color: 'text-amber-300' },
                      { label: t('clients.remaining'), value: totalRemaining, color: 'text-purple-300',
                        sub: totalExpired > 0 ? t('clients.expired_count', { count: totalExpired }) : undefined, subColor: 'text-red-300' },
                      { label: t('clients.lots_count'), value: totalLots, color: 'text-sky-300' },
                    ].map((s) => (
                      <div key={s.label} className="bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] p-3 text-center">
                        <p className="text-xs text-gray-400">{s.label}</p>
                        <p className={`text-xl font-bold mt-1 ${s.color}`}>{s.value}</p>
                        {s.sub && <p className={`text-[11px] font-semibold mt-1 ${s.subColor}`}>{s.sub}</p>}
                      </div>
                    ))}
                  </div>

                  {/* Per-variant balance cards */}
                  <div className="grid gap-3 md:grid-cols-2">
                    {clientBalance.map((b) => {
                      const bKey = `${b.service_id}-${b.variant_id || 'x'}`
                      const isExpanded = expandedBalanceKey === bKey

                      const toggleExpand = async () => {
                        if (isExpanded) { setExpandedBalanceKey(null); return }
                        setExpandedBalanceKey(bKey)
                        if (!balancePurchases[bKey]) {
                          const lots = await getPurchasesByClientAndVariant(b.client_id, b.service_id, b.variant_id)
                          setBalancePurchases((prev) => ({ ...prev, [bKey]: lots }))
                        }
                      }

                      const lots = balancePurchases[bKey] || []

                      return (
                        <div key={bKey} className="bg-gradient-to-br from-purple-500/10 to-pink-500/5 rounded-[var(--ds-radius-sm)] border border-purple-500/20 overflow-hidden">
                          {/* Header row */}
                          <div className="p-4">
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex-1 min-w-0">
                                <p className="text-white font-semibold text-sm truncate">{b.service_name}</p>
                                <div className="flex items-baseline gap-1 mt-2">
                                  <span className={`text-3xl font-bold ${(b.remaining || 0) > 0 ? 'text-purple-300' : 'text-gray-500'}`}>{b.remaining}</span>
                                  <span className="text-sm text-gray-400">{b.unit_label || ''}</span>
                                  {(b.expired_quantity || 0) > 0 && (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-[var(--ds-radius-sm)] bg-red-500/20 text-red-300 border border-red-500/30">
                                      {t('clients.expired_short', { count: b.expired_quantity })}
                                    </span>
                                  )}
                                </div>
                                <div className="text-xs text-gray-400 mt-2 space-y-0.5">
                                  <p>
                                    {t('clients.purchase')} {b.purchased} {b.unit_label || ''}
                                    {(b.bonus || 0) > 0 && ` + ${b.bonus} ${b.unit_label || ''} ${t('clients.bonus_suffix')}`}
                                  </p>
                                  {b.earliest_expiry && (
                                    <p className="text-amber-300/80">⏰ {formatArabicDate(b.earliest_expiry)}</p>
                                  )}
                                  {(b.expired_quantity || 0) > 0 && (
                                    <p className="text-red-300/80">
                                      {t('clients.expired_note', { count: b.expired_quantity, unit: b.unit_label || '' })}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="flex flex-col items-end gap-2 flex-shrink-0">
                                {(b.remaining || 0) > 0 ? (
                                  <button
                                    onClick={() => handleConsumeBalance(b)}
                                    className="text-[11px] flex items-center gap-1 px-2 py-1 bg-pink-600/20 text-pink-300 border border-pink-500/30 rounded-[var(--ds-radius-sm)] hover:bg-pink-600/30 transition whitespace-nowrap"
                                    title={t('clients.consume_title')}
                                  >
                                    <MinusCircle size={12} />
                                    {t('clients.consume')}
                                  </button>
                                ) : (
                                  <span
                                    className="text-[11px] flex items-center gap-1 px-2 py-1 bg-[var(--ds-surface-raised)] text-gray-500 border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] whitespace-nowrap"
                                    title={t('clients.consume_unavailable_title')}
                                  >
                                    <MinusCircle size={12} />
                                    {t('clients.no_balance')}
                                  </span>
                                )}
                                <button
                                  onClick={toggleExpand}
                                  className="text-[11px] flex items-center gap-1 px-2 py-1 bg-[var(--ds-surface-raised)] text-gray-300 border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] hover:bg-white/15 transition whitespace-nowrap"
                                >
                                  {isExpanded ? t('clients.hide') : t('clients.lots_toggle', { count: lots.length })}
                                </button>
                              </div>
                            </div>
                          </div>

                          {/* Expanded purchase lots */}
                          {isExpanded && (
                            <div className="border-t border-purple-500/20 bg-black/20">
                              {lots.length === 0 ? (
                                <p className="text-xs text-gray-500 p-4 text-center">{t('clients.no_lots')}</p>
                              ) : (
                                <div className="divide-y divide-white/5 max-h-48 overflow-y-auto">
                                  {lots.map((lot) => {
                                    const pastDue = !!lot.expiry_date && String(lot.expiry_date).slice(0, 10) < getEgyptDateString()
                                    const isActive = lot.status === 'active' && (lot.remaining_quantity || 0) > 0 && !pastDue
                                    const statusLabel = pastDue && lot.status === 'active'
                                      ? t('clients.lot_expired')
                                      : lot.status === 'active' ? t('clients.lot_active') : lot.status === 'fully_used' ? t('clients.lot_used') : lot.status === 'expired' ? t('clients.lot_ended') : lot.status
                                    const statusClass = pastDue
                                      ? 'bg-red-500/20 text-red-300'
                                      : isActive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-gray-500/20 text-gray-400'
                                    return (
                                      <div key={lot.id} className={`px-4 py-2.5 flex items-center justify-between gap-3 text-xs ${isActive ? '' : 'opacity-60'}`}>
                                        <div className="flex-1 min-w-0">
                                          <p className="text-gray-200 truncate">{lot.service_name}</p>
                                          <p className="text-gray-500 mt-0.5">
                                            {lot.created_at ? formatNoteDateTime(lot.created_at) : ''}
                                            {lot.unit_price ? ` — ${formatMoney(lot.unit_price)}` : ''}
                                            {lot.expiry_date ? ` — ${t('clients.ends_on')} ${formatArabicDate(String(lot.expiry_date).slice(0, 10))}` : ''}
                                          </p>
                                        </div>
                                        <div className="flex items-center gap-3 flex-shrink-0">
                                          <span className="text-purple-300 font-semibold">{lot.remaining_quantity}/{lot.total_quantity}</span>
                                          <span className={`${statusClass} px-1.5 py-0.5 rounded-[var(--ds-radius-sm)] font-medium`}>
                                            {statusLabel}
                                          </span>
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )
            })()}

            {/* Appointment History */}
            <div>
              <h3 className="ds-section-title">{t('clients.history')}</h3>
              <Skeleton loading={detailLoading} skeleton={<DetailHistorySkeleton rows={3} />}>
              {clientTransactions.length > 0 ? (
                <div className="space-y-3 max-h-80 overflow-y-auto">
                  {clientTransactions.map((tx, idx) => {
                    const serviceNames = getTransactionServiceNames(tx)
                    const doctorName = getDoctorName(tx)
                    const paid = tx.status !== 'pending'
                    const bookingStatusLabel =
                      tx.status === 'completed' ? t('clients.complete')
                      : tx.status === 'pending' ? t('clients.st_pending')
                      : tx.status === 'cancelled' ? t('clients.st_cancelled')
                      : tx.status || t('clients.complete')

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

                        {doctorName && (
                          <div className="flex items-center gap-2 text-sm mb-2">
                            <User size={14} className="text-pink-400" />
                            <span className="text-gray-400">{t('clients.doctor')}</span>
                            <span className="text-white font-semibold">{doctorName}</span>
                          </div>
                        )}

                        <div className="mb-2">
                          {serviceNames.length === 1 ? (
                            <p className="text-sm text-gray-200">{serviceNames[0]}</p>
                          ) : serviceNames.length > 1 ? (
                            <>
                              <p className="text-sm text-gray-200 font-semibold">{t('clients.services_count', { count: serviceNames.length })}</p>
                              <ul className="mt-1 space-y-0.5">
                                {serviceNames.map((s, i) => (
                                  <li key={i} className="text-sm text-gray-300">• {s}</li>
                                ))}
                              </ul>
                            </>
                          ) : (
                            <p className="text-sm text-gray-500">{t('common.no_services') || t('clients.no_services')}</p>
                          )}
                        </div>

                        <div className="flex items-center justify-between pt-2 border-t border-[var(--ds-border)]">
                          <span className="text-lg font-bold text-pink-400">{formatMoney(tx.total)}</span>
                          <div className="flex gap-2 flex-wrap">
                            <Badge label={paid ? t('clients.paid') : t('clients.unpaid')} variant={paid ? 'success' : 'danger'} size="sm" />
                            <Badge label={bookingStatusLabel} variant="info" size="sm" />
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="text-center py-8 text-gray-400">
                  <p>{t('clients.no_history')}</p>
                </div>
              )}
              </Skeleton>
            </div>

            {/* Unified History Timeline (sales + consumptions + adjustments) */}
            <div>
              <h3 className="ds-section-title">{t('clients.client_log')}</h3>

              <Skeleton loading={detailLoading} skeleton={<DetailHistorySkeleton rows={4} />}>
              {(() => {
                const entries: {
                  key: string
                  ts: number
                  kind: 'sale' | 'consumption' | 'adjustment'
                  tx?: any
                  cons?: ServiceConsumption
                  adj?: BalanceAdjustment
                }[] = []

                clientTransactions.forEach((t) => {
                  const raw = t.created_at || `${t.date}T${t.time || '12:00'}:00`
                  entries.push({
                    key: `tx-${t.id}`,
                    ts: new Date(raw).getTime() || 0,
                    kind: 'sale',
                    tx: t,
                  })
                })

                clientConsumptions.forEach((c) => {
                  entries.push({
                    key: `c-${c.id}`,
                    ts: new Date(c.created_at || '').getTime() || 0,
                    kind: 'consumption',
                    cons: c,
                  })
                })

                clientAdjustments.forEach((a) => {
                  entries.push({
                    key: `a-${a.id}`,
                    ts: new Date(a.created_at || '').getTime() || 0,
                    kind: 'adjustment',
                    adj: a,
                  })
                })

                entries.sort((x, y) => y.ts - x.ts)

                if (entries.length === 0) {
                  return <div className="text-center py-8 text-gray-400">{t('clients.no_log')}</div>
                }

                return (
                  <div className="space-y-3 max-h-[30rem] overflow-y-auto pr-1">
                    {entries.map((e) => {
                      if (e.kind === 'sale' && e.tx) {
                        const tx = e.tx
                        const serviceNames = getTransactionServiceNames(tx)
                        const doctorName = getDoctorName(tx)
                        return (
                          <div key={e.key} className="bg-[var(--ds-surface-raised)] p-4 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)]">
                            <div className="flex items-start justify-between flex-wrap gap-2">
                              <div className="flex items-center gap-2 text-sm">
                                <Receipt size={16} className="text-pink-400" />
                                <span className="text-white font-semibold">{formatArabicDate(tx.date)}</span>
                                <Clock size={13} className="text-pink-400" />
                                <span className="text-gray-300 text-xs">{formatArabicTime(tx.time)}</span>
                              </div>
                              {tx.invoice_no && (
                                <span className="text-xs text-gray-500">{t('clients.invoice_no')} {tx.invoice_no}</span>
                              )}
                            </div>

                            {doctorName && (
                              <p className="text-sm text-gray-400 mt-2 flex items-center gap-1">
                                <User size={13} className="text-pink-400" />
                                {t('clients.doctor')} <span className="text-white font-semibold">{doctorName}</span>
                              </p>
                            )}

                            <div className="mt-2 space-y-0.5">
                              {serviceNames.length === 0 ? (
                                <p className="text-sm text-gray-500">—</p>
                              ) : (
                                serviceNames.map((s: string, i: number) => <p key={i} className="text-sm text-gray-200">• {s}</p>)
                              )}
                            </div>

<div className="flex items-center justify-between mt-3 pt-2 border-t border-[var(--ds-border)]">
                                <div className="flex items-center gap-2">
                                  <span className="text-lg font-bold text-pink-400">{formatMoney(tx.total)}</span>
                                  <Badge
                                    label={tx.payment_method === 'card' ? t('clients.card') : tx.payment_method === 'wallet' ? t('clients.wallet') : t('clients.cash')}
                                    variant="info"
                                    size="sm"
                                  />
                                </div>
                                <div className="flex items-center gap-2">
                                  {tx.is_completed === false ? (
                                    <>
                                      <Badge label={t('clients.not_complete')} variant="danger" size="sm" />
                                      <button
                                        onClick={() => handleApproveTransaction(tx.id)}
                                        disabled={approvingTxId === tx.id}
                                        className="text-[11px] flex items-center gap-1 px-2 py-1 bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 rounded-[var(--ds-radius-sm)] hover:bg-emerald-600/30 transition disabled:opacity-60"
                                        title={t('clients.approve_title')}
                                      >
                                        {approvingTxId === tx.id ? (
                                          t('clients.working')
                                        ) : (
                                          <>
                                            <CheckCircle2 size={12} />
                                            {t('clients.approve')}
                                          </>
                                        )}
                                      </button>
                                    </>
                                  ) : (
                                    <Badge label={t('clients.complete')} variant="success" size="sm" />
                                  )}
                                </div>
                              </div>
                          </div>
                        )
                      }

                      if (e.kind === 'consumption' && e.cons) {
                        const c = e.cons
                        return (
                          <div key={e.key} className="bg-amber-500/5 p-4 rounded-[var(--ds-radius-sm)] border border-amber-500/20">
                            <div className="flex items-start justify-between flex-wrap gap-2">
                              <div className="flex items-center gap-2 text-sm">
                                <MinusCircle size={16} className="text-amber-400" />
                                <span className="text-white font-semibold">{formatNoteDateTime(c.created_at || '')}</span>
                              </div>
                              <span className="text-sm font-bold text-amber-300">
                                -{c.quantity} {c.unit_label || ''}
                              </span>
                            </div>
                            <p className="text-sm text-gray-300 mt-1">{t('clients.consume_line')} {c.service_name}</p>
                            {c.note && <p className="text-xs text-gray-500 mt-1">{c.note}</p>}
                          </div>
                        )
                      }

                      if (e.kind === 'adjustment' && e.adj) {
                        const a = e.adj
                        const positive = (a.delta || 0) > 0
                        return (
                          <div key={e.key} className="bg-sky-500/5 p-4 rounded-[var(--ds-radius-sm)] border border-sky-500/20">
                            <div className="flex items-start justify-between flex-wrap gap-2">
                              <div className="flex items-center gap-2 text-sm">
                                <RefreshCw size={16} className="text-sky-400" />
                                <span className="text-white font-semibold">{formatNoteDateTime(a.created_at || '')}</span>
                              </div>
                              <span className={`text-sm font-bold ${positive ? 'text-green-400' : 'text-red-400'}`}>
                                {positive ? '+' : ''}{a.delta} {a.unit_label || ''}
                              </span>
                            </div>
                            <p className="text-sm text-gray-300 mt-1">{t('clients.adjust_line')} {a.service_name}</p>
                            {a.reason && <p className="text-xs text-gray-500 mt-1">{a.reason}</p>}
                          </div>
                        )
                      }

                      return null
                    })}
                  </div>
                )
              })()}
              </Skeleton>
            </div>

            {/* Customer Notes Section */}
            <div>
              <h3 className="ds-section-title">
                <MessageSquare size={20} className="text-pink-400" />
                {t('clients.notes_title')}
              </h3>

              {/* Add Note */}
              <div className="mb-4">
                <textarea
                  value={newNoteText}
                  onChange={(e) => setNewNoteText(e.target.value)}
                  placeholder={t('clients.note_ph')}
                  rows={3}
                  className="w-full px-4 py-3 bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] text-white placeholder-gray-400 resize-none focus:outline-none focus:border-pink-500/50 transition"
                />
                <button
                  onClick={handleAddNote}
                  disabled={!newNoteText.trim() || isAddingNote}
                  className="ds-btn ds-btn--primary mt-2"
                >
                  <Plus size={16} />
                  {isAddingNote ? t('clients.working') : t('clients.add_note')}
                </button>
              </div>

              {/* Notes List */}
              <Skeleton loading={detailLoading} skeleton={<DetailHistorySkeleton rows={2} />}>
              {notes.length > 0 ? (
                <div className="space-y-3 max-h-80 overflow-y-auto">
                  {notes.map((note) => (
                    <div key={note.id} className="bg-[var(--ds-surface-raised)] p-4 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)]">
                      {editingNoteId === note.id ? (
                        <div>
                          <textarea
                            value={editingNoteText}
                            onChange={(e) => setEditingNoteText(e.target.value)}
                            rows={3}
                            className="w-full px-3 py-2 bg-[var(--ds-surface-raised)] border border-pink-500/30 rounded-[var(--ds-radius-sm)] text-white placeholder-gray-400 resize-none focus:outline-none focus:border-pink-500/50 transition"
                          />
                          <div className="flex gap-2 mt-2">
                            <button
                              onClick={() => handleSaveEditNote(note.id!)}
                              className="flex items-center gap-1 px-3 py-1.5 bg-green-600/20 text-green-400 border border-green-500/30 rounded-[var(--ds-radius-sm)] hover:bg-green-600/30 transition text-sm font-medium"
                            >
                              <Save size={14} />
                              {t('clients.save')}
                            </button>
                            <button
                              onClick={handleCancelEditNote}
                              className="flex items-center gap-1 px-3 py-1.5 bg-[var(--ds-surface-raised)] text-gray-300 border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] hover:bg-white/20 transition text-sm font-medium"
                            >
                              <X size={14} />
                              {t('clients.cancel')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="text-white whitespace-pre-wrap">{note.note}</p>
                          <div className="flex items-center justify-between mt-3 pt-2 border-t border-[var(--ds-border)]">
                            <div className="text-xs text-gray-400 space-y-0.5">
                              <p>
                                <span className="text-gray-500">{t('clients.on_date')}</span>{' '}
                                {formatNoteDateTime(note.created_at || '')}
                              </p>
                              {note.updated_at && note.updated_at !== note.created_at && (
                                <p>
                                  <span className="text-gray-500">{t('clients.last_edited')}</span>{' '}
                                  {formatNoteDateTime(note.updated_at)}
                                </p>
                              )}
                            </div>
                            <div className="flex gap-1">
                              <button
                                onClick={() => handleStartEditNote(note.id!, note.note)}
                                className="p-1.5 hover:bg-white/20 rounded-[var(--ds-radius-sm)] transition"
                                title={t('clients.edit')}
                              >
                                <Edit2 size={14} className="text-gray-400" />
                              </button>
                              <button
                                onClick={() => {
                                  setDeletingNoteId(note.id!)
                                  setIsDeleteNoteConfirmOpen(true)
                                }}
                                className="p-1.5 hover:bg-red-500/10 rounded-[var(--ds-radius-sm)] transition"
                                title={t('clients.delete')}
                              >
                                <Trash2 size={14} className="text-red-400" />
                              </button>
                            </div>
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-6 text-gray-400">
                  <p>{t('clients.no_notes')}</p>
                </div>
              )}
              </Skeleton>
            </div>
          </div>
        )}
      </Modal>

      {/* Delete Note Confirmation Dialog */}
      <ConfirmDialog
        isOpen={isDeleteNoteConfirmOpen}
        onClose={() => {
          setIsDeleteNoteConfirmOpen(false)
          setDeletingNoteId(null)
        }}
        onConfirm={handleDeleteNoteConfirm}
        title={t('clients.delete_note_title')}
        message={t('clients.delete_note_msg')}
        confirmText={t('clients.delete')}
        cancelText={t('clients.cancel')}
        isDangerous
      />

      {/* Delete Client Confirmation Dialog */}
      <ConfirmDialog
        isOpen={!!clientToDelete}
        onClose={() => setClientToDelete(null)}
        onConfirm={handleConfirmDelete}
        title={t('clients.delete_client_title')}
        message={t('clients.delete_client_msg')}
        confirmText={t('clients.delete')}
        cancelText={t('clients.cancel')}
        isDangerous
      />

      {/* Consume Balance Dialog (quantity + optional doctor). Mounted only when a
        target is set so the doctors query loads on demand, not on page load. */}
      {consumeTarget && (
        <ConsumeBalanceDialog
          isOpen
          onClose={() => {
            if (!isConsuming) setConsumeTarget(null)
          }}
          onConfirm={handleConfirmConsume}
          title={t('clients.consume_title_named', { name: consumeTarget.service_name || '' })}
          description={t('clients.available', { remaining: consumeTarget.remaining ?? '', unit: consumeTarget.unit_label || '' })}
          defaultQuantity="1"
          placeholder={t('clients.qty_ph')}
          confirmText={t('clients.consume')}
          loading={isConsuming}
        />
      )}
    </div>
  )
}

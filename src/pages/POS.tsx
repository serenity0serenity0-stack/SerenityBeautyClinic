import React, { useState, useEffect, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Modal } from '../components/ui/Modal'
import { ReceiptTemplate } from '../components/receipt/ReceiptTemplate'
import {
  X, Search, Trash2, Printer, Check, ChevronUp, ChevronDown,
  Plus, Minus, AlertTriangle, Boxes,
} from 'lucide-react'
import { useServices } from '../db/hooks/useServices'
import { useServiceVariants } from '../db/hooks/useServiceVariants'
import { useBarbers } from '../db/hooks/useBarbers'
import { useSales } from '../db/hooks/useSales'
import { useBalanceData } from '../db/hooks/useBalanceData'
import { useClientDues } from '../db/hooks/useClientDues'
import { useTranslation } from 'react-i18next'
import { useQueryClient } from '@tanstack/react-query'
import { supabase } from '../db/supabase'
import { checkSubscriptionStatus } from '../utils/subscriptionChecker'
import { appEmitter } from '../utils/eventEmitter'
import { getEgyptDateString, getEgyptTimeString } from '../utils/egyptTime'
import type { ClientBalanceSummary } from '../db/supabase'
import toast from 'react-hot-toast'
import { useAuth } from '../hooks/useAuth'
import { Skeleton, PosServiceRowSkeleton } from '../components/skeletons'

// ✅ Normalize search input - fix Arabic keyboard/IME issues
const normalizeSearchInput = (value: string): string => {
  if (!value) return ''

  const arabicToEnglish: Record<string, string> = {
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  }

  let normalized = value
  for (const [arabic, english] of Object.entries(arabicToEnglish)) {
    normalized = normalized.replace(new RegExp(arabic, 'g'), english)
  }
  normalized = normalized.replace(/[^\u0621-\u064Ea-zA-Z0-9\s\-+]/g, '')

  return normalized
}

interface CartItem {
  key: string
  service_id: string
  variant_id?: string | null
  name: string
  unit_price: number
  quantity: number
  service_type: string
  unit_label?: string | null
  package_quantity?: number | null
  bonus_quantity?: number | null
}

interface ReceiptLine {
  name: string
  price: number
  quantity: number
}

interface CompletedTransaction {
  transactionId: string
  invoiceNo: number
  client_name: string
  client_phone: string
  barber_name?: string
  date: string
  time: string
  items: ReceiptLine[]
  subtotal: number
  discount: number
  discount_type: 'percentage' | 'fixed'
  total: number
  payment_method: string
}

const categoryLabels: Record<string, string> = {
  hair: 'pos.cat_hair',
  skincare: 'pos.cat_skincare',
  body: 'pos.cat_body',
  nails: 'pos.cat_nails',
  makeup: 'pos.cat_makeup',
  packages: 'pos.cat_packages',
  pulses: 'pos.cat_pulses',
  sessions: 'pos.cat_sessions',
}

const MAX_CART_QTY = 9999
const clampQty = (n: number) => Math.min(MAX_CART_QTY, Math.max(1, Math.floor(n) || 1))

// Typable quantity: keeps its own draft string so the field can be cleared and
// edited freely, and only syncs back from props when it is not focused.
const CartQtyInput: React.FC<{ value: number; onCommit: (n: number) => void }> = ({
  value,
  onCommit,
}) => {
  const [text, setText] = useState(String(value))
  const focusedRef = useRef(false)

  useEffect(() => {
    if (!focusedRef.current) setText(String(value))
  }, [value])

  return (
    <input
      type="number"
      inputMode="numeric"
      min={1}
      max={MAX_CART_QTY}
      step={1}
      value={text}
      onFocus={() => {
        focusedRef.current = true
      }}
      onChange={(e) => {
        const raw = e.target.value
        setText(raw)
        const n = Number(raw)
        if (raw !== '' && Number.isFinite(n)) onCommit(n)
      }}
      onBlur={() => {
        focusedRef.current = false
        const committed = clampQty(Number(text))
        setText(String(committed))
        onCommit(committed)
      }}
      className="w-14 h-7 text-center bg-white/10 hover:bg-white/20 text-white font-bold text-sm rounded-[var(--ds-radius-sm)] focus:outline-none focus:ring-1 focus:ring-pink-500 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
    />
  )
}

export const POS: React.FC = () => {
  const { t, i18n } = useTranslation()
  // Service names come from the DB with an Arabic and an English column.
  // Show the one that matches the interface language, falling back to the other.
  const serviceName = (svc: any): string => {
    const ar = svc?.nameAr || svc?.name
    const en = svc?.nameEn
    const picked = i18n.language === 'ar' ? (ar || en) : (en || ar)
    return picked || t('pos.service_fallback')
  }
  const { clinicId } = useAuth()
  const queryClient = useQueryClient()
  const { services, loading: servicesLoading } = useServices()
  const { variantsByServiceId } = useServiceVariants()
  const { barbers } = useBarbers()
  const { completeSale } = useSales()
  const { getBalanceSummaryByClient } = useBalanceData()

  const [searchQuery, setSearchQuery] = useState('')
  const [selectedClient, setSelectedClient] = useState<any>(null)
  const [clientBalance, setClientBalance] = useState<ClientBalanceSummary[]>([])
  const [cart, setCart] = useState<CartItem[]>([])
  // A service sold once with a name and a price typed at the counter. It is saved
  // as a real service row, so the receipt, the analytics charts and the next sale
  // all carry that name instead of a bare "خدمة".
  const [showManual, setShowManual] = useState(false)
  const [manualName, setManualName] = useState('')
  const [manualPrice, setManualPrice] = useState('')
  const [savingManual, setSavingManual] = useState(false)
  const [markDoneNow, setMarkDoneNow] = useState(true)
  const allVariants = variantsByServiceId as { [key: string]: any[] }
  const [payment_method, setpayment_method] = useState('cash')
  // Cash handed over on an on-account sale, before the rest goes on the balance.
  const [paidNow, setPaidNow] = useState('')
  const [lastPaidNow, setLastPaidNow] = useState(0)
  const [showClientSearch, setShowClientSearch] = useState(false)
  const [isCheckingOut, setIsCheckingOut] = useState(false)
  const checkoutLockRef = useRef(false)
  const { supported: duesSupported, fetchDues, recordCharge, recordPayment } = useClientDues()

  // The on-account action needs the money-owed table; probe it for the client
  // that is selected so the button can say why it is unavailable.
  useEffect(() => {
    if (selectedClient?.id) fetchDues(selectedClient.id)
  }, [selectedClient?.id, fetchDues])


  const [completedTransaction, setCompletedTransaction] = useState<CompletedTransaction | null>(null)
  const [showReceipt, setShowReceipt] = useState(false)
  const [selectedBarber, setSelectedBarber] = useState<any>(null)
  const [expandedServiceId, setExpandedServiceId] = useState<string | null>(null)
  const [paperWidth, setPaperWidth] = useState<'80mm' | '58mm'>(
    () => (localStorage.getItem('receiptPaperWidth') as '80mm' | '58mm') || '80mm'
  )
  const [searchResults, setSearchResults] = useState<any[]>([])
  const [isSearching, setIsSearching] = useState(false)
  const receiptRef = useRef<HTMLDivElement>(null)
  const printInProgress = useRef(false)
  const searchRequestRef = useRef(0)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const clientsCache = useRef<Map<string, any>>(new Map())

  // Inject the thermal @page size so the print dialog matches the selected paper.
  useEffect(() => {
    let el = document.getElementById('thermal-page-size') as HTMLStyleElement | null
    if (!el) {
      el = document.createElement('style')
      el.id = 'thermal-page-size'
      document.head.appendChild(el)
    }
    el.textContent = `@media print { @page { size: ${paperWidth} auto; margin: 0; } }`
  }, [paperWidth])

  // Server-side debounced client search with stale-request guard.
  // Prefers the search_clients RPC; falls back to a plain PostgREST ILIKE
  // query so search still works before/without the RPC migration.
  const runSearch = useCallback(
    async (query: string, requestId: number) => {
      if (!clinicId) return
      const normalized = normalizeSearchInput(query)
      setIsSearching(true)

      let rows: any[] | null = null

      // Try the optimized RPC first (server-side, arabic-numeral aware).
      try {
        const { data, error } = await supabase.rpc('search_clients', {
          p_clinic_id: clinicId,
          p_query: normalized,
        })
        if (error) throw error
        rows = (data || []) as any[]
      } catch {
        rows = null // fall back below
      }

      // Fallback: plain table query (name/phone ILIKE, clinic-isolated).
      if (rows === null) {
        try {
          let qb = supabase
            .from('clients')
            .select('*')
            .eq('clinic_id', clinicId)
          if (normalized) {
            qb = qb.or(`name.ilike.%${normalized}%,phone.ilike.%${normalized}%`)
          }
          const { data, error } = await qb.limit(20)
          if (error) throw error
          rows = (data || []) as any[]
        } catch {
          rows = []
        }
      }

      if (requestId !== searchRequestRef.current) return // stale result ignored
      rows.forEach((r: any) => clientsCache.current.set(r.id, r))
      setSearchResults(rows)
      setIsSearching(false)
    },
    [clinicId],
  )

  // Cleanup debounce timer on unmount
  useEffect(() => () => { if (debounceRef.current) clearTimeout(debounceRef.current) }, [])

  const handleSearchChange = useCallback(
    (raw: string) => {
      const normalized = normalizeSearchInput(raw)
      setSearchQuery(normalized)
      if (debounceRef.current) clearTimeout(debounceRef.current)
      if (!normalized) { setSearchResults([]); return }
      const rid = ++searchRequestRef.current
      debounceRef.current = setTimeout(() => runSearch(normalized, rid), 280)
    },
    [runSearch],
  )

  // Load the selected client's balance so the cashier can warn about existing balances
  useEffect(() => {
    if (!selectedClient) {
      setClientBalance([])
      return
    }
    let cancelled = false
    getBalanceSummaryByClient(selectedClient.id).then((rows) => {
      if (!cancelled) setClientBalance(rows)
    })
    return () => { cancelled = true }
  }, [selectedClient, getBalanceSummaryByClient])

  // Group services by category
  const groupedServices = services.reduce<Record<string, typeof services>>((acc, s) => {
    const key = s.category || 'other'
    if (!acc[key]) acc[key] = []
    acc[key].push(s)
    return acc
  }, {})

  const balanceForVariant = (serviceId: string, variantId?: string | null) =>
    clientBalance.find((b) => b.service_id === serviceId && (b.variant_id || null) === (variantId || null))

  const addManualService = async () => {
    const name = manualName.trim()
    const price = Number(manualPrice)
    if (!name) { toast.error(t('pos.manual_name_required')); return }
    if (!Number.isFinite(price) || price <= 0) { toast.error(t('pos.manual_price_required')); return }
    if (!clinicId) return

    setSavingManual(true)
    try {
      const { data, error } = await supabase
        .from('services')
        .insert({
          clinic_id: clinicId,
          nameAr: name,
          nameEn: name,
          name,
          price,
          duration: 30,
          category: t('pos.manual_category'),
          active: true,
          service_type: 'regular',
        })
        .select('id, nameAr, nameEn, price, duration, category, active, service_type')
        .single()
      if (error) throw error
      queryClient.invalidateQueries({ queryKey: ['services', clinicId] })
      addToCart(data)
      setManualName('')
      setManualPrice('')
      setShowManual(false)
      toast.success(t('pos.manual_saved'))
    } catch (err: any) {
      toast.error(err?.message || t('pos.manual_failed'))
    } finally {
      setSavingManual(false)
    }
  }

  const addToCart = (service: any, variant?: any) => {
    const name = variant
      ? `${serviceName(service)} - ${variant.name}`
      : serviceName(service)
    const price = variant ? variant.price : service.price

    setCart((prev) => {
      const existing = prev.find((i) =>
        i.service_id === service.id && (i.variant_id || null) === (variant?.id || null)
      )
      if (existing) {
        return prev.map((i) =>
          i.key === existing.key ? { ...i, quantity: i.quantity + 1 } : i
        )
      }
      return [
        ...prev,
        {
          key: Math.random().toString(36).slice(2),
          service_id: service.id,
          variant_id: variant?.id || null,
          name,
          unit_price: price,
          quantity: 1,
          service_type: variant?.service_type || service.service_type || 'regular',
          unit_label: variant?.unit_label || service.unit_label || null,
          package_quantity: variant?.package_quantity ?? service.package_quantity ?? null,
          bonus_quantity: variant?.bonus_quantity ?? service.bonus_quantity ?? 0,
        },
      ]
    })

    const bal = balanceForVariant(service.id, variant?.id || null)
    if (bal && bal.remaining > 0) {
      toast(`⚠️ ${t('pos.toast_balance')}: ${bal.remaining} ${bal.unit_label || ''}`)
    } else {
      toast.success(`✅ ${t('pos.toast_added')}`)
    }
  }

  const setQty = (key: string, value: number) => {
    setCart((prev) => prev.map((i) => (i.key === key ? { ...i, quantity: clampQty(value) } : i)))
  }

  const changeQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev.map((i) => (i.key === key ? { ...i, quantity: clampQty(i.quantity + delta) } : i))
    )
  }

  const removeFromCart = (key: string) => {
    setCart((prev) => prev.filter((i) => i.key !== key))
  }

  const subtotal = cart.reduce((sum, item) => sum + item.unit_price * item.quantity, 0)
  const total = subtotal

  const runSale = async (method: 'cash' | 'card' | 'wallet' | 'on_account', amountPaidNow = 0) => {
    if (checkoutLockRef.current) return
    checkoutLockRef.current = true
    setIsCheckingOut(true)

    try {
      if (!selectedClient) {
        toast.error(t('pos.toast_choose_client'))
        return
      }
      if (cart.length === 0) {
        toast.error(t('pos.toast_cart_empty'))
        return
      }

      const subStatus = await checkSubscriptionStatus(clinicId || '')
      if (!subStatus.isActive) {
        const messages: Record<string, string> = {
          inactive: t('pos.sub_inactive'),
          suspended: t('pos.sub_suspended'),
          expired: t('pos.sub_expired'),
        }
        toast.error(messages[subStatus.status] || t('pos.sub_invalid'))
        return
      }
    } catch {
      toast.error(t('pos.sub_check_failed'))
      return
    }

    try {
      setIsCheckingOut(true)
      const dateStr = getEgyptDateString()
      const timeStr = getEgyptTimeString()

      const result = await completeSale({
        client_id: selectedClient.id,
        items: cart.map((i) => ({
          service_id: i.service_id,
          quantity: i.quantity,
          variant_id: i.variant_id,
        })),
        payment_method: method,
        barber_id: selectedBarber?.id || null,
        notes: '',
        markDone: markDoneNow,
      })

      if (!result) throw new Error(t('pos.toast_sale_failed'))

      const transactionId = result.transaction_id
      const invoiceNo = result.invoice_no

      // Sold on account: the invoice exists, the money does not. One ledger
      // row points at it so the client's balance and the invoice agree.
      if (method === 'on_account' && selectedClient.id) {
        try {
          await recordCharge({
            clientId: selectedClient.id,
            amount: total,
            note: t('pos.on_account_note'),
            transactionId,
          })
          // Part of it handed over now: a payment row against the same balance,
          // so today's collected goes up by what he actually paid.
          if (amountPaidNow > 0) {
            await recordPayment({
              clientId: selectedClient.id,
              amount: amountPaidNow,
              note: t('pos.paid_now'),
            })
            setLastPaidNow(amountPaidNow)
          } else {
            setLastPaidNow(0)
          }
        } catch (chargeErr: any) {
          toast.error(
            chargeErr?.message === 'dues_not_available'
              ? t('pos.on_account_unavailable')
              : chargeErr?.message || t('pos.toast_error'),
          )
        }
      }

      // Update client (optimistic; server-side RPC also updates totals)
      if (selectedClient.id && clinicId) {
        await supabase
          .from('clients')
          .update({
            total_visits: (selectedClient.total_visits || 0) + 1,
            total_spent: (selectedClient.total_spent || 0) + total,
            last_visit: dateStr,
            updated_at: new Date().toISOString(),
          })
          .eq('id', selectedClient.id)
          .eq('clinic_id', clinicId)
      }

      setCompletedTransaction({
        transactionId,
        invoiceNo,
        client_name: selectedClient.name,
        client_phone: selectedClient.phone,
        barber_name: selectedBarber?.name || '',
        date: dateStr,
        time: timeStr,
        items: cart.map((item) => ({
          name:
            item.service_type === 'package' && item.package_quantity
              ? `${item.name} (${t('pos.package')} ${item.package_quantity}${item.unit_label || ''})`
              : item.name,
          price: item.unit_price,
          quantity: item.quantity,
          unitLabel: item.unit_label || '',
          bonusQuantity: item.service_type === 'package' ? item.bonus_quantity || 0 : 0,
        })),
        subtotal,
        discount: 0,
        discount_type: 'fixed',
        total,
        payment_method: method,
      })
      setShowReceipt(true)
      toast.success(`✅ ${t('pos.toast_sale_ok')}`)

      // Reset form
      setCart([])
      setMarkDoneNow(true)
      setSelectedClient(null)
      setClientBalance([])
      // Client totals changed — keep the useClients query cache fresh.
      queryClient.invalidateQueries({ queryKey: ['clients', clinicId] })
      appEmitter.emit('transaction:created', { total, date: dateStr })
    } catch (err: any) {
      toast.error(err.message || t('pos.toast_error'))
    } finally {
      setIsCheckingOut(false)
      checkoutLockRef.current = false
    }
  }

  const handleCompleteSale = () => runSale(payment_method as 'cash' | 'card' | 'wallet')
  const handleOnAccountSale = () => {
    const paid = Math.round((parseFloat(paidNow) || 0) * 100) / 100
    if (paid < 0 || paid > total) {
      toast.error(t('pos.paid_now_invalid'))
      return
    }
    setLastPaidNow(0)
    runSale('on_account', paid)
  }

  const handlePrint = () => {
    if (printInProgress.current) return
    printInProgress.current = true

    const release = () => { printInProgress.current = false }

    window.addEventListener('afterprint', release, { once: true })
    window.setTimeout(release, 5000)

    const doPrint = () => {
      try {
        window.print()
      } catch {
        release()
      }
    }

    if (document.fonts?.ready) {
      document.fonts.ready.then(doPrint).catch(doPrint)
    } else {
      doPrint()
    }
  }

  return (
    <div className="h-screen app-shell overflow-hidden flex flex-col">
      {/* Header */}
      <div className="glass-dark border-b border-[var(--ds-border)] px-4 py-3 md:px-6 md:py-4 flex items-center justify-between z-20">
        <div>
          <h1 className="ds-page-title">💰 {t('pos.title')}</h1>
          <p className="text-xs text-gray-400 mt-1">
            {selectedClient ? `${selectedClient.name} ✓` : t('pos.no_client')}
          </p>
        </div>
        <div className="text-right">
          <p className="text-gray-400 text-xs">{t('pos.total')}</p>
          <p className="text-3xl md:text-4xl font-bold text-pink-400">
            {total.toFixed(2)}
          </p>
          <p className="text-xs text-gray-400">{t('common.currency')}</p>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-hidden flex flex-col md:flex-row gap-0 md:gap-4 p-0 md:p-4">
        {/* Left: Services */}
        <div className="flex-1 flex flex-col overflow-hidden md:rounded-[var(--ds-radius-sm)] md:border md:border-[var(--ds-border)] md:bg-[var(--ds-surface-raised)]">
          {/* Client Selection Bar */}
          <div className="px-4 py-3 md:px-6 md:py-4 border-b border-[var(--ds-border)] flex-shrink-0">
            {selectedClient ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="p-3 bg-gradient-to-r from-pink-400/10 to-sky-blue/10 border border-pink-500/30 rounded-[var(--ds-radius-sm)]"
              >
                <div className="flex items-center gap-3">
                  <div className="flex-1">
                    <p className="text-white font-bold text-lg">{selectedClient.name}</p>
                    <p className="text-xs text-gray-300">{selectedClient.phone}</p>
                  </div>
                  <motion.button
                    onClick={() => setSelectedClient(null)}
                    whileHover={{ scale: 1.1 }}
                    className="p-2 hover:bg-red-500/20 rounded-[var(--ds-radius-sm)] text-red-400 transition"
                  >
                    <X size={20} />
                  </motion.button>
                </div>

                {/* Existing balance warning strip */}
                {clientBalance.filter((b) => b.remaining > 0 || (b.expired_quantity || 0) > 0).length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {clientBalance
                      .filter((b) => b.remaining > 0 || (b.expired_quantity || 0) > 0)
                      .map((b) => (
                        <span
                          key={`${b.service_id}-${b.variant_id || 'x'}`}
                          className={`text-[11px] font-semibold rounded-full px-3 py-1 border ${
                            b.remaining > 0
                              ? 'bg-blue-500/10 border-blue-500/40 text-blue-300'
                              : 'bg-red-500/10 border-red-500/40 text-red-300'
                          }`}
                        >
                          {b.service_name}: {b.remaining} {b.unit_label || ''}
                          {b.earliest_expiry ? ` ⏰ ${b.earliest_expiry}` : ''}
                          {(b.expired_quantity || 0) > 0 && ` · ${b.expired_quantity} ${t('pos.expired')}`}
                        </span>
                      ))}
                  </div>
                )}
              </motion.div>
            ) : (
              <motion.button
                onClick={() => setShowClientSearch(true)}
                whileHover={{ scale: 1.01 }}
                className="w-full p-4 border-2 border-dashed border-pink-500/40 hover:border-pink-500 rounded-[var(--ds-radius-sm)] transition flex items-center justify-center gap-2 text-pink-400 font-bold text-center"
              >
                <Search size={20} />
                <span>{t('pos.choose_client')}</span>
              </motion.button>
            )}
          </div>

          {/* Services Grid */}
          <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6">
            <div className="flex items-center justify-between gap-2 sticky top-0 z-10 backdrop-blur-md bg-[var(--ds-surface-raised)] py-2">
              <h2 className="ds-section-title">📋 {t('pos.services')}</h2>
              <button
                type="button"
                onClick={() => setShowManual(true)}
                className="ds-btn ds-btn--ghost text-xs px-3 py-1.5 flex items-center gap-1"
              >
                <Plus size={14} /> {t('pos.manual_service')}
              </button>
            </div>

            <Skeleton
              loading={servicesLoading}
              skeleton={
                <div className="space-y-2">
                  {[0, 1, 2, 3, 4, 5].map((row) => (
                    <PosServiceRowSkeleton key={row} />
                  ))}
                </div>
              }
            >
            <div className="space-y-6">
            {Object.entries(groupedServices).map(([category, list]) => (
              <div key={category}>
                <h3 className="text-sm font-bold text-pink-400 mb-2 flex items-center gap-2">
                  <span className="w-1 h-4 bg-pink-500 rounded-full inline-block" />
                  {categoryLabels[category] ? t(categoryLabels[category]) : category}
                </h3>

                <div className="space-y-2">
                  <AnimatePresence mode="popLayout">
                    {list.map((service, idx) => {
                      const serviceId = service.id || String(idx)
                      const variants = (service.id && allVariants[service.id]) || []
                    const isExpanded = expandedServiceId === serviceId
                    const isPackage = service.service_type === 'package'
                    const bal = variants.length > 0
                      ? clientBalance.find((b) => b.service_id === service.id && b.remaining > 0)
                      : clientBalance.find((b) => b.service_id === service.id && !b.variant_id && b.remaining > 0)

                      return (
                        <motion.div
                          key={serviceId}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          transition={{ delay: idx * 0.02 }}
                          className="group"
                        >
                          {/* Service header */}
                          <div
                            role="button"
                            tabIndex={0}
                            onClick={() => {
                              if (variants.length > 0) {
                                setExpandedServiceId(isExpanded ? null : serviceId)
                              } else {
                                addToCart(service)
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault()
                                if (variants.length > 0) {
                                  setExpandedServiceId(isExpanded ? null : serviceId)
                                } else {
                                  addToCart(service)
                                }
                              }
                            }}
                            className={
                              'w-full p-3 rounded-[var(--ds-radius-sm)] border cursor-pointer transition ' +
                              (isPackage
                                ? 'bg-gradient-to-r from-purple-500/20 to-pink-500/10 border-purple-500/40 hover:border-purple-500/70'
                                : 'bg-gradient-to-r from-white/10 to-white/5 border-white/20 hover:border-pink-500/40 hover:bg-white/10')
                            }
                          >
                            <div className="flex items-center justify-between">
                              <div className="flex-1 text-right">
                                <div className="flex items-center gap-2">
                                  {isPackage && <Boxes size={16} className="text-purple-400" />}
                                  <h3 className="text-white font-bold text-sm md:text-base">
                                    {serviceName(service)}
                                  </h3>
                                </div>

                                <div className="flex flex-wrap gap-1.5 mt-1.5">
                                  {isPackage && service.package_quantity ? (
                                    <span className="text-[10px] font-bold bg-purple-500/20 border border-purple-500/40 text-purple-300 rounded-full px-2 py-0.5">
                                      {service.package_quantity} {service.unit_label || ''}
                                      {(service.bonus_quantity || 0) > 0
                                        ? ` + ${service.bonus_quantity} ${service.unit_label || ''} ${t('pos.bonus')}`
                                        : ''}
                                    </span>
                                  ) : null}
                                  {isPackage && service.expiry_value && service.expiry_unit ? (
                                    <span className="text-[10px] bg-amber-500/15 border border-amber-500/30 text-amber-300 rounded-full px-2 py-0.5">
                                      ⏰ {t(
                                        service.expiry_unit === 'days' ? 'common.valid_days' : service.expiry_unit === 'weeks' ? 'common.valid_weeks' : 'common.valid_months',
                                        { count: service.expiry_value ?? 0 },
                                      )}
                                    </span>
                                  ) : null}
                                  {variants.length > 0 && (
                                    <span className="text-[10px] text-pink-400">
                                      📦 {t('pos.options_available', { count: variants.length })}
                                    </span>
                                  )}
                                  {bal && bal.remaining > 0 && (
                                    <span className="text-[10px] font-bold flex items-center gap-1 text-amber-300 bg-amber-500/15 border border-amber-500/40 rounded-full px-2 py-0.5">
                                      <AlertTriangle size={10} />
                                      {t('pos.has_balance')}: {bal.remaining} {bal.unit_label || ''}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 mr-3 text-left flex-shrink-0">
                                {variants.length > 0 ? (
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      setExpandedServiceId(isExpanded ? null : serviceId)
                                    }}
                                    className="p-2 hover:bg-white/10 rounded-[var(--ds-radius-sm)] transition flex-shrink-0"
                                    aria-label={t('pos.show_options')}
                                  >
                                    {isExpanded ? (
                                      <ChevronUp size={20} className="text-pink-400" />
                                    ) : (
                                      <ChevronDown size={20} className="text-gray-400" />
                                    )}
                                  </button>
                                ) : (
                                  <motion.button
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      addToCart(service)
                                    }}
                                    whileHover={{ scale: 1.05 }}
                                    whileTap={{ scale: 0.95 }}
                                    className="px-3 py-1.5 bg-pink-600 hover:bg-pink-500 text-white text-sm font-bold rounded-[var(--ds-radius-sm)] transition flex-shrink-0"
                                  >
                                    + {t('pos.add')}
                                  </motion.button>
                                )}
                                {variants.length === 0 && (
                                  <p className="text-pink-400 font-bold text-sm">{service.price} {t('common.currency')}</p>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Expanded variant list */}
                          <AnimatePresence>
                            {isExpanded && variants.length > 0 && (
                              <motion.div
                                initial={{ opacity: 0, height: 0 }}
                                animate={{ opacity: 1, height: 'auto' }}
                                exit={{ opacity: 0, height: 0 }}
                                className="space-y-1 mt-1 ml-2 border-l-2 border-pink-500/30 pl-2"
                              >
                                {variants.map((variant: any) => (
                                  <motion.button
                                    key={variant.id}
                                    initial={{ opacity: 0, x: -10 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: 10 }}
                                    onClick={() => addToCart(service, variant)}
                                    whileHover={{ scale: 1.02 }}
                                    whileTap={{ scale: 0.98 }}
                                    className="w-full flex items-center justify-between p-2 bg-[var(--ds-surface-raised)] hover:bg-white/10 border border-[var(--ds-border)] hover:border-pink-500/30 rounded-[var(--ds-radius-sm)] transition text-left"
                                  >
                                    <div className="flex-1 min-w-0">
                                      <p className="text-white text-sm truncate">{variant.name}</p>
                                      <p className="text-xs text-gray-400">⏱️ {variant.duration || 30} {t('pos.minutes')}</p>
                                      {(variant.service_type === 'package' || variant.service_type == null && isPackage) && (variant.package_quantity || (isPackage && service.package_quantity)) ? (
                                        <p className="text-[10px] text-purple-300 mt-0.5">
                                          {variant.package_quantity ?? service.package_quantity} {variant.unit_label || service.unit_label || ''}
                                          {((variant.bonus_quantity ?? service.bonus_quantity) || 0) > 0
                                            ? ` + ${variant.bonus_quantity ?? service.bonus_quantity} ${t('pos.bonus')}`
                                            : ''}
                                        </p>
                                      ) : null}
                                    </div>
                                    <p className="text-pink-400 font-bold text-sm ml-2 flex-shrink-0">
                                      {variant.price} {t('common.currency')}
                                    </p>
                                  </motion.button>
                                ))}
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </motion.div>
                      )
                    })}
                  </AnimatePresence>
                </div>
              </div>
            ))}

            {services.length === 0 && (
              <p className="text-center text-gray-500 py-10">{t('pos.no_services')}</p>
            )}
            </div>
            </Skeleton>
          </div>
        </div>

        {/* Right: Cart & Checkout */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="w-full md:w-96 flex flex-col bg-gradient-to-br from-white/10 to-white/5 border-t md:border-t-0 md:border border-[var(--ds-border)] rounded-t-2xl md:rounded-[var(--ds-radius-sm)] p-4 md:p-6 space-y-4 overflow-hidden"
        >
          {/* Cart Header */}
          <div className="flex items-center justify-between sticky top-0 -mx-4 md:-mx-6 px-4 md:px-6 py-2 backdrop-blur-md bg-[var(--ds-surface-raised)]">
            <h2 className="ds-section-title">🛒 {t('pos.cart')}</h2>
            <span className="text-sm font-semibold bg-gradient-to-r from-pink-600 to-pink-700/20 text-pink-400 px-3 py-1 rounded-full">
              {t('pos.items', { count: cart.length })}
            </span>
          </div>

          {/* Cart Items */}
          <div className="flex-1 overflow-y-auto space-y-2 min-h-16">
            <AnimatePresence mode="popLayout">
              {cart.length === 0 ? (
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="h-full flex items-center justify-center"
                >
                  <p className="text-gray-500 text-center text-sm">{t('pos.cart_empty')}</p>
                </motion.div>
              ) : (
                cart.map((item) => (
                  <motion.div
                    key={item.key}
                    initial={{ opacity: 0, x: 100 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -100 }}
                    className="p-3 bg-[var(--ds-surface-raised)] hover:bg-white/10 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)] transition"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex-1 min-w-0">
                        <p className="text-white text-sm font-semibold truncate">{item.name}</p>
                        <p className="text-pink-400 font-bold text-sm">
                          {item.unit_price} {t('common.currency')} {item.quantity > 1 ? `× ${item.quantity}` : ''}
                        </p>
                      </div>
                      <motion.button
                        onClick={() => removeFromCart(item.key)}
                        whileHover={{ scale: 1.1 }}
                        whileTap={{ scale: 0.9 }}
                        className="p-2 hover:bg-red-500/20 rounded-[var(--ds-radius-sm)] text-red-400 transition flex-shrink-0"
                      >
                        <Trash2 size={18} />
                      </motion.button>
                    </div>

                    {/* Quantity stepper */}
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-[10px] text-gray-400 ml-auto">{t('pos.qty')}</span>
                      <motion.button
                        onClick={() => changeQty(item.key, 1)}
                        whileTap={{ scale: 0.9 }}
                        className="w-7 h-7 flex items-center justify-center bg-pink-600/30 hover:bg-pink-600 text-white rounded-[var(--ds-radius-sm)]"
                      >
                        <Plus size={14} />
                      </motion.button>
                      <CartQtyInput
                        value={item.quantity}
                        onCommit={(n) => setQty(item.key, n)}
                      />
                      <motion.button
                        onClick={() => changeQty(item.key, -1)}
                        whileTap={{ scale: 0.9 }}
                        disabled={item.quantity <= 1}
                        className="w-7 h-7 flex items-center justify-center bg-white/10 hover:bg-white/20 text-white rounded-[var(--ds-radius-sm)] disabled:opacity-40"
                      >
                        <Minus size={14} />
                      </motion.button>
                    </div>
                  </motion.div>
                ))
              )}
            </AnimatePresence>
          </div>

          {/* Totals & Checkout */}
          {cart.length > 0 && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="space-y-3 border-t border-[var(--ds-border)] pt-4 sticky bottom-0 -mx-4 md:-mx-6 px-4 md:px-6 py-4 backdrop-blur-md bg-[var(--ds-surface-raised)]"
            >
              <div className="flex justify-between pt-2 border-t border-[var(--ds-border)]">
                <span className="text-white font-bold">{t('pos.total')}</span>
                <span className="text-2xl font-bold text-pink-400">{total.toFixed(2)}</span>
              </div>

              {/* Service completion status */}
              <div className="space-y-1.5">
                <span className="text-xs text-gray-400">{t('pos.service_status')}</span>
                <div className="grid grid-cols-2 gap-2">
                  <motion.button
                    onClick={() => setMarkDoneNow(true)}
                    whileTap={{ scale: 0.97 }}
                    className={`px-3 py-2.5 rounded-[var(--ds-radius-sm)] border text-sm font-semibold transition flex items-center justify-center gap-1.5 ${
                      markDoneNow
                        ? 'bg-gradient-to-r from-emerald-600 to-emerald-700 text-white border-emerald-500/50'
                        : 'bg-[var(--ds-surface-raised)] text-gray-300 border-[var(--ds-border)] hover:bg-white/10'
                    }`}
                  >
                    🛠️ {t('pos.done_now')}
                  </motion.button>
                  <motion.button
                    onClick={() => setMarkDoneNow(false)}
                    whileTap={{ scale: 0.97 }}
                    className={`px-3 py-2.5 rounded-[var(--ds-radius-sm)] border text-sm font-semibold transition flex items-center justify-center gap-1.5 ${
                      !markDoneNow
                        ? 'bg-gradient-to-r from-amber-600 to-amber-700 text-white border-amber-500/50'
                        : 'bg-[var(--ds-surface-raised)] text-gray-300 border-[var(--ds-border)] hover:bg-white/10'
                    }`}
                  >
                    📅 {t('pos.later_credit')}
                  </motion.button>
                </div>
                {!markDoneNow && (
                  <p className="text-[11px] text-amber-300/80 leading-relaxed">
                    {t('pos.later_hint')}
                  </p>
                )}
              </div>

              {/* Payment Method */}
              <select
                value={payment_method}
                onChange={(e) => setpayment_method(e.target.value)}
                className="w-full px-3 py-2.5 bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] text-white text-sm"
              >
                <option value="cash">{t('pos.pay_cash')}</option>
                <option value="card">{t('pos.pay_card')}</option>
                <option value="wallet">{t('pos.pay_wallet')}</option>
              </select>

              {/* Doctor Selection */}
              <select
                value={selectedBarber?.id || ''}
                onChange={(e) => {
                  const barber = barbers.find((b) => b.id === e.target.value)
                  setSelectedBarber(barber || null)
                }}
                className="w-full px-3 py-2.5 bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] text-white text-sm"
              >
                <option value="">{t('pos.doctor_optional')}</option>
                {barbers.filter((b) => b.active).map((barber) => (
                  <option key={barber.id} value={barber.id}>
                    {barber.name}
                  </option>
                ))}
              </select>

              {/* Checkout Button */}
              <motion.button
                onClick={handleCompleteSale}
                disabled={isCheckingOut || !selectedClient || cart.length === 0}
                whileHover={!isCheckingOut && selectedClient ? { scale: 1.02, y: -2 } : {}}
                whileTap={!isCheckingOut && selectedClient ? { scale: 0.98 } : {}}
                className="ds-btn ds-btn--primary w-full p-4 text-base md:text-lg"
              >
                {isCheckingOut ? (
                  <span className="flex items-center justify-center gap-2">
                    <motion.div
                      animate={{ rotate: 360 }}
                      transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                      className="w-4 h-4 border-2 border-black border-t-transparent rounded-full"
                    />
                    {t('pos.processing')}
                  </span>
                ) : (
                  t('pos.checkout')
                )}
              </motion.button>

              {/* On account with part of it paid now */}
              {duesSupported !== false && (
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-gray-300">{t('pos.paid_now')}</label>
                  <input
                    value={paidNow}
                    onChange={(e) => setPaidNow(e.target.value)}
                    inputMode="decimal"
                    placeholder="0"
                    className="w-full px-3 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] text-white text-sm placeholder:text-gray-500"
                  />
                  <p className="text-[11px] text-gray-500 leading-relaxed">{t('pos.paid_now_hint')}</p>
                </div>
              )}

              {/* On account: same sale, no money now */}
              <motion.button
                onClick={handleOnAccountSale}
                disabled={
                  isCheckingOut || !selectedClient || cart.length === 0 || duesSupported === false
                }
                whileHover={
                  !isCheckingOut && selectedClient && duesSupported !== false ? { scale: 1.01 } : {}
                }
                className="ds-btn ds-btn--secondary w-full p-3 text-sm"
                title={
                  !selectedClient
                    ? t('pos.on_account_need_client')
                    : duesSupported === false
                      ? t('pos.on_account_unavailable')
                      : t('pos.on_account_hint')
                }
              >
                {t('pos.on_account')}
              </motion.button>
              <p className="text-[11px] text-gray-400 leading-relaxed">
                {duesSupported === false
                  ? t('pos.on_account_unavailable')
                  : !selectedClient
                    ? t('pos.on_account_need_client')
                    : t('pos.on_account_hint')}
              </p>
            </motion.div>
          )}
        </motion.div>
      </div>

      {/* Client Search Modal */}
      <Modal
        isOpen={showClientSearch}
        onClose={() => {
          setShowClientSearch(false)
          setSearchQuery('')
        }}
        title={t('pos.pick_client_title')}
        size="md"
      >
        <div className="space-y-4">
          <div className="relative">
            <Search size={18} className="absolute right-3 top-3 text-gray-400" />
            <input
              type="text"
              placeholder={t('pos.pick_client_placeholder')}
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.currentTarget.value)}
              autoFocus
              className="w-full pl-4 pr-10 py-3 bg-[var(--ds-surface-raised)] border border-[var(--ds-border)] rounded-[var(--ds-radius-sm)] text-white placeholder-gray-500"
            />
          </div>

          <div className="space-y-2 max-h-80 overflow-y-auto">
            <AnimatePresence mode="popLayout">
              {searchResults.length > 0 ? (
                searchResults.map((item: any, idx: number) => (
                  <motion.button
                    key={item.id}
                    initial={{ opacity: 0, x: 20 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -20 }}
                    transition={{ delay: idx * 0.05 }}
                    onClick={() => {
                      setSelectedClient(item)
                      setShowClientSearch(false)
                      setSearchQuery('')
                    }}
                    whileHover={{ scale: 1.02, x: 8 }}
                    className="w-full p-4 bg-[var(--ds-surface-raised)] hover:bg-gradient-to-r from-pink-600 to-pink-700/10 border border-[var(--ds-border)] hover:border-pink-500/30 rounded-[var(--ds-radius-sm)] text-left transition"
                  >
                    <p className="text-white font-semibold">{item.name}</p>
                    <p className="text-xs text-gray-400">📞 {item.phone}</p>
                    <p className="text-xs text-pink-400 mt-1">
                      {t('pos.picker_summary', { visits: item.total_visits, spent: (item.total_spent || 0).toFixed(2) })}
                    </p>
                  </motion.button>
                ))
              ) : isSearching ? (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center text-gray-400 py-6">
                  {t('pos.searching')}
                </motion.p>
              ) : searchQuery ? (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center text-gray-400 py-6">
                  {t('pos.no_clients_found')}
                </motion.p>
              ) : (
                <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center text-gray-400 py-6">
                  {t('pos.start_search')}
                </motion.p>
              )}
            </AnimatePresence>
          </div>
        </div>
      </Modal>

      {/* Service typed at the counter: name and price, then straight into the cart */}
      <Modal isOpen={showManual} onClose={() => setShowManual(false)} title={t('pos.manual_service')} size="sm">
        <div className="space-y-3">
          <p className="text-xs text-gray-400">{t('pos.manual_hint')}</p>
          <input
            value={manualName}
            onChange={(e) => setManualName(e.target.value)}
            placeholder={t('pos.manual_name')}
            className="w-full px-3 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white text-sm placeholder:text-gray-500"
          />
          <input
            value={manualPrice}
            onChange={(e) => setManualPrice(e.target.value)}
            inputMode="decimal"
            placeholder={t('pos.manual_price')}
            className="w-full px-3 py-2 bg-[var(--ds-surface-raised)] border border-[var(--ds-border-strong)] rounded-[var(--ds-radius-sm)] text-white text-sm placeholder:text-gray-500"
          />
          <div className="flex items-center gap-2 justify-end">
            <button type="button" onClick={() => setShowManual(false)} className="px-4 py-2 bg-white/10 text-white text-sm rounded-[var(--ds-radius-sm)]">
              {t('common.cancel')}
            </button>
            <button
              type="button"
              onClick={addManualService}
              disabled={savingManual}
              className="ds-btn ds-btn--primary px-4 py-2 text-sm disabled:opacity-40"
            >
              {savingManual ? t('pos.working') : t('pos.manual_add')}
            </button>
          </div>
        </div>
      </Modal>

      {/* Receipt Modal */}
      <Modal
        isOpen={showReceipt}
        onClose={() => {
          setShowReceipt(false)
          setCompletedTransaction(null)
        }}
        title={t('pos.receipt_title')}
        size="md"
      >
        {completedTransaction && (
          <div className="space-y-4">
            {/* Paper size selector */}
            <div className="flex items-center justify-center gap-2">
              <span className="text-sm text-gray-400">{t('pos.paper_size')}</span>
              <div className="inline-flex rounded-[var(--ds-radius-sm)] border border-white/20 overflow-hidden">
                {(['80mm', '58mm'] as const).map((w) => (
                  <button
                    key={w}
                    onClick={() => {
                      setPaperWidth(w)
                      localStorage.setItem('receiptPaperWidth', w)
                    }}
                    className={`px-4 py-1.5 text-sm font-bold transition ${
                      paperWidth === w ? 'bg-pink-500 text-white' : 'bg-[var(--ds-surface-raised)] text-gray-300 hover:bg-white/10'
                    }`}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>

            {/* Receipt Preview */}
            <div className="bg-white text-black p-6 rounded-[var(--ds-radius-sm)] shadow-xl overflow-auto max-h-96" style={{ fontFamily: "'Cairo', Arial, sans-serif", direction: 'rtl' }}>
              <ReceiptTemplate
                paidNow={lastPaidNow}
                ref={receiptRef}
                transactionId={completedTransaction.transactionId}
                invoiceNo={completedTransaction.invoiceNo}
                client_name={completedTransaction.client_name}
                client_phone={completedTransaction.client_phone}
                barber_name={completedTransaction.barber_name}
                date={completedTransaction.date}
                time={completedTransaction.time}
                items={completedTransaction.items}
                subtotal={completedTransaction.subtotal}
                discount={completedTransaction.discount}
                discount_type={completedTransaction.discount_type}
                total={completedTransaction.total}
                payment_method={completedTransaction.payment_method}
                paperWidth={paperWidth}
              />
            </div>

            {/* Action Buttons */}
            <div className="space-y-3">
              <motion.button
                onClick={handlePrint}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="w-full flex items-center justify-center gap-3 px-6 py-4 bg-gradient-to-r from-blue-500 to-blue-600 text-white font-bold rounded-[var(--ds-radius-sm)] hover:shadow-lg hover:shadow-blue-500/40 transition"
              >
                <Printer size={20} />
                <span>{t('pos.print_receipt')}</span>
              </motion.button>

              <motion.button
                onClick={() => {
                  setShowReceipt(false)
                  setCompletedTransaction(null)
                }}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="w-full flex items-center justify-center gap-3 px-6 py-4 bg-gradient-to-r from-pink-500 to-pink-600 text-white font-bold rounded-[var(--ds-radius-sm)] hover:shadow-lg hover:shadow-pink-500/40 transition"
              >
                <Check size={20} />
                <span>{t('pos.new_sale')}</span>
              </motion.button>
            </div>

            {/* Info Text */}
            <div className="bg-blue-50 border border-blue-200 rounded-[var(--ds-radius-sm)] p-3 text-center text-sm text-blue-900">
              <p>
                {t('pos.receipt_saved')}
                {completedTransaction.invoiceNo ? t('pos.receipt_saved_invoice', { n: String(completedTransaction.invoiceNo) }) : ''}
              </p>
            </div>
          </div>
        )}
      </Modal>

      {/* Print-only receipt (portaled to <body>, hidden on screen, shown on print). */}
      {completedTransaction &&
        createPortal(
          <div id="print-area" data-paper={paperWidth}>
            <ReceiptTemplate
              transactionId={completedTransaction.transactionId}
              invoiceNo={completedTransaction.invoiceNo}
              client_name={completedTransaction.client_name}
              client_phone={completedTransaction.client_phone}
              barber_name={completedTransaction.barber_name}
              date={completedTransaction.date}
              time={completedTransaction.time}
              items={completedTransaction.items}
              subtotal={completedTransaction.subtotal}
              discount={completedTransaction.discount}
              discount_type={completedTransaction.discount_type}
              total={completedTransaction.total}
              payment_method={completedTransaction.payment_method}
              paperWidth={paperWidth}
            />
          </div>,
          document.body
        )}
    </div>
  )
}
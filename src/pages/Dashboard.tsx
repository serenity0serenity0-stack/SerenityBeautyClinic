import { useState, useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { formatMoney, formatClock } from '../utils/formatCurrency'
import { useQueryClient } from '@tanstack/react-query'
import { Card } from '../components/ui/ds/Card'
import { StatCard } from '../components/ui/ds/StatCard'
import { Button } from '../components/ui/ds/Button'
import { AnimatedCounter } from '../components/ui/AnimatedCounter'
import { Badge } from '../components/ui/Badge'
import { EgyptClock } from '../components/ui/EgyptClock'
import { useTransactions } from '../db/hooks/useTransactions'
import { useExpenses } from '../db/hooks/useExpenses'
import { appEmitter } from '../utils/eventEmitter'
import { getEgyptDateString, getEgyptFormattedDateTime } from '../utils/egyptTime'
import { dayOf, distinctClientCount } from '../utils/counting'
import { useAuth } from '../hooks/useAuth'
import { useCreditInRange } from '../hooks/useCreditInRange'
import { motion } from 'framer-motion'
import { TrendingUp, TrendingDown, Users, DollarSign, RefreshCw, Wallet } from 'lucide-react'
import { Skeleton, KpiValueSkeleton, ListSkeleton } from '../components/skeletons'

export const Dashboard: React.FC = () => {
  const { t, i18n } = useTranslation()
  const { clinicId } = useAuth()
  const today = getEgyptDateString()
  const { credit: todayCredit, paid: todayDuePaid } = useCreditInRange(today, today)
  const queryClient = useQueryClient()
  // Dashboard KPIs only need the current calendar month, not 90 days of data.
  const monthStart = `${getEgyptDateString().slice(0, 7)}-01`
  const { transactions, fetchTransactions, loading: transLoading } = useTransactions({ dateFrom: monthStart })
  const { expenses, fetchExpenses, loading: expLoading } = useExpenses({ dateFrom: monthStart })
  const [todayRevenue, setTodayRevenue] = useState(0)
  const [todayExpenses, setTodayExpenses] = useState(0)
  const [todayClients, setTodayClients] = useState(0)
  const [monthlyClients, setMonthlyClients] = useState(0)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [lastUpdated, setLastUpdated] = useState<string>('')

  // Derived from the query data instead of local state so the list can never
  // lag one render behind the loading flag (which would flash an empty state).
  const recentTransactions = useMemo(() => transactions.slice(0, 5), [transactions])

  // React Query auto-fetches on mount; no manual call needed.

  // Listen for new transactions — invalidate the query so React Query dedupes
  // and only refetches when a mounted consumer actually needs the data.
  useEffect(() => {
    const handleNewTransaction = () => {
      console.log('Dashboard: New transaction event received, invalidating queries...')
      setIsRefreshing(true)
      queryClient.invalidateQueries({ queryKey: ['transactions', clinicId] })
      queryClient.invalidateQueries({ queryKey: ['expenses', clinicId] })
      setLastUpdated(formatClock(new Date(), i18n.language, { seconds: true }))
      console.log('Dashboard: Queries invalidated')
      setIsRefreshing(false)
    }

    appEmitter.on('transaction:created', handleNewTransaction)
    console.log('Dashboard: Event listener attached for transaction:created')

    return () => {
      appEmitter.off('transaction:created', handleNewTransaction)
    }
  }, [queryClient, clinicId])

  // Calculate all statistics whenever data changes
  useEffect(() => {
    if (!transactions || transactions.length === 0) {
      setTodayRevenue(0)
      setTodayClients(0)
      setMonthlyClients(0)
      return
    }

    const today = getEgyptDateString()
    const currentMonth = today.slice(0, 7)

    const todayTx = transactions.filter((t) => {
      if (!t || !t.date) return false
      return String(t.date).slice(0, 10) === today
    })

    // Every invoice is money taken; is_completed only records whether the
    // service was delivered. A row with no client is still not a client.
    const revenue = todayTx.reduce((sum, t) => sum + (Number(t.total) || 0), 0)
    const todayClients = distinctClientCount(todayTx)
    const monthTx = transactions.filter((t) => {
      if (!t || !t.date) return false
      return String(t.date).slice(0, 10).startsWith(currentMonth)
    })
    const monthlyClients = distinctClientCount(monthTx)

    setTodayRevenue(revenue)
    setTodayClients(todayClients)
    setMonthlyClients(monthlyClients)
    
    console.log('Stats updated: Revenue:', revenue, 'Today Clients:', todayClients, 'Loading:', transLoading)
  }, [transactions, transLoading])

  // Calculate expenses whenever they change
  useEffect(() => {
    if (!expenses || expenses.length === 0) {
      setTodayExpenses(0)
      return
    }

    const today = getEgyptDateString()
    const todayExp = expenses.filter((e) => e && dayOf(e.date) === today)
    const expAmount = todayExp.reduce((sum, e) => sum + (e.amount || 0), 0)
    setTodayExpenses(expAmount)

    console.log('Today expenses:', todayExp.length, 'Amount:', expAmount)
  }, [expenses])

  const handleManualRefresh = async () => {
    setIsRefreshing(true)
    try {
      console.log('Dashboard: Manual refresh started')
      await fetchTransactions()
      await fetchExpenses()
      setLastUpdated(formatClock(new Date(), i18n.language, { seconds: true }))
      console.log('Dashboard: Manual refresh completed')
    } catch (err: any) {
      console.error('Dashboard: Manual refresh error:', err)
    } finally {
      setIsRefreshing(false)
    }
  }

  const loading = transLoading || isRefreshing

  const KPICard = ({ title, value, icon: Icon, suffix = '', loading = false, money = false }: any) => (
    <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="h-full">
      <StatCard
        label={title}
        icon={Icon}
        value={
          <Skeleton loading={loading} skeleton={<KpiValueSkeleton />}>
            {money ? (
              <span className="block text-[15px] sm:text-xl xl:text-2xl font-bold tabular-nums leading-tight break-words">
                {formatMoney(value, i18n.language)}
              </span>
            ) : (
              <AnimatedCounter value={value} duration={1} suffix={suffix} />
            )}
          </Skeleton>
        }
      />
    </motion.div>
  )

  return (
    <div className="space-y-4 md:space-y-6 px-3 md:px-0">
      {/* Page Title with Refresh Button */}
      <motion.div
        initial={{ opacity: 0, x: -20 }}
        animate={{ opacity: 1, x: 0 }}
        className="flex items-center justify-between gap-2"
      >
        <h1 className="ds-page-title">{t('dashboard.title')}</h1>
        <Button
          variant="ghost"
          onClick={handleManualRefresh}
          disabled={loading}
          aria-label={t('common.refresh')}
          className="text-xs md:text-sm"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          <span className="hidden sm:inline">{t('common.refresh')}</span>
        </Button>
      </motion.div>

      {/* Info with Egypt Clock */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div className="text-xs text-[var(--ds-text-muted)]">
          <span>{t('dashboard.transactions')}: {transactions?.length || 0} | {t('dashboard.expenses')}: {expenses?.length || 0}</span>
          {lastUpdated && <span className="ms-2">{t('dashboard.last_updated')}: {lastUpdated}</span>}
        </div>
        <EgyptClock locale={i18n.language === 'ar' ? 'ar' : 'en'} />
      </div>

      {/* KPI Cards - Grid Responsive */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3 md:gap-4">
        <KPICard
          title={t('dashboard.today_revenue')}
          value={todayRevenue}
          icon={DollarSign}
          money
          loading={transLoading}
        />
        <KPICard
          title={t('dashboard.today_credit')}
          value={todayCredit}
          icon={Wallet}
          money
          loading={transLoading}
        />
        <KPICard
          title={t('dashboard.today_due_paid')}
          value={todayDuePaid}
          icon={Wallet}
          money
          loading={transLoading}
        />
        <KPICard
          title={t('dashboard.clients_today')}
          value={todayClients}
          icon={Users}
          loading={transLoading}
        />
        <KPICard
          title={t('dashboard.clients_this_month')}
          value={monthlyClients}
          icon={Users}
          loading={transLoading}
        />
        <KPICard
          title={t('dashboard.today_expenses')}
          value={todayExpenses}
          icon={TrendingDown}
          money
          loading={expLoading}
        />
        <KPICard
          title={t('dashboard.daily_net')}
          // Cash in today, exactly: revenue, minus the invoices put on account
          // (no money arrived for those), minus today's expenses, plus what was
          // collected against earlier dues. Revenue is recognised once at
          // invoice time, so nothing here is counted twice.
          value={todayRevenue - todayCredit - todayExpenses + todayDuePaid}
          icon={TrendingUp}
          money
          loading={transLoading || expLoading}
        />
      </div>

      {/* Recent Transactions */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
      >
        <Card>
          <h2 className="ds-section-title mb-4">{t('dashboard.last_transactions')}</h2>
          <Skeleton loading={transLoading} skeleton={<ListSkeleton rows={5} />}>
            <div className="space-y-2 md:space-y-3">
            {recentTransactions && recentTransactions.length > 0 ? (
              recentTransactions.map((tx, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  className="ds-row"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-sm md:text-base truncate text-[var(--ds-text-strong)]">
                      {tx.client_name || t('dashboard.unknown_client')}
                    </p>
                    <p className="text-xs text-[var(--ds-text-muted)]">
                      {tx.created_at ? getEgyptFormattedDateTime(new Date(tx.created_at), i18n.language === 'ar' ? 'ar' : 'en') : ''}
                    </p>
                  </div>
                  <Badge label={formatMoney(tx.total || 0, i18n.language)} variant="gold" />
                </motion.div>
              ))
            ) : (
              <p className="text-center text-[var(--ds-text-muted)] py-6">{t('dashboard.no_transactions')}</p>
            )}
            </div>
          </Skeleton>
        </Card>
      </motion.div>
    </div>
  )
}

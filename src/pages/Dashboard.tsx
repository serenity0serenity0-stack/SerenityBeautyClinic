import { useState, useEffect, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { formatMoney } from '../utils/formatCurrency'
import { useQueryClient } from '@tanstack/react-query'
import { GlassCard } from '../components/ui/GlassCard'
import { AnimatedCounter } from '../components/ui/AnimatedCounter'
import { Badge } from '../components/ui/Badge'
import { EgyptClock } from '../components/ui/EgyptClock'
import { useTransactions } from '../db/hooks/useTransactions'
import { useExpenses } from '../db/hooks/useExpenses'
import { appEmitter } from '../utils/eventEmitter'
import { getEgyptDateString, getEgyptFormattedDateTime } from '../utils/egyptTime'
import { dayOf, distinctClientCount } from '../utils/counting'
import { useAuth } from '../hooks/useAuth'
import { motion } from 'framer-motion'
import { TrendingUp, TrendingDown, Users, DollarSign, RefreshCw } from 'lucide-react'
import { Skeleton, KpiValueSkeleton, ListSkeleton } from '../components/skeletons'

export const Dashboard: React.FC = () => {
  const { t, i18n } = useTranslation()
  const { clinicId } = useAuth()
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
      setLastUpdated(new Date().toLocaleTimeString('en-US', { hour12: true }))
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
      setLastUpdated(new Date().toLocaleTimeString('en-US', { hour12: true }))
      console.log('Dashboard: Manual refresh completed')
    } catch (err: any) {
      console.error('Dashboard: Manual refresh error:', err)
    } finally {
      setIsRefreshing(false)
    }
  }

  const loading = transLoading || isRefreshing

  console.log('Dashboard render: transLoading=', transLoading, 'isRefreshing=', isRefreshing, 'loading=', loading)

  const KPICard = ({ title, value, icon: Icon, suffix = '', loading = false, money = false }: any) => (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -5 }}
      className="h-full"
    >
      <GlassCard>
        <div className="flex flex-col justify-between h-full">
          <p className="text-sm text-gray-400 mb-3">{title}</p>
          <div className="flex items-end justify-between gap-2 min-w-0">
            <div>
              <div className="text-lg md:text-3xl font-bold text-gold-400 whitespace-nowrap">
                <Skeleton loading={loading} skeleton={<KpiValueSkeleton />}>
                  {money ? formatMoney(value, i18n.language) : <AnimatedCounter value={value} duration={1} suffix={suffix} />}
                </Skeleton>
              </div>
            </div>
            <div className="hidden sm:block p-2 md:p-3 bg-gold-400/10 rounded-lg shrink-0">
              <Icon className="text-gold-400" size={20} />
            </div>
          </div>
        </div>
      </GlassCard>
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
        <h1 className="text-2xl md:text-3xl font-bold text-white">{t('dashboard.title')}</h1>
        <motion.button
          onClick={handleManualRefresh}
          disabled={loading}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
          className="flex items-center gap-1 md:gap-2 px-3 md:px-4 py-2 bg-gold-400/20 text-gold-400 border border-gold-400/20 rounded-lg hover:bg-gold-400/30 disabled:opacity-50 transition text-xs md:text-sm"
          aria-label={t('common.refresh')}
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          <span className="hidden sm:inline">{t('common.refresh')}</span>
        </motion.button>
      </motion.div>

      {/* Info with Egypt Clock */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
        <div className="text-xs text-gray-400">
          <span>{t('dashboard.transactions')}: {transactions?.length || 0} | {t('dashboard.expenses')}: {expenses?.length || 0}</span>
          {lastUpdated && <span className="ms-2">{t('dashboard.last_updated')}: {lastUpdated}</span>}
        </div>
        <EgyptClock locale={i18n.language === 'ar' ? 'ar' : 'en'} />
      </div>

      {/* KPI Cards - Grid Responsive */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 md:gap-4">
        <KPICard
          title={t('dashboard.today_revenue')}
          value={todayRevenue}
          icon={DollarSign}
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
          value={todayRevenue - todayExpenses}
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
        <GlassCard>
          <h2 className="text-lg md:text-xl font-bold text-white mb-4">{t('dashboard.last_transactions')}</h2>
          <Skeleton loading={transLoading} skeleton={<ListSkeleton rows={5} />}>
            <div className="space-y-2 md:space-y-3">
            {recentTransactions && recentTransactions.length > 0 ? (
              recentTransactions.map((tx, idx) => (
                <motion.div
                  key={idx}
                  initial={{ opacity: 0, x: 10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: idx * 0.05 }}
                  className="flex items-center justify-between p-2 md:p-3 bg-white/5 rounded-lg hover:bg-white/10 transition"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-white font-semibold text-sm md:text-base truncate">
                      {tx.client_name || t('dashboard.unknown_client')}
                    </p>
                    <p className="text-xs md:text-xs text-gray-400">
                      {tx.created_at ? getEgyptFormattedDateTime(new Date(tx.created_at), i18n.language === 'ar' ? 'ar' : 'en') : ''}
                    </p>
                  </div>
                  <Badge label={`${(tx.total || 0).toFixed(2)} ج.م`} variant="gold" />
                </motion.div>
              ))
            ) : (
              <p className="text-center text-gray-400 py-6">{t('dashboard.no_transactions')}</p>
            )}
            </div>
          </Skeleton>
        </GlassCard>
      </motion.div>
    </div>
  )
}

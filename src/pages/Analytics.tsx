import React, { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { motion } from 'framer-motion'
import { AlertTriangle } from 'lucide-react'
import { GlassCard } from '../components/ui/GlassCard'
import { useTransactions } from '../db/hooks/useTransactions'
import { useExpenses } from '../db/hooks/useExpenses'
import { useAnalyticsSummary } from '../db/hooks/useAnalyticsSummary'
import { useCreditInRange } from '../hooks/useCreditInRange'
import { Skeleton, KpiValueSkeleton } from '../components/skeletons'
import {
  BusyHeatmap,
  ExpenseCategoryChart,
  PaymentSplitChart,
  RevenueExpenseChart,
  StaffRevenueChart,
  TopClientsChart,
  TopServicesChart,
} from '../components/analytics/AnalyticsCharts'
import {
  PRESET_RANGES,
  dayCount,
  isIsoDate,
  resolveRange,
  startOfMonth,
  todayCairo,
  type RangeKey,
} from '../utils/analyticsRange'
import { buildModel, modelFromSummary } from '../utils/analyticsData'
import { formatCount, formatDayLong, formatMoney } from '../utils/formatCurrency'

/**
 * 'auto' asks the database for the pre-aggregated summary on every load and
 * falls back to aggregating the fetched rows when the function is not there
 * yet or errors. That makes the page correct at any volume as soon as
 * ANALYTICS_SUMMARY_RPC.sql has been run, with no code change in between.
 * 'off' is a hard switch that never calls the function.
 */
const ANALYTICS_RPC: 'auto' | 'off' = 'auto'

export const Analytics: React.FC = () => {
  const { t, i18n } = useTranslation()
  const language = i18n.language

  const today = todayCairo()

  const [range, setRange] = useState<RangeKey>('month')
  const [selectedDay, setSelectedDay] = useState(today)
  // Draft values only exist for the custom range; they are applied explicitly.
  const [draftFrom, setDraftFrom] = useState(startOfMonth(today))
  const [draftTo, setDraftTo] = useState(today)
  const [applied, setApplied] = useState({ from: startOfMonth(today), to: today })

  const resolved = useMemo(
    () =>
      resolveRange(range, {
        day: selectedDay,
        customFrom: applied.from,
        customTo: applied.to,
        today,
      }),
    [range, selectedDay, applied, today],
  )

  const draftError = !isIsoDate(draftFrom) || !isIsoDate(draftTo) || draftFrom > draftTo

  const dateFrom = resolved.from
  const dateTo = resolved.to

  const { transactions, loading: txLoading } = useTransactions({ dateFrom, dateTo })
  const { expenses, loading: exLoading } = useExpenses({ dateFrom, dateTo })
  const summary = useAnalyticsSummary({ dateFrom, dateTo, enabled: ANALYTICS_RPC === 'auto' })
  // Server aggregation only wins when it actually answered.
  const fromRpc =
    ANALYTICS_RPC === 'auto' &&
    summary.isSuccess &&
    !!summary.data &&
    Object.keys(summary.data).length > 0

  const model = useMemo(() => {
    if (fromRpc && summary.data) return modelFromSummary(summary.data, dateFrom, dateTo, transactions)
    return buildModel({ transactions, expenses, from: dateFrom, to: dateTo })
  }, [transactions, expenses, summary.data, fromRpc, dateFrom, dateTo])

  const loading = fromRpc ? false : txLoading || exLoading
  const isDay = range === 'day'
  // One number for آجل: what clients still owe right now, net of payments and write-offs.
  const { outstanding: creditOutstanding } = useCreditInRange(dateFrom, dateTo)

  const selectPreset = (key: RangeKey) => {
    if (key === 'custom' && range !== 'custom') {
      // Prefill the custom inputs with whatever is on screen right now.
      setDraftFrom(resolved.from)
      setDraftTo(resolved.to)
    }
    setRange(key)
  }

  const rangeLabel = `${formatDayLong(dateFrom, language)} → ${formatDayLong(dateTo, language)}`
  const days = dayCount(dateFrom, dateTo)

  const KpiCard = ({
    label,
    value,
    valueClass = 'text-gold-400',
  }: {
    label: string
    value: React.ReactNode
    valueClass?: string
  }) => (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <GlassCard animated={false} className="!p-4 sm:!p-5">
        <p className="mb-2 text-xs text-gray-400 sm:text-sm">{label}</p>
        <h3 className={`text-xl font-bold sm:text-2xl ${valueClass}`}>
          <Skeleton loading={loading} skeleton={<KpiValueSkeleton compact />}>
            {value}
          </Skeleton>
        </h3>
      </GlassCard>
    </motion.div>
  )

  return (
    <div className="space-y-5">
      <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">{t('analytics.title')}</h1>
      </motion.div>

      {/* Range selector */}
      <div className="space-y-3">
        <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
          {PRESET_RANGES.map((key) => (
            <button
              key={key}
              onClick={() => selectPreset(key)}
              className={`shrink-0 rounded-lg px-3 py-2 text-sm transition ${
                range === key
                  ? 'border border-gold-400/20 bg-gold-400/20 text-gold-400'
                  : 'bg-white/5 text-gray-400 hover:bg-white/10'
              }`}
            >
              {key === 'last30' ? t('analytics.last30') : t(`common.${key}`)}
            </button>
          ))}
          <button
            onClick={() => selectPreset('custom')}
            className={`shrink-0 rounded-lg px-3 py-2 text-sm transition ${
              range === 'custom'
                ? 'border border-gold-400/20 bg-gold-400/20 text-gold-400'
                : 'bg-white/5 text-gray-400 hover:bg-white/10'
            }`}
          >
            {t('analytics.custom_range')}
          </button>
        </div>

        {/* What the page is actually showing, always visible */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-gray-400">
          <span className="text-gray-300">{rangeLabel}</span>
          <span aria-hidden="true">·</span>
          <span>{t('analytics.day_count', { count: days })}</span>
          <span aria-hidden="true">·</span>
          <span>{t('analytics.paid_only')}</span>
        </div>

        {isDay && (
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label className="mb-1 block text-sm text-gray-400" htmlFor="analytics-day">
                {t('analytics.select_day')}
              </label>
              <input
                id="analytics-day"
                type="date"
                value={selectedDay}
                max={today}
                onChange={(e) => setSelectedDay(e.target.value)}
                className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:border-gold-400/40 focus:outline-none"
              />
            </div>
          </div>
        )}

        {range === 'custom' && (
          <div className="space-y-2">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="mb-1 block text-sm text-gray-400" htmlFor="analytics-from">
                  {t('analytics.from')}
                </label>
                <input
                  id="analytics-from"
                  type="date"
                  value={draftFrom}
                  max={draftTo || undefined}
                  onChange={(e) => setDraftFrom(e.target.value)}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:border-gold-400/40 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm text-gray-400" htmlFor="analytics-to">
                  {t('analytics.to')}
                </label>
                <input
                  id="analytics-to"
                  type="date"
                  value={draftTo}
                  min={draftFrom || undefined}
                  onChange={(e) => setDraftTo(e.target.value)}
                  className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:border-gold-400/40 focus:outline-none"
                />
              </div>
              <button
                onClick={() => setApplied({ from: draftFrom, to: draftTo })}
                disabled={draftError}
                className="rounded-lg border border-gold-400/20 bg-gold-400/20 px-4 py-2 text-sm text-gold-400 transition hover:bg-gold-400/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {t('analytics.apply_range')}
              </button>
            </div>
            {draftError && <p className="text-xs text-red-400">{t('analytics.invalid_range')}</p>}
          </div>
        )}
      </div>

      {model.truncated && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-xs text-amber-200">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{t('analytics.truncated')}</span>
        </div>
      )}

      {/* KPI cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <KpiCard label={t('analytics.total_revenue')} value={formatMoney(model.totals.revenue, language)} />
        <KpiCard label={t('analytics.total_expenses')} value={formatMoney(model.totals.expenses, language)} />
        <KpiCard
          label={t('analytics.net_profit')}
          value={formatMoney(model.totals.net, language)}
          valueClass={model.totals.net >= 0 ? 'text-emerald-400' : 'text-red-400'}
        />
        <KpiCard label={t('analytics.credit')} value={formatMoney(creditOutstanding, language)} />
        <KpiCard label={t('analytics.total_transactions')} value={formatCount(model.totals.invoices, language)} />
        <KpiCard label={t('analytics.delivered')} value={formatCount(model.totals.delivered, language)} />
        <KpiCard label={t('analytics.unique_clients')} value={formatCount(model.totals.clients, language)} />
        <KpiCard label={t('analytics.average_ticket')} value={formatMoney(model.totals.avgTicket, language)} />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <RevenueExpenseChart model={model} language={language} from={dateFrom} to={dateTo} isDay={isDay} />
        <PaymentSplitChart model={model} language={language} from={dateFrom} to={dateTo} isDay={isDay} />
        <TopServicesChart model={model} language={language} from={dateFrom} to={dateTo} isDay={isDay} />
        <BusyHeatmap model={model} language={language} from={dateFrom} to={dateTo} isDay={isDay} />
        <ExpenseCategoryChart model={model} language={language} from={dateFrom} to={dateTo} isDay={isDay} />
        <StaffRevenueChart model={model} language={language} from={dateFrom} to={dateTo} isDay={isDay} />
        <TopClientsChart model={model} language={language} from={dateFrom} to={dateTo} isDay={isDay} />
      </div>
    </div>
  )
}

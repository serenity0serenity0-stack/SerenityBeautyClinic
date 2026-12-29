import React, { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartCard } from './ChartCard'
import { useChartTheme } from './useChartTheme'
import type { AnalyticsModel, HourCell } from '../../utils/analyticsData'

import {
  formatCount,
  formatDayShort,
  formatMoney,
  formatPercent,
  formatWeekdayShort,
} from '../../utils/formatCurrency'
import { weekdayOf } from '../../utils/analyticsRange'

interface ChartProps {
  model: AnalyticsModel
  language: string
  from: string
  to: string
  isDay: boolean
}

const CHART_HEIGHT = 240

/** Revenue bars against expense line, one point per day (per hour on a day). */
export const RevenueExpenseChart: React.FC<ChartProps> = ({ model, language, from, isDay }) => {
  const { t } = useTranslation()
  const theme = useChartTheme()

  const data = useMemo(() => {
    if (!isDay) {
      return model.daily.map((row) => ({
        label: formatDayShort(row.date, language),
        revenue: Math.round(row.revenue * 100) / 100,
        expenses: Math.round(row.expenses * 100) / 100,
      }))
    }
    const dow = weekdayOf(from)
    const buckets = Array.from({ length: 24 }, (_, hour) => ({ hour, revenue: 0 }))
    for (const cell of model.hours) {
      if (cell.dow === dow && buckets[cell.hour]) buckets[cell.hour].revenue += cell.revenue
    }
    return buckets.map((b) => ({
      label: `${String(b.hour).padStart(2, '0')}:00`,
      revenue: Math.round(b.revenue * 100) / 100,
      expenses: 0,
    }))
  }, [model, language, isDay, from])

  const best = useMemo(
    () => data.reduce((top, row) => (row.revenue > top.revenue ? row : top), { label: '', revenue: 0 }),
    [data],
  )
  const hasData = model.totals.revenue > 0 || model.totals.expenses > 0

  return (
    <ChartCard
      title={isDay ? t('analytics.charts.hourly_title') : t('analytics.charts.revenue_title')}
      info={t('analytics.info.revenue')}
      isEmpty={!hasData}
      emptyLabel={t('analytics.no_data')}
      caption={
        hasData
          ? t('analytics.captions.revenue', {
              revenue: formatMoney(model.totals.revenue, language),
              expenses: formatMoney(model.totals.expenses, language),
              net: formatMoney(model.totals.net, language),
              day: best.label || '—',
              amount: formatMoney(best.revenue, language),
            })
          : t('analytics.no_data_hint')
      }
      highlights={
        hasData
          ? [formatMoney(model.totals.revenue, language), formatMoney(model.totals.expenses, language), formatMoney(model.totals.net, language), formatMoney(best.revenue, language)]
          : []
      }
      className="xl:col-span-2"
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <ComposedChart data={data} margin={{ top: 4, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={theme.grid} vertical={false} />
          <XAxis
            dataKey="label"
            stroke={theme.axis}
            tick={{ fontSize: 11, fill: theme.axis }}
            interval="preserveStartEnd"
            minTickGap={30}
          />
          <YAxis
            stroke={theme.axis}
            tick={{ fontSize: 11, fill: theme.axis }}
            width={56}
            tickFormatter={(v: number) => formatCount(Math.round(v), language)}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: theme.tooltipBg,
              border: theme.tooltipBorder,
              borderRadius: 12,
              color: theme.tooltipText,
              fontSize: 12,
            }}
            formatter={(value: number, name: string) => [
              formatMoney(Number(value), language),
              name === 'revenue' ? t('analytics.total_revenue') : t('analytics.total_expenses'),
            ]}
          />
          <Bar dataKey="revenue" fill={theme.palette[0]} radius={[4, 4, 0, 0]} maxBarSize={26} />
          {!isDay && <Line type="monotone" dataKey="expenses" stroke={theme.palette[4]} strokeWidth={2} dot={false} />}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

/** Cash / card / wallet split. */
export const PaymentSplitChart: React.FC<ChartProps> = ({ model, language }) => {
  const { t } = useTranslation()
  const theme = useChartTheme()

  const rows = model.payments.filter((row) => row.amount > 0)
  const top = rows[0]

  const methodLabel = (key: string) => {
    const known = ['cash', 'card', 'wallet']
    return known.includes(key) ? t(`analytics.methods.${key}`) : t('analytics.methods.unspecified')
  }

  return (
    <ChartCard
      title={t('analytics.charts.payments_title')}
      info={t('analytics.info.payments')}
      isEmpty={rows.length === 0}
      emptyLabel={t('analytics.no_data')}
      caption={
        top
          ? t('analytics.captions.payments', {
              method: methodLabel(top.label),
              percent: formatPercent(top.percent, language),
              total: formatMoney(model.totals.revenue, language),
              invoices: formatCount(model.totals.invoices, language),
            })
          : t('analytics.no_data_hint')
      }
      highlights={top ? [formatPercent(top.percent, language), formatMoney(model.totals.revenue, language), formatCount(model.totals.invoices, language)] : []}
    >
      <div className="flex items-center gap-2">
        <div className="w-1/2 min-w-0">
          <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
            <PieChart>
              <Pie
                data={rows}
                dataKey="amount"
                nameKey="label"
                innerRadius="55%"
                outerRadius="85%"
                paddingAngle={2}
                stroke="none"
              >
                {rows.map((row, index) => (
                  <Cell key={row.key} fill={theme.palette[index % theme.palette.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{
                  backgroundColor: theme.tooltipBg,
                  border: theme.tooltipBorder,
                  borderRadius: 12,
                  color: theme.tooltipText,
                  fontSize: 12,
                }}
                formatter={(value: number, name: string) => [
                  formatMoney(Number(value), language),
                  methodLabel(String(name)),
                ]}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <ul className="w-1/2 min-w-0 space-y-2">
          {rows.map((row, index) => (
            <li key={row.key} className="flex items-center justify-between gap-2 text-xs">
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: theme.palette[index % theme.palette.length] }}
                />
                <span className="min-w-0 truncate text-gray-300">{methodLabel(row.label)}</span>
              </span>
              <span className="shrink-0 font-semibold text-gray-200 tabular-nums">
                {formatPercent(row.percent, language)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  )
}

/** Top services by revenue. */
export const TopServicesChart: React.FC<ChartProps> = ({ model, language }) => {
  const { t } = useTranslation()
  const theme = useChartTheme()
  const rows = model.services
  const top = rows[0]
  const max = rows.reduce((value, row) => Math.max(value, row.amount), 0)
  const covered = rows.reduce((sum, row) => sum + row.percent, 0)

  return (
    <ChartCard
      title={t('analytics.charts.services_title')}
      info={t('analytics.info.services')}
      isEmpty={rows.length === 0}
      emptyLabel={t('analytics.no_data')}
      caption={
        top
          ? t('analytics.captions.services', {
              service: top.label,
              amount: formatMoney(top.amount, language),
              times: formatCount(top.count, language),
              covered: formatPercent(Math.min(100, covered), language),
            })
          : t('analytics.no_data_hint')
      }
      highlights={top ? [formatMoney(top.amount, language), formatCount(top.count, language), formatPercent(Math.min(100, covered), language)] : []}
    >
      <ul className="space-y-2.5">
        {rows.map((row, index) => (
          <li key={row.key}>
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="min-w-0 truncate text-[11px] text-gray-300" title={row.label}>
                {row.label}
              </span>
              <span className="shrink-0 text-[11px] font-semibold text-gray-200">
                {formatCount(Math.round(row.amount), language)} {t('common.currency')}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded bg-white/5">
              <div
                className="h-2 rounded"
                style={{
                  width: `${max > 0 ? Math.max(2, (row.amount / max) * 100) : 0}%`,
                  backgroundColor: index === 0 ? theme.palette[0] : theme.palette[1],
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </ChartCard>
  )
}

const HEATMAP_DAYS = [6, 0, 1, 2, 3, 4, 5] // Saturday first, Egyptian week

/** Which weekday and hour the clinic is busiest. */
export const BusyHeatmap: React.FC<ChartProps> = ({ model, language }) => {
  const { t } = useTranslation()
  const theme = useChartTheme()

  const { cells, hours, max, peak, quiet } = useMemo(() => {
    const grid = new Map<string, HourCell>()
    for (const cell of model.hours) grid.set(`${cell.dow}-${cell.hour}`, cell)

    const used = model.hours.filter((cell) => cell.invoices > 0)
    const minHour = used.length ? Math.max(0, Math.min(...used.map((c) => c.hour)) - 1) : 10
    const maxHour = used.length ? Math.min(23, Math.max(...used.map((c) => c.hour)) + 1) : 22
    const hourList: number[] = []
    for (let hour = minHour; hour <= maxHour; hour++) hourList.push(hour)

    const peakCell = used.reduce<HourCell | null>(
      (top, cell) => (!top || cell.invoices > top.invoices ? cell : top),
      null,
    )
    const quietCell = used.length
      ? used.reduce<HourCell>((low, cell) => (cell.invoices < low.invoices ? cell : low), used[0])
      : null

    return {
      cells: grid,
      hours: hourList,
      max: peakCell?.invoices ?? 0,
      peak: peakCell,
      quiet: quietCell,
    }
  }, [model.hours])

  const describe = (cell: HourCell) =>
    `${formatWeekdayShort(cell.dow, language)} ${String(cell.hour).padStart(2, '0')}:00`

  return (
    <ChartCard
      title={t('analytics.charts.busy_title')}
      info={t('analytics.info.busy')}
      isEmpty={model.hours.length === 0}
      emptyLabel={t('analytics.no_data')}
      caption={
        peak
          ? t('analytics.captions.busy', {
              day: describe(peak),
              invoices: formatCount(peak.invoices, language),
              quiet: quiet ? describe(quiet) : '—',
            })
          : t('analytics.no_data_hint')
      }
      highlights={peak ? [formatCount(peak.invoices, language)] : []}
    >
      <div className="overflow-x-auto">
        <div className="min-w-[520px]">
          <div
            className="grid items-center gap-1"
            style={{ gridTemplateColumns: `58px repeat(${hours.length}, minmax(0, 1fr))` }}
          >
            <span />
            {hours.map((hour) => (
              <span key={`h-${hour}`} className="text-center text-[10px] text-gray-500">
                {hour % 3 === 0 ? String(hour).padStart(2, '0') : ''}
              </span>
            ))}
            {HEATMAP_DAYS.map((dow) => (
              <React.Fragment key={`d-${dow}`}>
                <span className="whitespace-nowrap text-[10px] text-gray-500">{formatWeekdayShort(dow, language)}</span>
                {hours.map((hour) => {
                  const cell = cells.get(`${dow}-${hour}`)
                  const count = cell?.invoices ?? 0
                  const alpha = count === 0 ? 0.05 : 0.14 + 0.76 * (count / Math.max(1, max))
                  return (
                    <div
                      key={`c-${dow}-${hour}`}
                      title={count ? `${describe({ dow, hour, invoices: count, revenue: 0 })} — ${formatCount(count, language)}` : ''}
                      className="h-5 rounded-[3px]"
                      style={{ backgroundColor: `rgba(${theme.heatBase}, ${alpha})` }}
                    />
                  )
                })}
              </React.Fragment>
            ))}
          </div>
        </div>
      </div>
    </ChartCard>
  )
}

/** Where the money went, by expense category. */
export const ExpenseCategoryChart: React.FC<ChartProps> = ({ model, language }) => {
  const { t } = useTranslation()
  const theme = useChartTheme()
  const rows = model.expensesByCategory
  const top = rows[0]

  const categoryLabel = (key: string) => {
    const known = ['supplies', 'rent', 'utilities', 'salary', 'maintenance', 'other']
    return known.includes(key) ? t(`expenses.categories.${key}`) : key
  }

  return (
    <ChartCard
      title={t('analytics.charts.expenses_title')}
      info={t('analytics.info.expenses')}
      isEmpty={rows.length === 0}
      emptyLabel={t('analytics.no_data')}
      caption={
        top
          ? t('analytics.captions.expenses', {
              category: categoryLabel(top.label),
              amount: formatMoney(top.amount, language),
              percent: formatPercent(top.percent, language),
              total: formatMoney(model.totals.expenses, language),
            })
          : t('analytics.no_data_hint')
      }
      highlights={top ? [formatMoney(top.amount, language), formatPercent(top.percent, language), formatMoney(model.totals.expenses, language)] : []}
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart
          data={rows.map((row) => ({ ...row, name: categoryLabel(row.label) }))}
          margin={{ top: 4, right: 8, left: -12, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={theme.grid} vertical={false} />
          <XAxis dataKey="name" stroke={theme.axis} tick={{ fontSize: 11, fill: theme.axis }} interval={0} height={28} />
          <YAxis
            stroke={theme.axis}
            tick={{ fontSize: 11, fill: theme.axis }}
            width={56}
            tickFormatter={(v: number) => formatCount(Math.round(v), language)}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: theme.tooltipBg,
              border: theme.tooltipBorder,
              borderRadius: 12,
              color: theme.tooltipText,
              fontSize: 12,
            }}
            formatter={(value: number) => [formatMoney(Number(value), language), t('analytics.total_expenses')]}
          />
          <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={40}>
            {rows.map((row, index) => (
              <Cell key={row.key} fill={index === 0 ? theme.palette[4] : theme.palette[1]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

/** Revenue per staff member. */
export const StaffRevenueChart: React.FC<ChartProps> = ({ model, language }) => {
  const { t } = useTranslation()
  const theme = useChartTheme()
  const rows = model.staff
  const top = rows[0]
  const average = rows.length ? model.totals.revenue / rows.length : 0

  return (
    <ChartCard
      title={t('analytics.charts.staff_title')}
      info={t('analytics.info.staff')}
      isEmpty={rows.length === 0}
      emptyLabel={t('analytics.no_data')}
      caption={
        top
          ? t('analytics.captions.staff', {
              name: top.label,
              amount: formatMoney(top.amount, language),
              average: formatMoney(average, language),
            })
          : t('analytics.no_data_hint')
      }
      highlights={top ? [formatMoney(top.amount, language), formatMoney(average, language)] : []}
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <BarChart
          data={rows.map((row) => ({
            ...row,
            name: row.label.length > 10 ? `${row.label.slice(0, 9)}…` : row.label,
          }))}
          margin={{ top: 4, right: 8, left: -12, bottom: 0 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={theme.grid} vertical={false} />
          <XAxis dataKey="name" stroke={theme.axis} tick={{ fontSize: 11, fill: theme.axis }} interval={0} height={28} />
          <YAxis
            stroke={theme.axis}
            tick={{ fontSize: 11, fill: theme.axis }}
            width={56}
            tickFormatter={(v: number) => formatCount(Math.round(v), language)}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: theme.tooltipBg,
              border: theme.tooltipBorder,
              borderRadius: 12,
              color: theme.tooltipText,
              fontSize: 12,
            }}
            formatter={(value: number) => [formatMoney(Number(value), language), t('analytics.total_revenue')]}
          />
          <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={40}>
            {rows.map((row, index) => (
              <Cell key={row.key} fill={index === 0 ? theme.palette[0] : theme.palette[2]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

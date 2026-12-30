import React, { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Search, ChevronDown, ChevronUp, SlidersHorizontal, X } from 'lucide-react'
import type { BookingPeriod } from '../../hooks/useGroupedBookings'

export interface ActiveFilter {
  key: string
  label: string
  onClear: () => void
}

export interface BookingsToolbarProps {
  search: string
  onSearchChange: (v: string) => void
  statusFilter: string
  onStatusFilterChange: (v: string) => void
  staffFilter: string
  onStaffFilterChange: (v: string) => void
  serviceFilter: string
  onServiceFilterChange: (v: string) => void
  statusOptions: string[]
  staffOptions: string[]
  serviceOptions: string[]
  sortOrder: 'asc' | 'desc'
  onSortOrderChange: (v: 'asc' | 'desc') => void
  period: BookingPeriod
  onPeriodChange: (v: BookingPeriod) => void
  onExpandAll: () => void
  onCollapseAll: () => void
  lang: 'ar' | 'en'
  totalCount: number
  dayCount: number
  statusCounts: Record<string, number>
  activeFilters: ActiveFilter[]
  onClearAll: () => void
}

export const BookingsToolbar: React.FC<BookingsToolbarProps> = (props) => {
  const { t } = useTranslation()
  const { search, onSearchChange, statusFilter, onStatusFilterChange,
    staffFilter, onStaffFilterChange, serviceFilter, onServiceFilterChange,
    statusOptions, staffOptions, serviceOptions, sortOrder, onSortOrderChange,
    period, onPeriodChange,
    onExpandAll, onCollapseAll, lang, totalCount, dayCount, statusCounts,
    activeFilters, onClearAll } = props
  // On a phone the four selects used to stack above the first booking, so they
  // hide behind one button; the search box and the tabs stay in view.
  const [filtersOpen, setFiltersOpen] = useState(false)
  const selectClass = 'bg-white/10 text-white px-3 py-2 rounded-lg border border-white/20 text-sm'

  return (
    <div className="space-y-3 mb-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[160px]">
          <Search size={16} className="absolute start-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={lang === 'ar' ? 'بحث بالاسم أو الهاتف...' : 'Search by name or phone...'}
            className="w-full bg-white/10 text-white ps-9 pe-3 py-2 rounded-lg border border-white/20 text-sm"
          />
        </div>

        <button
          type="button"
          onClick={() => setFiltersOpen((v) => !v)}
          aria-expanded={filtersOpen}
          className="sm:hidden flex items-center gap-1.5 px-3 py-2 bg-white/10 rounded-lg border border-white/20 text-sm text-white"
        >
          <SlidersHorizontal size={14} />
          {t('bookings.filters')}
          {activeFilters.length > 0 && (
            <span className="bg-pink-600 text-white text-[10px] font-bold rounded-full px-1.5">{activeFilters.length}</span>
          )}
        </button>

        <div className={`${filtersOpen ? 'flex' : 'hidden'} sm:flex flex-wrap items-center gap-2 w-full sm:w-auto`}>
          <select
            value={period}
            onChange={(e) => onPeriodChange(e.target.value as BookingPeriod)}
            className={selectClass}
            aria-label={t('bookings.period', 'الفترة')}
          >
            <option value="all">{t('bookings.period_all', 'كل الفترات')}</option>
            <option value="30">{t('bookings.period_30', 'خلال 30 يوم')}</option>
            <option value="90">{t('bookings.period_90', 'خلال 3 شهور')}</option>
          </select>
          <select value={statusFilter} onChange={(e) => onStatusFilterChange(e.target.value)} className={selectClass}>
            <option value="all">{lang === 'ar' ? 'جميع الحالات' : 'All statuses'}</option>
            {statusOptions.map((s) => (
              <option key={s} value={s}>{t(`bookings.status.${s}`, { defaultValue: s })}</option>
            ))}
          </select>
          <select value={staffFilter} onChange={(e) => onStaffFilterChange(e.target.value)} className={selectClass}>
            <option value="all">{lang === 'ar' ? 'جميع الأطباء' : 'All staff'}</option>
            {staffOptions.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={serviceFilter} onChange={(e) => onServiceFilterChange(e.target.value)} className={selectClass}>
            <option value="all">{lang === 'ar' ? 'جميع الخدمات' : 'All services'}</option>
            {serviceOptions.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <select value={sortOrder} onChange={(e) => onSortOrderChange(e.target.value as 'asc' | 'desc')} className={selectClass}>
            <option value="asc">{lang === 'ar' ? 'الأقدم أولاً' : 'Oldest first'}</option>
            <option value="desc">{lang === 'ar' ? 'الأحدث أولاً' : 'Newest first'}</option>
          </select>
        </div>
      </div>

      {/* Active filters, always visible, each removable on its own. */}
      {activeFilters.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {activeFilters.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={f.onClear}
              className="flex items-center gap-1.5 px-2.5 py-1 bg-pink-500/15 border border-pink-500/40 text-pink-200 rounded-full text-xs hover:bg-pink-500/25"
            >
              {f.label}
              <X size={12} />
            </button>
          ))}
          <button type="button" onClick={onClearAll} className="text-xs text-gray-400 hover:text-white underline">
            {t('bookings.clear_filters')}
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 text-xs text-gray-400">
        <span>{lang === 'ar' ? 'الإجمالي' : 'Total'}: {totalCount} | {lang === 'ar' ? 'أيام' : 'Days'}: {dayCount}</span>
        {Object.entries(statusCounts).map(([s, c]) => (
          <span key={s} className="bg-white/5 px-2 py-0.5 rounded">{t(`bookings.status.${s}`, { defaultValue: s })}: {c}</span>
        ))}
        <div className="ms-auto flex gap-2">
          <button onClick={onExpandAll} className="px-2 py-1 bg-white/10 rounded hover:bg-white/20 flex items-center gap-1">
            <ChevronDown size={12} /> {lang === 'ar' ? 'توسيع الكل' : 'Expand all'}
          </button>
          <button onClick={onCollapseAll} className="px-2 py-1 bg-white/10 rounded hover:bg-white/20 flex items-center gap-1">
            <ChevronUp size={12} /> {lang === 'ar' ? 'طي الكل' : 'Collapse all'}
          </button>
        </div>
      </div>
    </div>
  )
}

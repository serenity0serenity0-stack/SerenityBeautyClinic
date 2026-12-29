import React, { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { useTransactions } from '../db/hooks/useTransactions'
import { useServices } from '../db/hooks/useServices'
import { supabase } from '../db/supabase'
import { formatMoney } from '../utils/formatCurrency'
import { Search } from 'lucide-react'
import { Card } from '../components/ui/ds/Card'
import { useTranslation } from 'react-i18next'

const ADMIN_ID = '9bf6605a-db64-4024-9245-f23ef16cae37'

interface StaffAccount {
  id: string
  auth_user_id: string
  name: string | null
  role: string | null
  email: string | null
}

export const Accounts: React.FC = () => {
  const { user, clinicId, role } = useAuth()
  const [isAdmin, setIsAdmin] = useState(false)
  const [accounts, setAccounts] = useState<StaffAccount[]>([])
  const [accountFilter, setAccountFilter] = useState<string>('all')
  const [roleFilter, setRoleFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const today = new Date().toISOString().slice(0, 10)
  const monthStart = today.slice(0, 7) + '-01'
  const [dateFrom, setDateFrom] = useState(monthStart)
  const [dateTo, setDateTo] = useState(today)
  const [page, setPage] = useState(0)
  const pageSize = 20

  const [sessions, setSessions] = useState<any[]>([])
  const { t, i18n } = useTranslation()
  const { transactions } = useTransactions({ dateFrom, dateTo })
  const { services } = useServices()

  // fetch sessions (count only needed)
  useEffect(() => {
    if (!clinicId) return
    ;(async () => {
      try {
        const startUtc = new Date(dateFrom + 'T00:00:00+02:00').toISOString()
        const endExclusive = new Date(new Date(dateTo + 'T00:00:00+02:00').getTime() + 24 * 60 * 60 * 1000).toISOString()
        const { data } = await supabase
          .from('account_sessions')
          .select('id, user_id, auth_user_id')
          .eq('clinic_id', clinicId)
          .gte('login_at', startUtc)
          .lt('login_at', endExclusive)
        setSessions(data || [])
      } catch {
        setSessions([])
      }
    })()
  }, [clinicId, dateFrom, dateTo])

  useEffect(() => {
    if (!user?.id) return
    if (user.id === ADMIN_ID || role === 'admin') setIsAdmin(true)
    ;(async () => {
      try {
        const { data, error } = await supabase.rpc('get_staff_users')
        if (error) throw error
        if (data) {
          setAccounts((data as any[]).map((a: any) => ({
            id: a.id,
            auth_user_id: a.auth_user_id,
            name: a.name,
            role: a.role,
            email: a.email,
          })) as StaffAccount[])
        }
        if (user.id === ADMIN_ID || role === 'admin') setIsAdmin(true)
      } catch {
        try {
          const { data } = await supabase.from('admin_auth').select('id, auth_user_id, name, role, email').eq('clinic_id', clinicId)
          if (data) setAccounts(data as StaffAccount[])
        } catch {}
      }
    })()
    if (user.id === ADMIN_ID || role === 'admin') setIsAdmin(true)
  }, [user, clinicId, role])

  const serviceMap = useMemo(() => {
    const m: Record<string, string> = {}
    for (const s of (services || [])) {
      if (s.id) m[s.id] = s.nameAr || s.nameEn || s.id
    }
    return m
  }, [services])

  const serviceNames = (tx: any): string => {
    const items = Array.isArray(tx?.items) ? tx.items : []
    const names = items.map((i: any) => serviceMap[i?.service_id] || i?.name || i?.service_id).filter(Boolean)
    return names.length ? names.join(i18n.language === 'ar' ? '، ' : ', ') : (tx?.description || '—')
  }

  const nameOf = (uid: string | null) => {
    if (!uid) return t('accounts.unknown_account')
    const a = accounts.find((x) => x.auth_user_id === uid || x.id === uid)
    if (a) return a.name || a.email || uid.slice(0, 8)
    return t('accounts.unknown_account')
  }

  const roleAccountIds = roleFilter === 'all'
    ? null
    : new Set(accounts.filter((a) => a.role === roleFilter).map((a) => a.auth_user_id))

  const filteredTx = useMemo(() => {
    let list = transactions || []
    if (accountFilter !== 'all') {
      list = list.filter((t: any) => t.created_by === accountFilter)
      if (roleFilter !== 'all' && !roleAccountIds?.has(accountFilter)) list = []
    } else if (roleFilter !== 'all') {
      list = list.filter((t: any) => t.created_by && roleAccountIds?.has(t.created_by))
    }
    if (search.trim()) {
      const q = search.trim().toLowerCase()
      list = list.filter((t: any) => (t.client_name || '').toLowerCase().includes(q) || (t.description || '').toLowerCase().includes(q))
    }
    return list
  }, [transactions, accountFilter, roleFilter, search, accounts])

  const filteredSessions = useMemo(() => {
    let list = sessions || []
    if (accountFilter !== 'all') {
      list = list.filter((s: any) => (s.auth_user_id || s.user_id) === accountFilter)
      if (roleFilter !== 'all' && !roleAccountIds?.has(accountFilter)) list = []
    } else if (roleFilter !== 'all') {
      list = list.filter((s: any) => roleAccountIds?.has(s.auth_user_id || s.user_id))
    }
    return list
  }, [sessions, accountFilter, roleFilter, accounts])

  const dailyRows = useMemo(() => {
    const map: Record<string, { account: string; uid: string; date: string; count: number; total: number }> = {}
    for (const t of filteredTx) {
      const uid = (t as any).created_by || 'unknown'
      const key = `${uid}__${t.date}`
      if (!map[key]) map[key] = { account: nameOf(uid), uid, date: t.date, count: 0, total: 0 }
      map[key].count += 1
      map[key].total += t.total || 0
    }
    return Object.values(map).sort((a, b) => b.date.localeCompare(a.date) || a.account.localeCompare(b.account))
  }, [filteredTx])

  const accountTotals = useMemo(() => {
    const roleFilteredAccounts = roleFilter === 'all' ? accounts : accounts.filter((a) => a.role === roleFilter)
    const selectedAccounts = accountFilter === 'all' ? roleFilteredAccounts : roleFilteredAccounts.filter((a) => a.auth_user_id === accountFilter)

    const map: Record<string, { name: string; uid: string; email: string | null; role: string | null; count: number; total: number; sessions: number }> = {}
    for (const a of selectedAccounts) {
      map[a.auth_user_id] = { name: a.name || a.email || a.auth_user_id.slice(0, 8), uid: a.auth_user_id, email: a.email, role: a.role, count: 0, total: 0, sessions: 0 }
    }
    if (filteredTx.some((t: any) => !t.created_by)) {
      map['unknown'] = { name: t('accounts.unknown_account'), uid: 'unknown', email: null, role: null, count: 0, total: 0, sessions: 0 }
    }
    for (const r of dailyRows) {
      if (!map[r.uid]) map[r.uid] = { name: r.account, uid: r.uid, email: null, role: null, count: 0, total: 0, sessions: 0 }
      map[r.uid].count += r.count
      map[r.uid].total += r.total
    }
    for (const s of filteredSessions) {
      const uid = s.auth_user_id || s.user_id
      if (!map[uid]) map[uid] = { name: nameOf(uid), uid, email: null, role: null, count: 0, total: 0, sessions: 0 }
      map[uid].sessions += 1
    }
    return Object.values(map).sort((a, b) => b.total - a.total)
  }, [accounts, roleFilter, accountFilter, dailyRows, filteredSessions, filteredTx])

  const totalTx = filteredTx.length
  const totalValue = filteredTx.reduce((a: number, t: any) => a + (t.total || 0), 0)
  const activeAccounts = new Set([...filteredSessions.map((s: any) => s.auth_user_id || s.user_id), ...filteredTx.map((t: any) => t.created_by).filter(Boolean)]).size
  const totalSessions = filteredSessions.length

  // Transaction details pagination
  const txPage = filteredTx.slice(page * pageSize, page * pageSize + pageSize)
  const txTotalPages = Math.max(1, Math.ceil(filteredTx.length / pageSize))

  if (!isAdmin) {
    return (
      <div className="min-h-screen py-6">
        <Card>
          <p className="text-red-400">{t('accounts.unauthorized')}</p>
        </Card>
      </div>
    )
  }



  return (
    <div className="min-h-screen py-6 space-y-6">
      <h1 className="ds-page-title">{t('accounts.title')}</h1>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: t('accounts.kpi_total'), value: accounts.length },
          { label: t('accounts.kpi_active'), value: activeAccounts },
          { label: t('accounts.kpi_sessions'), value: totalSessions },
          { label: t('accounts.kpi_tx'), value: totalTx },
          { label: t('accounts.kpi_tx_value'), value: formatMoney(totalValue, i18n.language) },
          { label: t('accounts.kpi_tx_per_account'), value: (totalTx / (activeAccounts || accounts.length || 1)).toFixed(1) },
          { label: t('accounts.kpi_avg_value'), value: formatMoney(totalValue / (totalTx || 1), i18n.language) },
        ].map((c, i) => (
          <Card key={i}>
            <p className="text-gray-400 text-xs mb-1">{c.label}</p>
            <p className="text-white font-bold text-lg">{c.value}</p>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <Card>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-sm text-gray-400 mb-2">{t('accounts.date_from')}</label>
            <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="w-full bg-[var(--ds-surface-raised)] text-white px-3 py-2 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)] text-sm" />
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-2">{t('accounts.date_to')}</label>
            <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="w-full bg-[var(--ds-surface-raised)] text-white px-3 py-2 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)] text-sm" />
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-2">{t('accounts.account')}</label>
            <select value={accountFilter} onChange={(e) => setAccountFilter(e.target.value)} className="w-full bg-[var(--ds-surface-raised)] text-white px-3 py-2 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)] text-sm">
              <option value="all">{t('accounts.all_accounts')}</option>
              {accounts.map((a) => (
                <option key={a.auth_user_id} value={a.auth_user_id}>{a.name || a.email || a.auth_user_id.slice(0, 8)} ({a.role})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm text-gray-400 mb-2">{t('accounts.role')}</label>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="w-full bg-[var(--ds-surface-raised)] text-white px-3 py-2 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)] text-sm">
              <option value="all">{t('accounts.all_roles')}</option>
              {[...new Set(accounts.map((a) => a.role).filter(Boolean))].map((r) => (
                <option key={r} value={r as string}>{r}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex items-center gap-3 mt-4">
          <div className="flex items-center gap-2 flex-1">
            <Search size={16} className="text-gray-400" />
            <input type="text" value={search} onChange={(e) => setSearch(e.target.value)} className="flex-1 bg-[var(--ds-surface-raised)] text-white px-3 py-2 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)] text-sm" placeholder={t('accounts.search_placeholder')} />
          </div>
          <button
            onClick={() => { setDateFrom(monthStart); setDateTo(today); setAccountFilter('all'); setRoleFilter('all'); setSearch('') }}
            className="px-4 py-2 bg-[var(--ds-surface-raised)] text-white rounded-[var(--ds-radius-sm)] border border-[var(--ds-border-strong)] text-sm hover:bg-white/20"
          >
            {t('accounts.reset_filters')}
          </button>
        </div>
      </Card>

      {/* Accounts Summary Table */}
      <Card>
        <h2 className="ds-section-title mb-3">{t('accounts.summary_title', { count: accountTotals.length })}</h2>
        {accountTotals.length === 0 ? (
          <p className="text-gray-400">{t('accounts.no_data')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--ds-border)] text-gray-400">
                  <th className="px-3 py-2 text-right">{t('accounts.account')}</th>
                  <th className="px-3 py-2 text-right">{t('accounts.role')}</th>
                  <th className="px-3 py-2 text-right">{t('accounts.col_sessions')}</th>
                  <th className="px-3 py-2 text-right">{t('accounts.col_tx_count')}</th>
                  <th className="px-3 py-2 text-right">{t('accounts.col_tx_value')}</th>
                </tr>
              </thead>
              <tbody>
                {accountTotals.map((a) => (
                  <tr key={a.uid} className="border-b border-white/5">
                    <td className="px-3 py-2 text-white">{a.name}</td>
                    <td className="px-3 py-2 text-gray-300">{a.role || '—'}</td>
                    <td className="px-3 py-2 text-gray-300">{a.sessions}</td>
                    <td className="px-3 py-2 text-gray-300">{a.count}</td>
                    <td className="px-3 py-2 text-emerald-400 font-bold">{formatMoney(a.total, i18n.language)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Transaction Details */}
      <Card>
        <h2 className="ds-section-title mb-3">{t('accounts.tx_title', { count: filteredTx.length })}</h2>
        {filteredTx.length === 0 ? (
          <p className="text-gray-400">{t('accounts.no_tx')}</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--ds-border)] text-gray-400">
                    <th className="px-3 py-2 text-right">{t('accounts.account')}</th>
                    <th className="px-3 py-2 text-right">{t('accounts.col_client')}</th>
                    <th className="px-3 py-2 text-right">{t('accounts.col_service')}</th>
                    <th className="px-3 py-2 text-right">{t('accounts.col_tx_no')}</th>
                    <th className="px-3 py-2 text-right">{t('accounts.col_date')}</th>
                    <th className="px-3 py-2 text-right">{t('accounts.col_amount')}</th>
                    <th className="px-3 py-2 text-right">{t('accounts.col_status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {txPage.map((tx: any) => (
                    <tr key={tx.id} className="border-b border-white/5">
                      <td className="px-3 py-2 text-white">{nameOf(tx.created_by)}</td>
                      <td className="px-3 py-2 text-gray-300">{tx.client_name || t('accounts.unknown_client')}</td>
                      <td className="px-3 py-2 text-gray-300">{serviceNames(tx)}</td>
                      <td className="px-3 py-2 text-gray-300">{tx.invoice_no || tx.id?.slice(0, 8)}</td>
                      <td className="px-3 py-2 text-gray-300">{tx.date}</td>
                      <td className="px-3 py-2 text-emerald-400 font-bold">{formatMoney(tx.total, i18n.language)}</td>
                      <td className="px-3 py-2 text-gray-300">{tx.status === 'completed' ? t('accounts.status_completed') : tx.status === 'pending' ? t('accounts.status_pending') : tx.status === 'cancelled' ? t('accounts.status_cancelled') : (tx.status || '—')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            <div className="flex items-center justify-center gap-3 mt-4">
              <button
                onClick={() => setPage(Math.max(0, page - 1))}
                disabled={page <= 0}
                className="px-3 py-1.5 bg-[var(--ds-surface-raised)] text-white rounded-[var(--ds-radius-sm)] disabled:opacity-40 text-sm"
              >
                {t('accounts.prev')}
              </button>
              <span className="text-gray-400 text-sm">
                {t('accounts.page_of', { page: page + 1, total: txTotalPages })}
              </span>
              <button
                onClick={() => setPage(Math.min(txTotalPages - 1, page + 1))}
                disabled={page >= txTotalPages - 1}
                className="px-3 py-1.5 bg-[var(--ds-surface-raised)] text-white rounded-[var(--ds-radius-sm)] disabled:opacity-40 text-sm"
              >
                {t('accounts.next')}
              </button>
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
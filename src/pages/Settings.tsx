import React, { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '@/db/supabase'
import { GlassCard } from '../components/ui/GlassCard'
import { ConfirmDialog } from '../components/ui/ConfirmDialog'
import { Skeleton, UserRowSkeleton } from '../components/skeletons'
import { PAGE_KEYS, PAGE_LABEL_KEYS, DEFAULT_CASHIER_PAGES, VIEWER_PAGE_KEYS, VIEWER_BLOCKED_PAGES } from '../lib/permissions'
import { motion } from 'framer-motion'
import toast from 'react-hot-toast'
import {
  UserPlus,
  EyeOff,
  Pencil,
  Trash2,
  Check,
  X,
  Users as UsersIcon,
  ShieldCheck,
  UserCog,
  KeyRound,
  Power,
  ChevronDown,
  ChevronUp,
  Crown,
  ShoppingCart,
  Eye as EyeIcon,
} from 'lucide-react'

interface StaffUser {
  id: string
  email: string
  name: string | null
  role: string
  active: boolean
  permissions: string[] | null
  password: string | null
  auth_user_id: string
  created_at?: string
}

const inputClass =
  'w-full bg-white/5 border border-white/10 rounded-lg px-4 py-3 text-white placeholder-gray-500 focus:outline-none focus:border-gold-400/40 focus:ring-1 focus:ring-gold-400/30 transition'

const pageLabel = (key: string, t: (key: string) => string): string => {
  const localeKey = PAGE_LABEL_KEYS[key as keyof typeof PAGE_LABEL_KEYS] ?? 'navigation.dashboard'
  return t(localeKey)
}

export const Settings: React.FC = () => {
  const { t } = useTranslation()
  const { role, user } = useAuth()
  const isAdmin = role === 'admin'

  const [users, setUsers] = useState<StaffUser[]>([])
  const [loadingUsers, setLoadingUsers] = useState(true)

  // Add-user form
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [newRole, setNewRole] = useState<'admin' | 'cashier' | 'viewer'>('cashier')
  const [permissions, setPermissions] = useState<string[]>(DEFAULT_CASHIER_PAGES)
  const [creating, setCreating] = useState(false)

  // Row actions
  const [editingId, setEditingId] = useState<string | null>(null)
  const [resettingId, setResettingId] = useState<string | null>(null)
  const [visiblePasswordId, setVisiblePasswordId] = useState<string | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [userToDelete, setUserToDelete] = useState<StaffUser | null>(null)
  const [userToDisable, setUserToDisable] = useState<StaffUser | null>(null)
  const [showAddForm, setShowAddForm] = useState(false)
  const [expandedPagesId, setExpandedPagesId] = useState<string | null>(null)

  const loadUsers = useCallback(async () => {
    setLoadingUsers(true)
    const { data, error } = await supabase.rpc('get_staff_users')
    if (!error && Array.isArray(data)) {
      setUsers(data as StaffUser[])
    } else {
      toast.error(t('notifications.error_occurred'))
    }
    setLoadingUsers(false)
  }, [t])

  useEffect(() => {
    if (isAdmin) loadUsers()
  }, [isAdmin, loadUsers])

  const handleCreate = async () => {
    if (!email.trim()) return toast.error(t('settings.email_required'))
    if (password.length < 6) return toast.error(t('settings.password_min'))
    setCreating(true)
    const { error } = await supabase.rpc('create_staff_user', {
      p_email: email.trim(),
      p_password: password,
      p_role: newRole,
      p_name: name.trim() || null,
      p_permissions: newRole === 'admin' ? ['all'] : newRole === 'viewer' ? permissions.filter(k => !VIEWER_BLOCKED_PAGES.includes(k)) : permissions,
    })
    setCreating(false)
    if (error) {
      toast.error(error.message)
      return
    }
    toast.success(t('settings.user_added'))
    setName('')
    setEmail('')
    setPassword('')
    setNewRole('cashier')
    setPermissions(DEFAULT_CASHIER_PAGES)
    setShowAddForm(false)
    loadUsers()
  }

  const handleToggleActive = async (u: StaffUser) => {
    const { error } = await supabase.rpc('update_staff_user', {
      p_user_id: u.auth_user_id,
      p_active: !u.active,
    })
    if (error) return toast.error(error.message)
    toast.success(u.active ? t('settings.user_disabled') : t('settings.user_enabled'))
    loadUsers()
  }

  const handleResetPassword = async (u: StaffUser) => {
    if (newPassword.length < 6) return toast.error(t('settings.password_min'))
    const { error } = await supabase.rpc('reset_staff_password', {
      p_user_id: u.auth_user_id,
      p_new_password: newPassword,
    })
    if (error) return toast.error(error.message)
    toast.success(t('settings.password_reset'))
    setResettingId(null)
    setNewPassword('')
    loadUsers()
  }

  const handleDelete = (u: StaffUser) => setUserToDelete(u)

  const handleConfirmDelete = async () => {
    if (!userToDelete) return
    const { error } = await supabase.rpc('delete_staff_user', { p_user_id: userToDelete.auth_user_id })
    if (error) {
      toast.error(error.message)
    } else {
      toast.success(t('settings.user_deleted'))
      loadUsers()
    }
    setUserToDelete(null)
  }

  const saveEdit = async (u: StaffUser, editRole: string, editName: string, editPerms: string[]) => {
    const { error } = await supabase.rpc('update_staff_user', {
      p_user_id: u.auth_user_id,
      p_role: editRole,
      p_name: editName,
      p_permissions: editRole === 'admin' ? ['all'] : editRole === 'viewer' ? editPerms.filter(k => !VIEWER_BLOCKED_PAGES.includes(k)) : editPerms,
    })
    if (error) return toast.error(error.message)
    toast.success(t('settings.user_updated'))
    setEditingId(null)
    loadUsers()
  }

  const displayName = (u: StaffUser) => u.name || u.email

  const roleBadge = (role: string) =>
    role === 'admin'
      ? { label: t('settings.role_admin_short'), cls: 'bg-purple-500/20 text-purple-300 border-purple-400/30' }
      : role === 'viewer'
        ? { label: t('settings.role_viewer'), cls: 'bg-sky-500/20 text-sky-300 border-sky-400/30' }
        : { label: t('settings.role_cashier'), cls: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/30' }

  // Minimal page for non-admin users who reach settings
  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
          <h1 className="text-3xl font-bold text-white">{t('settings.title')}</h1>
        </motion.div>
        <GlassCard animated={false} className="cursor-default">
          <p className="text-gray-400 text-center py-8">{t('settings.no_permission')}</p>
        </GlassCard>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
        <h1 className="text-3xl font-bold text-white">{t('settings.title')}</h1>
      </motion.div>

      {/* User Management */}
      <GlassCard animated={false} className="cursor-default">
        <div className="flex items-center gap-3 mb-1">
          <ShieldCheck className="w-6 h-6 text-gold-400" />
          <h2 className="text-xl font-bold text-white">{t('settings.user_management')}</h2>
        </div>
        <p className="text-gray-400 text-sm mb-5">{t('settings.accounts_intro')}</p>

        {/* Add account */}
        {!showAddForm ? (
          <button
            onClick={() => setShowAddForm(true)}
            className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-hot-pink to-deep-pink text-white font-semibold text-base hover:opacity-90 transition"
          >
            <UserPlus size={20} />
            {t('settings.add_new_account')}
          </button>
        ) : (
          <div className="rounded-2xl bg-white/5 border border-white/10 p-4 sm:p-5 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-gold-400 font-bold text-lg">
                <UserPlus size={20} />
                <span>{t('settings.add_new_account')}</span>
              </div>
              <button
                onClick={() => setShowAddForm(false)}
                className="flex items-center gap-1 px-3 py-2 rounded-lg bg-white/5 text-gray-300 hover:bg-white/10 text-sm"
              >
                <X size={16} /> {t('common.cancel')}
              </button>
            </div>

            <div>
              <p className="text-white font-semibold mb-3">{t('settings.step_info')}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-gray-300 text-sm mb-1.5">{t('settings.user_name')}</label>
                  <input value={name} onChange={e => setName(e.target.value)} placeholder={t('settings.user_name')} className={inputClass} />
                </div>
                <div>
                  <label className="block text-gray-300 text-sm mb-1.5">{t('settings.user_email')}</label>
                  <input type="email" dir="ltr" value={email} onChange={e => setEmail(e.target.value)} placeholder="user@example.com" className={inputClass} />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-gray-300 text-sm mb-1.5">{t('settings.user_password')}</label>
                  <input type="text" dir="ltr" value={password} onChange={e => setPassword(e.target.value)} placeholder={t('settings.password_hint')} className={inputClass} />
                </div>
              </div>
            </div>

            <RolePagesPicker
              role={newRole}
              pages={permissions}
              onRoleChange={r => {
                setNewRole(r)
                if (r === 'viewer') setPermissions(prev => prev.filter(k => !VIEWER_BLOCKED_PAGES.includes(k)))
              }}
              onPagesChange={setPermissions}
            />

            <button
              onClick={handleCreate}
              disabled={creating}
              className="w-full sm:w-auto flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-hot-pink to-deep-pink text-white font-semibold hover:opacity-90 transition disabled:opacity-50"
            >
              <Check size={20} />
              {creating ? t('common.loading') : t('settings.create_account')}
            </button>
          </div>
        )}

        {/* Accounts list */}
        <div className="mt-8">
          <div className="flex items-center gap-2 text-gold-400 font-semibold mb-4">
            <UsersIcon size={18} />
            <span>{t('settings.users_list')} ({users.length})</span>
          </div>

          <Skeleton
            loading={loadingUsers && users.length === 0}
            skeleton={
              <div className="space-y-3">
                {[0, 1, 2].map((row) => (
                  <UserRowSkeleton key={row} />
                ))}
              </div>
            }
          >
          {users.length === 0 ? (
            <p className="text-gray-500 py-6 text-center">{t('settings.no_users')}</p>
          ) : (
            <div className="space-y-4">
              {users.map(u => {
                const isSelf = u.auth_user_id === user?.id
                const badge = roleBadge(u.role)
                const pages = (u.permissions || []).filter(p => p !== 'all')
                const pagesOpen = expandedPagesId === u.id
                return (
                  <div
                    key={u.id}
                    className={`rounded-2xl border p-4 transition ${
                      u.active ? 'border-white/10 bg-white/5' : 'border-red-400/20 bg-white/[0.02]'
                    }`}
                  >
                    {/* Who */}
                    <div className="flex items-center gap-3">
                      <div className={`w-12 h-12 rounded-full bg-gradient-to-br from-hot-pink to-deep-pink flex items-center justify-center text-white font-bold text-lg shrink-0 ${u.active ? '' : 'opacity-50'}`}>
                        {displayName(u).charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-white font-bold text-base truncate">
                          {displayName(u)}
                          {isSelf && <span className="text-xs text-gold-400 ms-2">({t('settings.you')})</span>}
                        </p>
                        {u.name && <p className="text-gray-400 text-xs truncate" dir="ltr" style={{ textAlign: 'start' }}>{u.email}</p>}
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          <span className={`text-xs px-2.5 py-1 rounded-full font-semibold border ${badge.cls}`}>{badge.label}</span>
                          <span
                            className={`text-xs px-2.5 py-1 rounded-full font-semibold border ${
                              u.active
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30'
                                : 'bg-red-500/20 text-red-300 border-red-400/30'
                            }`}
                          >
                            {u.active ? t('settings.state_active') : t('settings.state_disabled')}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Pages summary */}
                    <div className="mt-3">
                      {u.role === 'admin' ? (
                        <p className="text-gray-400 text-sm">{t('settings.admin_full_access')}</p>
                      ) : (
                        <>
                          <button
                            onClick={() => setExpandedPagesId(pagesOpen ? null : u.id)}
                            className="flex items-center gap-1.5 text-sm text-gray-300 hover:text-white"
                          >
                            {pagesOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                            {pages.length === 0
                              ? t('settings.no_pages')
                              : t('settings.pages_count', { count: pages.length })}
                          </button>
                          {pagesOpen && pages.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-2">
                              {pages.map(p => (
                                <span key={p} className="text-xs px-2.5 py-1 rounded-full bg-white/5 text-gray-200 border border-white/10">
                                  {pageLabel(p, t)}
                                </span>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {/* Labeled actions */}
                    <div className="mt-4 grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
                      <button
                        onClick={() => {
                          setEditingId(editingId === u.id ? null : u.id)
                          setResettingId(null)
                        }}
                        className="flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-medium transition"
                      >
                        <Pencil size={16} /> {t('settings.action_edit')}
                      </button>
                      <button
                        onClick={() => {
                          setResettingId(resettingId === u.id ? null : u.id)
                          setEditingId(null)
                          setVisiblePasswordId(null)
                          setNewPassword('')
                        }}
                        className="flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm font-medium transition"
                      >
                        <KeyRound size={16} /> {t('settings.action_password')}
                      </button>
                      {!isSelf && (
                        <button
                          onClick={() => (u.active ? setUserToDisable(u) : handleToggleActive(u))}
                          className={`flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl text-sm font-medium transition ${
                            u.active
                              ? 'bg-amber-500/15 text-amber-300 hover:bg-amber-500/25'
                              : 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                          }`}
                        >
                          <Power size={16} /> {u.active ? t('settings.action_disable') : t('settings.action_enable')}
                        </button>
                      )}
                      {!isSelf && (
                        <button
                          onClick={() => handleDelete(u)}
                          className="flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl bg-red-500/15 text-red-300 hover:bg-red-500/25 text-sm font-medium transition"
                        >
                          <Trash2 size={16} /> {t('settings.action_delete')}
                        </button>
                      )}
                    </div>

                    {/* Password panel */}
                    {resettingId === u.id && (
                      <div className="mt-4 rounded-xl bg-black/20 border border-white/10 p-4 space-y-4">
                        <div>
                          <p className="text-gray-300 text-sm mb-2">{t('settings.current_password')}</p>
                          <div className="flex items-center gap-2">
                            <code className="flex-1 text-gold-400 font-mono bg-black/20 rounded-lg px-3 py-2.5 break-all" dir="ltr">
                              {visiblePasswordId === u.id ? (u.password || '—') : '••••••••'}
                            </code>
                            <button
                              onClick={() => setVisiblePasswordId(visiblePasswordId === u.id ? null : u.id)}
                              className="flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-sm"
                            >
                              {visiblePasswordId === u.id ? <EyeOff size={16} /> : <EyeIcon size={16} />}
                              {visiblePasswordId === u.id ? t('settings.hide_password') : t('settings.show_password')}
                            </button>
                          </div>
                        </div>
                        <div>
                          <p className="text-gray-300 text-sm mb-2">{t('settings.change_password')}</p>
                          <input
                            type="text"
                            dir="ltr"
                            value={newPassword}
                            onChange={e => setNewPassword(e.target.value)}
                            placeholder={t('settings.new_password')}
                            className={inputClass}
                          />
                          <div className="flex gap-2 mt-3">
                            <button
                              onClick={() => handleResetPassword(u)}
                              className="flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-gold-400/20 text-gold-400 hover:bg-gold-400/30 font-semibold text-sm"
                            >
                              <Check size={16} /> {t('settings.save_password')}
                            </button>
                            <button
                              onClick={() => { setResettingId(null); setVisiblePasswordId(null) }}
                              className="min-h-[44px] px-5 rounded-xl bg-white/5 text-gray-300 hover:bg-white/10 text-sm"
                            >
                              {t('common.cancel')}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Edit panel */}
                    {editingId === u.id && (
                      <EditUserRow u={u} onSave={saveEdit} onCancel={() => setEditingId(null)} />
                    )}
                  </div>
                )
              })}
            </div>
          )}
          </Skeleton>
        </div>
      </GlassCard>

      {/* About */}
      <GlassCard animated={false} className="cursor-default">
        <div className="text-center space-y-3">
          <h3 className="text-lg font-bold text-white">عيادة سيرينيتي للجمال</h3>
          <h3 className="text-lg font-bold text-white">Serenity Beauty Clinic</h3>
          <div className="space-y-1 text-sm">
            <p className="text-gray-300">📍 ش. عبدالسلام عارف - برج علي بابا (الدور السادس)</p>
            <p className="text-gray-300">بني سويف - مصر</p>
            <p className="text-gold-400 font-bold">📞 01103032431</p>
            <p className="text-gray-500">━━━━━━━━━━━━━━━━━</p>
            <p className="text-gray-400">نظام تطوير: YoussefAhmed</p>
            <p className="text-xs text-gray-500">📱 01000139417</p>
          </div>
          <p className="text-xs text-gray-600 pt-2">© عيادة سيرينيتي للجمال 2026 | جميع الحقوق محفوظة</p>
        </div>
      </GlassCard>

      {/* Disable confirmation */}
      <ConfirmDialog
        isOpen={!!userToDisable}
        onClose={() => setUserToDisable(null)}
        onConfirm={() => {
          if (userToDisable) handleToggleActive(userToDisable)
          setUserToDisable(null)
        }}
        title={t('settings.confirm_disable_title')}
        description={t('settings.confirm_disable_desc', { name: userToDisable ? displayName(userToDisable) : '' })}
        confirmText={t('settings.action_disable')}
        cancelText={t('common.cancel')}
        variant="warning"
      />

      {/* Delete confirmation */}
      <ConfirmDialog
        isOpen={!!userToDelete}
        onClose={() => setUserToDelete(null)}
        onConfirm={handleConfirmDelete}
        title={t('settings.delete_user')}
        description={t('settings.confirm_delete_named', { name: userToDelete ? displayName(userToDelete) : '' })}
        confirmText={t('settings.action_delete')}
        cancelText={t('common.cancel')}
        variant="danger"
      />
    </div>
  )
}

interface RolePagesPickerProps {
  role: 'admin' | 'cashier' | 'viewer'
  pages: string[]
  onRoleChange: (role: 'admin' | 'cashier' | 'viewer') => void
  onPagesChange: (pages: string[]) => void
}

/** Role cards + page checklist, used by both "add" and "edit". */
const RolePagesPicker: React.FC<RolePagesPickerProps> = ({ role, pages, onRoleChange, onPagesChange }) => {
  const { t } = useTranslation()
  const available = (role === 'viewer' ? VIEWER_PAGE_KEYS : PAGE_KEYS) as readonly string[]
  const roles: { key: 'cashier' | 'viewer' | 'admin'; icon: React.ReactNode; title: string; desc: string }[] = [
    { key: 'cashier', icon: <ShoppingCart size={20} />, title: t('settings.role_cashier'), desc: t('settings.role_cashier_desc') },
    { key: 'viewer', icon: <EyeIcon size={20} />, title: t('settings.role_viewer'), desc: t('settings.role_viewer_desc') },
    { key: 'admin', icon: <Crown size={20} />, title: t('settings.role_admin_short'), desc: t('settings.role_admin_desc') },
  ]
  const toggle = (key: string) =>
    onPagesChange(pages.includes(key) ? pages.filter(k => k !== key) : [...pages, key])
  const allSelected = available.every(k => pages.includes(k))

  return (
    <>
      <div>
        <p className="text-white font-semibold mb-3">{t('settings.step_role')}</p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {roles.map(r => (
            <button
              key={r.key}
              type="button"
              onClick={() => onRoleChange(r.key)}
              className={`text-start rounded-xl border p-3 transition ${
                role === r.key
                  ? 'border-gold-400/60 bg-gold-400/10 text-white'
                  : 'border-white/10 bg-white/5 text-gray-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center gap-2 font-semibold">
                <span className={role === r.key ? 'text-gold-400' : 'text-gray-400'}>{r.icon}</span>
                {r.title}
                {role === r.key && <Check size={16} className="text-gold-400 ms-auto" />}
              </div>
              <p className="text-xs text-gray-400 mt-1.5 leading-relaxed">{r.desc}</p>
            </button>
          ))}
        </div>
      </div>

      {role === 'admin' ? (
        <p className="text-gray-400 text-sm flex items-center gap-2">
          <UserCog size={16} className="text-gold-400" />
          {t('settings.admin_full_access')}
        </p>
      ) : (
        <div>
          <div className="flex items-center justify-between mb-3 gap-2 flex-wrap">
            <p className="text-white font-semibold">{t('settings.step_pages')}</p>
            <button
              type="button"
              onClick={() => onPagesChange(allSelected ? [] : [...available])}
              className="text-sm px-3 py-1.5 rounded-lg bg-white/5 text-gold-400 hover:bg-white/10"
            >
              {allSelected ? t('settings.clear_all') : t('settings.select_all')}
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {available.map(key => {
              const checked = pages.includes(key)
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggle(key)}
                  className={`flex items-center gap-2 min-h-[44px] px-3 rounded-xl border text-sm transition ${
                    checked
                      ? 'bg-gold-400/15 border-gold-400/50 text-white'
                      : 'border-white/10 text-gray-400 hover:border-white/25'
                  }`}
                >
                  <span
                    className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                      checked ? 'bg-gold-400 border-gold-400 text-black' : 'border-white/30'
                    }`}
                  >
                    {checked && <Check size={14} />}
                  </span>
                  {pageLabel(key, t)}
                </button>
              )
            })}
          </div>
          {pages.length === 0 && <p className="text-amber-300/90 text-xs mt-2">{t('settings.no_pages_hint')}</p>}
        </div>
      )}
    </>
  )
}

interface EditUserRowProps {
  u: StaffUser
  onSave: (u: StaffUser, role: string, name: string, perms: string[]) => void
  onCancel: () => void
}

const EditUserRow: React.FC<EditUserRowProps> = ({ u, onSave, onCancel }) => {
  const { t } = useTranslation()
  const [editRole, setEditRole] = useState<'admin' | 'cashier' | 'viewer'>(
    u.role === 'admin' ? 'admin' : u.role === 'viewer' ? 'viewer' : 'cashier',
  )
  const [editName, setEditName] = useState<string>(u.name || '')
  const [editPerms, setEditPerms] = useState<string[]>((u.permissions || []).filter(p => p !== 'all'))

  return (
    <div className="mt-4 rounded-xl bg-black/20 border border-white/10 p-4 space-y-4">
      <div>
        <label className="block text-gray-300 text-sm mb-1.5">{t('settings.user_name')}</label>
        <input value={editName} onChange={e => setEditName(e.target.value)} className={inputClass} />
      </div>

      <RolePagesPicker
        role={editRole}
        pages={editPerms}
        onRoleChange={r => {
          setEditRole(r)
          if (r === 'viewer') setEditPerms(prev => prev.filter(k => !VIEWER_BLOCKED_PAGES.includes(k)))
        }}
        onPagesChange={setEditPerms}
      />

      <div className="flex items-center gap-2">
        <button
          onClick={() => onSave(u, editRole, editName, editPerms)}
          className="flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl bg-gold-400/20 text-gold-400 hover:bg-gold-400/30 transition text-sm font-semibold"
        >
          <Check size={16} /> {t('common.save')}
        </button>
        <button
          onClick={onCancel}
          className="min-h-[44px] px-5 rounded-xl bg-white/5 text-gray-300 hover:bg-white/10 transition text-sm"
        >
          {t('common.cancel')}
        </button>
      </div>
    </div>
  )
}

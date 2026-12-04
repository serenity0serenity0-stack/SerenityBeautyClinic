// View-only mode flag. Set by AuthProvider when the signed-in account has the
// 'viewer' role. UI-level protection only: it is not a database lock.
let readOnly = false

export const setReadOnly = (value: boolean) => {
  readOnly = value
}

export const isReadOnly = () => readOnly

// RPC functions that change data (blocked for viewers). Read-only RPCs such as
// search_clients, get_my_auth_info and check_session_valid stay allowed.
const WRITE_RPCS = new Set([
  'complete_sale',
  'consume_service',
  'adjust_balance',
  'mark_transaction_completed',
  'delete_daily_record',
  'create_staff_user',
  'update_staff_user',
  'reset_staff_password',
  'delete_staff_user',
])

// Tables a viewer's browser may still write to (login session tracking only).
const ALLOWED_WRITE_TABLES = new Set(['account_sessions'])

/** Returns true when a Supabase REST request must be blocked for a viewer. */
export const shouldBlockRequest = (url: string, method: string): boolean => {
  if (!readOnly) return false
  const m = method.toUpperCase()
  if (m === 'GET' || m === 'HEAD' || m === 'OPTIONS') return false
  const match = url.match(/\/rest\/v1\/([^?/]+)(?:\/([^?/]+))?/)
  if (!match) return false // auth, realtime, storage: untouched
  const [, first, second] = match
  if (first === 'rpc') return WRITE_RPCS.has(second || '')
  return !ALLOWED_WRITE_TABLES.has(first)
}

import { useCallback, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '../supabase'
import { getEgyptDateString, getEgyptTimeString } from '../../utils/egyptTime'

/**
 * The column is a naive timestamp and the database runs in UTC, so NOW() would
 * store a UTC wall clock. Every other money table in this schema records Cairo
 * wall clock (transactions.date / transactions.time), so this one is stamped in
 * Cairo too, from the browser, and the ledger shows exactly the time it was
 * recorded.
 */
const cairoStamp = (): string => `${getEgyptDateString()}T${getEgyptTimeString()}:00`

/** One line of the money-owed ledger. Requires CLIENT_MONEY_OWED_MIGRATION.sql. */
export interface ClientDue {
  id: string
  client_id: string
  clinic_id: string
  kind: 'charge' | 'payment' | 'write_off'
  amount: number
  transaction_id?: string | null
  note?: string | null
  created_at: string
}

const isMissingDuesTable = (error: any): boolean => {
  if (!error) return false
  if (error.code === '42P01' || error.code === 'PGRST205') return true
  const message = typeof error.message === 'string' ? error.message : ''
  return message.includes('client_dues') || message.includes('balance_due')
}

/**
 * Reads and writes the money-owed ledger. Every call is guarded: until the
 * migration has been run, the table is missing and this reports `supported`
 * false instead of throwing at the user.
 */
export const useClientDues = () => {
  const { clinicId, user } = useAuth()
  const queryClient = useQueryClient()
  const [ledger, setLedger] = useState<ClientDue[]>([])
  const [loading, setLoading] = useState(false)
  const [supported, setSupported] = useState<boolean | null>(null)

  const fetchDues = useCallback(async (clientId: string) => {
    if (!clientId) return
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('client_dues')
        .select('*')
        .eq('client_id', clientId)
        .order('created_at', { ascending: false })
        .limit(200)

      if (error) {
        if (isMissingDuesTable(error)) {
          setSupported(false)
          setLedger([])
          return
        }
        throw error
      }

      setSupported(true)
      setLedger((data || []) as ClientDue[])
    } catch {
      // A missing table or column is not an error the user needs to see.
      setSupported(false)
      setLedger([])
    } finally {
      setLoading(false)
    }
  }, [])

  const recordPayment = useCallback(
    async ({ clientId, amount, note }: { clientId: string; amount: number; note?: string }) => {
      if (!clinicId) throw new Error('Clinic ID is required')
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('invalid_amount')

      const { error } = await supabase.from('client_dues').insert({
        clinic_id: clinicId,
        client_id: clientId,
        kind: 'payment',
        amount,
        note: note?.trim() || null,
        created_by: user?.id || null,
        created_at: cairoStamp(),
      })

      if (error) {
        if (isMissingDuesTable(error)) throw new Error('dues_not_available')
        throw error
      }

      await fetchDues(clientId)
      queryClient.invalidateQueries({ queryKey: ['clients', clinicId] })
      queryClient.invalidateQueries({ queryKey: ['clients-count', clinicId] })
    },
    [clinicId, user?.id, fetchDues, queryClient],
  )

  const recordCharge = useCallback(
    async ({ clientId, amount, note, transactionId }: { clientId: string; amount: number; note?: string; transactionId?: string | null }) => {
      if (!clinicId) throw new Error('Clinic ID is required')
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('invalid_amount')

      const { error } = await supabase.from('client_dues').insert({
        clinic_id: clinicId,
        client_id: clientId,
        kind: 'charge',
        amount,
        transaction_id: transactionId || null,
        note: note?.trim() || null,
        created_by: user?.id || null,
        created_at: cairoStamp(),
      })

      if (error) {
        if (isMissingDuesTable(error)) throw new Error('dues_not_available')
        throw error
      }

      await fetchDues(clientId)
      queryClient.invalidateQueries({ queryKey: ['clients', clinicId] })
      queryClient.invalidateQueries({ queryKey: ['clients-count', clinicId] })
    },
    [clinicId, user?.id, fetchDues, queryClient],
  )

  const recordWriteOff = useCallback(
    async ({ clientId, amount, note }: { clientId: string; amount: number; note?: string }) => {
      if (!clinicId) throw new Error('Clinic ID is required')
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('invalid_amount')

      const { error } = await supabase.from('client_dues').insert({
        clinic_id: clinicId,
        client_id: clientId,
        kind: 'write_off',
        amount,
        note: note?.trim() || null,
        created_by: user?.id || null,
        created_at: cairoStamp(),
      })

      if (error) {
        if (isMissingDuesTable(error)) throw new Error('dues_not_available')
        throw error
      }

      await fetchDues(clientId)
      queryClient.invalidateQueries({ queryKey: ['clients', clinicId] })
      queryClient.invalidateQueries({ queryKey: ['clients-count', clinicId] })
    },
    [clinicId, user?.id, fetchDues, queryClient],
  )

  return { ledger, loading, supported, fetchDues, recordPayment, recordCharge, recordWriteOff }
}

import { useEffect, useState } from 'react'
import { supabase } from '../db/supabase'
import { useAuth } from './useAuth'
import { getEgyptDateString } from '../utils/egyptTime'

/**
 * Credit, read from the client_dues ledger. Two different questions, two figures:
 *
 *   granted      charges written in [from, to] — how much credit was put on
 *                clients' accounts in the period. Explains why the period's
 *                sales and its cash do not match. A write-off does not reduce it.
 *   outstanding  charges minus payments minus write-offs, from the beginning of
 *                the ledger up to today — a standing balance, not a period
 *                figure, so it falls the moment a debt is paid or forgiven.
 *   paid         payments received in [from, to]: money in against old balances.
 *
 * Guarded: before the dues migration runs the table is missing and this reports
 * supported=false with zeros instead of breaking the page.
 */
export const useCreditInRange = (from: string, to: string) => {
  const { clinicId } = useAuth()
  const [granted, setGranted] = useState(0)
  const [outstanding, setOutstanding] = useState(0)
  const [paid, setPaid] = useState(0)
  const [writtenOff, setWrittenOff] = useState(0)
  const [supported, setSupported] = useState(true)

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      if (!clinicId || !from || !to) return
      try {
        const today = getEgyptDateString()
        const [rangeRes, standingRes] = await Promise.all([
          supabase
            .from('client_dues')
            .select('amount, kind')
            .eq('clinic_id', clinicId)
            .gte('created_at', `${from}T00:00:00`)
            .lte('created_at', `${to}T23:59:59`),
          supabase
            .from('client_dues')
            .select('amount, kind')
            .eq('clinic_id', clinicId)
            .lte('created_at', `${today}T23:59:59`),
        ])
        if (cancelled) return
        if (rangeRes.error || standingRes.error) {
          setSupported(false)
          setGranted(0)
          setOutstanding(0)
          setPaid(0)
          setWrittenOff(0)
          return
        }
        setSupported(true)
        const total = (rows: any[] | null, kind: string) =>
          (rows ?? []).filter((r) => r.kind === kind).reduce((sum, r) => sum + Number(r.amount || 0), 0)
        const rangeRows = (rangeRes.data ?? []) as any[]
        const standingRows = (standingRes.data ?? []) as any[]
        setGranted(total(rangeRows, 'charge'))
        setPaid(total(rangeRows, 'payment'))
        setWrittenOff(total(rangeRows, 'write_off'))
        setOutstanding(
          total(standingRows, 'charge') - total(standingRows, 'payment') - total(standingRows, 'write_off'),
        )
      } catch {
        if (!cancelled) {
          setSupported(false)
          setGranted(0)
          setOutstanding(0)
          setPaid(0)
          setWrittenOff(0)
        }
      }
    }
    run()
    return () => { cancelled = true }
  }, [clinicId, from, to])

  return { credit: granted, granted, outstanding, paid, writtenOff, supported }
}

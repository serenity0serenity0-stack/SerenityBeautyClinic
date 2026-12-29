import { useEffect, useState } from 'react'
import { supabase } from '../db/supabase'
import { useAuth } from './useAuth'

/**
 * Money that went on a client's account in a date range: the sum of the ledger's
 * charges. This is the figure that explains why today's sales and today's cash
 * do not match. Guarded: before the dues migration runs the table is missing and
 * this reports supported=false with a zero, instead of breaking the page.
 */
export const useCreditInRange = (from: string, to: string) => {
  const { clinicId } = useAuth()
  const [credit, setCredit] = useState(0)
  const [supported, setSupported] = useState(true)

  useEffect(() => {
    let cancelled = false
    const run = async () => {
      if (!clinicId || !from || !to) return
      try {
        const { data, error } = await supabase
          .from('client_dues')
          .select('amount, kind, created_at')
          .eq('clinic_id', clinicId)
          .eq('kind', 'charge')
          .gte('created_at', `${from}T00:00:00`)
          .lte('created_at', `${to}T23:59:59`)
        if (cancelled) return
        if (error) {
          setSupported(false)
          setCredit(0)
          return
        }
        setSupported(true)
        setCredit((data ?? []).reduce((sum, row: any) => sum + Number(row.amount || 0), 0))
      } catch {
        if (!cancelled) {
          setSupported(false)
          setCredit(0)
        }
      }
    }
    run()
    return () => { cancelled = true }
  }, [clinicId, from, to])

  return { credit, supported }
}

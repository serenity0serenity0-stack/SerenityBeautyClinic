import { useQuery } from '@tanstack/react-query'
import { useAuth } from '@/hooks/useAuth'
import { supabase } from '../supabase'
import type { AnalyticsSummaryResponse } from '../../utils/analyticsData'

/**
 * Server-side analytics aggregation.
 *
 * Reading transaction rows into the browser stops at 1000 rows (Supabase's
 * default response cap), so a busy period silently under-reports. This calls
 * the `analytics_summary` function in ANALYTICS_SUMMARY_RPC.sql, which returns
 * the totals and the breakdowns already aggregated.
 *
 * Until that function exists in the database, keep
 * USE_ANALYTICS_RPC = false in Analytics.tsx and the page aggregates rows
 * client-side as before.
 */
export const useAnalyticsSummary = (opts: {
  dateFrom: string
  dateTo: string
  enabled: boolean
}) => {
  const { clinicId } = useAuth()

  return useQuery<AnalyticsSummaryResponse>({
    queryKey: ['analytics-summary', clinicId, opts.dateFrom, opts.dateTo],
    enabled: opts.enabled && !!clinicId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('analytics_summary', {
        p_clinic_id: clinicId,
        p_from: opts.dateFrom,
        p_to: opts.dateTo,
      })
      if (error) throw error
      return (data ?? {}) as AnalyticsSummaryResponse
    },
  })
}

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
 * The page calls this on every load and falls back to client-side aggregation
 * when the function is missing or errors, so the SQL can be run before or
 * after the deploy without a code change. `retry: false` keeps a missing
 * function from being asked twice.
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
    retry: false,
    staleTime: 30_000,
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

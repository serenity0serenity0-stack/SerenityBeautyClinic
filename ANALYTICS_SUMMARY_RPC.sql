-- ============================================================================
-- Analytics summary RPC
-- Run once in the Supabase SQL editor. Nothing else changes in the database.
--
-- Why: the analytics page pulls transaction rows into the browser, and
-- Supabase stops at 1000 rows per request, so a busy period silently
-- under-reports. This function aggregates in the database and returns one
-- small JSON object, so the numbers are complete at any volume.
--
-- After running it, set USE_ANALYTICS_RPC = true in src/pages/Analytics.tsx.
--
-- security invoker = the caller's RLS policies still apply. The function
-- cannot read anything the signed-in user could not read directly.
-- ============================================================================

create or replace function public.analytics_summary(
  p_clinic_id uuid,
  p_from date,
  p_to date
)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
with tx as (
  select
    t.total::numeric                          as total,
    t.client_id,
    t.payment_method,
    t.barber_name,
    t.items,
    t.date::date                              as d,
    -- matches parseHour() in the app: "9:05", "09:05" and ISO timestamps
    substring(t.time from '(\d{1,2}):\d{2}')::int as hour
  from public.transactions t
  -- Every invoice is money taken (payment happens at the sale); is_completed
  -- only records whether the service was delivered. Do not filter it here.
  where t.clinic_id = p_clinic_id
    and t.date::date between p_from and p_to
),
ex as (
  select e.amount::numeric as amount, coalesce(e.category, 'other') as category
  from public.expenses e
  where e.clinic_id = p_clinic_id
    and e.date::date between p_from and p_to
),
daily as (
  select d, sum(total) as revenue, count(*) as invoices
  from tx group by d
),
payments as (
  select coalesce(payment_method, 'unspecified') as method,
         sum(total) as amount,
         count(*) as invoices
  from tx group by 1
),
staff as (
  select coalesce(barber_name, 'unspecified') as name,
         sum(total) as amount,
         count(*) as invoices
  from tx group by 1
),
hours as (
  select extract(dow from d)::int as dow,
         hour,
         count(*) as invoices,
         sum(total) as revenue
  from tx
  where hour is not null
  group by 1, 2
),
services as (
  select (item->>'name') as name,
         sum((item->>'price')::numeric) as amount,
         count(*) as count
  from tx
  cross join lateral jsonb_array_elements(coalesce(tx.items, '[]'::jsonb)) as item
  where coalesce(item->>'name', '') <> ''
  group by 1
),
expense_categories as (
  select category, sum(amount) as amount, count(*) as invoices
  from ex group by 1
)
select jsonb_build_object(
  'totals', (
    select jsonb_build_object(
      'revenue',   coalesce(sum(total), 0),
      'invoices',  count(*),
      'delivered', count(*) filter (where coalesce(is_completed, true)),
      'clients',   count(distinct client_id)
    ) from tx
  ),
  'daily', coalesce(
    (select jsonb_agg(jsonb_build_object('date', d, 'revenue', revenue, 'invoices', invoices) order by d)
     from daily),
    '[]'::jsonb
  ),
  'expenses', jsonb_build_object(
    'total', coalesce((select sum(amount) from ex), 0),
    'by_category', coalesce(
      (select jsonb_agg(jsonb_build_object('category', category, 'amount', amount, 'invoices', invoices) order by amount desc)
       from expense_categories),
      '[]'::jsonb
    )
  ),
  'payments', coalesce(
    (select jsonb_agg(jsonb_build_object('method', method, 'amount', amount, 'invoices', invoices) order by amount desc)
     from payments),
    '[]'::jsonb
  ),
  'staff', coalesce(
    (select jsonb_agg(jsonb_build_object('name', name, 'amount', amount, 'invoices', invoices) order by amount desc)
     from staff),
    '[]'::jsonb
  ),
  'services', coalesce(
    (select jsonb_agg(jsonb_build_object('name', name, 'amount', amount, 'count', count) order by amount desc)
     from services),
    '[]'::jsonb
  ),
  'hours', coalesce(
    (select jsonb_agg(jsonb_build_object('dow', dow, 'hour', hour, 'invoices', invoices, 'revenue', revenue) order by dow, hour)
     from hours),
    '[]'::jsonb
  )
);
$$;

grant execute on function public.analytics_summary(uuid, date, date) to authenticated;

-- Check it before flipping the flag in the app:
-- select jsonb_pretty(public.analytics_summary(
--   '00000000-0000-0000-0000-000000000000'::uuid, -- your clinic_id
--   current_date - 30,
--   current_date
-- ));

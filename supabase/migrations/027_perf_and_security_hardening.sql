-- =====================================================================
-- 027_perf_and_security_hardening.sql
-- 1. Resolve DB-level Supabase Security Advisors:
--    - Lock search_path on public.set_updated_at()
--    - Move pg_trgm extension from public -> extensions
--    - Revoke EXECUTE on public.rls_auto_enable() from public/anon/authenticated
--    - Move SECURITY DEFINER RLS helpers (is_super_admin, my_outlet_id)
--      from public -> private schema (revoked from public/anon)
--    - Update get_tiktok_monitoring, get_bundling_report, and
--      get_product_statement_report to reference private.* helpers
-- 2. Optimize slow RPCs & eliminate temp disk spill (work_mem = 2184kB):
--    - Partial index idx_survey_responses_other_examples
--    - Lean single-pass get_survey_report
--    - Search-precomputed, single-pass get_transaction_order_page &
--      get_transactions_summary (no correlated EXISTS)
--    - Narrow order-aggregated get_dashboard_summary (no current_range_tx
--      or wide current_tx spill, single variant pass, direct fake scan)
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1. SECURITY HARDENING
-- ---------------------------------------------------------------------

alter function public.set_updated_at() set search_path = '';

do $$
begin
  if exists (
    select 1
    from pg_extension e
    join pg_namespace n on n.oid = e.extnamespace
    where e.extname = 'pg_trgm'
      and n.nspname = 'public'
  ) then
    alter extension pg_trgm set schema extensions;
  end if;
end $$;

do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'rls_auto_enable'
      and pg_get_function_identity_arguments(p.oid) = ''
  ) then
    revoke all on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

do $$
begin
  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'is_super_admin'
      and pg_get_function_identity_arguments(p.oid) = ''
  ) then
    alter function public.is_super_admin() set schema private;
  end if;

  if exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'my_outlet_id'
      and pg_get_function_identity_arguments(p.oid) = ''
  ) then
    alter function public.my_outlet_id() set schema private;
  end if;
end $$;

revoke all on function private.is_super_admin() from public, anon;
grant execute on function private.is_super_admin() to authenticated, service_role;

revoke all on function private.my_outlet_id() from public, anon;
grant execute on function private.my_outlet_id() to authenticated, service_role;

-- Update RPCs that explicitly referenced public.is_super_admin() / public.my_outlet_id()

create or replace function public.get_tiktok_monitoring(
  p_from date,
  p_to date,
  p_outlet uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_is_admin boolean := private.is_super_admin();
  v_outlet uuid := case when v_is_admin then p_outlet else private.my_outlet_id() end;
  v_today_wib date := (timezone('Asia/Jakarta', now()))::date;
  v_from date := least(p_from, p_to);
  v_to date := greatest(p_from, p_to);
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized';
  end if;

  if not v_is_admin and v_outlet is null then
    return jsonb_build_object(
      'todayWib', v_today_wib::text,
      'summary', jsonb_build_object(
        'totalUploads', 0,
        'totalOutlets', 0,
        'activeOutlets', 0,
        'warningOutlets', 0,
        'staleOutlets', 0,
        'totalAccounts', 0,
        'activeAccounts', 0,
        'warningAccounts', 0,
        'staleAccounts', 0,
        'totalActiveEditors', 0,
        'zeroContentEditorsCount', 0
      ),
      'outletRadar', '[]'::jsonb,
      'zeroContentEditors', '[]'::jsonb,
      'editorLeaderboard', '[]'::jsonb,
      'outletLeaderboard', '[]'::jsonb
    );
  end if;

  with
  scoped_outlets as (
    select o.id, o.name
    from public.outlets o
    where v_outlet is null or o.id = v_outlet
  ),
  scoped_accounts as (
    select
      a.id,
      a.outlet_id,
      a.username,
      a.display_name,
      a.account_url
    from public.tiktok_accounts a
    join scoped_outlets o on o.id = a.outlet_id
    where a.is_active = true
  ),
  scoped_editors as (
    select
      e.id,
      e.outlet_id,
      e.name,
      e.is_active
    from public.tiktok_editors e
    join scoped_outlets o on o.id = e.outlet_id
  ),
  period_logs as (
    select
      l.id,
      l.outlet_id,
      l.tiktok_account_id,
      l.editor_id,
      l.uploaded_at,
      l.upload_date
    from public.tiktok_content_logs l
    join scoped_outlets o on o.id = l.outlet_id
    where l.upload_date >= v_from
      and l.upload_date <= v_to
  ),
  account_period as (
    select
      tiktok_account_id,
      count(*)::integer as uploads_in_period
    from period_logs
    group by tiktok_account_id
  ),
  outlet_period as (
    select
      outlet_id,
      count(*)::integer as uploads_in_period,
      count(distinct editor_id)::integer as active_editors_in_period,
      count(distinct upload_date)::integer as active_days
    from period_logs
    group by outlet_id
  ),
  editor_period as (
    select
      editor_id,
      count(*)::integer as uploads_in_period,
      count(distinct upload_date)::integer as active_days,
      count(distinct tiktok_account_id)::integer as accounts_contributed
    from period_logs
    group by editor_id
  ),
  account_last as (
    select distinct on (l.tiktok_account_id)
      l.tiktok_account_id,
      l.uploaded_at as last_uploaded_at,
      l.upload_date as last_upload_date,
      l.video_url as last_video_url,
      e.name as last_editor_name
    from public.tiktok_content_logs l
    join scoped_outlets o on o.id = l.outlet_id
    left join public.tiktok_editors e on e.id = l.editor_id
    order by l.tiktok_account_id, l.uploaded_at desc, l.created_at desc
  ),
  outlet_last as (
    select distinct on (l.outlet_id)
      l.outlet_id,
      l.uploaded_at as last_uploaded_at,
      l.upload_date as last_upload_date,
      l.video_url as last_video_url,
      e.name as last_editor_name,
      a.username as last_account_username
    from public.tiktok_content_logs l
    join scoped_outlets o on o.id = l.outlet_id
    left join public.tiktok_editors e on e.id = l.editor_id
    left join public.tiktok_accounts a on a.id = l.tiktok_account_id
    order by l.outlet_id, l.uploaded_at desc, l.created_at desc
  ),
  editor_last as (
    select distinct on (l.editor_id)
      l.editor_id,
      l.uploaded_at as last_uploaded_at,
      l.upload_date as last_upload_date
    from public.tiktok_content_logs l
    join scoped_outlets o on o.id = l.outlet_id
    order by l.editor_id, l.uploaded_at desc, l.created_at desc
  ),
  account_radar as (
    select
      sa.id as account_id,
      sa.outlet_id,
      sa.username,
      sa.display_name,
      sa.account_url,
      coalesce(ap.uploads_in_period, 0) as uploads_in_period,
      al.last_uploaded_at,
      al.last_upload_date,
      case
        when al.last_upload_date is not null then greatest(0, (v_today_wib - al.last_upload_date))::integer
        else null
      end as days_since_last_upload,
      case
        when al.last_upload_date is null or (v_today_wib - al.last_upload_date) > 5 then 'stale'
        when (v_today_wib - al.last_upload_date) >= 3 then 'warning'
        else 'active'
      end as status,
      al.last_editor_name,
      al.last_video_url
    from scoped_accounts sa
    left join account_period ap on ap.tiktok_account_id = sa.id
    left join account_last al on al.tiktok_account_id = sa.id
  ),
  accounts_by_outlet as (
    select
      ar.outlet_id,
      count(*)::integer as account_count,
      jsonb_agg(
        jsonb_build_object(
          'accountId', ar.account_id,
          'username', ar.username,
          'displayName', ar.display_name,
          'accountUrl', ar.account_url,
          'uploadsInPeriod', ar.uploads_in_period,
          'lastUploadedAt', ar.last_uploaded_at,
          'lastUploadDate', ar.last_upload_date,
          'daysSinceLastUpload', ar.days_since_last_upload,
          'status', ar.status,
          'lastEditorName', ar.last_editor_name,
          'lastVideoUrl', ar.last_video_url
        )
        order by
          (ar.last_upload_date is not null) asc,
          ar.last_upload_date asc nulls first,
          ar.last_uploaded_at asc nulls first,
          ar.username asc
      ) as accounts
    from account_radar ar
    group by ar.outlet_id
  ),
  active_editor_counts as (
    select
      outlet_id,
      count(*)::integer as total_active_editors
    from scoped_editors
    where is_active = true
    group by outlet_id
  ),
  outlet_radar as (
    select
      so.id as outlet_id,
      so.name as outlet_name,
      coalesce(abo.account_count, 0) as account_count,
      coalesce(op.uploads_in_period, 0) as uploads_in_period,
      coalesce(op.active_editors_in_period, 0) as active_editors_in_period,
      coalesce(op.active_days, 0) as active_days,
      coalesce(aec.total_active_editors, 0) as total_active_editors,
      ol.last_uploaded_at,
      ol.last_upload_date,
      case
        when ol.last_upload_date is not null then greatest(0, (v_today_wib - ol.last_upload_date))::integer
        else null
      end as days_since_last_upload,
      case
        when ol.last_upload_date is null or (v_today_wib - ol.last_upload_date) > 5 then 'stale'
        when (v_today_wib - ol.last_upload_date) >= 3 then 'warning'
        else 'active'
      end as status,
      ol.last_editor_name,
      ol.last_account_username,
      ol.last_video_url,
      coalesce(abo.accounts, '[]'::jsonb) as accounts
    from scoped_outlets so
    left join accounts_by_outlet abo on abo.outlet_id = so.id
    left join outlet_period op on op.outlet_id = so.id
    left join outlet_last ol on ol.outlet_id = so.id
    left join active_editor_counts aec on aec.outlet_id = so.id
  ),
  zero_content_editors as (
    select
      se.id as editor_id,
      se.name as editor_name,
      se.outlet_id,
      so.name as outlet_name,
      el.last_uploaded_at,
      el.last_upload_date,
      case
        when el.last_upload_date is not null then greatest(0, (v_today_wib - el.last_upload_date))::integer
        else null
      end as days_since_last_upload
    from scoped_editors se
    join scoped_outlets so on so.id = se.outlet_id
    left join editor_period ep on ep.editor_id = se.id
    left join editor_last el on el.editor_id = se.id
    where se.is_active = true
      and coalesce(ep.uploads_in_period, 0) = 0
  ),
  editor_leaderboard as (
    select
      se.id as editor_id,
      se.name as editor_name,
      se.outlet_id,
      so.name as outlet_name,
      se.is_active,
      ep.uploads_in_period,
      ep.active_days,
      ep.accounts_contributed,
      el.last_uploaded_at,
      el.last_upload_date
    from editor_period ep
    join scoped_editors se on se.id = ep.editor_id
    join scoped_outlets so on so.id = se.outlet_id
    left join editor_last el on el.editor_id = se.id
    where ep.uploads_in_period > 0
  )
  select jsonb_build_object(
    'todayWib', v_today_wib::text,
    'summary', jsonb_build_object(
      'totalUploads', coalesce((select count(*)::integer from period_logs), 0),
      'totalOutlets', coalesce((select count(*)::integer from outlet_radar), 0),
      'activeOutlets', coalesce((select count(*)::integer from outlet_radar where status = 'active'), 0),
      'warningOutlets', coalesce((select count(*)::integer from outlet_radar where status = 'warning'), 0),
      'staleOutlets', coalesce((select count(*)::integer from outlet_radar where status = 'stale'), 0),
      'totalAccounts', coalesce((select count(*)::integer from account_radar), 0),
      'activeAccounts', coalesce((select count(*)::integer from account_radar where status = 'active'), 0),
      'warningAccounts', coalesce((select count(*)::integer from account_radar where status = 'warning'), 0),
      'staleAccounts', coalesce((select count(*)::integer from account_radar where status = 'stale'), 0),
      'totalActiveEditors', coalesce((select count(*)::integer from scoped_editors where is_active = true), 0),
      'zeroContentEditorsCount', coalesce((select count(*)::integer from zero_content_editors), 0)
    ),
    'outletRadar', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'outletId', r.outlet_id,
          'outletName', r.outlet_name,
          'accountCount', r.account_count,
          'uploadsInPeriod', r.uploads_in_period,
          'lastUploadedAt', r.last_uploaded_at,
          'lastUploadDate', r.last_upload_date,
          'daysSinceLastUpload', r.days_since_last_upload,
          'status', r.status,
          'lastEditorName', r.last_editor_name,
          'lastAccountUsername', r.last_account_username,
          'lastVideoUrl', r.last_video_url,
          'accounts', r.accounts
        )
        order by
          (r.last_upload_date is not null) asc,
          r.last_upload_date asc nulls first,
          r.last_uploaded_at asc nulls first,
          r.outlet_name asc
      )
      from outlet_radar r
    ), '[]'::jsonb),
    'zeroContentEditors', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'editorId', z.editor_id,
          'editorName', z.editor_name,
          'outletId', z.outlet_id,
          'outletName', z.outlet_name,
          'lastUploadedAt', z.last_uploaded_at,
          'lastUploadDate', z.last_upload_date,
          'daysSinceLastUpload', z.days_since_last_upload
        )
        order by
          (z.last_upload_date is not null) asc,
          z.last_upload_date asc nulls first,
          z.outlet_name asc,
          z.editor_name asc
      )
      from zero_content_editors z
    ), '[]'::jsonb),
    'editorLeaderboard', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'editorId', lb.editor_id,
          'editorName', lb.editor_name,
          'outletId', lb.outlet_id,
          'outletName', lb.outlet_name,
          'isActive', lb.is_active,
          'uploadsInPeriod', lb.uploads_in_period,
          'activeDays', lb.active_days,
          'accountsContributed', lb.accounts_contributed,
          'lastUploadedAt', lb.last_uploaded_at,
          'lastUploadDate', lb.last_upload_date
        )
        order by
          lb.uploads_in_period desc,
          lb.active_days desc,
          lb.last_uploaded_at desc nulls last,
          lb.editor_name asc
      )
      from editor_leaderboard lb
    ), '[]'::jsonb),
    'outletLeaderboard', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'outletId', olb.outlet_id,
          'outletName', olb.outlet_name,
          'accountCount', olb.account_count,
          'totalActiveEditors', olb.total_active_editors,
          'activeEditorsInPeriod', olb.active_editors_in_period,
          'uploadsInPeriod', olb.uploads_in_period,
          'activeDays', olb.active_days,
          'lastUploadedAt', olb.last_uploaded_at,
          'daysSinceLastUpload', olb.days_since_last_upload,
          'status', olb.status
        )
        order by
          olb.uploads_in_period desc,
          olb.active_editors_in_period desc,
          olb.outlet_name asc
      )
      from outlet_radar olb
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

grant execute on function public.get_tiktok_monitoring(date, date, uuid) to authenticated;

create or replace function public.get_bundling_report(
  p_from date,
  p_to date,
  p_outlet uuid default null,
  p_package uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_is_admin boolean := private.is_super_admin();
  v_outlet uuid := case when v_is_admin then p_outlet else private.my_outlet_id() end;
  v_from date := least(p_from, p_to);
  v_to date := greatest(p_from, p_to);
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized';
  end if;

  if not v_is_admin and v_outlet is null then
    return jsonb_build_object(
      'summary', jsonb_build_object(
        'totalEntries', 0,
        'totalQty', 0,
        'totalDiscount', 0,
        'activeOutletsCount', 0,
        'activeCashiersCount', 0
      ),
      'byCashier', '[]'::jsonb,
      'byOutlet', '[]'::jsonb,
      'byPackage', '[]'::jsonb
    );
  end if;

  with
  scoped_outlets as (
    select o.id, o.name
    from public.outlets o
    where v_outlet is null or o.id = v_outlet
  ),
  scoped_cashiers as (
    select
      c.id,
      c.outlet_id,
      c.name,
      c.is_active
    from public.bundling_cashiers c
    join scoped_outlets o on o.id = c.outlet_id
  ),
  filtered_sales as (
    select
      s.id,
      s.outlet_id,
      s.cashier_id,
      s.package_id,
      s.qty,
      s.total_discount,
      s.sold_at
    from public.bundling_sales s
    join scoped_outlets o on o.id = s.outlet_id
    where s.sale_date >= v_from
      and s.sale_date <= v_to
      and (p_package is null or s.package_id = p_package)
  ),
  cashier_pkg as (
    select
      fs.cashier_id,
      fs.package_id,
      coalesce(p.name, 'Paket dihapus') as package_name,
      sum(fs.qty)::integer as qty,
      sum(fs.total_discount)::numeric as total_discount
    from filtered_sales fs
    left join public.bundling_packages p on p.id = fs.package_id
    group by fs.cashier_id, fs.package_id, p.name
  ),
  cashier_pkg_agg as (
    select
      cp.cashier_id,
      jsonb_agg(
        jsonb_build_object(
          'packageId', cp.package_id,
          'packageName', cp.package_name,
          'qty', cp.qty,
          'totalDiscount', cp.total_discount
        )
        order by cp.qty desc, cp.package_name asc
      ) as package_breakdown
    from cashier_pkg cp
    group by cp.cashier_id
  ),
  cashier_agg as (
    select
      fs.cashier_id,
      count(*)::integer as entries_count,
      sum(fs.qty)::integer as total_qty,
      sum(fs.total_discount)::numeric as total_discount,
      max(fs.sold_at) as last_sold_at
    from filtered_sales fs
    group by fs.cashier_id
  ),
  cashier_rows as (
    select
      sc.id as cashier_id,
      sc.name as cashier_name,
      sc.outlet_id,
      so.name as outlet_name,
      sc.is_active,
      ca.entries_count,
      ca.total_qty,
      ca.total_discount,
      ca.last_sold_at,
      coalesce(cpa.package_breakdown, '[]'::jsonb) as package_breakdown
    from cashier_agg ca
    join scoped_cashiers sc on sc.id = ca.cashier_id
    join scoped_outlets so on so.id = sc.outlet_id
    left join cashier_pkg_agg cpa on cpa.cashier_id = ca.cashier_id
  ),
  outlet_pkg as (
    select
      fs.outlet_id,
      fs.package_id,
      coalesce(p.name, 'Paket dihapus') as package_name,
      sum(fs.qty)::integer as qty,
      sum(fs.total_discount)::numeric as total_discount
    from filtered_sales fs
    left join public.bundling_packages p on p.id = fs.package_id
    group by fs.outlet_id, fs.package_id, p.name
  ),
  outlet_pkg_agg as (
    select
      op.outlet_id,
      jsonb_agg(
        jsonb_build_object(
          'packageId', op.package_id,
          'packageName', op.package_name,
          'qty', op.qty,
          'totalDiscount', op.total_discount
        )
        order by op.qty desc, op.package_name asc
      ) as package_breakdown
    from outlet_pkg op
    group by op.outlet_id
  ),
  outlet_cashier_counts as (
    select
      outlet_id,
      count(*)::integer as total_active_cashiers
    from scoped_cashiers
    where is_active = true
    group by outlet_id
  ),
  outlet_agg as (
    select
      fs.outlet_id,
      count(*)::integer as entries_count,
      sum(fs.qty)::integer as total_qty,
      sum(fs.total_discount)::numeric as total_discount,
      count(distinct fs.cashier_id)::integer as active_cashiers_in_period,
      max(fs.sold_at) as last_sold_at
    from filtered_sales fs
    group by fs.outlet_id
  ),
  outlet_rows as (
    select
      so.id as outlet_id,
      so.name as outlet_name,
      coalesce(oa.entries_count, 0) as entries_count,
      coalesce(oa.total_qty, 0) as total_qty,
      coalesce(oa.total_discount, 0)::numeric as total_discount,
      coalesce(oa.active_cashiers_in_period, 0) as active_cashiers_in_period,
      coalesce(occ.total_active_cashiers, 0) as total_active_cashiers,
      oa.last_sold_at,
      coalesce(opa.package_breakdown, '[]'::jsonb) as package_breakdown
    from scoped_outlets so
    left join outlet_agg oa on oa.outlet_id = so.id
    left join outlet_cashier_counts occ on occ.outlet_id = so.id
    left join outlet_pkg_agg opa on opa.outlet_id = so.id
  ),
  package_agg as (
    select
      fs.package_id,
      count(*)::integer as entries_count,
      sum(fs.qty)::integer as total_qty,
      sum(fs.total_discount)::numeric as total_discount
    from filtered_sales fs
    group by fs.package_id
  ),
  package_rows as (
    select
      bp.id as package_id,
      bp.name as package_name,
      bp.discount_amount,
      bp.is_active,
      bp.sort_order,
      coalesce(pa.entries_count, 0) as entries_count,
      coalesce(pa.total_qty, 0) as total_qty,
      coalesce(pa.total_discount, 0)::numeric as total_discount
    from public.bundling_packages bp
    left join package_agg pa on pa.package_id = bp.id
    where (bp.is_active = true or pa.package_id is not null)
      and (p_package is null or bp.id = p_package)
  )
  select jsonb_build_object(
    'summary', jsonb_build_object(
      'totalEntries', coalesce((select count(*)::integer from filtered_sales), 0),
      'totalQty', coalesce((select sum(qty)::integer from filtered_sales), 0),
      'totalDiscount', coalesce((select sum(total_discount)::numeric from filtered_sales), 0),
      'activeOutletsCount', coalesce((select count(distinct outlet_id)::integer from filtered_sales), 0),
      'activeCashiersCount', coalesce((select count(distinct cashier_id)::integer from filtered_sales), 0)
    ),
    'byCashier', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'cashierId', cr.cashier_id,
          'cashierName', cr.cashier_name,
          'outletId', cr.outlet_id,
          'outletName', cr.outlet_name,
          'isActive', cr.is_active,
          'entriesCount', cr.entries_count,
          'totalQty', cr.total_qty,
          'totalDiscount', cr.total_discount,
          'lastSoldAt', cr.last_sold_at,
          'packageBreakdown', cr.package_breakdown
        )
        order by
          cr.total_qty desc,
          cr.total_discount desc,
          cr.cashier_name asc
      )
      from cashier_rows cr
    ), '[]'::jsonb),
    'byOutlet', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'outletId', ot.outlet_id,
          'outletName', ot.outlet_name,
          'entriesCount', ot.entries_count,
          'totalQty', ot.total_qty,
          'totalDiscount', ot.total_discount,
          'activeCashiersInPeriod', ot.active_cashiers_in_period,
          'totalActiveCashiers', ot.total_active_cashiers,
          'lastSoldAt', ot.last_sold_at,
          'packageBreakdown', ot.package_breakdown
        )
        order by
          ot.total_qty desc,
          ot.total_discount desc,
          ot.outlet_name asc
      )
      from outlet_rows ot
    ), '[]'::jsonb),
    'byPackage', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'packageId', pr.package_id,
          'packageName', pr.package_name,
          'discountAmount', pr.discount_amount,
          'isActive', pr.is_active,
          'entriesCount', pr.entries_count,
          'totalQty', pr.total_qty,
          'totalDiscount', pr.total_discount
        )
        order by
          pr.total_qty desc,
          pr.total_discount desc,
          pr.sort_order asc,
          pr.package_name asc
      )
      from package_rows pr
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

grant execute on function public.get_bundling_report(date, date, uuid, uuid) to authenticated;

create or replace function public.get_product_statement_report(
  p_from date,
  p_to date,
  p_outlet uuid default null,
  p_category uuid default null,
  p_status text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_is_admin boolean := private.is_super_admin();
  v_outlet uuid := case when v_is_admin then p_outlet else private.my_outlet_id() end;
  v_from date := least(p_from, p_to);
  v_to date := greatest(p_from, p_to);
  v_status text := case
    when p_status in ('pending_spv', 'approved', 'rejected') then p_status
    else null
  end;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Unauthorized';
  end if;

  if not v_is_admin and v_outlet is null then
    return jsonb_build_object(
      'summary', jsonb_build_object(
        'totalStatements', 0,
        'pendingCount', 0,
        'approvedCount', 0,
        'rejectedCount', 0,
        'totalQty', 0,
        'totalEstimatedHpp', 0
      ),
      'byOutlet', '[]'::jsonb,
      'byCategory', '[]'::jsonb,
      'byProduct', '[]'::jsonb
    );
  end if;

  with
  filtered_statements as (
    select
      s.id,
      s.outlet_id,
      coalesce(o.name, '-') as outlet_name,
      s.category_id,
      coalesce(c.name, 'Tanpa Kategori') as category_name,
      coalesce(c.color, '#64748b') as category_color,
      s.status
    from public.product_statements s
    left join public.outlets o on o.id = s.outlet_id
    left join public.product_statement_categories c on c.id = s.category_id
    where s.statement_date >= v_from
      and s.statement_date <= v_to
      and (v_outlet is null or s.outlet_id = v_outlet)
      and (p_category is null or s.category_id = p_category)
      and (v_status is null or s.status = v_status)
  ),
  statement_item_totals as (
    select
      i.statement_id,
      coalesce(sum(i.qty), 0)::integer as total_qty,
      coalesce(sum(i.total_hpp), 0)::numeric as total_hpp
    from public.product_statement_items i
    join filtered_statements fs on fs.id = i.statement_id
    group by i.statement_id
  ),
  summary_agg as (
    select
      count(*)::integer as total_statements,
      count(*) filter (where fs.status = 'pending_spv')::integer as pending_count,
      count(*) filter (where fs.status = 'approved')::integer as approved_count,
      count(*) filter (where fs.status = 'rejected')::integer as rejected_count,
      coalesce(sum(sit.total_qty), 0)::integer as total_qty,
      case
        when v_is_admin then coalesce(sum(sit.total_hpp), 0)::numeric
        else 0::numeric
      end as total_estimated_hpp
    from filtered_statements fs
    left join statement_item_totals sit on sit.statement_id = fs.id
  ),
  outlet_agg as (
    select
      fs.outlet_id,
      fs.outlet_name,
      count(*)::integer as statements_count,
      count(*) filter (where fs.status = 'pending_spv')::integer as pending_count,
      count(*) filter (where fs.status = 'approved')::integer as approved_count,
      count(*) filter (where fs.status = 'rejected')::integer as rejected_count,
      coalesce(sum(sit.total_qty), 0)::integer as total_qty,
      case
        when v_is_admin then coalesce(sum(sit.total_hpp), 0)::numeric
        else 0::numeric
      end as total_estimated_hpp
    from filtered_statements fs
    left join statement_item_totals sit on sit.statement_id = fs.id
    group by fs.outlet_id, fs.outlet_name
  ),
  category_agg as (
    select
      fs.category_id,
      fs.category_name,
      fs.category_color,
      count(*)::integer as statements_count,
      coalesce(sum(sit.total_qty), 0)::integer as total_qty,
      case
        when v_is_admin then coalesce(sum(sit.total_hpp), 0)::numeric
        else 0::numeric
      end as total_estimated_hpp
    from filtered_statements fs
    left join statement_item_totals sit on sit.statement_id = fs.id
    group by fs.category_id, fs.category_name, fs.category_color
  ),
  product_agg as (
    select
      lower(btrim(i.product_name)) as product_key,
      max(btrim(i.product_name)) as product_name,
      count(distinct i.statement_id)::integer as statements_count,
      coalesce(sum(i.qty), 0)::integer as total_qty,
      case
        when v_is_admin then coalesce(sum(i.total_hpp), 0)::numeric
        else 0::numeric
      end as total_estimated_hpp
    from public.product_statement_items i
    join filtered_statements fs on fs.id = i.statement_id
    group by lower(btrim(i.product_name))
  )
  select jsonb_build_object(
    'summary', (
      select jsonb_build_object(
        'totalStatements', s.total_statements,
        'pendingCount', s.pending_count,
        'approvedCount', s.approved_count,
        'rejectedCount', s.rejected_count,
        'totalQty', s.total_qty,
        'totalEstimatedHpp', s.total_estimated_hpp
      )
      from summary_agg s
    ),
    'byOutlet', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'outletId', o.outlet_id,
          'outletName', o.outlet_name,
          'statementsCount', o.statements_count,
          'pendingCount', o.pending_count,
          'approvedCount', o.approved_count,
          'rejectedCount', o.rejected_count,
          'totalQty', o.total_qty,
          'totalEstimatedHpp', o.total_estimated_hpp
        )
        order by o.total_qty desc, o.statements_count desc, o.outlet_name asc
      )
      from outlet_agg o
    ), '[]'::jsonb),
    'byCategory', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'categoryId', c.category_id,
          'categoryName', c.category_name,
          'categoryColor', c.category_color,
          'statementsCount', c.statements_count,
          'totalQty', c.total_qty,
          'totalEstimatedHpp', c.total_estimated_hpp
        )
        order by c.statements_count desc, c.total_qty desc, c.category_name asc
      )
      from category_agg c
    ), '[]'::jsonb),
    'byProduct', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'productName', p.product_name,
          'statementsCount', p.statements_count,
          'totalQty', p.total_qty,
          'totalEstimatedHpp', p.total_estimated_hpp
        )
        order by p.total_qty desc, p.statements_count desc, p.product_name asc
      )
      from (select * from product_agg order by total_qty desc, statements_count desc, product_name asc limit 50) p
    ), '[]'::jsonb)
  ) into v_result;

  return v_result;
end;
$$;

grant execute on function public.get_product_statement_report(date, date, uuid, uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. RPC & INDEX PERFORMANCE OPTIMIZATIONS
-- ---------------------------------------------------------------------

create index if not exists idx_survey_responses_other_examples
  on public.survey_responses (response_date desc, created_at desc)
  where answer_id is null and other_text is not null and other_text <> '';

create or replace function public.get_survey_report(
  p_from date,
  p_to date,
  p_outlet uuid default null
)
returns jsonb
language sql
stable
set search_path = public
as $$
with base_counts as (
  select
    r.question_id,
    r.answer_id,
    r.outlet_id,
    count(*)::integer as cnt
  from public.survey_responses r
  where r.response_date >= p_from
    and r.response_date <= p_to
    and (p_outlet is null or r.outlet_id = p_outlet)
  group by r.question_id, r.answer_id, r.outlet_id
),
question_totals as (
  select
    question_id,
    sum(cnt)::integer as total
  from base_counts
  group by question_id
),
answer_counts as (
  select
    question_id,
    answer_id,
    sum(cnt)::integer as cnt
  from base_counts
  group by question_id, answer_id
),
other_examples_ranked as (
  select
    r.question_id,
    r.other_text,
    row_number() over (
      partition by r.question_id
      order by r.response_date desc, r.created_at desc
    ) as rn
  from public.survey_responses r
  where r.answer_id is null
    and r.other_text is not null
    and r.other_text <> ''
    and r.response_date >= p_from
    and r.response_date <= p_to
    and (p_outlet is null or r.outlet_id = p_outlet)
),
other_examples as (
  select
    question_id,
    jsonb_agg(other_text order by rn) as examples
  from other_examples_ranked
  where rn <= 5
  group by question_id
),
answers_by_question as (
  select
    ac.question_id,
    jsonb_agg(
      jsonb_build_object(
        'label',
          case
            when ac.answer_id is not null then coalesce(a.label, 'Jawaban dihapus')
            else 'Lainnya'
          end,
        'count', ac.cnt,
        'examples',
          case
            when ac.answer_id is null then coalesce(oe.examples, '[]'::jsonb)
            else '[]'::jsonb
          end
      )
      order by ac.cnt desc
    ) as answers
  from answer_counts ac
  left join public.survey_answers a on a.id = ac.answer_id
  left join other_examples oe on oe.question_id = ac.question_id
  group by ac.question_id
),
groups_agg as (
  select
    coalesce(q.question_text, 'Pertanyaan tidak ditemukan') as question,
    qt.total,
    coalesce(abq.answers, '[]'::jsonb) as answers
  from question_totals qt
  left join public.survey_questions q on q.id = qt.question_id
  left join answers_by_question abq on abq.question_id = qt.question_id
),
outlet_agg as (
  select
    outlet_id,
    sum(cnt)::integer as cnt
  from base_counts
  group by outlet_id
),
outlet_counts_agg as (
  select
    oa.outlet_id as "outletId",
    coalesce(o.name, 'Outlet dihapus') as "outletName",
    oa.cnt as count
  from outlet_agg oa
  left join public.outlets o on o.id = oa.outlet_id
)
select jsonb_build_object(
  'totalResponses', coalesce((select sum(cnt)::integer from base_counts), 0),
  'groups', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'question', g.question,
        'total', g.total,
        'answers', g.answers
      )
      order by g.total desc
    )
    from groups_agg g
  ), '[]'::jsonb),
  'outletCounts', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'outletId', oc."outletId",
        'outletName', oc."outletName",
        'count', oc.count
      )
      order by oc.count desc
    )
    from outlet_counts_agg oc
  ), '[]'::jsonb)
);
$$;

create or replace function public.get_transactions_summary(
  p_from date,
  p_to date,
  p_outlet uuid default null,
  p_merchant uuid default null,
  p_variant uuid default null,
  p_q text default null,
  p_is_fake text default 'all'
)
returns jsonb
language sql
stable
set search_path = public
as $$
with search_ctx as (
  select
    nullif(trim(coalesce(p_q, '')), '') as q_clean,
    case
      when nullif(trim(coalesce(p_q, '')), '') is not null then
        coalesce((select array_agg(o.id) from public.outlets o where o.name ilike '%' || trim(p_q) || '%'), '{}'::uuid[])
      else '{}'::uuid[]
    end as outlet_ids,
    case
      when nullif(trim(coalesce(p_q, '')), '') is not null then
        coalesce((select array_agg(m.id) from public.food_merchants m where m.name ilike '%' || trim(p_q) || '%'), '{}'::uuid[])
      else '{}'::uuid[]
    end as merchant_ids,
    case
      when nullif(trim(coalesce(p_q, '')), '') is not null then
        coalesce((select array_agg(v.id) from public.product_variants v where v.name ilike '%' || trim(p_q) || '%'), '{}'::uuid[])
      else '{}'::uuid[]
    end as variant_ids
)
select jsonb_build_object(
  'orderCount', count(distinct t.order_id),
  'qty', coalesce(sum(t.qty::numeric), 0),
  'gross', coalesce(sum(t.qty::numeric * t.initial_price::numeric), 0),
  'fee', coalesce(sum(t.deduction_fee::numeric), 0),
  'net', coalesce(sum(t.net_profit::numeric), 0),
  'hpp', coalesce(sum(t.total_hpp::numeric), 0),
  'cleanProfit', coalesce(sum(t.net_profit::numeric), 0) - coalesce(sum(t.total_hpp::numeric), 0)
)
from public.transactions t
cross join search_ctx sc
where t.transaction_date >= (p_from::text || ' 00:00:00+07')::timestamptz
  and t.transaction_date <= (p_to::text || ' 23:59:59.999+07')::timestamptz
  and (p_outlet is null or t.outlet_id = p_outlet)
  and (p_merchant is null or t.food_merchant_id = p_merchant)
  and (p_variant is null or t.product_variant_id = p_variant)
  and (
    p_is_fake = 'all'
    or (p_is_fake = 'fake' and t.is_fake = true)
    or (p_is_fake = 'normal' and t.is_fake = false)
  )
  and (
    sc.q_clean is null
    or t.order_number ilike '%' || sc.q_clean || '%'
    or t.outlet_id = any(sc.outlet_ids)
    or t.food_merchant_id = any(sc.merchant_ids)
    or t.product_variant_id = any(sc.variant_ids)
  );
$$;

create or replace function public.get_transaction_order_page(
  p_from date,
  p_to date,
  p_outlet uuid default null,
  p_merchant uuid default null,
  p_variant uuid default null,
  p_q text default null,
  p_offset integer default 0,
  p_limit integer default 12,
  p_is_fake text default 'all'
)
returns jsonb
language sql
stable
set search_path = public
as $$
with params as (
  select
    greatest(coalesce(p_offset, 0), 0) as off,
    least(greatest(coalesce(p_limit, 12), 0), 48) as lim
),
search_ctx as (
  select
    nullif(trim(coalesce(p_q, '')), '') as q_clean,
    case
      when nullif(trim(coalesce(p_q, '')), '') is not null then
        coalesce((select array_agg(o.id) from public.outlets o where o.name ilike '%' || trim(p_q) || '%'), '{}'::uuid[])
      else '{}'::uuid[]
    end as outlet_ids,
    case
      when nullif(trim(coalesce(p_q, '')), '') is not null then
        coalesce((select array_agg(m.id) from public.food_merchants m where m.name ilike '%' || trim(p_q) || '%'), '{}'::uuid[])
      else '{}'::uuid[]
    end as merchant_ids,
    case
      when nullif(trim(coalesce(p_q, '')), '') is not null then
        coalesce((select array_agg(v.id) from public.product_variants v where v.name ilike '%' || trim(p_q) || '%'), '{}'::uuid[])
      else '{}'::uuid[]
    end as variant_ids
),
order_totals as (
  select
    t.order_id,
    max(t.transaction_date) as sort_date,
    max(t.order_number) as order_number,
    bool_or(t.is_fake) as is_fake,
    sum(t.qty::numeric) as qty,
    sum(t.qty::numeric * t.initial_price::numeric) as gross,
    sum(t.deduction_fee::numeric) as fee,
    sum(t.net_profit::numeric) as net,
    sum(t.company_expense) as company_expense
  from public.transactions t
  cross join search_ctx sc
  where t.transaction_date >= (p_from::text || ' 00:00:00+07')::timestamptz
    and t.transaction_date <= (p_to::text || ' 23:59:59.999+07')::timestamptz
    and (p_outlet is null or t.outlet_id = p_outlet)
    and (p_merchant is null or t.food_merchant_id = p_merchant)
    and (p_variant is null or t.product_variant_id = p_variant)
    and (
      p_is_fake = 'all'
      or (p_is_fake = 'fake' and t.is_fake = true)
      or (p_is_fake = 'normal' and t.is_fake = false)
    )
    and (
      sc.q_clean is null
      or t.order_number ilike '%' || sc.q_clean || '%'
      or t.outlet_id = any(sc.outlet_ids)
      or t.food_merchant_id = any(sc.merchant_ids)
      or t.product_variant_id = any(sc.variant_ids)
    )
  group by t.order_id
),
paged_orders_plus_one as (
  select *
  from order_totals
  order by sort_date desc, order_id desc
  offset (select off from params)
  limit (select lim + 1 from params)
),
paged_orders as (
  select *
  from paged_orders_plus_one
  order by sort_date desc, order_id desc
  limit (select lim from params)
),
grouped as (
  select
    po.order_id::text as transaction_key,
    po.sort_date,
    po.order_number,
    max(coalesce(o.name, '')) as outlet_name,
    max(coalesce(m.name, '')) as merchant_name,
    max(m.color) as merchant_color,
    po.is_fake,
    po.company_expense,
    po.qty,
    po.gross,
    po.fee,
    po.net,
    jsonb_agg(
      jsonb_build_object(
        'id', tx.id,
        'order_id', tx.order_id,
        'order_number', tx.order_number,
        'transaction_date', tx.transaction_date,
        'qty', tx.qty::numeric,
        'initial_price', tx.initial_price::numeric,
        'deduction_fee', tx.deduction_fee::numeric,
        'net_profit', tx.net_profit::numeric,
        'total_hpp', tx.total_hpp::numeric,
        'is_fake', tx.is_fake,
        'company_expense', tx.company_expense,
        'outlet_id', tx.outlet_id,
        'food_merchant_id', tx.food_merchant_id,
        'product_variant_id', tx.product_variant_id,
        'outlets', jsonb_build_object('name', coalesce(o.name, '')),
        'food_merchants', jsonb_build_object(
          'name', coalesce(m.name, ''),
          'color', m.color
        ),
        'product_variants', jsonb_build_object('name', coalesce(v.name, ''))
      )
      order by tx.transaction_date desc, tx.id desc
    ) as rows
  from paged_orders po
  join public.transactions tx on tx.order_id = po.order_id
  cross join search_ctx sc
  left join public.outlets o on o.id = tx.outlet_id
  left join public.food_merchants m on m.id = tx.food_merchant_id
  left join public.product_variants v on v.id = tx.product_variant_id
  where tx.transaction_date >= (p_from::text || ' 00:00:00+07')::timestamptz
    and tx.transaction_date <= (p_to::text || ' 23:59:59.999+07')::timestamptz
    and (p_outlet is null or tx.outlet_id = p_outlet)
    and (p_merchant is null or tx.food_merchant_id = p_merchant)
    and (p_variant is null or tx.product_variant_id = p_variant)
    and (
      p_is_fake = 'all'
      or (p_is_fake = 'fake' and tx.is_fake = true)
      or (p_is_fake = 'normal' and tx.is_fake = false)
    )
    and (
      sc.q_clean is null
      or tx.order_number ilike '%' || sc.q_clean || '%'
      or tx.outlet_id = any(sc.outlet_ids)
      or tx.food_merchant_id = any(sc.merchant_ids)
      or tx.product_variant_id = any(sc.variant_ids)
    )
  group by
    po.order_id,
    po.sort_date,
    po.order_number,
    po.is_fake,
    po.company_expense,
    po.qty,
    po.gross,
    po.fee,
    po.net
)
select jsonb_build_object(
  'groups', coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'order_id', g.transaction_key,
          'orderNumber', g.order_number,
          'date', g.sort_date,
          'outlet', g.outlet_name,
          'merchant', g.merchant_name,
          'merchantColor', g.merchant_color,
          'is_fake', g.is_fake,
          'company_expense', g.company_expense,
          'qty', g.qty,
          'gross', g.gross,
          'fee', g.fee,
          'net', g.net,
          'rows', g.rows
        )
        order by g.sort_date desc, g.transaction_key desc
      )
      from grouped g
    ),
    '[]'::jsonb
  ),
  'nextOffset', (select off + lim from params),
  'hasMore', (select count(*) > (select lim from params) from paged_orders_plus_one)
);
$$;

create or replace function public.get_dashboard_summary(
  p_from date,
  p_to date,
  p_previous_from date,
  p_previous_to date,
  p_outlet uuid default null,
  p_merchant uuid default null,
  p_variant uuid default null
)
returns jsonb
language sql
stable
set search_path = public
as $$
with
fake_totals as (
  select
    coalesce(sum(t.company_expense::numeric), 0) as company_expense,
    coalesce(sum(t.net_profit::numeric), 0) as net,
    coalesce(sum(t.total_hpp::numeric), 0) as hpp,
    coalesce(sum(t.company_expense::numeric), 0)
      + coalesce(sum(t.total_hpp::numeric), 0)
      - coalesce(sum(t.net_profit::numeric), 0) as loss
  from public.transactions t
  where t.is_fake = true
    and t.transaction_date >= (p_from::text || ' 00:00:00+07')::timestamptz
    and t.transaction_date <= (p_to::text || ' 23:59:59.999+07')::timestamptz
    and (p_outlet is null or t.outlet_id = p_outlet)
    and (p_merchant is null or t.food_merchant_id = p_merchant)
    and (p_variant is null or t.product_variant_id = p_variant)
),
current_orders as (
  select
    t.order_id,
    t.outlet_id,
    t.food_merchant_id,
    ((t.transaction_date at time zone 'Asia/Jakarta')::date) as date_key,
    extract(hour from (t.transaction_date at time zone 'Asia/Jakarta'))::smallint as hour_key,
    (extract(isodow from (t.transaction_date at time zone 'Asia/Jakarta'))::smallint - 1)::smallint as dow_key,
    sum(t.qty::numeric) as qty,
    sum(t.qty::numeric * t.initial_price::numeric) as gross,
    sum(t.deduction_fee::numeric) as deduction_fee,
    sum(t.net_profit::numeric) as net_profit,
    sum(t.total_hpp::numeric) as total_hpp
  from public.transactions t
  where t.is_fake = false
    and t.transaction_date >= (p_from::text || ' 00:00:00+07')::timestamptz
    and t.transaction_date <= (p_to::text || ' 23:59:59.999+07')::timestamptz
    and (p_outlet is null or t.outlet_id = p_outlet)
    and (p_merchant is null or t.food_merchant_id = p_merchant)
    and (p_variant is null or t.product_variant_id = p_variant)
  group by
    t.order_id,
    t.outlet_id,
    t.food_merchant_id,
    ((t.transaction_date at time zone 'Asia/Jakarta')::date),
    extract(hour from (t.transaction_date at time zone 'Asia/Jakarta'))::smallint,
    (extract(isodow from (t.transaction_date at time zone 'Asia/Jakarta'))::smallint - 1)::smallint
),
variant_current as (
  select
    t.product_variant_id,
    sum(t.qty::numeric) as qty,
    sum(t.qty::numeric * t.initial_price::numeric) as gross,
    sum(t.net_profit::numeric) as net
  from public.transactions t
  where t.is_fake = false
    and t.transaction_date >= (p_from::text || ' 00:00:00+07')::timestamptz
    and t.transaction_date <= (p_to::text || ' 23:59:59.999+07')::timestamptz
    and (p_outlet is null or t.outlet_id = p_outlet)
    and (p_merchant is null or t.food_merchant_id = p_merchant)
    and (p_variant is null or t.product_variant_id = p_variant)
  group by t.product_variant_id
),
previous_tx_totals as (
  select
    coalesce(sum(t.qty::numeric * t.initial_price::numeric), 0) as gross,
    coalesce(sum(t.deduction_fee::numeric), 0) as fee,
    coalesce(sum(t.net_profit::numeric), 0) as net,
    coalesce(sum(t.total_hpp::numeric), 0) as hpp,
    coalesce(sum(t.qty::numeric), 0) as qty,
    count(distinct t.order_id)::numeric as transaction_count
  from public.transactions t
  where not (p_previous_from = date '1970-01-01' and p_previous_to = date '1970-01-01')
    and t.transaction_date >= (p_previous_from::text || ' 00:00:00+07')::timestamptz
    and t.transaction_date <= (p_previous_to::text || ' 23:59:59.999+07')::timestamptz
    and t.is_fake = false
    and (p_outlet is null or t.outlet_id = p_outlet)
    and (p_merchant is null or t.food_merchant_id = p_merchant)
    and (p_variant is null or t.product_variant_id = p_variant)
),
product_previous as (
  select
    t.product_variant_id as key,
    sum(t.qty::numeric) as value
  from public.transactions t
  where not (p_previous_from = date '1970-01-01' and p_previous_to = date '1970-01-01')
    and t.transaction_date >= (p_previous_from::text || ' 00:00:00+07')::timestamptz
    and t.transaction_date <= (p_previous_to::text || ' 23:59:59.999+07')::timestamptz
    and t.is_fake = false
    and (p_outlet is null or t.outlet_id = p_outlet)
    and (p_merchant is null or t.food_merchant_id = p_merchant)
    and (p_variant is null or t.product_variant_id = p_variant)
  group by t.product_variant_id
),
merchant_previous as (
  select
    t.food_merchant_id as key,
    sum(t.net_profit::numeric) - sum(t.total_hpp::numeric) as value
  from public.transactions t
  where not (p_previous_from = date '1970-01-01' and p_previous_to = date '1970-01-01')
    and t.transaction_date >= (p_previous_from::text || ' 00:00:00+07')::timestamptz
    and t.transaction_date <= (p_previous_to::text || ' 23:59:59.999+07')::timestamptz
    and t.is_fake = false
    and (p_outlet is null or t.outlet_id = p_outlet)
    and (p_merchant is null or t.food_merchant_id = p_merchant)
    and (p_variant is null or t.product_variant_id = p_variant)
  group by t.food_merchant_id
),
current_ad as (
  select
    a.cost_date::text as date_key,
    (extract(isodow from a.cost_date)::int - 1) as dow_key,
    a.outlet_id,
    a.food_merchant_id,
    a.amount::numeric as amount
  from public.daily_ad_costs a
  where p_variant is null
    and a.cost_date >= p_from
    and a.cost_date <= p_to
    and (p_outlet is null or a.outlet_id = p_outlet)
    and (p_merchant is null or a.food_merchant_id = p_merchant)
),
previous_ad_total as (
  select coalesce(sum(a.amount::numeric), 0) as total
  from public.daily_ad_costs a
  where p_variant is null
    and not (p_previous_from = date '1970-01-01' and p_previous_to = date '1970-01-01')
    and a.cost_date >= p_previous_from
    and a.cost_date <= p_previous_to
    and (p_outlet is null or a.outlet_id = p_outlet)
    and (p_merchant is null or a.food_merchant_id = p_merchant)
),
current_ad_total as (
  select coalesce(sum(amount), 0) as total from current_ad
),
current_tx_totals as (
  select
    coalesce(sum(gross), 0) as gross,
    coalesce(sum(deduction_fee), 0) as fee,
    coalesce(sum(net_profit), 0) as net,
    coalesce(sum(total_hpp), 0) as hpp,
    coalesce(sum(qty), 0) as qty,
    count(*)::numeric as transaction_count
  from current_orders
),
current_totals as (
  select
    t.gross,
    t.fee,
    case when t.gross > 0 then (t.fee / t.gross) * 100 else 0 end as fee_percent,
    t.net,
    t.hpp,
    ca.total as ad_cost,
    t.net - ca.total - t.hpp as clean_profit,
    t.qty,
    t.transaction_count,
    case when t.transaction_count > 0 then t.gross / t.transaction_count else 0 end as avg_gross,
    case when t.transaction_count > 0 then t.qty / t.transaction_count else 0 end as avg_qty,
    case when t.transaction_count > 0 then (t.net - t.hpp) / t.transaction_count else 0 end as avg_net
  from current_tx_totals t
  cross join current_ad_total ca
),
previous_totals as (
  select
    t.gross,
    t.fee,
    case when t.gross > 0 then (t.fee / t.gross) * 100 else 0 end as fee_percent,
    t.net,
    t.hpp,
    pa.total as ad_cost,
    t.net - pa.total - t.hpp as clean_profit,
    t.qty,
    t.transaction_count,
    case when t.transaction_count > 0 then t.gross / t.transaction_count else 0 end as avg_gross,
    case when t.transaction_count > 0 then t.qty / t.transaction_count else 0 end as avg_qty,
    case when t.transaction_count > 0 then (t.net - t.hpp) / t.transaction_count else 0 end as avg_net
  from previous_tx_totals t
  cross join previous_ad_total pa
),
comparison_rows as (
  select item.*
  from current_totals c
  cross join previous_totals p
  cross join lateral (
    values
      ('Omset', c.gross, p.gross, 'currency'),
      ('Net Profit', c.net, p.net, 'currency'),
      ('Profit Bersih', c.clean_profit, p.clean_profit, 'currency'),
      ('Qty', c.qty, p.qty, 'number'),
      ('Rata-rata Qty', c.avg_qty, p.avg_qty, 'number'),
      ('Transaksi', c.transaction_count, p.transaction_count, 'number')
  ) as item(label, current_value, previous_value, format)
),
daily_tx as (
  select
    date_key::text as date_key,
    sum(gross) as gross,
    sum(deduction_fee) as fee,
    sum(net_profit) as net,
    sum(total_hpp) as hpp
  from current_orders
  group by date_key
),
daily_ad as (
  select date_key, sum(amount) as ad_cost
  from current_ad
  group by date_key
),
daily as (
  select
    coalesce(t.date_key, a.date_key) as date,
    coalesce(t.gross, 0) as gross,
    coalesce(t.fee, 0) as fee,
    coalesce(t.net, 0) as net,
    coalesce(a.ad_cost, 0) as ad_cost,
    coalesce(t.net, 0) - coalesce(a.ad_cost, 0) - coalesce(t.hpp, 0) as clean_profit
  from daily_tx t
  full outer join daily_ad a on a.date_key = t.date_key
),
leaderboard_agg as (
  select product_variant_id, qty, gross, net
  from variant_current
  order by qty desc
  limit 10
),
leaderboard as (
  select
    coalesce(v.name, '-') as name,
    l.qty,
    l.gross,
    l.net
  from leaderboard_agg l
  left join public.product_variants v on v.id = l.product_variant_id
),
merchant_tx as (
  select
    food_merchant_id,
    sum(net_profit) as net,
    sum(total_hpp) as hpp
  from current_orders
  group by food_merchant_id
),
merchant_ad as (
  select
    food_merchant_id,
    sum(amount) as ad_cost
  from current_ad
  group by food_merchant_id
),
merchant_breakdown as (
  select
    coalesce(t.food_merchant_id, a.food_merchant_id) as id,
    coalesce(m.name, '-') as name,
    coalesce(t.net, 0) as net,
    coalesce(a.ad_cost, 0) as ad_cost,
    coalesce(t.net, 0) - coalesce(a.ad_cost, 0) - coalesce(t.hpp, 0) as clean_profit,
    m.color as color
  from merchant_tx t
  full outer join merchant_ad a on a.food_merchant_id = t.food_merchant_id
  left join public.food_merchants m on m.id = coalesce(t.food_merchant_id, a.food_merchant_id)
),
outlet_tx as (
  select
    outlet_id,
    sum(gross) as gross,
    sum(net_profit) as net,
    sum(qty) as qty,
    sum(total_hpp) as hpp,
    count(*)::numeric as transaction_count
  from current_orders
  group by outlet_id
),
outlet_ad as (
  select
    outlet_id,
    sum(amount) as ad_cost
  from current_ad
  group by outlet_id
),
outlet_breakdown as (
  select
    coalesce(t.outlet_id, a.outlet_id) as id,
    coalesce(o.name, '-') as name,
    coalesce(t.gross, 0) as gross,
    coalesce(t.net, 0) as net,
    coalesce(a.ad_cost, 0) as ad_cost,
    coalesce(t.net, 0) - coalesce(a.ad_cost, 0) - coalesce(t.hpp, 0) as clean_profit,
    coalesce(t.qty, 0) as qty,
    coalesce(t.transaction_count, 0) as transaction_count
  from outlet_tx t
  full outer join outlet_ad a on a.outlet_id = t.outlet_id
  left join public.outlets o on o.id = coalesce(t.outlet_id, a.outlet_id)
),
hourly_tx as (
  select
    hour_key::int as hour_key,
    sum(gross) as gross,
    sum(net_profit) as net,
    sum(qty) as qty,
    count(*)::numeric as transaction_count
  from current_orders
  group by hour_key
),
hourly as (
  select
    h.hour as hour,
    lpad(h.hour::text, 2, '0') || ':00' as label,
    coalesce(t.gross, 0) as gross,
    coalesce(t.net, 0) as net,
    coalesce(t.qty, 0) as qty,
    coalesce(t.transaction_count, 0) as transaction_count
  from generate_series(0, 23) as h(hour)
  left join hourly_tx t on t.hour_key = h.hour
),
dow_labels as (
  select * from (values
    (0, 'Senin'),
    (1, 'Selasa'),
    (2, 'Rabu'),
    (3, 'Kamis'),
    (4, 'Jumat'),
    (5, 'Sabtu'),
    (6, 'Minggu')
  ) as d(day_index, label)
),
dow_tx as (
  select
    dow_key::int as dow_key,
    sum(gross) as gross,
    sum(net_profit) as net,
    sum(total_hpp) as hpp,
    sum(qty) as qty,
    count(*)::numeric as transaction_count
  from current_orders
  group by dow_key
),
dow_ad as (
  select
    dow_key,
    sum(amount) as ad_cost
  from current_ad
  group by dow_key
),
day_of_week as (
  select
    d.day_index,
    d.label,
    coalesce(t.gross, 0) as gross,
    coalesce(t.net, 0) as net,
    coalesce(a.ad_cost, 0) as ad_cost,
    coalesce(t.net, 0) - coalesce(a.ad_cost, 0) - coalesce(t.hpp, 0) as clean_profit,
    coalesce(t.qty, 0) as qty,
    coalesce(t.transaction_count, 0) as transaction_count
  from dow_labels d
  left join dow_tx t on t.dow_key = d.day_index
  left join dow_ad a on a.dow_key = d.day_index
),
product_current as (
  select product_variant_id as key, qty as value
  from variant_current
),
product_declines_raw as (
  select
    coalesce(c.key, p.key) as variant_id,
    coalesce(c.value, 0) as current,
    coalesce(p.value, 0) as previous,
    coalesce(c.value, 0) - coalesce(p.value, 0) as delta
  from product_current c
  full outer join product_previous p on p.key = c.key
  where coalesce(c.value, 0) - coalesce(p.value, 0) < 0
    and coalesce(p.value, 0) > 0
  order by coalesce(c.value, 0) - coalesce(p.value, 0)
  limit 5
),
product_declines as (
  select
    r.variant_id::text as key,
    coalesce(v.name, '-') as name,
    r.current,
    r.previous,
    r.delta
  from product_declines_raw r
  left join public.product_variants v on v.id = r.variant_id
),
merchant_current as (
  select food_merchant_id as key, net - hpp as value
  from merchant_tx
),
merchant_declines_raw as (
  select
    coalesce(c.key, p.key) as merchant_id,
    coalesce(c.value, 0) as current,
    coalesce(p.value, 0) as previous,
    coalesce(c.value, 0) - coalesce(p.value, 0) as delta
  from merchant_current c
  full outer join merchant_previous p on p.key = c.key
  where coalesce(c.value, 0) - coalesce(p.value, 0) < 0
    and coalesce(p.value, 0) > 0
  order by coalesce(c.value, 0) - coalesce(p.value, 0)
  limit 5
),
merchant_declines as (
  select
    r.merchant_id::text as key,
    coalesce(m.name, '-') as name,
    r.current,
    r.previous,
    r.delta
  from merchant_declines_raw r
  left join public.food_merchants m on m.id = r.merchant_id
),
merchant_increases_raw as (
  select
    coalesce(c.key, p.key) as merchant_id,
    coalesce(c.value, 0) as current,
    coalesce(p.value, 0) as previous,
    coalesce(c.value, 0) - coalesce(p.value, 0) as delta
  from merchant_current c
  full outer join merchant_previous p on p.key = c.key
  where coalesce(c.value, 0) - coalesce(p.value, 0) > 0
  order by coalesce(c.value, 0) - coalesce(p.value, 0) desc
  limit 5
),
merchant_increases as (
  select
    r.merchant_id::text as key,
    coalesce(m.name, '-') as name,
    r.current,
    r.previous,
    r.delta
  from merchant_increases_raw r
  left join public.food_merchants m on m.id = r.merchant_id
)
select jsonb_build_object(
  'totals', (
    select jsonb_build_object(
      'gross', gross,
      'fee', fee,
      'feePercent', fee_percent,
      'net', net,
      'adCost', ad_cost,
      'cleanProfit', clean_profit,
      'qty', qty,
      'transactionCount', transaction_count,
      'avgGross', avg_gross,
      'avgQty', avg_qty,
      'avgNet', avg_net
    )
    from current_totals
  ),
  'comparison', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'label', label,
        'current', current_value,
        'previous', previous_value,
        'delta', current_value - previous_value,
        'percentChange',
          case
            when previous_value <> 0 then ((current_value - previous_value) / abs(previous_value)) * 100
            when current_value > 0 then 100
            when current_value < 0 then -100
            else 0
          end,
        'format', format
      )
    )
    from comparison_rows
  ), '[]'::jsonb),
  'daily', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'date', date,
        'gross', gross,
        'fee', fee,
        'net', net,
        'adCost', ad_cost,
        'cleanProfit', clean_profit
      )
      order by date
    )
    from daily
  ), '[]'::jsonb),
  'leaderboard', coalesce((
    select jsonb_agg(
      jsonb_build_object('name', name, 'qty', qty, 'gross', gross, 'net', net)
      order by qty desc
    )
    from leaderboard
  ), '[]'::jsonb),
  'merchantBreakdown', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'name', name,
        'net', net,
        'adCost', ad_cost,
        'cleanProfit', clean_profit,
        'color', color
      )
      order by clean_profit desc
    )
    from merchant_breakdown
  ), '[]'::jsonb),
  'outletBreakdown', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'name', name,
        'gross', gross,
        'net', net,
        'adCost', ad_cost,
        'cleanProfit', clean_profit,
        'qty', qty,
        'transactionCount', transaction_count
      )
      order by clean_profit desc
    )
    from outlet_breakdown
  ), '[]'::jsonb),
  'hourly', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'hour', hour,
        'label', label,
        'gross', gross,
        'net', net,
        'qty', qty,
        'transactionCount', transaction_count
      )
      order by hour
    )
    from hourly
  ), '[]'::jsonb),
  'dayOfWeek', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'dayIndex', day_index,
        'label', label,
        'gross', gross,
        'net', net,
        'adCost', ad_cost,
        'cleanProfit', clean_profit,
        'qty', qty,
        'transactionCount', transaction_count
      )
      order by day_index
    )
    from day_of_week
  ), '[]'::jsonb),
  'productDeclines', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'key', key,
        'name', name,
        'current', current,
        'previous', previous,
        'delta', delta,
        'percentChange', case when previous > 0 then (delta / previous) * 100 else 0 end
      )
      order by delta
    )
    from product_declines
  ), '[]'::jsonb),
  'merchantDeclines', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'key', key,
        'name', name,
        'current', current,
        'previous', previous,
        'delta', delta,
        'percentChange', case when previous > 0 then (delta / previous) * 100 else 0 end
      )
      order by delta
    )
    from merchant_declines
  ), '[]'::jsonb),
  'merchantIncreases', coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'key', key,
        'name', name,
        'current', current,
        'previous', previous,
        'delta', delta,
        'percentChange', case when previous > 0 then (delta / previous) * 100 else 0 end
      )
      order by delta desc
    )
    from merchant_increases
  ), '[]'::jsonb),
  'insights', '[]'::jsonb,
  'fakeOrder', (
    select jsonb_build_object(
      'expense', company_expense,
      'net', net,
      'loss', loss
    )
    from fake_totals
  )
);
$$;

commit;

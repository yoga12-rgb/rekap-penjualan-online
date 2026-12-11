-- =====================================================================
-- 024_tiktok_account_url.sql
-- Tambah kolom account_url (link akun TikTok) pada tabel tiktok_accounts
-- dan ekspos field accountUrl di RPC get_tiktok_monitoring.
-- =====================================================================

alter table public.tiktok_accounts
  add column if not exists account_url text;

update public.tiktok_accounts
set account_url = 'https://www.tiktok.com/@' || username
where account_url is null or btrim(account_url) = '';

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
  v_is_admin boolean := public.is_super_admin();
  v_outlet uuid := case when v_is_admin then p_outlet else public.my_outlet_id() end;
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

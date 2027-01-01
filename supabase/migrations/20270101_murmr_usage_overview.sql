-- One read for an Insights screen that keeps no local copy of the dictations (the iPhone app).
-- Runs as the caller, so row-level security still limits it to their own rows.
--   devices: one entry per device that has dictated (same rule as desktop Db::usage_by_device); add them up for the totals
--   days:    [yyyymmdd, dictations] over all devices, oldest first, for the streak and the calendar
create or replace function murmr.usage_overview() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'devices', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', u.device_id, 'name', d.name, 'platform', d.platform,
               'dictations', u.dictations, 'words', u.words,
               'duration_ms', u.duration_ms, 'last_used_ms', u.last_used_ms)
             order by u.words desc, u.device_id)
      from (
        select t.device_id, count(*) as dictations, sum(t.word_count) as words,
               sum(t.duration_ms) as duration_ms, max(t.created_at) as last_used_ms
        from murmr.transcriptions t
        where t.user_id = (select auth.uid()) and not t.deleted
        group by t.device_id
      ) u
      left join murmr.devices d on d.user_id = (select auth.uid()) and d.id = u.device_id
    ), '[]'::jsonb),
    'days', coalesce((
      select jsonb_agg(jsonb_build_array(c.day, c.n) order by c.day)
      from (
        select k.key::bigint as day, sum(k.value) as n
        from murmr.device_counters k
        where k.user_id = (select auth.uid()) and k.kind = 'streak_day'
        group by k.key
        having sum(k.value) > 0
      ) c
    ), '[]'::jsonb)
  )
$$;

revoke all on function murmr.usage_overview() from public, anon;
grant execute on function murmr.usage_overview() to authenticated;

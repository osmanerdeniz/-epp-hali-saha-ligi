-- EPP V2.51 — privacy-minimal, per-calendar-day activity (Europe/Istanbul).
-- Reuses the app's existing non-exposed epp_presence schema. No event content,
-- page history, location, device details, exact times or session lengths stored.
create table epp_presence.usage_days (
  league_id uuid not null references public.leagues(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_day date not null,
  primary key (league_id,user_id,activity_day)
);
alter table epp_presence.usage_days enable row level security;
revoke all on epp_presence.usage_days from public, anon, authenticated;
create index usage_days_retention_idx on epp_presence.usage_days(activity_day);

create table epp_presence.usage_config (
  singleton boolean primary key default true check (singleton),
  started_on date not null default ((now() at time zone 'Europe/Istanbul')::date)
);
alter table epp_presence.usage_config enable row level security;
revoke all on epp_presence.usage_config from public, anon, authenticated;
insert into epp_presence.usage_config(singleton) values(true);

create function epp_presence.record_usage_day(p_league_id uuid)
returns date language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_day date := (now() at time zone 'Europe/Istanbul')::date;
begin
  if v_user is null or not exists (
    select 1 from public.players p where p.league_id=p_league_id
      and p.auth_user_id=v_user and p.is_active and not p.is_guest
  ) then return null; end if;
  insert into epp_presence.usage_days(league_id,user_id,activity_day)
    values(p_league_id,v_user,v_day) on conflict do nothing;
  return v_day;
end;
$$;

-- Only authorized league managers receive the report. The auth lookup emits
-- just a boolean for never-signed-in accounts, not email or authentication times.
create function epp_presence.activity_report(p_league_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Europe/Istanbul')::date;
  v_started date;
  v_season date;
  v_rows jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_league_admin(p_league_id),false)
  then raise exception 'Bu rapor yalnızca lig yöneticilerine açıktır.' using errcode='42501'; end if;
  select greatest(started_on, v_today-364) into v_started from epp_presence.usage_config where singleton;
  select start_date into v_season from public.league_periods
    where league_id=p_league_id
    order by case status when 'active' then 0 when 'planned' then 1 else 2 end,
      start_date desc nulls last, created_at desc limit 1;
  with roster as (
    select distinct on (coalesce(p.auth_user_id,p.id))
      p.id,p.first_name,p.last_name,p.auth_user_id
    from public.players p
    where p.league_id=p_league_id and p.is_active and not p.is_guest
    order by coalesce(p.auth_user_id,p.id),p.created_at,p.id
  ), days as (
    select user_id,
      max(activity_day) last_day,
      count(*) filter(where activity_day=v_today)::int days_today,
      count(*) filter(where activity_day>=v_today-6)::int days_7,
      count(*) filter(where activity_day>=v_today-29)::int days_30,
      count(*) filter(where activity_day>=v_season)::int days_season
    from epp_presence.usage_days
    where league_id=p_league_id and activity_day between v_started and v_today
    group by user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'player_id',r.id,'name',concat_ws(' ',r.first_name,r.last_name),
    'registered',u.id is not null,
    'signed_in',u.id is not null and (u.last_sign_in_at is not null or d.last_day is not null),
    'last_day',d.last_day,'days_today',coalesce(d.days_today,0),
    'days_7',coalesce(d.days_7,0),'days_30',coalesce(d.days_30,0),
    'days_season',case when v_season is null or v_season>v_today then null else coalesce(d.days_season,0) end
  ) order by d.last_day desc nulls last,r.first_name,r.last_name),'[]'::jsonb)
  into v_rows
  from roster r left join auth.users u on u.id=r.auth_user_id
  left join days d on d.user_id=r.auth_user_id;
  return jsonb_build_object('today',v_today,'tracking_since',v_started,'season_start',v_season,'players',v_rows);
end;
$$;

-- The public API wrappers run as invoker. Definer functions remain in the
-- non-exposed schema, check auth and league rights, and get specific grants.
create function public.epp_record_usage_day(p_league_id uuid)
returns date language sql security invoker set search_path = ''
as $$ select epp_presence.record_usage_day(p_league_id); $$;
create function public.epp_user_activity_report(p_league_id uuid)
returns jsonb language sql stable security invoker set search_path = ''
as $$ select epp_presence.activity_report(p_league_id); $$;
revoke all on function epp_presence.record_usage_day(uuid),epp_presence.activity_report(uuid),
  public.epp_record_usage_day(uuid),public.epp_user_activity_report(uuid) from public,anon,authenticated;
grant execute on function epp_presence.record_usage_day(uuid),epp_presence.activity_report(uuid),
  public.epp_record_usage_day(uuid),public.epp_user_activity_report(uuid) to authenticated;

-- Keep at most 365 local calendar days. This is separate from online presence.
select cron.schedule('epp-usage-retention','20 1 * * *',
  $job$delete from epp_presence.usage_days where activity_day < (now() at time zone 'Europe/Istanbul')::date-364$job$);

-- Cover account deletion cascades and explicitly deny direct client access.
create index usage_days_user_idx on epp_presence.usage_days(user_id);
create policy usage_days_no_direct_access on epp_presence.usage_days for all to anon,authenticated using(false) with check(false);
create policy usage_config_no_direct_access on epp_presence.usage_config for all to anon,authenticated using(false) with check(false);

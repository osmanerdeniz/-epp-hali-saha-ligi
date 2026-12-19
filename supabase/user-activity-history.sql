-- V2.52: immutable snapshot of historical action evidence, distinct from
-- the foreground-interaction usage tracker. Snapshot only the approved local
-- dates and league. Never copy exact timestamps, responses, votes or IPs.
create table epp_presence.usage_history_windows (
  league_id uuid primary key references public.leagues(id) on delete cascade,
  history_from date not null,
  history_through date not null check (history_through>=history_from)
);
alter table epp_presence.usage_history_windows enable row level security;
revoke all on epp_presence.usage_history_windows from public,anon,authenticated;
create policy usage_history_windows_no_direct_access on epp_presence.usage_history_windows
 for all to anon,authenticated using(false) with check(false);

create table epp_presence.usage_history_days (
  league_id uuid not null references epp_presence.usage_history_windows(league_id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  activity_day date not null,
  self_evidence boolean not null,
  primary key(league_id,user_id,activity_day)
);
alter table epp_presence.usage_history_days enable row level security;
revoke all on epp_presence.usage_history_days from public,anon,authenticated;
create policy usage_history_days_no_direct_access on epp_presence.usage_history_days
 for all to anon,authenticated using(false) with check(false);
create index usage_history_user_idx on epp_presence.usage_history_days(user_id);
create index usage_history_retention_idx on epp_presence.usage_history_days(activity_day);

insert into epp_presence.usage_history_windows(league_id,history_from,history_through)
 select l.id,date '2026-12-14',least(date '2026-12-18',c.started_on-1)
 from public.leagues l cross join epp_presence.usage_config c
 where c.singleton and l.id='58864905-5ba1-4a6c-83fb-5204b7879718'::uuid and c.started_on>date '2026-12-14';

-- Some weekly poll responses may have been entered by a manager, and the
-- historic rows do not identify the actor. Count poll-only days as uncertain;
-- if there is independent user-account action evidence that day, count it once
-- as an estimated action day instead.
with roster as (
 select p.id,p.league_id,p.auth_user_id
 from public.players p join epp_presence.usage_history_windows w on w.league_id=p.league_id
 where p.is_active and not p.is_guest and p.auth_user_id is not null
), accounts as (
 select distinct league_id,auth_user_id from roster
), evidence as (
 select a.league_id,a.auth_user_id,u.last_sign_in_at as ts,true as self_evidence
 from accounts a join auth.users u on u.id=a.auth_user_id
 union all
 select r.league_id,r.auth_user_id,i.used_at,true
 from roster r join public.player_registration_invites i on i.player_id=r.id and i.league_id=r.league_id and i.used_by=r.auth_user_id
 union all
 select r.league_id,r.auth_user_id,v.created_at,true
 from roster r join public.player_initial_ratings v on v.rater_player_id=r.id and v.league_id=r.league_id
 union all
 select r.league_id,r.auth_user_id,v.created_at,true
 from roster r join public.player_ratings v on v.rater_player_id=r.id join public.matches m on m.id=v.match_id and m.league_id=r.league_id
 union all
 select r.league_id,r.auth_user_id,v.created_at,true
 from roster r join epp_internal.match_mvp_votes v on v.voter_player_id=r.id join public.matches m on m.id=v.match_id and m.league_id=r.league_id
 union all
 select a.league_id,a.auth_user_id,v.updated_at,true
 from accounts a join epp_reactions_private.mvp_reactions v on v.reactor_user_id=a.auth_user_id join public.matches m on m.id=v.match_id and m.league_id=a.league_id
 union all
 select r.league_id,r.auth_user_id,v.responded_at,false
 from roster r join public.weekly_poll_responses v on v.player_id=r.id join public.weekly_polls p on p.id=v.poll_id and p.league_id=r.league_id
), days as (
 select league_id,auth_user_id,(ts at time zone 'Europe/Istanbul')::date activity_day,self_evidence
 from evidence where ts is not null
)
insert into epp_presence.usage_history_days(league_id,user_id,activity_day,self_evidence)
 select d.league_id,d.auth_user_id,d.activity_day,bool_or(d.self_evidence)
 from days d join epp_presence.usage_history_windows w on w.league_id=d.league_id
 where d.activity_day between w.history_from and w.history_through
 group by d.league_id,d.auth_user_id,d.activity_day
 on conflict do nothing;

create function epp_presence.activity_history_report(p_league_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
 v_from date;
 v_through date;
 v_rows jsonb;
 v_daily jsonb;
 v_today date := (now() at time zone 'Europe/Istanbul')::date;
begin
 if auth.uid() is null or not coalesce(public.is_league_admin(p_league_id),false)
 then raise exception 'Bu rapor yalnızca lig yöneticilerine açıktır.' using errcode='42501'; end if;
 select greatest(w.history_from,v_today-364),w.history_through into v_from,v_through
 from epp_presence.usage_history_windows w where w.league_id=p_league_id;
 if v_from is null or v_from>v_through then
  return jsonb_build_object('history_from',null,'history_through',null,'players','[]'::jsonb,'daily','[]'::jsonb);
 end if;
 with roster as (
  select distinct on(coalesce(p.auth_user_id,p.id))
   p.id,p.first_name,p.last_name,p.auth_user_id
  from public.players p
  where p.league_id=p_league_id and p.is_active and not p.is_guest
  order by coalesce(p.auth_user_id,p.id),p.created_at,p.id
 ), days as (
  select user_id,count(*) filter(where self_evidence)::int as estimated_days,
   count(*) filter(where not self_evidence)::int as uncertain_days,
   max(activity_day) filter(where self_evidence) as last_evidence_day
  from epp_presence.usage_history_days
  where league_id=p_league_id and activity_day between v_from and v_through
  group by user_id
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'player_id',r.id,'name',concat_ws(' ',r.first_name,r.last_name),
  'registered',u.id is not null,'estimated_days',coalesce(d.estimated_days,0),
  'uncertain_days',coalesce(d.uncertain_days,0),'last_evidence_day',d.last_evidence_day
 ) order by coalesce(d.estimated_days,0) desc,d.last_evidence_day desc nulls last,r.first_name,r.last_name),'[]'::jsonb)
 into v_rows from roster r left join auth.users u on u.id=r.auth_user_id left join days d on d.user_id=r.auth_user_id;
 with roster as (
  select distinct auth_user_id from public.players where league_id=p_league_id and is_active and not is_guest and auth_user_id is not null
 ), day_counts as (
  select h.activity_day,count(*) filter(where h.self_evidence)::int as estimated_users,
   count(*) filter(where not h.self_evidence)::int as uncertain_users
  from epp_presence.usage_history_days h join roster r on r.auth_user_id=h.user_id
  where h.league_id=p_league_id and h.activity_day between v_from and v_through group by h.activity_day
 )
 select coalesce(jsonb_agg(jsonb_build_object('day',g.day::date,'estimated_users',coalesce(d.estimated_users,0),'uncertain_users',coalesce(d.uncertain_users,0)) order by g.day),'[]'::jsonb)
 into v_daily from generate_series(v_from::timestamp,v_through::timestamp,interval '1 day') g(day)
 left join day_counts d on d.activity_day=g.day::date;
 return jsonb_build_object('history_from',v_from,'history_through',v_through,'players',v_rows,'daily',v_daily);
end;
$$;
create function public.epp_user_activity_history(p_league_id uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$select epp_presence.activity_history_report(p_league_id);$$;
revoke all on function epp_presence.activity_history_report(uuid),public.epp_user_activity_history(uuid) from public,anon,authenticated;
grant execute on function epp_presence.activity_history_report(uuid),public.epp_user_activity_history(uuid) to authenticated;
select cron.schedule('epp-usage-history-retention','25 1 * * *',
 $job$delete from epp_presence.usage_history_days where activity_day < (now() at time zone 'Europe/Istanbul')::date-364$job$);

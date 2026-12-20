-- V2.62: Season dates, match-linked automatic participation, private raw ratings.
with first_match as (
 select m.season_id,min(m.match_date) first_date from public.matches m
 where m.status='completed' and m.season_id is not null group by m.season_id
)
update public.league_periods s set
 start_date=f.first_date,
 planned_match_count=case when s.start_date is not null and s.planned_match_count is not null then greatest(1,s.planned_match_count + ((date_trunc('week',s.start_date::timestamp)::date-date_trunc('week',f.first_date::timestamp)::date)/7)) else s.planned_match_count end,
 status=case when (now() at time zone 'Europe/Istanbul')::date between f.first_date and s.end_date then 'active' else s.status end
from first_match f where s.id=f.season_id and s.status in ('planned','active') and f.first_date<=s.end_date;

create or replace function epp_presence.ensure_weekly_poll_at(p_now timestamptz)
 returns void language sql security definer set search_path to '' as $$
 with cfg as (
  select l.id,l.weekly_player_limit,l.weekly_poll_day,l.weekly_poll_time,
    (p_now at time zone 'Europe/Istanbul')::date today,
    date_trunc('week',p_now at time zone 'Europe/Istanbul')::date week_start,
    ((p_now at time zone 'Europe/Istanbul')::date+l.weekly_poll_time) at time zone 'Europe/Istanbul' opens_at
  from public.leagues l
 ), candidates as (
  select c.*,m.id match_id,m.season_id,((m.match_date+m.start_time) at time zone 'Europe/Istanbul')-interval '1 hour' closes_at
  from cfg c
  cross join lateral (
    select m.* from public.matches m join public.league_periods s on s.id=m.season_id and s.league_id=m.league_id
    where m.league_id=c.id and m.status='planned' and m.match_date between c.week_start and c.week_start+6
    and s.status='active' and m.match_date between s.start_date and s.end_date
    and ((m.match_date+m.start_time) at time zone 'Europe/Istanbul')-interval '1 hour'>p_now
    order by m.match_date,m.start_time,m.id limit 1
  ) m
  where extract(isodow from c.today)=c.weekly_poll_day and p_now>=c.opens_at
 )
 insert into public.weekly_polls(league_id,season_id,match_id,week_start,opens_at,closes_at,player_limit,status)
 select id,season_id,match_id,week_start,opens_at,closes_at,weekly_player_limit,'open' from candidates where closes_at>opens_at
 on conflict(league_id,week_start) do update
 set match_id=excluded.match_id,season_id=excluded.season_id,closes_at=excluded.closes_at
 where public.weekly_polls.match_id is null and public.weekly_polls.status in ('open','planned')
 and (public.weekly_polls.season_id is null or public.weekly_polls.season_id=excluded.season_id);
 $$;
revoke all on function epp_presence.ensure_weekly_poll_at(timestamptz) from public,anon,authenticated;
create or replace function public.create_weekly_polls() returns void language sql security definer set search_path to '' as $$ select epp_presence.ensure_weekly_poll_at(now()) $$;
revoke all on function public.create_weekly_polls() from public,anon,authenticated;


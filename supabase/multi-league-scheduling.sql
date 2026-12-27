-- Phase 4B: one league's scheduled poll conflict must not stop other leagues.
begin;
create or replace function epp_presence.ensure_weekly_poll_at(p_now timestamptz)
returns void language plpgsql security definer set search_path='' as $$
declare c record; collision text;
begin
 for c in
  with cfg as (
   select l.id,l.weekly_player_limit,l.weekly_poll_day,l.weekly_poll_time,
    (p_now at time zone 'Europe/Istanbul')::date today,
    date_trunc('week',p_now at time zone 'Europe/Istanbul')::date week_start,
    ((p_now at time zone 'Europe/Istanbul')::date+l.weekly_poll_time) at time zone 'Europe/Istanbul' opens_at
   from public.leagues l
  )
  select cfg.*,m.id match_id,m.season_id,((m.match_date+m.start_time) at time zone 'Europe/Istanbul')-interval '1 hour' closes_at
  from cfg cross join lateral (
   select m.* from public.matches m join public.league_periods s on s.id=m.season_id and s.league_id=m.league_id
    where m.league_id=cfg.id and m.status='planned' and m.match_date between cfg.week_start and cfg.week_start+6
    and s.status='active' and m.match_date between s.start_date and s.end_date
    and ((m.match_date+m.start_time) at time zone 'Europe/Istanbul')-interval '1 hour'>p_now
    order by m.match_date,m.start_time,m.id limit 1
  ) m
  where extract(isodow from cfg.today)=cfg.weekly_poll_day and p_now>=cfg.opens_at
   and not exists(select 1 from public.weekly_polls linked where linked.match_id=m.id)
 loop
  begin
   if c.closes_at>c.opens_at then
    insert into public.weekly_polls(league_id,season_id,match_id,week_start,opens_at,closes_at,player_limit,status)
    values(c.id,c.season_id,c.match_id,c.week_start,c.opens_at,c.closes_at,c.weekly_player_limit,'open')
    on conflict(league_id,week_start) do update
    set match_id=excluded.match_id,season_id=excluded.season_id,closes_at=excluded.closes_at
    where public.weekly_polls.match_id is null and public.weekly_polls.status in ('open','planned')
    and (public.weekly_polls.season_id is null or public.weekly_polls.season_id=excluded.season_id);
   end if;
  exception when unique_violation then
   get stacked diagnostics collision=constraint_name;
   if collision<>'weekly_polls_unique_linked_match' then
    raise warning 'Weekly poll league % skipped due to SQLSTATE %',c.id,sqlstate;
   end if;
  when others then
   raise warning 'Weekly poll league % skipped due to SQLSTATE %',c.id,sqlstate;
  end;
 end loop;
end
$$;
revoke all on function epp_presence.ensure_weekly_poll_at(timestamptz) from public,anon,authenticated,service_role;

create or replace function public.close_due_match_polls()
returns void language plpgsql security invoker set search_path='' as $$
declare league record;
begin
 for league in select id from public.leagues loop
  begin
   update public.weekly_polls w
   set closes_at=case when d.deadline>w.opens_at then d.deadline else null end,
       status=case when d.deadline<=now() or d.deadline<=w.opens_at then 'closed' else w.status end
   from (select id,league_id,((match_date+start_time) at time zone 'Europe/Istanbul')-interval '1 hour' as deadline
    from public.matches where status='planned' and start_time is not null and league_id=league.id) d
   where w.match_id=d.id and w.league_id=d.league_id and w.league_id=league.id and w.status in ('open','planned')
    and not exists(select 1 from public.attendance_bonuses b where b.poll_id=w.id)
    and (w.closes_at is distinct from d.deadline or d.deadline<=now() or d.deadline<=w.opens_at);
  exception when others then
   raise warning 'Close poll league % skipped due to SQLSTATE %',league.id,sqlstate;
  end;
 end loop;
end
$$;
revoke all on function public.close_due_match_polls() from public,anon,authenticated,service_role;
do $$
declare original text; safer text;
begin
 original:=pg_get_functiondef('epp_push_internal.scan()'::regprocedure);
 safer:=replace(original,
  'perform epp_push_internal.emit(e.league_id,e.event_key,e.kind,e.title,e.body,e.route,e.expires_at,e.users,null);',
  'begin
    perform epp_push_internal.emit(e.league_id,e.event_key,e.kind,e.title,e.body,e.route,e.expires_at,e.users,null);
   exception when others then
    raise warning ''Notification event for league % skipped due to SQLSTATE %'',e.league_id,sqlstate;
   end;');
 if safer=original then raise exception 'Unexpected scanner version: inspect before applying';end if;
 execute safer;
end
$$;
commit;


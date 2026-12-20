
-- Operations center, season report, change log and free on-demand business-data export.
create table epp_presence.admin_change_log (
 id bigint generated always as identity primary key, league_id uuid not null references public.leagues(id) on delete cascade,
 actor_user_id uuid not null, created_at timestamptz not null default clock_timestamp(), entity text not null, action text not null,
 before_data jsonb, after_data jsonb
);
alter table epp_presence.admin_change_log enable row level security;
revoke all on table epp_presence.admin_change_log from public,anon,authenticated;
create index epp_admin_change_log_league_date_idx on epp_presence.admin_change_log(league_id,created_at desc);
create or replace function epp_presence.log_admin_change() returns trigger
 language plpgsql security definer set search_path to '' as $$
 declare o jsonb; n jsonb; row_data jsonb; l uuid; actor uuid:=auth.uid();
 begin
  if actor is null then return null;end if;
  if tg_op<>'INSERT' then o:=to_jsonb(old);end if;
  if tg_op<>'DELETE' then n:=to_jsonb(new);end if;
  if o is not distinct from n then return null;end if;
  row_data:=coalesce(n,o);
  l:=nullif(row_data->>'league_id','')::uuid;
  if l is null and row_data?'match_id' then select league_id into l from public.matches where id=(row_data->>'match_id')::uuid;end if;
  if l is null and row_data?'poll_id' then select league_id into l from public.weekly_polls where id=(row_data->>'poll_id')::uuid;end if;
  if l is not null and public.is_league_admin(l) then
   insert into epp_presence.admin_change_log(league_id,actor_user_id,entity,action,before_data,after_data)
   values(l,actor,tg_table_name,tg_op,o,n);
  end if;
  return null;
 end $$;
revoke all on function epp_presence.log_admin_change() from public,anon,authenticated;
do $$declare t text;begin
 for t in select unnest(array['matches','match_players','match_goals','match_assists','match_formations','player_initial_ratings','player_ratings','weekly_poll_responses','weekly_polls','league_periods']) loop
  execute format('create trigger epp_admin_change_trace after insert or update or delete on public.%I for each row execute function epp_presence.log_admin_change()',t);
 end loop;
end$$;
create or replace function epp_presence.admin_change_history(p_league uuid) returns jsonb language plpgsql stable security definer set search_path to '' as $$
 begin
  if auth.uid() is null or not public.is_league_admin(p_league) then raise exception 'Yönetici yetkisi gerekli.';end if;
  return (select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc,x.id desc),'[]'::jsonb) from (select a.id,a.entity,a.action,a.created_at,coalesce((select concat_ws(' ',p.first_name,p.last_name) from public.players p where p.auth_user_id=a.actor_user_id and p.league_id=a.league_id limit 1),'Lig yöneticisi') actor_name,a.before_data,a.after_data from epp_presence.admin_change_log a where a.league_id=p_league order by a.created_at desc,a.id desc limit 100) x);
 end $$;
create table epp_presence.backup_exports (
 league_id uuid primary key references public.leagues(id) on delete cascade,
 exported_at timestamptz not null, exported_by uuid not null
);
alter table epp_presence.backup_exports enable row level security;
revoke all on table epp_presence.backup_exports from public,anon,authenticated;
create or replace function epp_presence.export_league_records(p_league uuid) returns jsonb
 language plpgsql security definer set search_path to '' as $$
 declare result jsonb;
 begin
  if auth.uid() is null or not public.is_league_admin(p_league) then raise exception 'Yönetici yetkisi gerekli.';end if;
  select jsonb_build_object('format','epp-league-records-v1','exported_at',now(),'league',(select to_jsonb(l) from public.leagues l where l.id=p_league),
   'seasons',(select coalesce(jsonb_agg(to_jsonb(s)),'[]') from public.league_periods s where s.league_id=p_league),
   'players',(select coalesce(jsonb_agg(to_jsonb(p)-'auth_user_id'-'created_by'-'photo_path'), '[]') from public.players p where p.league_id=p_league),
   'venues',(select coalesce(jsonb_agg(to_jsonb(v)),'[]') from public.venues v where v.league_id=p_league),
   'matches',(select coalesce(jsonb_agg(to_jsonb(m)),'[]') from public.matches m where m.league_id=p_league),
   'match_players',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.match_players x join public.matches m on m.id=x.match_id where m.league_id=p_league),
   'match_goals',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.match_goals x join public.matches m on m.id=x.match_id where m.league_id=p_league),
   'match_assists',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.match_assists x join public.matches m on m.id=x.match_id where m.league_id=p_league),
   'formations',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.match_formations x join public.matches m on m.id=x.match_id where m.league_id=p_league),
   'polls',(select coalesce(jsonb_agg(to_jsonb(w)),'[]') from public.weekly_polls w where w.league_id=p_league),
   'responses',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.weekly_poll_responses x join public.weekly_polls w on w.id=x.poll_id where w.league_id=p_league),
   'waitlist',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from epp_presence.poll_waitlist x join public.weekly_polls w on w.id=x.poll_id where w.league_id=p_league),
   'bonuses',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.attendance_bonuses x join public.weekly_polls w on w.id=x.poll_id where w.league_id=p_league),
   'initial_ratings',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.player_initial_ratings x where x.league_id=p_league),
   'match_ratings',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.player_ratings x join public.matches m on x.match_id=m.id where m.league_id=p_league),
   'mvp_votes',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from epp_internal.match_mvp_votes x join public.matches m on x.match_id=m.id where m.league_id=p_league),
   'positions',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.player_preferred_positions x join public.players p on p.id=x.player_id where p.league_id=p_league),
   'feet',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.player_preferred_feet x join public.players p on p.id=x.player_id where p.league_id=p_league),
   'jerseys',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.player_period_jerseys x join public.league_periods p on p.id=x.period_id where p.league_id=p_league),
   'fee_records',(select coalesce(jsonb_agg(to_jsonb(x)-'iban'-'account_holder'),'[]') from epp_internal.match_fee_records x join public.matches m on x.match_id=m.id where m.league_id=p_league),
   'payment_entries',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from epp_internal.match_payment_entries x join public.matches m on x.match_id=m.id where m.league_id=p_league)
  ) into result;
  insert into epp_presence.backup_exports(league_id,exported_at,exported_by) values(p_league,now(),auth.uid()) on conflict(league_id) do update set exported_at=excluded.exported_at,exported_by=excluded.exported_by;
  return result;
 end $$;

create or replace function epp_presence.week_actions(p_league uuid) returns jsonb
 language plpgsql stable security definer set search_path to '' as $$
 declare m public.matches%rowtype; w public.weekly_polls%rowtype; lastm public.matches%rowtype; me public.players%rowtype; s public.league_periods%rowtype; adm boolean; taken int; eligible boolean; tasks jsonb; mvp jsonb; waitcount int; incomplete_count int; participant_count int;
 begin
  if auth.uid() is null or not public.is_league_member(p_league) then raise exception 'Aktif lig üyeliği gerekli.';end if;
  adm:=public.is_league_admin(p_league);
  select * into me from public.players where league_id=p_league and auth_user_id=auth.uid() and is_active and not is_guest limit 1;
  select * into s from public.league_periods where league_id=p_league and status='active' order by start_date desc limit 1;
  select * into m from public.matches where league_id=p_league and status='planned' and ((match_date+start_time) at time zone 'Europe/Istanbul')>now() order by match_date,start_time limit 1;
  select * into w from public.weekly_polls where league_id=p_league and match_id=m.id and status in ('planned','open','closed') order by opens_at desc limit 1;
  select count(*) into taken from public.weekly_poll_responses where poll_id=w.id and response='accepted';
  select count(*) into waitcount from epp_presence.poll_waitlist where poll_id=w.id and status in ('waiting','offered');
  select * into lastm from public.matches where league_id=p_league and status='completed' and match_date>=(now() at time zone 'Europe/Istanbul')::date-14 and (adm or exists(select 1 from public.match_players mp where mp.match_id=public.matches.id and mp.player_id=me.id and mp.attendance_status='attended')) order by match_date desc,start_time desc limit 1;
  eligible:=me.id is not null and w.id is not null and (not(me.id=any(w.invite_only_player_ids)) or me.id=any(w.invited_player_ids));
  mvp:=case when lastm.id is not null then public.get_match_mvp(lastm.id) else '{}'::jsonb end;
  select count(*),count(*) filter(where epp_presence.match_rating_pending(p.auth_user_id,lastm.id)) into participant_count,incomplete_count from public.match_players mp join public.players p on p.id=mp.player_id and p.is_active and not p.is_guest and p.auth_user_id is not null where mp.match_id=lastm.id and mp.attendance_status='attended';
  tasks:=jsonb_build_object(
    'poll',eligible and epp_presence.valid_poll_open(w) and not exists(select 1 from public.weekly_poll_responses where poll_id=w.id and player_id=me.id and response in ('accepted','declined')),
    'rating',lastm.id is not null and me.id is not null and epp_presence.match_rating_pending(auth.uid(),lastm.id),
    'mvp',coalesce((mvp->>'can_vote')::boolean,false),
    'push',me.id is not null and not exists(select 1 from public.epp_push_subscriptions where user_id=auth.uid() and league_id=p_league and enabled),
    'profile',me.id is not null and (not exists(select 1 from public.player_preferred_positions where player_id=me.id) or not exists(select 1 from public.player_preferred_feet where player_id=me.id))
  );
  return jsonb_build_object('member',tasks,'admin',case when adm then jsonb_build_object(
   'season_active',s.id is not null,'match_planned',m.id is not null,'match_date',m.match_date,'poll_linked',w.id is not null,
   'poll_status',w.status,'accepted',taken,'target',coalesce(w.player_limit,(select weekly_player_limit from public.leagues where id=p_league)), 'waitlist',waitcount,
   'teams_ready',exists(select 1 from public.match_formations f where f.match_id=m.id and cardinality(f.team_a)>0 and cardinality(f.team_b)>0),
   'fee_ready',exists(select 1 from epp_internal.match_fee_records f where f.match_id=m.id),
   'last_eval_total',participant_count,'last_eval_pending',incomplete_count,
   'backup_at',(select exported_at from epp_presence.backup_exports where league_id=p_league)
  ) else null end);
 end $$;

create or replace function epp_presence.season_report(p_league uuid,p_season uuid) returns jsonb
 language plpgsql stable security definer set search_path to '' as $$
 declare s public.league_periods%rowtype; result jsonb; 
 begin
  select * into s from public.league_periods where id=p_season and league_id=p_league and auth.uid() is not null and public.is_league_member(p_league);
  if not found then raise exception 'Sezon bulunamadı.';end if;
  with stats as (select * from public.get_season_player_stats(p_league,p_season)),
  performance as (select * from public.get_season_performance_rankings(p_league,p_season)),
  consistency as (select * from public.get_season_consistency_rankings(p_league,p_season)),
  progress as (select * from public.get_season_skill_progress(p_league,p_season)),
  winners as (
    select (w->>'player_id')::uuid player_id,count(*) mvp_wins
    from public.matches m cross join lateral jsonb_array_elements(public.get_match_mvp(m.id)->'winners') w
    where m.league_id=p_league and m.season_id=p_season and m.status='completed' group by 1
  )
  select coalesce(jsonb_agg(jsonb_build_object('player_id',p.id,'name',concat_ws(' ',p.first_name,p.last_name),'position',pos.position,
    'played',coalesce(st.matches_played,0),'goals',coalesce(st.goals,0),'assists',coalesce(st.assists,0),'wins',coalesce(st.wins,0),
    'consistency',coalesce(c.consistency_points,0),'mvp_wins',coalesce(w.mvp_wins,0),
    'average',f.average_rating,'votes',coalesce(f.vote_count,0),
    'initial',(pr.initial_scores->>'overall')::numeric,'current',(pr.current_scores->>'overall')::numeric,
    'own',p.auth_user_id=auth.uid()) order by p.first_name,p.last_name),'[]'::jsonb) into result
  from public.players p left join stats st on st.player_id=p.id left join performance f on f.player_id=p.id left join consistency c on c.player_id=p.id left join progress pr on pr.player_id=p.id left join winners w on w.player_id=p.id left join public.player_preferred_positions pos on pos.player_id=p.id where p.league_id=p_league and not p.is_guest and p.rented_keeper_slot is null;
  return jsonb_build_object('season',jsonb_build_object('name',s.name,'status',s.status,'start',s.start_date,'end',s.end_date),'completed_matches',(select count(*) from public.matches where league_id=p_league and season_id=p_season and status='completed'),'players',result);
 end $$;

revoke all on function epp_presence.admin_change_history(uuid),epp_presence.export_league_records(uuid),epp_presence.week_actions(uuid),epp_presence.season_report(uuid,uuid) from public,anon;
grant execute on function epp_presence.admin_change_history(uuid),epp_presence.export_league_records(uuid),epp_presence.week_actions(uuid),epp_presence.season_report(uuid,uuid) to authenticated;
create or replace function public.epp_admin_change_history(p_league uuid) returns jsonb language sql stable set search_path to '' as $$select epp_presence.admin_change_history(p_league)$$;
create or replace function public.epp_export_league_records(p_league uuid) returns jsonb language sql set search_path to '' as $$select epp_presence.export_league_records(p_league)$$;
create or replace function public.epp_week_actions(p_league uuid) returns jsonb language sql stable set search_path to '' as $$select epp_presence.week_actions(p_league)$$;
create or replace function public.epp_season_report(p_league uuid,p_season uuid) returns jsonb language sql stable set search_path to '' as $$select epp_presence.season_report(p_league,p_season)$$;
revoke all on function public.epp_admin_change_history(uuid),public.epp_export_league_records(uuid),public.epp_week_actions(uuid),public.epp_season_report(uuid,uuid) from public,anon;
grant execute on function public.epp_admin_change_history(uuid),public.epp_export_league_records(uuid),public.epp_week_actions(uuid),public.epp_season_report(uuid,uuid) to authenticated;

-- Cover important foreign keys instead of speculative large-scale indexing.
create index if not exists epp_player_ratings_rated_idx on public.player_ratings(rated_player_id);
create index if not exists epp_player_ratings_rater_idx on public.player_ratings(rater_player_id);
create index if not exists epp_initial_ratings_rated_idx on public.player_initial_ratings(rated_player_id);
create index if not exists epp_initial_ratings_rater_idx on public.player_initial_ratings(rater_player_id);
create index if not exists epp_match_players_player_idx on public.match_players(player_id);
create index if not exists epp_weekly_poll_response_player_idx on public.weekly_poll_responses(player_id);
create index if not exists epp_matches_season_idx on public.matches(season_id,match_date);

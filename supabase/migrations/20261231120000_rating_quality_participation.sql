
-- Rating agreement and completion are separate from sporting ability.
create function epp_presence.quality_vote_rows(p_league uuid,p_asof timestamptz)
returns table(match_id uuid,rater_id uuid,target_id uuid,score numeric)
language sql stable set search_path='' as $$
 with initial_raw as (
  select r.rater_player_id rater_id,r.rated_player_id target_id,coalesce(round((r.passing+r.shooting+r.effort+r.defending+r.teamwork+r.speed+r.ball_control+r.dribbling+r.stamina+r.positioning+r.attack)/11.0,2),r.rating) score,0 priority
  from public.player_initial_ratings r
  where r.league_id=p_league and r.created_at<=p_asof and r.updated_at<=p_asof
  union all
  select f.rater_player_id,f.rated_player_id,f.rating,1
  from epp_presence.initial_onboarding_feedback f where f.league_id=p_league and f.created_at<=p_asof
 ), initial_votes as (
  select distinct on (r.rater_id,r.target_id) null::uuid match_id,r.rater_id,r.target_id,r.score
  from initial_raw r
  join public.players p on p.id=r.target_id and p.league_id=p_league and not p.is_guest and p.rented_keeper_slot is null
  join public.players v on v.id=r.rater_id and v.league_id=p_league and not v.is_guest and v.rented_keeper_slot is null
  where r.rater_id<>r.target_id and r.score between 1 and 10
  order by r.rater_id,r.target_id,r.priority
 ), match_votes as (
  select m.id,r.rater_player_id,r.rated_player_id,coalesce(round((r.passing+r.shooting+r.effort+r.defending+r.teamwork+r.speed+r.ball_control+r.dribbling+r.stamina+r.positioning+r.attack)/11.0,2),r.rating) score
  from public.player_ratings r
  join public.matches m on m.id=r.match_id and m.league_id=p_league and m.status='completed' and m.score_a is not null and m.score_b is not null
  join public.players p on p.id=r.rated_player_id and p.league_id=p_league and not p.is_guest
  join public.players v on v.id=r.rater_player_id and v.league_id=p_league and not v.is_guest
  join public.match_players mp on mp.match_id=m.id and mp.player_id=p.id and mp.attendance_status='attended'
  join public.match_players vp on vp.match_id=m.id and vp.player_id=v.id and vp.attendance_status='attended'
  where r.rater_player_id<>r.rated_player_id and r.created_at<=p_asof and r.updated_at<=p_asof
  and ((m.match_date+m.start_time) at time zone 'Europe/Istanbul')<p_asof
 )
 select * from initial_votes union all select * from match_votes where score between 1 and 10
$$;
revoke all on function epp_presence.quality_vote_rows(uuid,timestamptz) from public,anon,authenticated;

create function epp_presence.quality_metrics(p_league uuid,p_asof timestamptz)
returns table(player_id uuid,reliability numeric,comparison_count bigint,appreciation numeric,appreciation_count bigint)
language sql stable set search_path='' as $$
 with votes as materialized (select * from epp_presence.quality_vote_rows(p_league,p_asof)),
 grouped as (
  select v.*,row_number() over(partition by match_id,target_id order by score,rater_id) idx,
  count(*) over(partition by match_id,target_id) n,
  avg(score) over(partition by match_id,target_id) mean_score,
  array_agg(score) over(partition by match_id,target_id order by score,rater_id rows between unbounded preceding and unbounded following) ordered
  from votes v
 ), comparisons as (
  select rater_id,abs(score-(ordered[(n/2+case when n/2>=idx then 1 else 0 end)::int]+ordered[((n+1)/2+case when (n+1)/2>=idx then 1 else 0 end)::int])/2.0) deviation
  from grouped where n>=4
 ), reliability_rows as (
  select rater_id,round(greatest(0,least(100,100*(1-avg(deviation)/9))),1) reliability,count(*) comparison_count
  from comparisons group by rater_id
 ), appreciation_rows as (
  select target_id,round(greatest(0,least(100,100*(1-avg(abs(score-mean_score))/4.5))),1) appreciation,count(*) appreciation_count
  from grouped where n>=2 group by target_id
 )
 select coalesce(r.rater_id,a.target_id),r.reliability,coalesce(r.comparison_count,0),a.appreciation,coalesce(a.appreciation_count,0)
 from reliability_rows r full join appreciation_rows a on a.target_id=r.rater_id
$$;
revoke all on function epp_presence.quality_metrics(uuid,timestamptz) from public,anon,authenticated;

create function epp_presence.rating_quality_report(p_league uuid,p_all boolean)
returns table(player_id uuid, player_name text, reliability numeric, comparison_count bigint, appreciation numeric, appreciation_count bigint, initial_done bigint, initial_possible bigint, initial_participation numeric, match_done bigint, match_possible bigint, match_participation numeric)
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.is_league_member(p_league) or (p_all is true and not public.is_league_admin(p_league)) then
  raise exception 'Not authorized' using errcode='42501';
 end if;
 return query
 with roster as (
  select p.id,p.first_name,p.last_name,p.auth_user_id,p.created_at,o.opened_at,o.locked_at
  from public.players p left join epp_presence.initial_onboarding o on o.player_id=p.id and o.league_id=p_league
  where p.league_id=p_league and p.is_active and not p.is_guest and p.rented_keeper_slot is null
 ), selected as (
  select * from roster p where p_all is true or p.auth_user_id=auth.uid()
 ), baseline as (
  select l.initial_ratings_locked_at from public.leagues l where l.id=p_league
 ), votes as materialized (select * from epp_presence.quality_vote_rows(p_league,statement_timestamp())),
 metrics as materialized (select * from epp_presence.quality_metrics(p_league,statement_timestamp())),
 initial_pairs as (
  select p.id rater,t.id target
  from selected p cross join roster t cross join baseline b
  where p.auth_user_id is not null and p.id<>t.id and (
    b.initial_ratings_locked_at is null
    or (p.opened_at is null and p.created_at<=b.initial_ratings_locked_at and t.created_at<=b.initial_ratings_locked_at)
    or (p.opened_at is not null and t.created_at<=coalesce(p.locked_at,statement_timestamp()))
    or (t.opened_at is not null and p.created_at<=coalesce(t.locked_at,statement_timestamp()))
  )
  union
  select v.rater_id,v.target_id from votes v join selected p on p.id=v.rater_id where v.match_id is null
 ), initial_counts as (
  select ip.rater,count(*) possible,count(v.target_id) done from initial_pairs ip
  left join votes v on v.match_id is null and v.rater_id=ip.rater and v.target_id=ip.target
  group by ip.rater
 ), match_pairs as (
  select p.id rater,m.id mid,t.id target
  from selected p
  join public.match_players vp on vp.player_id=p.id and vp.attendance_status='attended'
  join public.matches m on m.id=vp.match_id and m.league_id=p_league and m.status='completed' and m.score_a is not null and m.score_b is not null
  join public.match_players mp on mp.match_id=m.id and mp.player_id<>p.id and mp.attendance_status='attended'
  join public.players t on t.id=mp.player_id and t.league_id=p_league and not t.is_guest
  cross join baseline b
  where p.auth_user_id is not null and b.initial_ratings_locked_at is not null
 ), match_counts as (
  select mp.rater,count(*) possible,count(v.target_id) done from match_pairs mp
  left join votes v on v.match_id=mp.mid and v.rater_id=mp.rater and v.target_id=mp.target
  group by mp.rater
 )
 select p.id,concat_ws(' ',p.first_name,p.last_name),q.reliability,coalesce(q.comparison_count,0),q.appreciation,coalesce(q.appreciation_count,0),
 coalesce(i.done,0),coalesce(i.possible,0),round(100.0*i.done/nullif(i.possible,0),1),
 coalesce(m.done,0),coalesce(m.possible,0),round(100.0*m.done/nullif(m.possible,0),1)
 from selected p left join metrics q on q.player_id=p.id left join initial_counts i on i.rater=p.id left join match_counts m on m.rater=p.id
 order by p.first_name,p.last_name,p.id;
end
$$;
revoke all on function epp_presence.rating_quality_report(uuid,boolean) from public,anon,authenticated;
grant execute on function epp_presence.rating_quality_report(uuid,boolean) to authenticated;

create function public.epp_rating_quality(p_league_id uuid,p_all boolean default false)
returns table(player_id uuid, player_name text, reliability numeric, comparison_count bigint, appreciation numeric, appreciation_count bigint, initial_done bigint, initial_possible bigint, initial_participation numeric, match_done bigint, match_possible bigint, match_participation numeric)
language sql stable security invoker set search_path='' as $$
 select * from epp_presence.rating_quality_report(p_league_id,p_all)
$$;
revoke all on function public.epp_rating_quality(uuid,boolean) from public,anon,authenticated;
grant execute on function public.epp_rating_quality(uuid,boolean) to authenticated;

create function epp_presence.best_rating_summary(p_match_id uuid)
returns table(player_id uuid,vote_count bigint,average_rating numeric,trusted_single boolean)
language plpgsql stable security definer set search_path='' as $$
declare v_league uuid; v_cutoff timestamptz; v_mvp jsonb;
begin
 select m.league_id,((m.match_date+m.start_time) at time zone 'Europe/Istanbul') into v_league,v_cutoff
 from public.matches m where m.id=p_match_id and m.status='completed' and m.score_a is not null and m.score_b is not null;
 if v_league is null or auth.uid() is null or not public.is_league_member(v_league) then return; end if;
 v_mvp:=public.get_match_mvp(p_match_id);
 if not (coalesce((v_mvp->>'visible')::boolean,false) and coalesce((v_mvp->>'closed')::boolean,false)) then return; end if;
 return query
 with current_summary as materialized (select * from epp_presence.match_rating_summary(p_match_id)),
 history as materialized (select * from epp_presence.quality_metrics(v_league,v_cutoff)),
 eligible_single as (
  select distinct v.target_id from epp_presence.quality_vote_rows(v_league,statement_timestamp()) v
  join history h on h.player_id=v.rater_id and h.comparison_count>=15 and h.reliability>=90
  where v.match_id=p_match_id
 )
 select s.player_id,s.vote_count,s.average_rating,(s.vote_count=1 and e.target_id is not null)
 from current_summary s left join eligible_single e on e.target_id=s.player_id
 where s.vote_count>=2 or (s.vote_count=1 and e.target_id is not null);
end
$$;
revoke all on function epp_presence.best_rating_summary(uuid) from public,anon,authenticated;
grant execute on function epp_presence.best_rating_summary(uuid) to authenticated;
create function public.epp_match_best_rating_summary(p_match_id uuid)
returns table(player_id uuid,vote_count bigint,average_rating numeric,trusted_single boolean)
language sql stable security invoker set search_path='' as $$
 select * from epp_presence.best_rating_summary(p_match_id)
$$;
revoke all on function public.epp_match_best_rating_summary(uuid) from public,anon,authenticated;
grant execute on function public.epp_match_best_rating_summary(uuid) to authenticated;

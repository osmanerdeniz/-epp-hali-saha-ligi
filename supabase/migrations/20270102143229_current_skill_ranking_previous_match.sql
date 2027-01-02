CREATE OR REPLACE FUNCTION epp_presence.get_previous_ranking_positions(p_league_id uuid, p_season_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
with authorized as (
  select 1 where auth.uid() is not null
    and public.is_league_member(p_league_id)
    and exists (select 1 from public.league_periods lp where lp.id=p_season_id and lp.league_id=p_league_id)
),
active_players as (
  select p.id, p.is_guest from public.players p
  where p.league_id=p_league_id and p.is_active and exists(select 1 from authorized)
),
completed_matches as (
  select m.* from public.matches m
  where m.league_id=p_league_id and m.season_id=p_season_id and m.status='completed'
  and m.score_a is not null and m.score_b is not null and exists(select 1 from authorized)
),
latest as (
  select * from completed_matches order by match_date desc,start_time desc,id desc limit 1
),
skill_cutoff as (
  select ((m.match_date+m.start_time) at time zone 'Europe/Istanbul') as cutoff,m.match_date
  from public.matches m where m.league_id=p_league_id and m.status='completed'
  and m.score_a is not null and m.score_b is not null and exists(select 1 from authorized)
  order by m.match_date desc,m.start_time desc,m.id desc limit 1
),
prior_matches as (
  select m.* from completed_matches m cross join latest l
  where (m.match_date,m.start_time,m.id)<(l.match_date,l.start_time,l.id)
),
skill_reliable as (
  select exists(select 1 from skill_cutoff) and not exists(
    select 1 from public.player_initial_ratings r cross join skill_cutoff c
    where r.league_id=p_league_id and r.created_at<c.cutoff and r.updated_at>=c.cutoff
  ) as ready
),
skill_scores as (
  select p.id as player_id, round(avg((r.passing+r.shooting+r.effort+r.defending+r.teamwork+r.speed+r.ball_control+r.dribbling+r.stamina+r.positioning+r.attack)/11.0),2) as score
  from active_players p
  join public.leagues l on l.id=p_league_id
  join public.player_initial_ratings r on r.league_id=p_league_id and r.rated_player_id=p.id
  cross join skill_cutoff c
  where not p.is_guest and r.created_at<c.cutoff and (select ready from skill_reliable)
    and r.passing is not null and r.shooting is not null and r.effort is not null and r.defending is not null
    and r.teamwork is not null and r.speed is not null and r.ball_control is not null and r.dribbling is not null
    and r.stamina is not null and r.positioning is not null and r.attack is not null
  group by p.id,l.minimum_rating_votes
  having count(r.id)>=l.minimum_rating_votes and count(r.id)>0
),
-- Previous current-ability scores, using the same per-match contribution as
-- get_season_skill_progress and excluding the selected season's latest match.
current_skill_cutoff as (
  select ((m.match_date+m.start_time) at time zone 'Europe/Istanbul') as cutoff,m.match_date
  from latest m
),
current_skill_reliable as (
  select exists(select 1 from current_skill_cutoff) and not exists(
    select 1 from public.player_initial_ratings r cross join current_skill_cutoff c
    where r.league_id=p_league_id and r.created_at<c.cutoff and r.updated_at>=c.cutoff
  ) as ready
),
current_skill_cfg as (
  select lp.planned_match_count as n,
    coalesce(l.initial_ratings_locked_at<c.cutoff,false) as locked
  from public.league_periods lp join public.leagues l on l.id=lp.league_id
  cross join current_skill_cutoff c
  where lp.id=p_season_id and lp.league_id=p_league_id
),
current_skill_baseline as (
  select p.id as player_id, round(avg((r.passing+r.shooting+r.effort+r.defending+r.teamwork+r.speed+r.ball_control+r.dribbling+r.stamina+r.positioning+r.attack)/11.0),2) as score
  from active_players p
  join public.leagues l on l.id=p_league_id
  join public.player_initial_ratings r on r.league_id=p_league_id and r.rated_player_id=p.id
  cross join current_skill_cutoff c
  where not p.is_guest and r.created_at<c.cutoff and (select ready from current_skill_reliable)
    and r.passing is not null and r.shooting is not null and r.effort is not null and r.defending is not null
    and r.teamwork is not null and r.speed is not null and r.ball_control is not null and r.dribbling is not null
    and r.stamina is not null and r.positioning is not null and r.attack is not null
  group by p.id,l.minimum_rating_votes
  having count(r.id)>=l.minimum_rating_votes and count(r.id)>0
),
current_skill_prior_means as (
  select p.id as player_id,r.match_id,
    avg(coalesce(round((r.passing+r.shooting+r.effort+r.defending+r.teamwork+r.speed+r.ball_control+r.dribbling+r.stamina+r.positioning+r.attack)/11.0,2),r.rating)) as score
  from public.player_ratings r
  join prior_matches m on m.id=r.match_id
  join active_players p on p.id=r.rated_player_id
  join public.players voter on voter.id=r.rater_player_id and voter.league_id=p_league_id
  join public.match_players rated_mp on rated_mp.match_id=r.match_id and rated_mp.player_id=r.rated_player_id and rated_mp.attendance_status='attended'
  join public.match_players rater_mp on rater_mp.match_id=r.match_id and rater_mp.player_id=r.rater_player_id and rater_mp.attendance_status='attended'
  where not p.is_guest and not voter.is_guest and r.rater_player_id<>r.rated_player_id and r.passing is not null
  group by p.id,r.match_id
),
current_skill_scores as (
  select b.player_id,
    case when not cfg.locked or cfg.n is null then b.score
    else round(greatest(1::numeric,least(10::numeric,b.score + coalesce(sum(mm.score-b.score),0)/greatest(cfg.n,count(mm.score)))),4) end as score
  from current_skill_baseline b cross join current_skill_cfg cfg
  left join current_skill_prior_means mm on mm.player_id=b.player_id
  group by b.player_id,b.score,cfg.n,cfg.locked
),
performance_scores as (
  select p.id as player_id,
    round(avg(coalesce(round((r.passing+r.shooting+r.effort+r.defending+r.teamwork+r.speed+r.ball_control+r.dribbling+r.stamina+r.positioning+r.attack)/11.0,2),r.rating)),2) as score
  from public.player_ratings r
  join prior_matches m on m.id=r.match_id
  join active_players p on p.id=r.rated_player_id
  join public.players voter on voter.id=r.rater_player_id and voter.league_id=p_league_id
  join public.match_players rated_mp on rated_mp.match_id=r.match_id and rated_mp.player_id=r.rated_player_id and rated_mp.attendance_status='attended'
  join public.match_players rater_mp on rater_mp.match_id=r.match_id and rater_mp.player_id=r.rater_player_id and rater_mp.attendance_status='attended'
  where not p.is_guest and not voter.is_guest and r.rater_player_id<>r.rated_player_id
  group by p.id
),
attendance_stats as (
  select mp.player_id,
    count(*) filter(where mp.attendance_status='attended') as attended,
    count(*) filter(where mp.attendance_status='unexcused') as unexcused
  from public.match_players mp join prior_matches m on m.id=mp.match_id
  where mp.attendance_status='attended' or not exists(
    select 1 from public.weekly_polls w where w.match_id=m.id and mp.player_id=any(w.invite_only_player_ids)
      and not(mp.player_id=any(w.invited_player_ids))
  )
  group by mp.player_id
),
cancellation_stats as (
  select r.player_id,count(*) as cancelled_count
  from public.weekly_poll_responses r
  join public.weekly_polls wp on wp.id=r.poll_id
  join public.league_periods lp on lp.id=p_season_id and lp.league_id=wp.league_id
  left join public.matches m on m.id=wp.match_id and m.league_id=wp.league_id
  cross join latest cutoff
  where wp.league_id=p_league_id and wp.status='cancelled' and wp.cancellation_reason='insufficient_players'
    and r.response='accepted'
    and (wp.season_id=p_season_id or (wp.season_id is null and m.season_id=p_season_id)
      or (wp.season_id is null and wp.match_id is null and lp.start_date is not null and lp.end_date is not null
        and wp.week_start between lp.start_date and lp.end_date))
    and case when m.id is not null then (m.match_date,m.start_time,m.id)<(cutoff.match_date,cutoff.start_time,cutoff.id)
             else wp.week_start<cutoff.match_date and wp.closes_at<((cutoff.match_date+cutoff.start_time) at time zone 'Europe/Istanbul') end
  group by r.player_id
),
consistency_scores as (
  select p.id as player_id,coalesce(a.attended,0)-coalesce(a.unexcused,0)+coalesce(c.cancelled_count,0) as score
  from active_players p
  left join attendance_stats a on a.player_id=p.id
  left join cancellation_stats c on c.player_id=p.id
  where not p.is_guest and (exists(select 1 from prior_matches) or exists(select 1 from cancellation_stats))
),
goal_scores as (
  select p.id as player_id,sum(g.goal_count) as score
  from public.match_goals g join prior_matches m on m.id=g.match_id
  join active_players p on p.id=g.player_id and not p.is_guest
  join public.match_players mp on mp.match_id=g.match_id and mp.player_id=g.player_id and mp.attendance_status='attended'
  group by p.id having sum(g.goal_count)>0
),
assist_scores as (
  select p.id as player_id,sum(a.assist_count) as score
  from public.match_assists a join prior_matches m on m.id=a.match_id
  join active_players p on p.id=a.player_id and not p.is_guest
  join public.match_players mp on mp.match_id=a.match_id and mp.player_id=a.player_id and mp.attendance_status='attended'
  group by p.id having sum(a.assist_count)>0
),
all_scores as (
  select 'skill'::text as category,player_id,score from skill_scores
  union all select 'current_skill',player_id,score from current_skill_scores where score is not null
  union all select 'performance',player_id,score from performance_scores where score is not null
  union all select 'consistency',player_id,score from consistency_scores
  union all select 'goals',player_id,score from goal_scores
  union all select 'assists',player_id,score from assist_scores
),
positions as (
  select category,player_id,rank() over(partition by category order by score desc) as position
  from all_scores
),
rank_maps as (
  select category,jsonb_object_agg(player_id::text,position) as ranks from positions group by category
),
played_scores as (
 select p.id as player_id,count(m.id) as played
 from active_players p
 left join public.match_players mp on mp.player_id=p.id and mp.attendance_status='attended'
 left join prior_matches m on m.id=mp.match_id
 group by p.id
)
select case when exists(select 1 from authorized) then jsonb_build_object(
 'match_date',(select match_date from latest),
 'skill_match_date',(select match_date from skill_cutoff),
 'skill_reliable',(select ready from skill_reliable),
 'current_skill_match_date',(select match_date from current_skill_cutoff),
 'current_skill_reliable',(select ready from current_skill_reliable),
 'has_prior_matches',exists(select 1 from prior_matches),
 'ranks',coalesce((select jsonb_object_agg(category,ranks) from rank_maps),'{}'::jsonb),
 'played',case when exists(select 1 from prior_matches) then coalesce((select jsonb_object_agg(player_id::text,played) from played_scores),'{}'::jsonb) else '{}'::jsonb end
) else null end
$function$
;

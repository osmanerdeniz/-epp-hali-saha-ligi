CREATE OR REPLACE FUNCTION epp_presence.get_season_skill_progress(p_league_id uuid, p_season_id uuid)
 RETURNS TABLE(player_id uuid, initial_scores jsonb, current_scores jsonb, planned_match_count integer, initial_locked boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
WITH cfg AS (
 SELECT lp.planned_match_count AS n,l.initial_ratings_locked_at IS NOT NULL AS locked
 FROM public.league_periods lp JOIN public.leagues l ON l.id=lp.league_id
 WHERE lp.id=p_season_id AND lp.league_id=p_league_id AND auth.uid() IS NOT NULL AND public.is_league_member(p_league_id)
), baseline AS (
 SELECT b.player_id AS pid, x.key, x.value::numeric AS score
 FROM public.get_card_category_averages_v2(p_league_id) b
 JOIN public.get_initial_rating_groups(p_league_id) g ON g.player_id=b.player_id
 CROSS JOIN LATERAL jsonb_each_text(jsonb_build_object('passing',b.passing,'shooting',b.shooting,'effort',b.effort,'defending',b.defending,'teamwork',b.teamwork,'speed',b.speed,'ball_control',b.ball_control,'dribbling',b.dribbling,'stamina',b.stamina,'positioning',b.positioning,'attack',b.attack,'saves',b.saves,'overall',g.average_rating)) x
 CROSS JOIN cfg
), means AS (
 SELECT r.rated_player_id AS pid,r.match_id,x.key,avg(x.value::numeric) AS score
 FROM public.player_ratings r JOIN public.matches m ON m.id=r.match_id
 JOIN public.match_players rp ON rp.match_id=m.id AND rp.player_id=r.rated_player_id AND rp.attendance_status='attended'
 JOIN public.match_players vp ON vp.match_id=m.id AND vp.player_id=r.rater_player_id AND vp.attendance_status='attended'
 JOIN public.players rated ON rated.id=r.rated_player_id AND rated.league_id=m.league_id AND NOT rated.is_guest
 JOIN public.players voter ON voter.id=r.rater_player_id AND voter.league_id=m.league_id AND NOT voter.is_guest
 CROSS JOIN LATERAL jsonb_each_text(jsonb_build_object('passing',r.passing,'shooting',r.shooting,'effort',r.effort,'defending',r.defending,'teamwork',r.teamwork,'speed',r.speed,'ball_control',r.ball_control,'dribbling',r.dribbling,'stamina',r.stamina,'positioning',r.positioning,'attack',r.attack,'saves',r.saves,'overall',coalesce(round((r.passing+r.shooting+r.effort+r.defending+r.teamwork+r.speed+r.ball_control+r.dribbling+r.stamina+r.positioning+r.attack)/11.0,2),r.rating))) x
 CROSS JOIN cfg
 WHERE m.league_id=p_league_id AND m.season_id=p_season_id AND m.status='completed'
 AND m.score_a IS NOT NULL AND m.score_b IS NOT NULL AND r.rater_player_id<>r.rated_player_id
 AND r.passing IS NOT NULL AND x.value IS NOT NULL
 GROUP BY r.rated_player_id,r.match_id,x.key
), scores AS (
 SELECT b.pid,b.key,b.score AS initial,CASE WHEN b.score IS NULL THEN NULL
 WHEN NOT cfg.locked OR cfg.n IS NULL THEN b.score
 ELSE round(greatest(1::numeric,least(10::numeric,b.score + coalesce(sum(mm.score-b.score),0)/greatest(cfg.n,count(mm.score)))),4) END AS current,cfg.n,cfg.locked
 FROM baseline b CROSS JOIN cfg LEFT JOIN means mm ON mm.pid=b.pid AND mm.key=b.key
 GROUP BY b.pid,b.key,b.score,cfg.n,cfg.locked
)
SELECT s.pid,jsonb_object_agg(s.key,s.initial),jsonb_object_agg(s.key,s.current),s.n,s.locked FROM scores s GROUP BY s.pid,s.n,s.locked;
$function$;
revoke all on function epp_presence.get_season_skill_progress(uuid,uuid) from public,anon;
grant execute on function epp_presence.get_season_skill_progress(uuid,uuid) to authenticated;
create or replace function public.get_season_skill_progress(p_league_id uuid,p_season_id uuid) RETURNS TABLE(player_id uuid, initial_scores jsonb, current_scores jsonb, planned_match_count integer, initial_locked boolean) language sql stable set search_path to '' as $$ select * from epp_presence.get_season_skill_progress(p_league_id,p_season_id) $$;
revoke all on function public.get_season_skill_progress(uuid,uuid) from public,anon;
grant execute on function public.get_season_skill_progress(uuid,uuid) to authenticated;

CREATE OR REPLACE FUNCTION epp_presence.get_season_performance_rankings(p_league_id uuid, p_season_id uuid)
 RETURNS TABLE(player_id uuid, first_name text, last_name text, vote_count bigint, rated_match_count bigint, average_rating numeric)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$

    SELECT
        p.id,
        p.first_name,
        p.last_name,
        COUNT(r.id),
        COUNT(DISTINCT m.id),
        ROUND(AVG(coalesce(round((r.passing+r.shooting+r.effort+r.defending+r.teamwork+r.speed+r.ball_control+r.dribbling+r.stamina+r.positioning+r.attack)/11.0,2),r.rating)), 2)

    FROM public.player_ratings r

    JOIN public.matches m
        ON m.id = r.match_id

    JOIN public.players p
        ON p.id = r.rated_player_id

    JOIN public.players voter
        ON voter.id = r.rater_player_id

    JOIN public.match_players rated_mp
        ON rated_mp.match_id = r.match_id
        AND rated_mp.player_id = r.rated_player_id
        AND rated_mp.attendance_status = 'attended'

    JOIN public.match_players rater_mp
        ON rater_mp.match_id = r.match_id
        AND rater_mp.player_id = r.rater_player_id
        AND rater_mp.attendance_status = 'attended'

    WHERE m.league_id = p_league_id
        AND m.season_id = p_season_id
        AND m.status = 'completed'
        AND m.score_a IS NOT NULL
        AND m.score_b IS NOT NULL
        AND p.league_id = p_league_id
        AND voter.league_id = p_league_id
        AND p.is_guest = false
        AND voter.is_guest = false
        AND r.rater_player_id <> r.rated_player_id
        AND public.is_league_member(p_league_id)
        AND EXISTS (
            SELECT 1
            FROM public.league_periods lp
            WHERE lp.id = p_season_id
            AND lp.league_id = p_league_id
        )

    GROUP BY
        p.id,
        p.first_name,
        p.last_name

    ORDER BY
        AVG(coalesce(round((r.passing+r.shooting+r.effort+r.defending+r.teamwork+r.speed+r.ball_control+r.dribbling+r.stamina+r.positioning+r.attack)/11.0,2),r.rating)) DESC,
        p.id;

$function$;
revoke all on function epp_presence.get_season_performance_rankings(uuid,uuid) from public,anon;
grant execute on function epp_presence.get_season_performance_rankings(uuid,uuid) to authenticated;
create or replace function public.get_season_performance_rankings(p_league_id uuid,p_season_id uuid) RETURNS TABLE(player_id uuid, first_name text, last_name text, vote_count bigint, rated_match_count bigint, average_rating numeric) language sql stable set search_path to '' as $$ select * from epp_presence.get_season_performance_rankings(p_league_id,p_season_id) $$;
revoke all on function public.get_season_performance_rankings(uuid,uuid) from public,anon;
grant execute on function public.get_season_performance_rankings(uuid,uuid) to authenticated;

create or replace function epp_presence.match_rating_summary(p_match_id uuid)
 returns table(player_id uuid,vote_count bigint,average_rating numeric)
 language sql stable security definer set search_path to '' as $$
 select r.rated_player_id,count(*),round(avg(coalesce(round((r.passing+r.shooting+r.effort+r.defending+r.teamwork+r.speed+r.ball_control+r.dribbling+r.stamina+r.positioning+r.attack)/11.0,2),r.rating)),2)
 from public.player_ratings r join public.matches m on m.id=r.match_id
 join public.players p on p.id=r.rated_player_id and p.league_id=m.league_id and not p.is_guest
 join public.players v on v.id=r.rater_player_id and v.league_id=m.league_id and not v.is_guest
 join public.match_players mp on mp.match_id=m.id and mp.player_id=p.id and mp.attendance_status='attended'
 join public.match_players vp on vp.match_id=m.id and vp.player_id=v.id and vp.attendance_status='attended'
 where m.id=p_match_id and m.status='completed' and m.score_a is not null and m.score_b is not null
 and auth.uid() is not null and public.is_league_member(m.league_id) and r.rater_player_id<>r.rated_player_id
 group by r.rated_player_id
 $$;
revoke all on function epp_presence.match_rating_summary(uuid) from public,anon;
grant execute on function epp_presence.match_rating_summary(uuid) to authenticated;
create or replace function public.epp_match_rating_summary(p_match_id uuid)
 returns table(player_id uuid,vote_count bigint,average_rating numeric) language sql stable set search_path to '' as $$select * from epp_presence.match_rating_summary(p_match_id)$$;
revoke all on function public.epp_match_rating_summary(uuid) from public,anon;
grant execute on function public.epp_match_rating_summary(uuid) to authenticated;

-- Raw performance submissions are private, like the existing initial-rating policy.
alter policy player_ratings_read_members_v1 on public.player_ratings to authenticated
using (exists(select 1 from public.matches m where m.id=player_ratings.match_id and public.is_league_member(m.league_id)
 and (public.is_league_admin(m.league_id) or exists(select 1 from public.players p where p.id=player_ratings.rater_player_id and p.league_id=m.league_id and p.auth_user_id=(select auth.uid()) and p.is_active))));

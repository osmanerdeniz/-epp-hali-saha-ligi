-- Calibrate consistent reviewer severity/leniency without altering any rating.
-- Use the legacy rule for historical award cutoffs preceding this change.
create or replace function epp_presence.quality_metrics(p_league uuid,p_asof timestamptz)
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
  select rater_id,score-(ordered[(n/2+case when n/2>=idx then 1 else 0 end)::int]+ordered[((n+1)/2+case when (n+1)/2>=idx then 1 else 0 end)::int])/2.0 signed_deviation
  from grouped where n>=4
 ), calibration as (
  select rater_id,count(*) n,
   case when count(*)>=15 and p_asof>=timestamptz '2027-01-02 10:47:49+00'
    then greatest(-2::numeric,least(2::numeric,round(percentile_cont(0.5) within group(order by signed_deviation)::numeric,3)))
    else 0::numeric end bias
  from comparisons group by rater_id
 ), reliability_rows as (
  select c.rater_id,round(greatest(0,least(100,100*(1-avg(0.25*abs(c.signed_deviation)+0.75*abs(c.signed_deviation-k.bias))/9))),1) reliability,count(*) comparison_count
  from comparisons c join calibration k on k.rater_id=c.rater_id
  group by c.rater_id
 ), appreciation_rows as (
  select target_id,round(greatest(0,least(100,100*(1-avg(abs(score-mean_score))/4.5))),1) appreciation,count(*) appreciation_count
  from grouped where n>=2 group by target_id
 )
 select coalesce(r.rater_id,a.target_id),r.reliability,coalesce(r.comparison_count,0),a.appreciation,coalesce(a.appreciation_count,0)
 from reliability_rows r full join appreciation_rows a on a.target_id=r.rater_id
$$;
revoke all on function epp_presence.quality_metrics(uuid,timestamptz) from public,anon,authenticated;
-- Close new MVP elections at 10:00 Istanbul the following day.
-- Preserve already historical polls; freeze a mathematically guaranteed sole winner.
create table epp_internal.match_mvp_early_results (
 match_id uuid primary key references public.matches(id) on delete cascade,
 winner_player_id uuid not null references public.players(id) on delete cascade,
 winner_team text not null,
 winner_votes integer not null check(winner_votes>0),
 total_votes integer not null check(total_votes>=winner_votes),
 eligible_count integer not null check(eligible_count>=total_votes),
 closed_at timestamptz not null default now()
);
alter table epp_internal.match_mvp_early_results enable row level security;
revoke all on table epp_internal.match_mvp_early_results from public, anon, authenticated;
CREATE OR REPLACE FUNCTION epp_internal.mvp_deadline(m matches)
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ SELECT ((m.match_date + 1) + (case when m.match_date < date '2026-12-30' then time '18:00' else time '10:00' end)) AT TIME ZONE 'Europe/Istanbul' $function$;
-- Count only currently valid votes; an uncast voter cannot vote for themself.
-- Check every candidate, including those who currently have zero votes.
create function epp_internal.mvp_try_early_close(m public.matches)
returns void language plpgsql volatile set search_path to ''
as $function$
begin
 if m.match_date < date '2026-12-30' or m.status<>'completed'
    or m.score_a is null or m.score_b is null or now()>=epp_internal.mvp_deadline(m) then return; end if;
 if exists(select 1 from epp_internal.match_mvp_early_results e where e.match_id=m.id) then return; end if;
 with eligible as (
  select p.id from public.match_players mp join public.players p on p.id=mp.player_id
  where mp.match_id=m.id and mp.attendance_status='attended' and p.league_id=m.league_id
    and p.is_active and not p.is_guest and p.auth_user_id is not null
 ), candidates as (
  select p.id,mp.team from public.match_players mp join public.players p on p.id=mp.player_id
  where mp.match_id=m.id and mp.attendance_status='attended' and p.league_id=m.league_id and not p.is_guest
 ), valid_votes as (
  select v.voter_player_id,v.candidate_player_id from epp_internal.match_mvp_votes v
  join eligible e on e.id=v.voter_player_id join candidates c on c.id=v.candidate_player_id
  where v.match_id=m.id
 ), counts as (
  select c.id,c.team,count(v.voter_player_id)::int as votes
  from candidates c left join valid_votes v on v.candidate_player_id=c.id group by c.id,c.team
 ), remaining as (
  select e.id from eligible e where not exists(
   select 1 from epp_internal.match_mvp_votes v where v.match_id=m.id and v.voter_player_id=e.id
  )
 ), totals as (
  select (select count(*)::int from eligible) as eligible_count,
    (select count(*)::int from valid_votes) as total_votes
 )
 insert into epp_internal.match_mvp_early_results(match_id,winner_player_id,winner_team,winner_votes,total_votes,eligible_count)
 select m.id,c.id,c.team,c.votes,t.total_votes,t.eligible_count from counts c cross join totals t
 where c.votes>0 and t.total_votes<t.eligible_count
   and not exists (
    select 1 from counts rival where rival.id<>c.id
      and rival.votes+(select count(*) from remaining r where r.id<>rival.id)>=c.votes
   )
 on conflict(match_id) do nothing;
end $function$;
revoke all on function epp_internal.mvp_try_early_close(public.matches) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.get_match_mvp(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.matches%rowtype; me uuid; candidates jsonb; eligible_count integer; total integer; own uuid; leaders jsonb; deadline timestamptz; closed boolean; early epp_internal.match_mvp_early_results%rowtype;
begin
 if auth.uid() is null then return jsonb_build_object('visible',false); end if;
 select * into m from public.matches where id=p_match_id and public.is_league_member(league_id);
 if not found or m.status<>'completed' or m.score_a is null or m.score_b is null then return jsonb_build_object('visible',false); end if;
 deadline:=epp_internal.mvp_deadline(m);
 select p.id into me from public.match_players mp join public.players p on p.id=mp.player_id where mp.match_id=m.id and mp.attendance_status='attended' and p.league_id=m.league_id and p.is_active and not p.is_guest and p.auth_user_id=auth.uid() limit 1;
 select count(*) into eligible_count from public.match_players mp join public.players p on p.id=mp.player_id where mp.match_id=m.id and mp.attendance_status='attended' and p.league_id=m.league_id and p.is_active and not p.is_guest and p.auth_user_id is not null;
 select coalesce(jsonb_agg(jsonb_build_object('player_id',p.id,'name',concat_ws(' ',p.first_name,p.last_name),'team',mp.team) order by p.first_name,p.last_name),'[]'::jsonb) into candidates
 from public.match_players mp join public.players p on p.id=mp.player_id where mp.match_id=m.id and mp.attendance_status='attended' and p.league_id=m.league_id and not p.is_guest;
 select count(*) into total from epp_internal.match_mvp_votes v
 join public.match_players vp on vp.match_id=v.match_id and vp.player_id=v.voter_player_id and vp.attendance_status='attended'
 join public.match_players cp on cp.match_id=v.match_id and cp.player_id=v.candidate_player_id and cp.attendance_status='attended'
 join public.players voter on voter.id=v.voter_player_id and voter.league_id=m.league_id and voter.is_active and not voter.is_guest and voter.auth_user_id is not null
 join public.players candidate on candidate.id=v.candidate_player_id and candidate.league_id=m.league_id and not candidate.is_guest
 where v.match_id=m.id;
 select candidate_player_id into own from epp_internal.match_mvp_votes where match_id=m.id and voter_player_id=me;
 select * into early from epp_internal.match_mvp_early_results where match_id=m.id;
 closed:=early.match_id is not null or now()>=deadline or (eligible_count>0 and total>=eligible_count);
 if early.match_id is not null then
  eligible_count:=early.eligible_count;
  total:=early.total_votes;
  select jsonb_build_array(jsonb_build_object('player_id',p.id,'name',concat_ws(' ',p.first_name,p.last_name),'team',coalesce(mp.team,early.winner_team),'votes',early.winner_votes))
  into leaders from public.players p left join public.match_players mp on mp.match_id=m.id and mp.player_id=p.id
  where p.id=early.winner_player_id and p.league_id=m.league_id;
 elsif closed and total>0 then
  with counts as (
    select v.candidate_player_id, count(*) as votes
    from epp_internal.match_mvp_votes v
    join public.match_players vp on vp.match_id=v.match_id and vp.player_id=v.voter_player_id and vp.attendance_status='attended'
    join public.match_players cp on cp.match_id=v.match_id and cp.player_id=v.candidate_player_id and cp.attendance_status='attended'
    join public.players voter on voter.id=v.voter_player_id and voter.league_id=m.league_id and voter.is_active and not voter.is_guest and voter.auth_user_id is not null
    join public.players candidate on candidate.id=v.candidate_player_id and candidate.league_id=m.league_id and not candidate.is_guest
    where v.match_id=m.id group by v.candidate_player_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('player_id',p.id,'name',concat_ws(' ',p.first_name,p.last_name),'team',mp.team,'votes',c.votes) order by p.first_name,p.last_name),'[]'::jsonb)
   into leaders from counts c join public.players p on p.id=c.candidate_player_id join public.match_players mp on mp.match_id=m.id and mp.player_id=p.id where c.votes=(select max(votes) from counts);
 end if;
 return jsonb_build_object('visible',true,'closed',closed,'closed_reason',case when early.match_id is not null then 'clinched' when now()>=deadline then 'deadline' when closed then 'all_voted' else null end,'deadline',deadline,'eligible_count',eligible_count,'total_votes',total,'own_vote',own,'can_vote',not closed and me is not null and own is null and jsonb_array_length(candidates)>1,'candidates',case when me is not null and not closed and own is null then (select coalesce(jsonb_agg(x),'[]'::jsonb) from jsonb_array_elements(candidates) x where x->>'player_id'<>me::text) else '[]'::jsonb end,'winners',coalesce(leaders,'[]'::jsonb));
end $function$;
CREATE OR REPLACE FUNCTION public.cast_match_mvp_vote(p_match_id uuid, p_candidate_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m public.matches%rowtype; me uuid; status jsonb;
begin
 if auth.uid() is null then raise exception 'Giriş gerekli.'; end if;
 select * into m from public.matches where id=p_match_id and public.is_league_member(league_id) for update;
 if not found or m.status<>'completed' or m.score_a is null or m.score_b is null then raise exception 'Yalnızca tamamlanmış maçlar için oy verilebilir.'; end if;
 select p.id into me from public.match_players mp join public.players p on p.id=mp.player_id where mp.match_id=m.id and mp.attendance_status='attended' and p.league_id=m.league_id and p.is_active and not p.is_guest and p.auth_user_id=auth.uid() limit 1;
 if me is null then raise exception 'Yalnızca maça katılan lig oyuncuları oy verebilir.'; end if;
 if p_candidate_id is null or me=p_candidate_id then raise exception 'Kendine oy veremezsin.'; end if;
 if not exists(select 1 from public.match_players mp join public.players p on p.id=mp.player_id where mp.match_id=m.id and mp.attendance_status='attended' and p.id=p_candidate_id and p.league_id=m.league_id and not p.is_guest) then raise exception 'Bu oyuncu oylamaya uygun değil.'; end if;
 status:=public.get_match_mvp(m.id);
 if not coalesce((status->>'can_vote')::boolean,false) then raise exception 'Oylama kapalı veya oyun zaten kaydedilmiş.'; end if;
 insert into epp_internal.match_mvp_votes(match_id,voter_player_id,candidate_player_id) values(m.id,me,p_candidate_id);
 perform epp_internal.mvp_try_early_close(m);
 return public.get_match_mvp(m.id);
end $function$;
CREATE OR REPLACE FUNCTION epp_push_internal.candidates()
 RETURNS TABLE(league_id uuid, event_key text, kind text, title text, body text, route text, expires_at timestamp with time zone, users uuid[])
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with polls as (
  select w.*,m.status as match_status,((m.match_date+m.start_time) at time zone 'Europe/Istanbul') as match_start,
   (select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted') as accepted
  from public.weekly_polls w left join public.matches m on m.id=w.match_id
 ), ms as (
  select m.*,((m.match_date+m.start_time) at time zone 'Europe/Istanbul') as starts,
    epp_internal.mvp_deadline(m) as mvp_end,
    array(select distinct p.auth_user_id from public.match_players mp join public.players p on p.id=mp.player_id
      where mp.match_id=m.id and mp.attendance_status='attended' and p.league_id=m.league_id and p.is_active and not p.is_guest and p.auth_user_id is not null) as attended_users,
    array(select distinct p.auth_user_id from public.match_players mp join public.players p on p.id=mp.player_id
      where mp.match_id=m.id and mp.team in ('A','B') and p.league_id=m.league_id and p.is_active and not p.is_guest and p.auth_user_id is not null
      union select distinct p.auth_user_id from public.weekly_polls w join public.weekly_poll_responses r on r.poll_id=w.id and r.response='accepted' join public.players p on p.id=r.player_id
      where w.match_id=m.id and w.status in ('open','closed') and p.league_id=m.league_id and p.is_active and not p.is_guest and p.auth_user_id is not null) as playing_users,
    (select count(*) from epp_internal.match_mvp_votes v
      join public.match_players vp on vp.match_id=v.match_id and vp.player_id=v.voter_player_id and vp.attendance_status='attended'
      join public.match_players cp on cp.match_id=v.match_id and cp.player_id=v.candidate_player_id and cp.attendance_status='attended'
      join public.players voter on voter.id=v.voter_player_id and voter.league_id=m.league_id and voter.is_active and not voter.is_guest and voter.auth_user_id is not null
      join public.players candidate on candidate.id=v.candidate_player_id and candidate.league_id=m.league_id and not candidate.is_guest
      where v.match_id=m.id) as votes
   from public.matches m
 )
 select w.league_id,'poll_open:'||w.id,'poll_open','⚽ Katılım anketi açıldı!','Bu haftaki maç için katılım durumunu bildir. Kontenjan '||w.player_limit||' kişi.','participation',
  least(coalesce(w.closes_at,now()+interval '1 day'),now()+interval '1 day'),
  null::uuid[]
 from polls w where w.status='open' and w.opens_at<=now() and (w.closes_at is null or w.closes_at>now()) and (w.match_status is null or w.match_status='planned')
 union all
 select w.league_id,'poll_reminder:'||w.id,'poll_reminder','⏳ Katılım hatırlatması','Katılım durumun henüz kesinleşmedi. Katılabilecek misin?','participation',
  least(coalesce(w.closes_at,now()+interval '12 hours'),now()+interval '12 hours'),
  null::uuid[]
 from polls w where w.status='open' and w.opens_at<=now()-interval '24 hours' and (w.closes_at is null or w.closes_at>now()) and w.accepted<w.player_limit and (w.match_status is null or w.match_status='planned')
 union all
 select w.league_id,'roster_full:'||w.id,'roster_full','✅ Kadro kontenjanı doldu','Katılım anketinde '||w.player_limit||' kişilik kontenjana ulaşıldı.','participation',
  least(coalesce(w.match_start,now()+interval '1 day'),now()+interval '1 day'),
  null::uuid[]
 from polls w where w.status in ('open','closed') and w.opens_at<=now() and w.accepted>=w.player_limit
 and (w.match_status='planned' and w.match_start>now() or w.match_id is null and w.status='open' and (w.closes_at is null or w.closes_at>now()))
 union all
 select m.league_id,'teams:'||m.id,'teams','👕 Takım dizilişleri açıklandı','Maç kadrosu ve saha dizilişleri hazır.','matches',least(m.starts,now()+interval '1 day'),null::uuid[]
 from ms m join public.match_formations f on f.match_id=m.id where m.status='planned' and m.starts>now()
   and cardinality(f.team_a)>0 and cardinality(f.team_b)>0
   and f.team_a @> array(select player_id from public.match_players where match_id=m.id and team='A')
   and f.team_b @> array(select player_id from public.match_players where match_id=m.id and team='B')
   and f.team_a <@ array(select player_id from public.match_players where match_id=m.id and team='A')
   and f.team_b <@ array(select player_id from public.match_players where match_id=m.id and team='B')
 union all
 select m.league_id,'match_reminder:'||m.id,'match_reminder','⚽ Maçına 2 saat kaldı!',to_char(m.match_date,'DD.MM.YYYY')||' saat '||to_char(m.start_time,'HH24:MI')||' maçını unutma.','matches',m.starts,null::uuid[]
 from ms m where m.status='planned' and m.starts>now() and m.starts<=now()+interval '2 hours'
 union all
 select m.league_id,'result:'||m.id,'result','📊 Maç sonucu açıklandı',coalesce(m.team_a_name,'A Takımı')||' '||m.score_a||' – '||m.score_b||' '||coalesce(m.team_b_name,'B Takımı')||'.','matches',now()+interval '1 day',null::uuid[]
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null
 union all
 select m.league_id,'rating:'||m.id,'rating','⭐ Performans değerlendirmesi açıldı','Oynadığın maçtaki oyuncuları değerlendirebilirsin.','ratings',now()+interval '1 day',null::uuid[]
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null
 union all
 select m.league_id,'rating:'||m.id||':reminder','rating','⏳ Maç değerlendirmesi hatırlatması','Henüz tüm takım arkadaşlarını değerlendirmedin. Değerlendirme ekranından kaldığın yerden devam edebilirsin.','ratings',
 ((m.match_date + case when m.end_time<m.start_time then 1 else 0 end + m.end_time) at time zone 'Europe/Istanbul')+interval '72 hours',null::uuid[]
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null
 and now()>=((m.match_date + case when m.end_time<m.start_time then 1 else 0 end + m.end_time) at time zone 'Europe/Istanbul')+interval '24 hours'
 and now()<((m.match_date + case when m.end_time<m.start_time then 1 else 0 end + m.end_time) at time zone 'Europe/Istanbul')+interval '72 hours'
 union all
 select m.league_id,'mvp:'||m.id,'mvp','🏆 Maçın adamı belli oldu!','Maçın adamı oylamasının sonucunu uygulamadan görebilirsin.','ratings',now()+interval '1 day',null::uuid[]
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null
 and ((m.votes>0 and (now()>=m.mvp_end or (cardinality(m.attended_users)>0 and m.votes>=cardinality(m.attended_users))))
   or exists(select 1 from epp_internal.match_mvp_early_results e where e.match_id=m.id))
 union all
 select m.league_id,'cancelled:match:'||m.id,'cancelled','❌ Maç iptal edildi',to_char(m.match_date,'DD.MM.YYYY')||' tarihli maç iptal edildi.','matches',now()+interval '1 day',null::uuid[]
 from ms m where m.status='cancelled'
 union all
 select w.league_id,'cancelled:poll:'||w.id,'cancelled','❌ Katılım anketi iptal edildi','Bu haftaki katılım anketi iptal edildi. Ayrıntılar için Katılım ekranına bak.','participation',now()+interval '1 day',
  null::uuid[]
 from polls w where w.status='cancelled' and w.match_status is distinct from 'cancelled'
 union all
 select r.* from epp_push_internal.payment_reminder_candidates(now()) r
$function$;

-- Include any already-open election that has mathematically concluded at rollout.
-- The row lock is the same lock acquired by the existing vote RPC.
do $backfill$
declare m public.matches%rowtype;
begin
 for m in select * from public.matches where match_date>=date '2026-12-30'
   and status='completed' and score_a is not null and score_b is not null
   and now()<epp_internal.mvp_deadline(matches) for update
 loop
  perform epp_internal.mvp_try_early_close(m);
 end loop;
end $backfill$;

-- EPP: match-day payment reminder, using existing in-app and push delivery.
set local lock_timeout = '4s';
alter table public.epp_notification_preferences drop constraint epp_notification_preferences_kind_check, add constraint epp_notification_preferences_kind_check CHECK ((kind = ANY (ARRAY['poll_open'::text, 'poll_reminder'::text, 'roster_full'::text, 'teams'::text, 'match_reminder'::text, 'result'::text, 'rating'::text, 'mvp'::text, 'cancelled'::text, 'announcement'::text, 'schedule_change'::text, 'payment_reminder'::text])));
alter table public.epp_notifications drop constraint epp_notifications_kind_check, add constraint epp_notifications_kind_check CHECK ((kind = ANY (ARRAY['poll_open'::text, 'poll_reminder'::text, 'roster_full'::text, 'teams'::text, 'match_reminder'::text, 'result'::text, 'rating'::text, 'mvp'::text, 'cancelled'::text, 'announcement'::text, 'schedule_change'::text, 'payment_reminder'::text])));
alter table epp_push_internal.events drop constraint events_kind_check, add constraint events_kind_check CHECK ((kind = ANY (ARRAY['poll_open'::text, 'poll_reminder'::text, 'roster_full'::text, 'teams'::text, 'match_reminder'::text, 'result'::text, 'rating'::text, 'mvp'::text, 'cancelled'::text, 'announcement'::text, 'schedule_change'::text, 'payment_reminder'::text])));

-- A published, still-valid fee belongs to exactly one match and league.
-- Exclude non-members, hired keepers, paid entries and stale rosters.
create or replace function epp_push_internal.payment_reminder_users(p_league uuid,p_match uuid)
returns uuid[] language sql stable set search_path to '' as $fn$
 with fee as (
  select f.*,m.league_id
  from public.matches m
  join epp_internal.match_fee_records f on f.match_id=m.id and f.venue_id=m.venue_id
  join public.weekly_polls w on w.id=f.poll_id and w.match_id=m.id and w.league_id=m.league_id
  left join epp_internal.match_variable_costs c on c.match_id=m.id
  where m.id=p_match and m.league_id=p_league and m.status='planned'
    and f.published_at is not null and f.collect_fee>0 and w.status in ('open','closed')
    and (c.match_id is null or (f.water_fee is not distinct from c.water_fee and f.keeper_fee is not distinct from c.keeper_fee))
    and (not (coalesce(w.rented_keepers_configured,false)
              or not exists(select 1 from epp_internal.match_payment_entries e where e.match_id=m.id and e.paid_at is not null))
         or (f.keeper_count=(select count(*) from public.weekly_poll_responses r join public.players p on p.id=r.player_id where r.poll_id=w.id and r.response='accepted' and p.rented_keeper_slot is not null)
         and coalesce(f.water_participant_count,f.participant_count)=(select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted')))
    and not exists(
      select r.player_id from public.weekly_poll_responses r join public.players p on p.id=r.player_id where r.poll_id=w.id and r.response='accepted' and p.rented_keeper_slot is null
      except select e.player_id from epp_internal.match_payment_entries e where e.match_id=m.id)
    and not exists(
      select e.player_id from epp_internal.match_payment_entries e where e.match_id=m.id
      except select r.player_id from public.weekly_poll_responses r join public.players p on p.id=r.player_id where r.poll_id=w.id and r.response='accepted' and p.rented_keeper_slot is null)
 )
 select coalesce(array_agg(distinct p.auth_user_id),array[]::uuid[])
 from fee f join epp_internal.match_payment_entries e on e.match_id=f.match_id and e.paid_at is null
 join public.players p on p.id=e.player_id and p.league_id=f.league_id and p.is_active and not p.is_guest and p.rented_keeper_slot is null
 join auth.users u on u.id=p.auth_user_id
 where p.auth_user_id is not null
$fn$;

-- Existing minutely scheduler; a brief grace window tolerates scheduling jitter.
-- Date in the key deduplicates same-day runs without suppressing a rescheduled match.
create or replace function epp_push_internal.payment_reminder_candidates(p_now timestamptz)
returns table(league_id uuid,event_key text,kind text,title text,body text,route text,expires_at timestamptz,users uuid[])
language sql stable set search_path to '' as $fn$
 select m.league_id,'payment_reminder:'||m.id||':'||m.match_date,'payment_reminder'::text,
   'Maç ücreti hatırlatması'::text,'Ücretler maç öncesinde toplanmaktadır, pamuk ellerinizi cebinizde görmek isteriz:) Şimdiden teşekkür ederiz😊'::text,'matches'::text,
   (m.match_date+m.start_time) at time zone 'Europe/Istanbul',a.users
 from public.matches m
 cross join lateral (select epp_push_internal.payment_reminder_users(m.league_id,m.id) as users) a
 where m.status='planned' and m.match_date=(p_now at time zone 'Europe/Istanbul')::date
  and p_now >= ((m.match_date+time '12:45') at time zone 'Europe/Istanbul')
  and p_now < ((m.match_date+time '12:45') at time zone 'Europe/Istanbul')+interval '5 minutes'
  and p_now < ((m.match_date+m.start_time) at time zone 'Europe/Istanbul')
  and cardinality(a.users)>0
$fn$;

revoke all on function epp_push_internal.payment_reminder_users(uuid,uuid) from public, anon, authenticated;
revoke all on function epp_push_internal.payment_reminder_candidates(timestamptz) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION epp_push_internal.audience(p_user uuid, p_league uuid, p_kind text, p_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
 declare source_id uuid; w public.weekly_polls%rowtype; v_match uuid; v_poll boolean;
 begin
  if p_kind='payment_reminder' then
    if p_key !~ '^payment_reminder:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}:[0-9]{4}-[0-9]{2}-[0-9]{2}$' then return false; end if;
    source_id:=split_part(p_key,':',2)::uuid;
    return exists(select 1 from public.matches m where m.id=source_id and m.league_id=p_league
      and m.match_date::text=split_part(p_key,':',3))
      and coalesce(p_user=any(epp_push_internal.payment_reminder_users(p_league,source_id)),false);
  end if;
  if p_kind in ('result','mvp','cancelled','announcement') then return true; end if;
  if p_kind not in ('poll_open','poll_reminder','roster_full','teams','match_reminder','rating','schedule_change') then return false;end if;
  source_id:=split_part(p_key,':',2)::uuid;
  -- Targeted waitlist offer: it becomes invalid if withdrawn, accepted, or full.
  if p_kind='poll_open' and split_part(p_key,':',3)='waitlist_offer' then
   select * into w from public.weekly_polls where id=source_id and league_id=p_league;
   if not found or not epp_presence.valid_poll_open(w) then return false;end if;
   return (select count(*) from public.weekly_poll_responses where poll_id=w.id and response='accepted')<w.player_limit
    and exists(select 1 from epp_presence.poll_waitlist q join public.players p on p.id=q.player_id where q.poll_id=w.id and q.status='offered' and q.player_id::text=split_part(p_key,':',4) and p.auth_user_id=p_user and p.league_id=p_league and p.is_active and not p.is_guest);
  end if;
  if p_kind='rating' and split_part(p_key,':',3)='reminder' then
    return exists(select 1 from public.matches m where m.id=source_id and m.league_id=p_league) and epp_presence.match_rating_pending(p_user,source_id);
  end if;
  v_poll:=p_kind in ('poll_open','poll_reminder','roster_full');
  if v_poll then
    select * into w from public.weekly_polls where id=source_id and league_id=p_league;
    if not found then return false;end if;
    v_match:=w.match_id;
  else
    v_match:=source_id;
    if not exists(select 1 from public.matches m where m.id=v_match and m.league_id=p_league) then return false;end if;
    select * into w from public.weekly_polls where league_id=p_league and match_id=v_match and status in ('open','closed') order by opens_at desc,id desc limit 1;
  end if;
  return exists(
    select 1 from public.players p
    left join public.weekly_poll_responses r on r.player_id=p.id and r.poll_id=w.id
    left join public.match_players mp on mp.player_id=p.id and mp.match_id=v_match
    where p.league_id=p_league and p.auth_user_id=p_user and p.is_active and not p.is_guest
    and (p_kind<>'poll_open' or case when split_part(p_key,':',3)='invite' then p.id::text=split_part(p_key,':',4) else not coalesce(p.id=any(w.invite_only_player_ids),false) end)
    and epp_push_internal.audience_rule(p_kind,r.response,
        case when w.id is null then not p.invite_only else not coalesce(p.id=any(w.invite_only_player_ids),false) or coalesce(p.id=any(w.invited_player_ids),false) end,
        -- A roster assignment after a refusal is an explicit admin override; a later refusal wins.
        mp.id is not null and mp.team in ('A','B') and mp.attendance_status in ('pending','attended')
          and (r.response is distinct from 'declined' or mp.created_at>r.updated_at or mp.attendance_status='attended')
          and (not v_poll or not coalesce(p.id=any(w.invite_only_player_ids),false) or coalesce(p.id=any(w.invited_player_ids),false)),
        mp.attendance_status='attended'
    )
  );
 end $function$;

CREATE OR REPLACE FUNCTION epp_push_internal.deliverable(n epp_notifications)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 declare k text; source_id uuid;
 begin
  if n.expires_at<=now() then return false;end if;
  if n.kind in ('result','mvp','cancelled','announcement') then return true;end if;
  select event_key into k from epp_push_internal.events where id=n.event_id and league_id=n.league_id;
  if not found or not epp_push_internal.audience(n.user_id,n.league_id,n.kind,k) then return false;end if;
  source_id:=split_part(k,':',2)::uuid;
  if n.kind in ('poll_open','poll_reminder','roster_full') then
    return exists(select 1 from public.weekly_polls w left join public.matches m on m.id=w.match_id where w.id=source_id and w.league_id=n.league_id
      and (w.match_id is null or (m.status='planned' and now()<((m.match_date+m.start_time) at time zone 'Europe/Istanbul')))
      and (n.kind='roster_full' and w.status in ('open','closed') and (select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted')>=w.player_limit
        or n.kind in ('poll_open','poll_reminder') and w.status='open' and w.opens_at<=now() and (w.closes_at is null or w.closes_at>now())
        and (n.kind='poll_open' and split_part(k,':',3)<>'invite' or (select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted')<w.player_limit)));
  end if;
  if n.kind='rating' then return exists(select 1 from public.matches m where m.id=source_id and m.league_id=n.league_id and m.status='completed' and m.score_a is not null and m.score_b is not null);end if;
  return exists(select 1 from public.matches m where m.id=source_id and m.league_id=n.league_id and m.status='planned'
    and now()<((m.match_date+m.start_time) at time zone 'Europe/Istanbul')
    and (n.kind='payment_reminder' and now()>=((m.match_date+time '12:45') at time zone 'Europe/Istanbul')
      or n.kind='teams' or n.kind='match_reminder' and now()>=((m.match_date+m.start_time) at time zone 'Europe/Istanbul')-interval '2 hours'
      or n.kind='schedule_change' and n.body=epp_push_internal.schedule_body(m.id)));
 end $function$;

CREATE OR REPLACE FUNCTION epp_push_internal.pref(p_user uuid, p_league uuid, p_kind text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce((select enabled from public.epp_notification_preferences where user_id=p_user and league_id=p_league and kind=p_kind),case when p_kind='payment_reminder' then not exists(select 1 from public.epp_notification_preferences p where p.user_id=p_user and p.league_id=p_league and p.kind<>'payment_reminder' group by p.user_id,p.league_id having count(*)=11 and bool_and(not p.enabled)) else p_kind in ('poll_open','poll_reminder','roster_full','teams','match_reminder','result','rating','mvp','cancelled','announcement','schedule_change') end)
$function$;

CREATE OR REPLACE FUNCTION epp_presence.notification_matrix(p_league_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 v_rows jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_league_admin(p_league_id),false)
 then raise exception 'Bu rapor yalnızca lig yöneticilerine açıktır.' using errcode='42501'; end if;
 with roster as (
  select distinct on(coalesce(p.auth_user_id,p.id))
   p.id,p.first_name,p.last_name,p.auth_user_id
  from public.players p
  where p.league_id=p_league_id and p.is_active and not p.is_guest
  order by coalesce(p.auth_user_id,p.id),p.created_at,p.id
 ), categories(kind) as (
  values ('poll_open'),('poll_reminder'),('roster_full'),('teams'),('match_reminder'),
   ('result'),('rating'),('mvp'),('cancelled'),('announcement'),('schedule_change'),('payment_reminder')
 ), chosen as (
  select r.auth_user_id,jsonb_object_agg(c.kind,jsonb_build_object(
   'enabled',coalesce(p.enabled,epp_push_internal.pref(r.auth_user_id,p_league_id,c.kind)),
   'explicit',p.enabled is not null
  )) as preferences
  from roster r join auth.users u on u.id=r.auth_user_id cross join categories c
  left join public.epp_notification_preferences p
    on p.league_id=p_league_id and p.user_id=r.auth_user_id and p.kind=c.kind
  group by r.auth_user_id
 ), active_subscription as (
  select distinct s.user_id from public.epp_push_subscriptions s
  join roster r on r.auth_user_id=s.user_id
  where s.league_id=p_league_id and s.enabled
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'player_id',r.id,'name',concat_ws(' ',r.first_name,r.last_name),
  'registered',u.id is not null,
  'active_subscription',case when u.id is not null then a.user_id is not null else null end,
  'preferences',coalesce(c.preferences,'{}'::jsonb)
 ) order by r.first_name,r.last_name,r.id),'[]'::jsonb)
 into v_rows
 from roster r left join auth.users u on u.id=r.auth_user_id
 left join chosen c on c.auth_user_id=r.auth_user_id
 left join active_subscription a on a.user_id=r.auth_user_id;
 return jsonb_build_object('players',v_rows);
end;
$function$;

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
    ((m.match_date+1+time '18:00') at time zone 'Europe/Istanbul') as mvp_end,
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
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null and m.votes>0
 and (now()>=m.mvp_end or (cardinality(m.attended_users)>0 and m.votes>=cardinality(m.attended_users)))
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

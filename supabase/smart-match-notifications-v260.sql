-- Akıllı maç bazlı bildirim matrisi V2.60.
alter table public.epp_notification_preferences drop constraint epp_notification_preferences_kind_check, add constraint epp_notification_preferences_kind_check check(kind in ('poll_open','poll_reminder','roster_full','teams','match_reminder','result','rating','mvp','cancelled','announcement','schedule_change'));
alter table public.epp_notifications drop constraint epp_notifications_kind_check, add constraint epp_notifications_kind_check check(kind in ('poll_open','poll_reminder','roster_full','teams','match_reminder','result','rating','mvp','cancelled','announcement','schedule_change'));
alter table epp_push_internal.events drop constraint events_kind_check, add constraint events_kind_check check(kind in ('poll_open','poll_reminder','roster_full','teams','match_reminder','result','rating','mvp','cancelled','announcement','schedule_change'));

create or replace function epp_push_internal.audience_rule(p_kind text,p_response text,p_invited boolean,p_roster boolean,p_attended boolean)
 returns boolean language sql immutable set search_path to '' as $$
 select case
   when p_kind in ('result','mvp','cancelled','announcement') then true
   when p_kind='rating' then coalesce(p_attended,false)
   when p_kind='poll_open' then coalesce(p_invited,false) and p_response is null
   when p_kind='poll_reminder' then coalesce(p_invited,false) and (p_response is null or p_response='undecided') and not coalesce(p_roster,false)
   when p_kind='roster_full' then (coalesce(p_invited,false) and p_response is distinct from 'declined') or coalesce(p_roster,false)
   when p_kind in ('teams','match_reminder','schedule_change') then (coalesce(p_invited,false) and p_response='accepted') is true or coalesce(p_roster,false)
   else false end
 $$;

create or replace function epp_push_internal.audience(p_user uuid,p_league uuid,p_kind text,p_key text)
 returns boolean language plpgsql stable set search_path to '' as $$
 declare source_id uuid; w public.weekly_polls%rowtype; v_match uuid; v_poll boolean;
 begin
  if p_kind in ('result','mvp','cancelled','announcement') then return true; end if;
  if p_kind not in ('poll_open','poll_reminder','roster_full','teams','match_reminder','rating','schedule_change') then return false;end if;
  source_id:=split_part(p_key,':',2)::uuid;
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
 end $$;

create or replace function epp_push_internal.schedule_body(p_match uuid)
 returns text language sql stable set search_path to '' as $$
 select 'Yeni maç bilgisi: '||to_char(m.match_date,'DD.MM.YYYY')||' '||to_char(m.start_time,'HH24:MI')||'–'||to_char(m.end_time,'HH24:MI')||' · '||coalesce(v.name,'Saha henüz belirtilmedi')||'.'
 from public.matches m left join public.venues v on v.id=m.venue_id and v.league_id=m.league_id where m.id=p_match
 $$;

revoke all on function epp_push_internal.audience_rule(text,text,boolean,boolean,boolean),epp_push_internal.audience(uuid,uuid,text,text),epp_push_internal.schedule_body(uuid) from public,anon,authenticated;
grant execute on function epp_push_internal.audience_rule(text,text,boolean,boolean,boolean),epp_push_internal.audience(uuid,uuid,text,text),epp_push_internal.schedule_body(uuid) to service_role;

CREATE OR REPLACE FUNCTION epp_push_internal.pref(p_user uuid, p_league uuid, p_kind text)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce((select enabled from public.epp_notification_preferences where user_id=p_user and league_id=p_league and kind=p_kind),p_kind in ('poll_open','poll_reminder','roster_full','teams','match_reminder','result','rating','mvp','cancelled','announcement','schedule_change'))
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
$function$;

CREATE OR REPLACE FUNCTION epp_push_internal.deliverable(n public.epp_notifications)
 RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
 AS $$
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
    and (n.kind='teams' or n.kind='match_reminder' and now()>=((m.match_date+m.start_time) at time zone 'Europe/Istanbul')-interval '2 hours'
      or n.kind='schedule_change' and n.body=epp_push_internal.schedule_body(m.id)));
 end $$;

CREATE OR REPLACE FUNCTION epp_push_internal.emit(p_league uuid,p_key text,p_kind text,p_title text,p_body text,p_route text,p_expires timestamptz,p_users uuid[] DEFAULT NULL::uuid[],p_creator uuid DEFAULT NULL::uuid)
 RETURNS uuid LANGUAGE plpgsql SET search_path TO '' AS $$
 declare eid uuid; ev epp_push_internal.events%rowtype; fresh boolean:=false;
 begin
  insert into epp_push_internal.events(league_id,event_key,kind,title,body,route,expires_at,created_by)
  values(p_league,p_key,p_kind,p_title,p_body,p_route,p_expires,p_creator)
  on conflict(event_key) do nothing returning id into eid;
  fresh:=eid is not null;
  if not fresh and p_kind not in ('poll_reminder','roster_full','teams','match_reminder','rating') then return null;end if;
  select * into ev from epp_push_internal.events where event_key=p_key and league_id=p_league;
  if not found or ev.expires_at<=now() then return null;end if;
  -- Newly eligible users may receive a still-active event once. No duplicate inbox entry or job.
  with new_notifs as (
   insert into public.epp_notifications(event_id,league_id,user_id,kind,title,body,route,expires_at)
   select ev.id,p_league,m.user_id,ev.kind,ev.title,ev.body,ev.route,ev.expires_at from epp_push_internal.members(p_league) m
   where (p_users is null or m.user_id=any(p_users)) and epp_push_internal.audience(m.user_id,p_league,ev.kind,p_key)
   on conflict(event_id,user_id) do nothing returning id,user_id,league_id,kind
  )
  insert into epp_push_internal.jobs(subscription_id,notification_id,kind)
  select s.id,n.id,'notification' from new_notifs n join public.epp_push_subscriptions s on s.user_id=n.user_id and s.league_id=n.league_id and s.enabled
  where epp_push_internal.pref(n.user_id,n.league_id,n.kind)
  on conflict do nothing;
  return ev.id;
 end $$;

CREATE OR REPLACE FUNCTION epp_push_internal.scan()
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare cfg jsonb; e record;
begin
 -- Same one-minute scheduler, no duplicate poll dispatch through the old scanner.
 for e in select c.* from epp_push_internal.candidates() c where not exists(select 1 from epp_push_internal.events x where x.event_key=c.event_key and (c.kind not in ('poll_reminder','roster_full','teams','match_reminder','rating') or x.expires_at<=now())) loop
  perform epp_push_internal.emit(e.league_id,e.event_key,e.kind,e.title,e.body,e.route,e.expires_at,e.users,null);
 end loop;
 update epp_push_internal.jobs j set status='failed',lease=null
 where j.status in ('pending','sending') and j.due_at<=now()
 and (j.attempts>=3 or not exists(select 1 from public.epp_push_subscriptions s where s.id=j.subscription_id and s.enabled and epp_push_internal.is_member(s.user_id,s.league_id))
  or (j.kind='test' and j.created_at<=now()-interval '10 minutes')
  or (j.kind='poll' and not exists(select 1 from public.weekly_polls p join public.epp_push_subscriptions s on s.id=j.subscription_id and s.league_id=p.league_id where p.id=j.poll_id and p.status='open' and p.opens_at<=now() and (p.closes_at is null or p.closes_at>now()) and epp_push_internal.audience(s.user_id,s.league_id,'poll_open','poll_open:'||p.id) and epp_push_internal.pref(s.user_id,s.league_id,'poll_open')))
  or (j.kind='notification' and not exists(select 1 from public.epp_notifications n join public.epp_push_subscriptions s on s.id=j.subscription_id where n.id=j.notification_id and n.user_id=s.user_id and n.league_id=s.league_id and epp_push_internal.deliverable(n) and epp_push_internal.pref(n.user_id,n.league_id,n.kind))));
 cfg:=epp_push_internal.get_config();
 if cfg->>'public_key' is null or exists(select 1 from epp_push_internal.jobs where status in ('pending','sending') and attempts<3 and due_at<=now()) then
  perform net.http_post(url:='https://qdmtdthaviveqhffdbue.supabase.co/functions/v1/epp-push-dispatch',headers:=jsonb_build_object('Content-Type','application/json','x-epp-dispatch-token',cfg->>'token'),body:='{}'::jsonb,timeout_milliseconds:=55000);
 end if;
end$function$;

CREATE OR REPLACE FUNCTION epp_presence.invite_poll_guests(p_poll_id uuid, p_player_ids uuid[])
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare w public.weekly_polls%rowtype; candidate record; n integer:=0; expiry timestamptz;
begin
 if auth.uid() is null then raise exception 'Giriş gerekli.';end if;
 select * into w from public.weekly_polls where id=p_poll_id and public.is_league_admin(league_id) for update;
 if not found then raise exception 'Anket bulunamadı veya yönetici yetkiniz yok.';end if;
 if w.status<>'open' or w.opens_at>now() or (w.closes_at is not null and w.closes_at<=now()) or
   (w.match_id is not null and not exists(select 1 from public.matches m where m.id=w.match_id and m.league_id=w.league_id and m.status='planned' and now()<((m.match_date+m.start_time) at time zone 'Europe/Istanbul')-interval '1 hour'))
 then raise exception 'Davet yalnızca cevaplamaya açık ankette gönderilebilir.';end if;
 if (select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted')>=w.player_limit then raise exception 'Katılım kontenjanı doldu.';end if;
 if coalesce(cardinality(p_player_ids),0)=0 then return 0;end if;
 if exists(select 1 from unnest(p_player_ids) x(id) where x.id is null or not(x.id=any(w.invite_only_player_ids)) or not exists(select 1 from public.players p where p.id=x.id and p.league_id=w.league_id and p.is_active and not p.is_guest and p.auth_user_id is not null and exists(select 1 from auth.users u where u.id=p.auth_user_id)))
 then raise exception 'Yalnızca bu anketin aktif ve hesabı eşleşmiş misafir oyuncuları davet edilebilir.';end if;
 expiry:=least(coalesce(w.closes_at,now()+interval '1 day'),now()+interval '1 day');
 for candidate in select distinct p.id,p.auth_user_id from public.players p where p.id=any(p_player_ids) and not(p.id=any(w.invited_player_ids)) loop
   w.invited_player_ids:=array_append(w.invited_player_ids,candidate.id);
   update public.weekly_polls set invited_player_ids=w.invited_player_ids where id=w.id;
   perform epp_push_internal.emit(w.league_id,'poll_open:'||w.id||':invite:'||candidate.id,'poll_open','⚽ Maç davetin var!','Bu haftaki maç için davet edildin. Katılım durumunu bildir.','participation',expiry,array[candidate.auth_user_id],auth.uid());
   n:=n+1;
 end loop;

 return n;
end $function$;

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
   ('result'),('rating'),('mvp'),('cancelled'),('announcement'),('schedule_change')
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

CREATE OR REPLACE FUNCTION public.epp_push_worker_claim()
 RETURNS TABLE(job_id uuid, lease_id uuid, subscription_id uuid, endpoint text, p256dh text, auth_key text, kind text, poll_id uuid, player_limit integer)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 with candidates as (
  select j.id from epp_push_internal.jobs j
  join public.epp_push_subscriptions s on s.id=j.subscription_id
  left join public.weekly_polls p on p.id=j.poll_id
  where j.status in ('pending','sending') and j.due_at<=now() and j.attempts<3 and s.enabled 
   and epp_push_internal.is_member(s.user_id,s.league_id)
   and (j.kind='test' and j.created_at>now()-interval '10 minutes'
     or j.kind='poll' and p.status='open' and p.opens_at<=now() and (p.closes_at is null or p.closes_at>now()) and p.league_id=s.league_id and epp_push_internal.audience(s.user_id,s.league_id,'poll_open','poll_open:'||p.id) and epp_push_internal.pref(s.user_id,s.league_id,'poll_open'))
  order by j.created_at,j.id limit 60 for update of j skip locked
 ), claimed as (
  update epp_push_internal.jobs j set status='sending',attempts=j.attempts+1,lease=gen_random_uuid(),due_at=now()+interval '3 minutes'
  from candidates c where j.id=c.id returning j.*
 )
 select j.id,j.lease,s.id,s.endpoint,s.p256dh,s.auth_key,j.kind,j.poll_id,p.player_limit
 from claimed j join public.epp_push_subscriptions s on s.id=j.subscription_id left join public.weekly_polls p on p.id=j.poll_id
$function$;

create or replace function epp_push_internal.notify_schedule_change()
 returns trigger language plpgsql security definer set search_path to '' as $$
 declare starts timestamptz;
 begin
  starts:=(new.match_date+new.start_time) at time zone 'Europe/Istanbul';
  if old.status='planned' and new.status='planned' and starts>now() and
      (old.match_date,old.start_time,old.end_time,old.venue_id) is distinct from (new.match_date,new.start_time,new.end_time,new.venue_id) then
    perform epp_push_internal.emit(new.league_id,'schedule_change:'||new.id||':'||gen_random_uuid(),'schedule_change','🗓️ Maç bilgileri değişti',epp_push_internal.schedule_body(new.id),'matches',least(starts,now()+interval '1 day'),null,auth.uid());
  end if;
  return new;
 end $$;
revoke all on function epp_push_internal.notify_schedule_change() from public,anon,authenticated;
create trigger epp_match_schedule_notification after update of match_date,start_time,end_time,venue_id on public.matches for each row execute function epp_push_internal.notify_schedule_change();
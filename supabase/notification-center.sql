-- Provisioning reference for V2.36; already applied to the production database.

-- EPP notification center (V2.36). Private event ledger and per-recipient inbox.
create table epp_push_internal.events (
 id uuid primary key default gen_random_uuid(), league_id uuid not null references public.leagues(id) on delete cascade,
 event_key text not null unique, kind text not null check(kind in ('poll_open','poll_reminder','roster_full','teams','match_reminder','result','rating','mvp','cancelled','announcement')),
 title text not null, body text not null, route text not null check(route in ('participation','matches','ratings','notifications')),
 created_at timestamptz not null default now(), expires_at timestamptz not null, created_by uuid references auth.users(id) on delete set null
);
alter table epp_push_internal.events enable row level security;
create index epp_notification_events_league on epp_push_internal.events(league_id,created_at desc);
create table public.epp_notifications (
 id uuid primary key default gen_random_uuid(), event_id uuid not null references epp_push_internal.events(id) on delete cascade,
 league_id uuid not null references public.leagues(id) on delete cascade, user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check(kind in ('poll_open','poll_reminder','roster_full','teams','match_reminder','result','rating','mvp','cancelled','announcement')), title text not null, body text not null, route text not null check(route in ('participation','matches','ratings','notifications')),
 created_at timestamptz not null default now(), expires_at timestamptz not null, read_at timestamptz,
 unique(event_id,user_id)
);
alter table public.epp_notifications enable row level security;
revoke all on public.epp_notifications from public,anon,authenticated;
grant select,update(read_at) on public.epp_notifications to authenticated;
grant select on public.epp_notifications to service_role;
create policy epp_notification_read on public.epp_notifications for select to authenticated using(user_id=(select auth.uid()) and public.is_league_member(league_id));
create policy epp_notification_mark_read on public.epp_notifications for update to authenticated using(user_id=(select auth.uid()) and public.is_league_member(league_id)) with check(user_id=(select auth.uid()) and public.is_league_member(league_id));
create index epp_notifications_user on public.epp_notifications(user_id,league_id,created_at desc);
create index epp_notifications_unread on public.epp_notifications(user_id,league_id) where read_at is null;
create table public.epp_notification_preferences (
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 league_id uuid not null references public.leagues(id) on delete cascade,
 kind text not null check(kind in ('poll_open','poll_reminder','roster_full','teams','match_reminder','result','rating','mvp','cancelled','announcement')), enabled boolean not null,
 primary key(user_id,league_id,kind)
);
alter table public.epp_notification_preferences enable row level security;
revoke all on public.epp_notification_preferences from public,anon,authenticated;
grant select,insert,update on public.epp_notification_preferences to authenticated;
grant select on public.epp_notification_preferences to service_role;
create policy epp_pref_read on public.epp_notification_preferences for select to authenticated using(user_id=(select auth.uid()) and public.is_league_member(league_id));
create policy epp_pref_insert on public.epp_notification_preferences for insert to authenticated with check(user_id=(select auth.uid()) and public.is_league_member(league_id));
create policy epp_pref_update on public.epp_notification_preferences for update to authenticated using(user_id=(select auth.uid()) and public.is_league_member(league_id)) with check(user_id=(select auth.uid()) and public.is_league_member(league_id));
alter table epp_push_internal.jobs add column notification_id uuid references public.epp_notifications(id) on delete cascade;
-- Existing poll/test jobs and their guarantees are retained; extend the validated job types.
alter table epp_push_internal.jobs drop constraint jobs_kind_check, drop constraint jobs_check;
alter table epp_push_internal.jobs add constraint jobs_kind_check check(kind in ('poll','test','notification'));
alter table epp_push_internal.jobs add constraint jobs_check check((kind='test' and poll_id is null and notification_id is null) or (kind='poll' and poll_id is not null and notification_id is null) or (kind='notification' and poll_id is null and notification_id is not null));
create unique index epp_notification_device_job on epp_push_internal.jobs(notification_id,subscription_id) where notification_id is not null;

create function epp_push_internal.members(p_league uuid) returns table(user_id uuid) language sql stable set search_path='' as $$
 select p.auth_user_id from public.players p where p.league_id=p_league and p.is_active and not p.is_guest and p.auth_user_id is not null
 union select a.user_id from public.league_admins a where a.league_id=p_league and a.role in ('main_admin','assistant_admin')
$$;
revoke all on function epp_push_internal.members(uuid) from public,anon,authenticated;
create function epp_push_internal.pref(p_user uuid,p_league uuid,p_kind text) returns boolean language sql stable set search_path='' as $$
 select coalesce((select enabled from public.epp_notification_preferences where user_id=p_user and league_id=p_league and kind=p_kind),p_kind in ('poll_open','poll_reminder','roster_full','teams','match_reminder','result','rating','mvp','cancelled','announcement'))
$$;
revoke all on function epp_push_internal.pref(uuid,uuid,text) from public,anon,authenticated;
grant execute on function epp_push_internal.pref(uuid,uuid,text) to service_role;

create function epp_push_internal.emit(p_league uuid,p_key text,p_kind text,p_title text,p_body text,p_route text,p_expires timestamptz,p_users uuid[] default null,p_creator uuid default null) returns uuid language plpgsql set search_path='' as $$
declare eid uuid;
begin
 insert into epp_push_internal.events(league_id,event_key,kind,title,body,route,expires_at,created_by)
 values(p_league,p_key,p_kind,p_title,p_body,p_route,p_expires,p_creator)
 on conflict(event_key) do nothing returning id into eid;
 if eid is null then return null; end if;
 insert into public.epp_notifications(event_id,league_id,user_id,kind,title,body,route,expires_at)
 select eid,p_league,m.user_id,p_kind,p_title,p_body,p_route,p_expires from epp_push_internal.members(p_league) m
 where p_users is null or m.user_id=any(p_users);
 insert into epp_push_internal.jobs(subscription_id,notification_id,kind)
 select s.id,n.id,'notification' from public.epp_notifications n
 join public.epp_push_subscriptions s on s.user_id=n.user_id and s.league_id=n.league_id and s.enabled
 where n.event_id=eid and p_expires>now() and epp_push_internal.pref(n.user_id,n.league_id,n.kind)
 on conflict do nothing;
 return eid;
end$$;
revoke all on function epp_push_internal.emit(uuid,text,text,text,text,text,timestamptz,uuid[],uuid) from public,anon,authenticated;

-- Each automatic event has a stable key. Only first effective occurrence is notified.
create function epp_push_internal.candidates() returns table(league_id uuid,event_key text,kind text,title text,body text,route text,expires_at timestamptz,users uuid[]) language sql stable set search_path='' as $$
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
  least(coalesce(w.closes_at,now()+interval '1 day'),now()+interval '1 day'),null::uuid[]
 from polls w where w.status='open' and w.opens_at<=now() and (w.closes_at is null or w.closes_at>now()) and (w.match_status is null or w.match_status='planned')
 union all
 select w.league_id,'poll_reminder:'||w.id,'poll_reminder','⏳ Katılım hatırlatması','Henüz ankete cevap vermedin. Katılım durumunu bildir.','participation',
  least(coalesce(w.closes_at,now()+interval '12 hours'),now()+interval '12 hours'),
  array(select distinct p.auth_user_id from public.players p where p.league_id=w.league_id and p.is_active and not p.is_guest and p.auth_user_id is not null
    and not exists(select 1 from public.weekly_poll_responses r where r.poll_id=w.id and r.player_id=p.id))
 from polls w where w.status='open' and w.opens_at<=now()-interval '24 hours' and (w.closes_at is null or w.closes_at>now()) and w.accepted<w.player_limit and (w.match_status is null or w.match_status='planned')
 union all
 select w.league_id,'roster_full:'||w.id,'roster_full','✅ Kadro kontenjanı doldu','Katılım anketinde '||w.player_limit||' kişilik kontenjana ulaşıldı.','participation',
  least(coalesce(w.match_start,now()+interval '1 day'),now()+interval '1 day'),null::uuid[]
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
 select m.league_id,'match_reminder:'||m.id,'match_reminder','⚽ Maçına 2 saat kaldı!',to_char(m.match_date,'DD.MM.YYYY')||' saat '||to_char(m.start_time,'HH24:MI')||' maçını unutma.','matches',m.starts,m.playing_users
 from ms m where m.status='planned' and m.starts>now() and m.starts<=now()+interval '2 hours'
 union all
 select m.league_id,'result:'||m.id,'result','📊 Maç sonucu açıklandı',coalesce(m.team_a_name,'A Takımı')||' '||m.score_a||' – '||m.score_b||' '||coalesce(m.team_b_name,'B Takımı')||'.','matches',now()+interval '1 day',null::uuid[]
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null
 union all
 select m.league_id,'rating:'||m.id,'rating','⭐ Performans değerlendirmesi açıldı','Oynadığın maçtaki oyuncuları değerlendirebilirsin.','ratings',now()+interval '1 day',m.attended_users
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null
 union all
 select m.league_id,'mvp:'||m.id,'mvp','🏆 Maçın adamı belli oldu!','Maçın adamı oylamasının sonucunu uygulamadan görebilirsin.','ratings',now()+interval '1 day',null::uuid[]
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null and m.votes>0
 and (now()>=m.mvp_end or (cardinality(m.attended_users)>0 and m.votes>=cardinality(m.attended_users)))
 union all
 select m.league_id,'cancelled:match:'||m.id,'cancelled','❌ Maç iptal edildi',to_char(m.match_date,'DD.MM.YYYY')||' tarihli maç iptal edildi.','matches',now()+interval '1 day',null::uuid[]
 from ms m where m.status='cancelled'
 union all
 select w.league_id,'cancelled:poll:'||w.id,'cancelled','❌ Katılım anketi iptal edildi','Bu haftaki katılım anketi iptal edildi. Ayrıntılar için Katılım ekranına bak.','participation',now()+interval '1 day',null::uuid[]
 from polls w where w.status='cancelled' and w.match_status is distinct from 'cancelled'
$$;
revoke all on function epp_push_internal.candidates() from public,anon,authenticated;
-- Existing events are recorded without recipients, so deployment never broadcasts past matches/polls.
insert into epp_push_internal.events(league_id,event_key,kind,title,body,route,expires_at)
select league_id,event_key,kind,title,body,route,expires_at from epp_push_internal.candidates() on conflict(event_key) do nothing;

create function public.epp_push_worker_claim_notifications() returns table(job_id uuid,lease_id uuid,subscription_id uuid,endpoint text,p256dh text,auth_key text,kind text,poll_id uuid,player_limit integer,title text,body text,route text,notification_id uuid,ttl integer) language sql security invoker set search_path='' as $$
 with candidates as (
 select j.id from epp_push_internal.jobs j join public.epp_notifications n on n.id=j.notification_id
 join public.epp_push_subscriptions s on s.id=j.subscription_id
 where j.kind='notification' and j.status in ('pending','sending') and j.due_at<=now() and j.attempts<3
 and s.enabled and s.user_id=n.user_id and s.league_id=n.league_id and n.expires_at>now() and epp_push_internal.is_member(s.user_id,s.league_id) and epp_push_internal.pref(n.user_id,n.league_id,n.kind)
 order by j.created_at,j.id limit 60 for update of j skip locked
 ), claimed as (
 update epp_push_internal.jobs j set status='sending',attempts=j.attempts+1,lease=gen_random_uuid(),due_at=now()+interval '3 minutes'
 from candidates c where j.id=c.id returning j.*
 )
 select j.id,j.lease,s.id,s.endpoint,s.p256dh,s.auth_key,j.kind,null::uuid,null::integer,n.title,n.body,n.route,n.id,greatest(1,least(1800,extract(epoch from (n.expires_at-now()))::integer))
 from claimed j join public.epp_push_subscriptions s on s.id=j.subscription_id join public.epp_notifications n on n.id=j.notification_id
$$;
revoke all on function public.epp_push_worker_claim_notifications() from public,anon,authenticated;
grant execute on function public.epp_push_worker_claim_notifications() to service_role;

create function epp_push_internal.announce(p_league uuid,p_title text,p_body text,p_players uuid[] default null) returns uuid language plpgsql security definer set search_path='' as $$
declare users uuid[]; eid uuid;
begin
 if auth.uid() is null or not public.is_league_admin(p_league) then raise exception 'Yönetici yetkisi gerekli.'; end if;
 if p_title is null or p_body is null or length(trim(p_title)) not between 1 and 80 or length(trim(p_body)) not between 1 and 300 then raise exception 'Başlık 1–80, mesaj 1–300 karakter olmalı.';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_league::text||'announcement',0));
 if exists(select 1 from epp_push_internal.events where league_id=p_league and kind='announcement' and created_at>now()-interval '1 minute') then raise exception 'Yeni duyuru için bir dakika bekle.';end if;
 if (select count(*) from epp_push_internal.events where league_id=p_league and kind='announcement' and created_at>now()-interval '1 day')>=10 then raise exception 'Günlük duyuru sınırına ulaşıldı.';end if;
 if p_players is not null then
  if cardinality(p_players)=0 or cardinality(p_players)>500 then raise exception 'Oyuncu seçimi gerekli.';end if;
  if exists(select 1 from unnest(p_players) x(id) where not exists(select 1 from public.players p where p.id=x.id and p.league_id=p_league and p.is_active and not p.is_guest and p.auth_user_id is not null)) then raise exception 'Geçersiz veya üye hesabı olmayan oyuncu.';end if;
  select array_agg(distinct auth_user_id) into users from public.players where id=any(p_players) and league_id=p_league;
 end if;
 eid:=epp_push_internal.emit(p_league,'announcement:'||gen_random_uuid(),'announcement',trim(p_title),trim(p_body),'notifications',now()+interval '1 day',users,auth.uid());
 return eid;
end$$;
revoke all on function epp_push_internal.announce(uuid,text,text,uuid[]) from public,anon,authenticated;
grant execute on function epp_push_internal.announce(uuid,text,text,uuid[]) to authenticated;
create function public.epp_notification_announce(p_league uuid,p_title text,p_body text,p_players uuid[] default null) returns uuid language sql security invoker set search_path='' as $$select epp_push_internal.announce(p_league,p_title,p_body,p_players)$$;
revoke all on function public.epp_notification_announce(uuid,text,text,uuid[]) from public,anon,authenticated;
grant execute on function public.epp_notification_announce(uuid,text,text,uuid[]) to authenticated;
create function epp_push_internal.report(p_league uuid) returns table(id uuid,kind text,title text,created_at timestamptz,recipients bigint,devices bigint,sent bigint,pending bigint,failed bigint) language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.is_league_admin(p_league) then raise exception 'Yönetici yetkisi gerekli.';end if;
 return query select e.id,e.kind,e.title,e.created_at,count(distinct n.id),count(j.id),count(j.id) filter(where j.status='sent'),count(j.id) filter(where j.status in ('pending','sending')),count(j.id) filter(where j.status='failed')
 from epp_push_internal.events e join public.epp_notifications n on n.event_id=e.id left join epp_push_internal.jobs j on j.notification_id=n.id
 where e.league_id=p_league group by e.id order by e.created_at desc limit 50;
end$$;
revoke all on function epp_push_internal.report(uuid) from public,anon,authenticated;
grant execute on function epp_push_internal.report(uuid) to authenticated;
create function public.epp_notification_report(p_league uuid) returns table(id uuid,kind text,title text,created_at timestamptz,recipients bigint,devices bigint,sent bigint,pending bigint,failed bigint) language sql stable security invoker set search_path='' as $$select * from epp_push_internal.report(p_league)$$;
revoke all on function public.epp_notification_report(uuid) from public,anon,authenticated;
grant execute on function public.epp_notification_report(uuid) to authenticated;

create or replace function epp_push_internal.scan() returns void language plpgsql set search_path='' as $$
declare cfg jsonb; e record;
begin
 -- Same one-minute scheduler, no duplicate poll dispatch through the old scanner.
 for e in select c.* from epp_push_internal.candidates() c where not exists(select 1 from epp_push_internal.events x where x.event_key=c.event_key) loop
  perform epp_push_internal.emit(e.league_id,e.event_key,e.kind,e.title,e.body,e.route,e.expires_at,e.users,null);
 end loop;
 update epp_push_internal.jobs j set status='failed',lease=null
 where j.status in ('pending','sending') and j.due_at<=now()
 and (j.attempts>=3 or not exists(select 1 from public.epp_push_subscriptions s where s.id=j.subscription_id and s.enabled and epp_push_internal.is_member(s.user_id,s.league_id))
  or (j.kind='test' and j.created_at<=now()-interval '10 minutes')
  or (j.kind='poll' and not exists(select 1 from public.weekly_polls p where p.id=j.poll_id and p.status='open' and p.opens_at<=now() and (p.closes_at is null or p.closes_at>now())))
  or (j.kind='notification' and not exists(select 1 from public.epp_notifications n join public.epp_push_subscriptions s on s.id=j.subscription_id where n.id=j.notification_id and n.user_id=s.user_id and n.league_id=s.league_id and n.expires_at>now() and epp_push_internal.pref(n.user_id,n.league_id,n.kind))));
 cfg:=epp_push_internal.get_config();
 if cfg->>'public_key' is null or exists(select 1 from epp_push_internal.jobs where status in ('pending','sending') and attempts<3 and due_at<=now()) then
  perform net.http_post(url:='https://qdmtdthaviveqhffdbue.supabase.co/functions/v1/epp-push-dispatch',headers:=jsonb_build_object('Content-Type','application/json','x-epp-dispatch-token',cfg->>'token'),body:='{}'::jsonb,timeout_milliseconds:=55000);
 end if;
end$$;


-- Avoid stale invitations/reminders when match or poll state changes before dispatch.
create function epp_push_internal.deliverable(n public.epp_notifications) returns boolean language plpgsql stable security definer set search_path='' as $$
declare k text; source_id uuid;
begin
 if n.expires_at<=now() then return false;end if;
 if n.kind not in ('poll_open','poll_reminder','roster_full','teams','match_reminder') then return true;end if;
 select event_key into k from epp_push_internal.events where id=n.event_id and league_id=n.league_id;
 if not found then return false;end if;
 source_id:=split_part(k,':',2)::uuid;
 if n.kind in ('poll_open','poll_reminder','roster_full') then
  return exists(select 1 from public.weekly_polls w left join public.matches m on m.id=w.match_id where w.id=source_id and w.league_id=n.league_id
   and (w.match_id is null or (m.status='planned' and now()<((m.match_date+m.start_time) at time zone 'Europe/Istanbul')))
   and (n.kind='roster_full' and w.status in ('open','closed') and (select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted')>=w.player_limit
    or n.kind in ('poll_open','poll_reminder') and w.status='open' and w.opens_at<=now() and (w.closes_at is null or w.closes_at>now()) and
       (n.kind='poll_open' or (select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted')<w.player_limit
         and not exists(select 1 from public.weekly_poll_responses r join public.players p on p.id=r.player_id where r.poll_id=w.id and p.auth_user_id=n.user_id))));
 end if;
 return exists(select 1 from public.matches m where m.id=source_id and m.league_id=n.league_id and m.status='planned'
   and now()<((m.match_date+m.start_time) at time zone 'Europe/Istanbul')
   and (n.kind='teams' or now()>=((m.match_date+m.start_time) at time zone 'Europe/Istanbul')-interval '2 hours'));
end$$;
revoke all on function epp_push_internal.deliverable(public.epp_notifications) from public,anon,authenticated;
grant execute on function epp_push_internal.deliverable(public.epp_notifications) to service_role;
create or replace function public.epp_push_worker_claim_notifications() returns table(job_id uuid,lease_id uuid,subscription_id uuid,endpoint text,p256dh text,auth_key text,kind text,poll_id uuid,player_limit integer,title text,body text,route text,notification_id uuid,ttl integer) language sql security invoker set search_path='' as $$
 with candidates as (
 select j.id from epp_push_internal.jobs j join public.epp_notifications n on n.id=j.notification_id
 join public.epp_push_subscriptions s on s.id=j.subscription_id
 where j.kind='notification' and j.status in ('pending','sending') and j.due_at<=now() and j.attempts<3
 and s.enabled and s.user_id=n.user_id and s.league_id=n.league_id and epp_push_internal.deliverable(n) and epp_push_internal.is_member(s.user_id,s.league_id) and epp_push_internal.pref(n.user_id,n.league_id,n.kind)
 order by j.created_at,j.id limit 60 for update of j skip locked
 ), claimed as (
 update epp_push_internal.jobs j set status='sending',attempts=j.attempts+1,lease=gen_random_uuid(),due_at=now()+interval '3 minutes'
 from candidates c where j.id=c.id returning j.*
 )
 select j.id,j.lease,s.id,s.endpoint,s.p256dh,s.auth_key,j.kind,null::uuid,null::integer,n.title,n.body,n.route,n.id,greatest(1,least(1800,extract(epoch from (n.expires_at-now()))::integer))
 from claimed j join public.epp_push_subscriptions s on s.id=j.subscription_id join public.epp_notifications n on n.id=j.notification_id
$$;
revoke all on function public.epp_push_worker_claim_notifications() from public,anon,authenticated;
grant execute on function public.epp_push_worker_claim_notifications() to service_role;

create or replace function epp_push_internal.scan() returns void language plpgsql set search_path='' as $$
declare cfg jsonb; e record;
begin
 -- Same one-minute scheduler, no duplicate poll dispatch through the old scanner.
 for e in select c.* from epp_push_internal.candidates() c where not exists(select 1 from epp_push_internal.events x where x.event_key=c.event_key) loop
  perform epp_push_internal.emit(e.league_id,e.event_key,e.kind,e.title,e.body,e.route,e.expires_at,e.users,null);
 end loop;
 update epp_push_internal.jobs j set status='failed',lease=null
 where j.status in ('pending','sending') and j.due_at<=now()
 and (j.attempts>=3 or not exists(select 1 from public.epp_push_subscriptions s where s.id=j.subscription_id and s.enabled and epp_push_internal.is_member(s.user_id,s.league_id))
  or (j.kind='test' and j.created_at<=now()-interval '10 minutes')
  or (j.kind='poll' and not exists(select 1 from public.weekly_polls p where p.id=j.poll_id and p.status='open' and p.opens_at<=now() and (p.closes_at is null or p.closes_at>now())))
  or (j.kind='notification' and not exists(select 1 from public.epp_notifications n join public.epp_push_subscriptions s on s.id=j.subscription_id where n.id=j.notification_id and n.user_id=s.user_id and n.league_id=s.league_id and epp_push_internal.deliverable(n) and epp_push_internal.pref(n.user_id,n.league_id,n.kind))));
 cfg:=epp_push_internal.get_config();
 if cfg->>'public_key' is null or exists(select 1 from epp_push_internal.jobs where status in ('pending','sending') and attempts<3 and due_at<=now()) then
  perform net.http_post(url:='https://qdmtdthaviveqhffdbue.supabase.co/functions/v1/epp-push-dispatch',headers:=jsonb_build_object('Content-Type','application/json','x-epp-dispatch-token',cfg->>'token'),body:='{}'::jsonb,timeout_milliseconds:=55000);
 end if;
end$$;

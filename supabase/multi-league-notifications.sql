-- Phase 4: independent notification devices and dispatch.
-- Only apply after foundation, isolation, memberships, directory.
-- No notifications sent by this migration; existing scheduler transport retained.
begin;
create table epp_push_internal.device_owners(
 endpoint text primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 p256dh text not null,
 auth_key text not null,
 unique(endpoint,user_id)
);
alter table epp_push_internal.device_owners enable row level security;
revoke all on epp_push_internal.device_owners from public,anon,authenticated;
insert into epp_push_internal.device_owners(endpoint,user_id,p256dh,auth_key)
 select endpoint,user_id,p256dh,auth_key from public.epp_push_subscriptions;

alter table public.epp_push_subscriptions add constraint epp_push_device_owner_fkey
 foreign key(endpoint,user_id) references epp_push_internal.device_owners(endpoint,user_id) on delete cascade;
alter table public.epp_push_subscriptions add constraint epp_push_league_device_key unique(user_id,league_id,endpoint);
alter table public.epp_push_subscriptions drop constraint epp_push_subscriptions_endpoint_key;

create function epp_push_internal.guard_device_owner()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.endpoint,old.user_id) is distinct from (new.endpoint,new.user_id) then
   raise exception 'Cihaz sahipliği değiştirilemez.' using errcode='42501';
 end if;
 insert into epp_push_internal.device_owners(endpoint,user_id,p256dh,auth_key)
 values(new.endpoint,new.user_id,new.p256dh,new.auth_key) on conflict(endpoint) do nothing;
 if not exists(select 1 from epp_push_internal.device_owners d where d.endpoint=new.endpoint
   and d.user_id=new.user_id and d.p256dh=new.p256dh and d.auth_key=new.auth_key) then
   raise exception 'Cihaz kaydı doğrulanamadı. Bildirimleri yeniden aç.' using errcode='42501';
 end if;
 return new;
end
$$;
revoke all on function epp_push_internal.guard_device_owner() from public,anon,authenticated;
create trigger epp_push_check_device_owner before insert or update of endpoint,user_id,p256dh,auth_key
 on public.epp_push_subscriptions for each row execute function epp_push_internal.guard_device_owner();

create function epp_push_internal.device_owned(p_endpoint text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from epp_push_internal.device_owners d where d.endpoint=p_endpoint and d.user_id=auth.uid())
$$;
revoke all on function epp_push_internal.device_owned(text) from public,anon,authenticated;
grant execute on function epp_push_internal.device_owned(text) to authenticated;
create function public.epp_push_device_owned(p_endpoint text)
returns boolean language sql stable security invoker set search_path='' as $$
 select epp_push_internal.device_owned(p_endpoint)
$$;
revoke all on function public.epp_push_device_owned(text) from public,anon,authenticated;
grant execute on function public.epp_push_device_owned(text) to authenticated;

-- A recipient can mark read, but cannot rewrite the message or transfer it to
-- another league; the policies alone are not a column-level privilege.
create function epp_push_internal.guard_notification_identity()
returns trigger language plpgsql set search_path='' as $$
begin
 if current_user in ('authenticated','anon') and
  (new.id,new.event_id,new.league_id,new.user_id,new.kind,new.title,new.body,new.route,new.created_at,new.expires_at)
  is distinct from
  (old.id,old.event_id,old.league_id,old.user_id,old.kind,old.title,old.body,old.route,old.created_at,old.expires_at)
 then raise exception 'Bildirim içeriği değiştirilemez.' using errcode='42501'; end if;
 return new;
end
$$;
revoke all on function epp_push_internal.guard_notification_identity() from public,anon,authenticated;
create trigger epp_push_notification_identity before update on public.epp_notifications
 for each row execute function epp_push_internal.guard_notification_identity();

alter table epp_push_internal.events add constraint epp_push_events_league_key unique(league_id,event_key);
alter table epp_push_internal.events drop constraint events_event_key_key;
CREATE OR REPLACE FUNCTION epp_push_internal.emit(p_league uuid, p_key text, p_kind text, p_title text, p_body text, p_route text, p_expires timestamp with time zone, p_users uuid[] DEFAULT NULL::uuid[], p_creator uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
 declare eid uuid; ev epp_push_internal.events%rowtype; fresh boolean:=false;
 begin
  insert into epp_push_internal.events(league_id,event_key,kind,title,body,route,expires_at,created_by)
  values(p_league,p_key,p_kind,p_title,p_body,p_route,p_expires,p_creator)
  on conflict(league_id,event_key) do nothing returning id into eid;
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
 end $function$;

CREATE OR REPLACE FUNCTION epp_push_internal.audience(p_user uuid, p_league uuid, p_kind text, p_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
 declare source_id uuid; w public.weekly_polls%rowtype; v_match uuid; v_poll boolean;
 begin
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

-- Preserve the environment's original scanner transport: staging has an
-- intentionally inert dispatcher, production has its existing pg_net call.
do $$
declare original text; scoped text;
begin
 original:=pg_get_functiondef('epp_push_internal.scan()'::regprocedure);
 scoped:=replace(original,'x.event_key=c.event_key and','x.league_id=c.league_id and x.event_key=c.event_key and');
 if scoped=original then raise exception 'Unexpected scanner version: inspect before applying';end if;
 execute scoped;
end
$$;

-- Old worker builds may still run during rollout. They can only claim
-- the legacy league, while the v2 worker attaches the source league ID.
create function epp_platform_private.legacy_league_for_worker()
returns uuid language sql stable security definer set search_path='' as $$
 select legacy_league_id from epp_platform_private.settings where singleton
$$;
revoke all on function epp_platform_private.legacy_league_for_worker() from public,anon,authenticated,service_role;
grant usage on schema epp_platform_private to service_role;
grant execute on function epp_platform_private.legacy_league_for_worker() to service_role;
CREATE OR REPLACE FUNCTION public.epp_push_worker_claim_v2()
 RETURNS TABLE(league_id uuid, job_id uuid, lease_id uuid, subscription_id uuid, endpoint text, p256dh text, auth_key text, kind text, poll_id uuid, player_limit integer)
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
 select s.league_id,j.id,j.lease,s.id,s.endpoint,s.p256dh,s.auth_key,j.kind,j.poll_id,p.player_limit
 from claimed j join public.epp_push_subscriptions s on s.id=j.subscription_id left join public.weekly_polls p on p.id=j.poll_id
$function$;

CREATE OR REPLACE FUNCTION public.epp_push_worker_claim_notifications_v2()
 RETURNS TABLE(league_id uuid, job_id uuid, lease_id uuid, subscription_id uuid, endpoint text, p256dh text, auth_key text, kind text, poll_id uuid, player_limit integer, title text, body text, route text, notification_id uuid, ttl integer)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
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
 select s.league_id,j.id,j.lease,s.id,s.endpoint,s.p256dh,s.auth_key,j.kind,null::uuid,null::integer,n.title,n.body,n.route,n.id,greatest(1,least(1800,extract(epoch from (n.expires_at-now()))::integer))
 from claimed j join public.epp_push_subscriptions s on s.id=j.subscription_id join public.epp_notifications n on n.id=j.notification_id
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
  where s.league_id=epp_platform_private.legacy_league_for_worker() and j.status in ('pending','sending') and j.due_at<=now() and j.attempts<3 and s.enabled 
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

CREATE OR REPLACE FUNCTION public.epp_push_worker_claim_notifications()
 RETURNS TABLE(job_id uuid, lease_id uuid, subscription_id uuid, endpoint text, p256dh text, auth_key text, kind text, poll_id uuid, player_limit integer, title text, body text, route text, notification_id uuid, ttl integer)
 LANGUAGE sql
 SET search_path TO ''
AS $function$
 with candidates as (
 select j.id from epp_push_internal.jobs j join public.epp_notifications n on n.id=j.notification_id
 join public.epp_push_subscriptions s on s.id=j.subscription_id
 where s.league_id=epp_platform_private.legacy_league_for_worker() and j.kind='notification' and j.status in ('pending','sending') and j.due_at<=now() and j.attempts<3
 and s.enabled and s.user_id=n.user_id and s.league_id=n.league_id and epp_push_internal.deliverable(n) and epp_push_internal.is_member(s.user_id,s.league_id) and epp_push_internal.pref(n.user_id,n.league_id,n.kind)
 order by j.created_at,j.id limit 60 for update of j skip locked
 ), claimed as (
 update epp_push_internal.jobs j set status='sending',attempts=j.attempts+1,lease=gen_random_uuid(),due_at=now()+interval '3 minutes'
 from candidates c where j.id=c.id returning j.*
 )
 select j.id,j.lease,s.id,s.endpoint,s.p256dh,s.auth_key,j.kind,null::uuid,null::integer,n.title,n.body,n.route,n.id,greatest(1,least(1800,extract(epoch from (n.expires_at-now()))::integer))
 from claimed j join public.epp_push_subscriptions s on s.id=j.subscription_id join public.epp_notifications n on n.id=j.notification_id
$function$;

revoke all on function public.epp_push_worker_claim_v2() from public,anon,authenticated,service_role;
revoke all on function public.epp_push_worker_claim_notifications_v2() from public,anon,authenticated,service_role;
grant execute on function public.epp_push_worker_claim_v2() to service_role;
grant execute on function public.epp_push_worker_claim_notifications_v2() to service_role;

-- Recheck immediately before sending; membership, preferences, and a
-- disabled registration can change between claim and delivery.
create function public.epp_push_worker_validate_v2(p_job uuid,p_lease uuid)
returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from epp_push_internal.jobs j
 join public.epp_push_subscriptions s on s.id=j.subscription_id
 left join public.weekly_polls p on p.id=j.poll_id
 left join public.epp_notifications n on n.id=j.notification_id
 where j.id=p_job and j.lease=p_lease and j.status='sending' and s.enabled
 and epp_push_internal.is_member(s.user_id,s.league_id)
 and (j.kind='test' and j.created_at>now()-interval '10 minutes'
  or j.kind='poll' and p.league_id=s.league_id and p.status='open' and p.opens_at<=now()
   and (p.closes_at is null or p.closes_at>now()) and epp_push_internal.audience(s.user_id,s.league_id,'poll_open','poll_open:'||p.id)
   and epp_push_internal.pref(s.user_id,s.league_id,'poll_open')
  or j.kind='notification' and n.league_id=s.league_id and n.user_id=s.user_id
   and epp_push_internal.deliverable(n) and epp_push_internal.pref(n.user_id,n.league_id,n.kind)))
$$;
revoke all on function public.epp_push_worker_validate_v2(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.epp_push_worker_validate_v2(uuid,uuid) to service_role;

create or replace function public.epp_push_worker_finish(p_job uuid,p_lease uuid,p_result text)
returns void language plpgsql security invoker set search_path='' as $$
declare sid uuid;
begin
 if p_result is null or p_result not in ('sent','expired','retry','failed') then raise exception 'Invalid result';end if;
 update epp_push_internal.jobs j set status=case when p_result='sent' then 'sent' when p_result='retry' and attempts<3 then 'pending' else 'failed' end,
 due_at=now()+interval '2 minutes',lease=null where id=p_job and lease=p_lease and status='sending' returning subscription_id into sid;
 if sid is not null and p_result='expired' then
  update public.epp_push_subscriptions s set enabled=false from public.epp_push_subscriptions expired
  where expired.id=sid and expired.user_id=s.user_id and expired.endpoint=s.endpoint;
 end if;
end
$$;
commit;


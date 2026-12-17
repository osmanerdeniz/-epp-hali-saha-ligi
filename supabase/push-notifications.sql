-- Provisioning reference; migrations are already applied to the EPP database.

create extension if not exists pg_net with schema extensions;
create schema epp_push_internal;
revoke all on schema epp_push_internal from public, anon, authenticated;
grant usage on schema epp_push_internal to service_role, authenticated;

create table public.epp_push_public_key (
 singleton boolean primary key default true check(singleton),
 public_key text not null check(length(public_key) between 80 and 100)
);
alter table public.epp_push_public_key enable row level security;
revoke all on public.epp_push_public_key from public,anon,authenticated;
grant select on public.epp_push_public_key to authenticated;
grant all on public.epp_push_public_key to service_role;
create policy epp_push_public_key_read on public.epp_push_public_key for select to authenticated using (true);

create table public.epp_push_subscriptions (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 league_id uuid not null references public.leagues(id) on delete cascade,
 endpoint text not null unique check(length(endpoint) between 20 and 2048 and endpoint like 'https://%'),
 p256dh text not null check(length(p256dh) between 80 and 100 and p256dh ~ '^[A-Za-z0-9_-]+$'),
 auth_key text not null check(length(auth_key) between 20 and 30 and auth_key ~ '^[A-Za-z0-9_-]+$'),
 enabled boolean not null default true,
 created_at timestamptz not null default now()
);
alter table public.epp_push_subscriptions enable row level security;
revoke all on public.epp_push_subscriptions from public,anon,authenticated;
grant select,insert,update,delete on public.epp_push_subscriptions to authenticated;
grant all on public.epp_push_subscriptions to service_role;
create policy epp_push_read on public.epp_push_subscriptions for select to authenticated using (user_id=(select auth.uid()));
create policy epp_push_insert on public.epp_push_subscriptions for insert to authenticated with check(user_id=(select auth.uid()) and public.is_league_member(league_id));
create policy epp_push_update on public.epp_push_subscriptions for update to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()) and public.is_league_member(league_id));
create policy epp_push_delete on public.epp_push_subscriptions for delete to authenticated using(user_id=(select auth.uid()));
create index epp_push_subscriptions_user_idx on public.epp_push_subscriptions(user_id);
create index epp_push_subscriptions_league_idx on public.epp_push_subscriptions(league_id) where enabled;

create table epp_push_internal.config (
 singleton boolean primary key default true check(singleton),
 token_secret_id uuid not null,
 private_secret_id uuid,
 public_key text
);
alter table epp_push_internal.config enable row level security;
insert into epp_push_internal.config(token_secret_id)
values(vault.create_secret(gen_random_uuid()::text||gen_random_uuid()::text,'epp_push_dispatch_token'));

create table epp_push_internal.poll_events (
 poll_id uuid primary key references public.weekly_polls(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table epp_push_internal.poll_events enable row level security;
-- Existing active polls, if any, are not broadcast retroactively.
insert into epp_push_internal.poll_events(poll_id)
select id from public.weekly_polls where status='open' and opens_at<=now() and (closes_at is null or closes_at>now());

create table epp_push_internal.jobs (
 id uuid primary key default gen_random_uuid(),
 poll_id uuid references public.weekly_polls(id) on delete cascade,
 subscription_id uuid not null references public.epp_push_subscriptions(id) on delete cascade,
 kind text not null check(kind in ('poll','test')),
 status text not null default 'pending' check(status in ('pending','sending','sent','failed')),
 attempts integer not null default 0,
 due_at timestamptz not null default now(),
 lease uuid,
 created_at timestamptz not null default now(),
 unique(poll_id,subscription_id),
 check((kind='test' and poll_id is null) or (kind='poll' and poll_id is not null))
);
alter table epp_push_internal.jobs enable row level security;
create index epp_push_jobs_due_idx on epp_push_internal.jobs(due_at) where status in ('pending','sending');
create index epp_push_jobs_subscription_idx on epp_push_internal.jobs(subscription_id,created_at);
grant select,insert,update,delete on epp_push_internal.jobs to service_role;

-- The same membership model as is_league_member, without impersonating a player.
create function epp_push_internal.is_member(p_user uuid,p_league uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.players p where p.auth_user_id=p_user and p.league_id=p_league and p.is_active and not p.is_guest)
 or exists(select 1 from public.league_admins a where a.user_id=p_user and a.league_id=p_league)
$$;
revoke all on function epp_push_internal.is_member(uuid,uuid) from public,anon,authenticated;
grant execute on function epp_push_internal.is_member(uuid,uuid) to service_role;

create function epp_push_internal.get_config() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('token',t.decrypted_secret,'public_key',c.public_key,'private_key',v.decrypted_secret)
 from epp_push_internal.config c join vault.decrypted_secrets t on t.id=c.token_secret_id
 left join vault.decrypted_secrets v on v.id=c.private_secret_id where c.singleton
$$;
revoke all on function epp_push_internal.get_config() from public,anon,authenticated;
grant execute on function epp_push_internal.get_config() to service_role;
create function public.epp_push_worker_config() returns jsonb language sql stable security invoker set search_path='' as $$select epp_push_internal.get_config()$$;
revoke all on function public.epp_push_worker_config() from public,anon,authenticated;
grant execute on function public.epp_push_worker_config() to service_role;

create function epp_push_internal.set_keys(p_public text,p_private text) returns void language plpgsql security definer set search_path='' as $$
declare existing text;
begin
 if length(p_public) not between 80 and 100 or length(p_private) not between 40 and 50 then raise exception 'Invalid VAPID key'; end if;
 select public_key into existing from epp_push_internal.config where singleton for update;
 if existing is not null then return; end if;
 update epp_push_internal.config set public_key=p_public,private_secret_id=vault.create_secret(p_private,'epp_push_vapid_private') where singleton;
 insert into public.epp_push_public_key(singleton,public_key) values(true,p_public);
end$$;
revoke all on function epp_push_internal.set_keys(text,text) from public,anon,authenticated;
grant execute on function epp_push_internal.set_keys(text,text) to service_role;
create function public.epp_push_worker_set_keys(p_public text,p_private text) returns void language sql security invoker set search_path='' as $$select epp_push_internal.set_keys(p_public,p_private)$$;
revoke all on function public.epp_push_worker_set_keys(text,text) from public,anon,authenticated;
grant execute on function public.epp_push_worker_set_keys(text,text) to service_role;

create function epp_push_internal.request_test(p_subscription_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare s public.epp_push_subscriptions%rowtype;
begin
 if auth.uid() is null then raise exception 'Giriş gerekli'; end if;
 select * into s from public.epp_push_subscriptions where id=p_subscription_id and user_id=auth.uid() and enabled;
 if not found or not public.is_league_member(s.league_id) then raise exception 'Cihaz kaydı bulunamadı'; end if;
 perform pg_advisory_xact_lock(hashtextextended(s.id::text,0));
 if exists(select 1 from epp_push_internal.jobs where subscription_id=s.id and kind='test' and created_at>now()-interval '1 minute') then raise exception 'Bir dakika sonra tekrar dene'; end if;
 insert into epp_push_internal.jobs(subscription_id,kind) values(s.id,'test');
end$$;
revoke all on function epp_push_internal.request_test(uuid) from public,anon,authenticated;
grant execute on function epp_push_internal.request_test(uuid) to authenticated;
create function public.epp_push_request_test(p_subscription_id uuid) returns void language sql security invoker set search_path='' as $$select epp_push_internal.request_test(p_subscription_id)$$;
revoke all on function public.epp_push_request_test(uuid) from public,anon,authenticated;
grant execute on function public.epp_push_request_test(uuid) to authenticated;

create function public.epp_push_worker_claim() returns table(job_id uuid,lease_id uuid,subscription_id uuid,endpoint text,p256dh text,auth_key text,kind text,poll_id uuid,player_limit integer) language sql security invoker set search_path='' as $$
 with candidates as (
  select j.id from epp_push_internal.jobs j
  join public.epp_push_subscriptions s on s.id=j.subscription_id
  left join public.weekly_polls p on p.id=j.poll_id
  where j.status in ('pending','sending') and j.due_at<=now() and j.attempts<3 and s.enabled 
   and epp_push_internal.is_member(s.user_id,s.league_id)
   and (j.kind='test' and j.created_at>now()-interval '10 minutes'
     or j.kind='poll' and p.status='open' and p.opens_at<=now() and (p.closes_at is null or p.closes_at>now()) and p.league_id=s.league_id)
  order by j.created_at,j.id limit 60 for update of j skip locked
 ), claimed as (
  update epp_push_internal.jobs j set status='sending',attempts=j.attempts+1,lease=gen_random_uuid(),due_at=now()+interval '3 minutes'
  from candidates c where j.id=c.id returning j.*
 )
 select j.id,j.lease,s.id,s.endpoint,s.p256dh,s.auth_key,j.kind,j.poll_id,p.player_limit
 from claimed j join public.epp_push_subscriptions s on s.id=j.subscription_id left join public.weekly_polls p on p.id=j.poll_id
$$;
revoke all on function public.epp_push_worker_claim() from public,anon,authenticated;
grant execute on function public.epp_push_worker_claim() to service_role;

create function public.epp_push_worker_finish(p_job uuid,p_lease uuid,p_result text) returns void language plpgsql security invoker set search_path='' as $$
declare sid uuid;
begin
 if p_result not in ('sent','expired','retry','failed') then raise exception 'Invalid result';end if;
 update epp_push_internal.jobs set status=case when p_result='sent' then 'sent' when p_result='retry' and attempts<3 then 'pending' else 'failed' end,
  due_at=now()+interval '2 minutes',lease=null where id=p_job and lease=p_lease and status='sending' returning subscription_id into sid;
 if sid is not null and p_result='expired' then update public.epp_push_subscriptions set enabled=false where id=sid;end if;
end$$;
revoke all on function public.epp_push_worker_finish(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.epp_push_worker_finish(uuid,uuid,text) to service_role;

create function epp_push_internal.scan() returns void language plpgsql set search_path='' as $$
declare cfg jsonb;
begin
 -- Capture the first effective opening only; handles scheduled and manual opens alike.
 with new_events as (
  insert into epp_push_internal.poll_events(poll_id)
   select id from public.weekly_polls where status='open' and opens_at<=now() and (closes_at is null or closes_at>now())
   on conflict(poll_id) do nothing returning poll_id
 )
 insert into epp_push_internal.jobs(poll_id,subscription_id,kind)
 select p.id,s.id,'poll' from new_events e join public.weekly_polls p on p.id=e.poll_id
 join public.epp_push_subscriptions s on s.league_id=p.league_id and s.enabled
 where epp_push_internal.is_member(s.user_id,s.league_id)
 on conflict(poll_id,subscription_id) do nothing;

 update epp_push_internal.jobs j set status='failed',lease=null
 where j.status in ('pending','sending') and j.due_at<=now()
 and (j.attempts>=3 or not exists(select 1 from public.epp_push_subscriptions s where s.id=j.subscription_id and s.enabled and epp_push_internal.is_member(s.user_id,s.league_id))
  or (j.kind='test' and j.created_at<=now()-interval '10 minutes')
  or (j.kind='poll' and not exists(select 1 from public.weekly_polls p where p.id=j.poll_id and p.status='open' and p.opens_at<=now() and (p.closes_at is null or p.closes_at>now()))));
 cfg:=epp_push_internal.get_config();
 if cfg->>'public_key' is null or exists(select 1 from epp_push_internal.jobs where status in ('pending','sending') and attempts<3 and due_at<=now()) then
  perform net.http_post(url:='https://qdmtdthaviveqhffdbue.supabase.co/functions/v1/epp-push-dispatch',
    headers:=jsonb_build_object('Content-Type','application/json','x-epp-dispatch-token',cfg->>'token'),
    body:='{}'::jsonb,timeout_milliseconds:=55000);
 end if;
end$$;
revoke all on function epp_push_internal.scan() from public,anon,authenticated,service_role;

grant select(id,player_limit,status,opens_at,closes_at,league_id) on public.weekly_polls to service_role;
grant select(auth_user_id,league_id,is_active,is_guest) on public.players to service_role;
grant select(user_id,league_id) on public.league_admins to service_role;
select cron.schedule('epp-poll-push-dispatch','* * * * *','select epp_push_internal.scan();');

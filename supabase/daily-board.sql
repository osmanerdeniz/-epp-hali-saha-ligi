-- New isolated public sports cache. No player, league or payment data is touched.
begin;
create table if not exists public.epp_daily_board(
 kind text primary key check(kind in ('news','standings','matches')),
 payload jsonb not null default '{"items":[]}'::jsonb,
 status text not null default 'pending' check(status in ('pending','ready','error','unconfigured')),
 updated_at timestamptz
);
alter table public.epp_daily_board enable row level security;
revoke all on public.epp_daily_board from public, anon, authenticated;
grant select on public.epp_daily_board to anon, authenticated;
grant select, insert, update, delete on public.epp_daily_board to service_role;
drop policy if exists epp_daily_board_public_read on public.epp_daily_board;
create policy epp_daily_board_public_read on public.epp_daily_board for select to anon, authenticated using (true);
insert into public.epp_daily_board(kind,payload,status) values
 ('news','{"items":[]}','pending'),('standings','{"items":[]}','pending'),('matches','{"items":[],"configured":false}','unconfigured')
 on conflict(kind) do nothing;

create table if not exists public.epp_daily_board_worker(
 singleton boolean primary key default true check(singleton),
 meta jsonb not null default '{}',
 quota_day date not null default ((now() at time zone 'UTC')::date),
 used int not null default 0 check(used between 0 and 100),
 live_used int not null default 0 check(live_used between 0 and 90),
 lease_until timestamptz not null default '-infinity'
);
alter table public.epp_daily_board_worker enable row level security;
revoke all on public.epp_daily_board_worker from public, anon, authenticated;
grant select, insert, update, delete on public.epp_daily_board_worker to service_role;
insert into public.epp_daily_board_worker(singleton) values(true) on conflict do nothing;

create table if not exists public.epp_daily_board_jobs(
 id uuid primary key default gen_random_uuid(),
 kind text not null check(kind in ('news','standings','matches')),
 expires_at timestamptz not null default now()+interval '90 seconds'
);
alter table public.epp_daily_board_jobs enable row level security;
revoke all on public.epp_daily_board_jobs from public, anon, authenticated;
grant select, delete on public.epp_daily_board_jobs to service_role;
create or replace function public.epp_daily_board_take_job(p_job uuid) returns text
 language sql set search_path='' as $$
 delete from public.epp_daily_board_jobs where id=p_job and expires_at>now() returning kind;
$$;
create or replace function public.epp_daily_board_worker_claim() returns boolean
 language sql set search_path='' as $$
 with locked as (update public.epp_daily_board_worker set lease_until=now()+interval '110 seconds'
 where singleton and lease_until<=now() returning 1) select exists(select 1 from locked);
$$;
create or replace function public.epp_daily_board_worker_release() returns void
 language sql set search_path='' as $$
 update public.epp_daily_board_worker set lease_until='-infinity' where singleton;
$$;
create or replace function public.epp_daily_board_reserve(p_live boolean) returns boolean
 language sql set search_path='' as $$
 with claimed as (update public.epp_daily_board_worker
 set quota_day=(now() at time zone 'UTC')::date,
 used=(case when quota_day=(now() at time zone 'UTC')::date then used else 0 end)+1,
 live_used=(case when quota_day=(now() at time zone 'UTC')::date then live_used else 0 end)+(case when p_live then 1 else 0 end)
 where singleton and (quota_day<>(now() at time zone 'UTC')::date or (used<100 and (not p_live or live_used<90)))
 returning 1) select exists(select 1 from claimed);
$$;
-- The upstream API key is optional and can be set securely in Vault, never in a client.
create or replace function public.epp_daily_board_football_key() returns text
 language sql security definer stable set search_path='' as $$
 select decrypted_secret from vault.decrypted_secrets where name='epp_api_football_key' limit 1;
$$;
revoke all on function public.epp_daily_board_take_job(uuid),public.epp_daily_board_worker_claim(),public.epp_daily_board_worker_release(),public.epp_daily_board_reserve(boolean),public.epp_daily_board_football_key() from public, anon, authenticated;
grant execute on function public.epp_daily_board_take_job(uuid),public.epp_daily_board_worker_claim(),public.epp_daily_board_worker_release(),public.epp_daily_board_reserve(boolean),public.epp_daily_board_football_key() to service_role;
commit;

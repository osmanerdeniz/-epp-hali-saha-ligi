-- Multi-league phase 1. Review/test in staging only. Do not apply to production
-- until the multi-league isolation checklist is complete.
-- A platform founder is separate from a league admin or a brand owner.
begin;
create schema epp_platform_private;
revoke all on schema epp_platform_private from public,anon,authenticated;
grant usage on schema epp_platform_private to authenticated;

create table epp_platform_private.settings(
 singleton boolean primary key default true check(singleton),
 founder_user_id uuid not null references auth.users(id) on delete restrict,
 legacy_league_id uuid not null references public.leagues(id) on delete restrict,
 league_creation_enabled boolean not null default false
);
alter table epp_platform_private.settings enable row level security;
revoke all on epp_platform_private.settings from public,anon,authenticated;
-- Seed the sole, previously verified founder from the existing private owner
-- registry. Fail closed if the production assumption no longer holds.
do $$
begin
 if (select count(*) from public.leagues)<>1
 or (select count(*) from epp_brand_internal.owners)<>1
 then raise exception 'Founder bootstrap requires exactly one league and verified owner'; end if;
 insert into epp_platform_private.settings(singleton,founder_user_id,legacy_league_id)
 select true,user_id,league_id from epp_brand_internal.owners;
end
$$;
create function epp_platform_private.founder_status()
returns jsonb language sql stable security definer set search_path=''
as $$
 select jsonb_build_object(
  'is_founder',coalesce(auth.uid()=s.founder_user_id,false),
  'can_create_league',coalesce(auth.uid()=s.founder_user_id and s.league_creation_enabled,false)
 )
 from epp_platform_private.settings s where s.singleton
$$;
revoke all on function epp_platform_private.founder_status() from public,anon,authenticated;
grant execute on function epp_platform_private.founder_status() to authenticated;
create function public.epp_platform_founder_status()
returns jsonb language sql stable security invoker set search_path=''
as $$select epp_platform_private.founder_status()$$;
revoke all on function public.epp_platform_founder_status() from public,anon,authenticated;
grant execute on function public.epp_platform_founder_status() to authenticated;

-- Internal provisioning transaction. No client grant or public RPC is created
-- before the isolation checks pass. The private enable flag is also OFF.
create function epp_platform_private.create_league(p_name text,p_short_name text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_name text:=trim(p_name); v_short text:=trim(p_short_name);
begin
 if auth.uid() is null or not exists(
   select 1 from epp_platform_private.settings s
   where s.singleton and s.founder_user_id=auth.uid() and s.league_creation_enabled
 ) then raise exception 'Yeni ligi yalnızca kurucu oluşturabilir; özellik henüz etkin değil.' using errcode='42501'; end if;
 if v_name is null or length(v_name) not between 1 and 60 or v_short is null or length(v_short) not between 1 and 20
 then raise exception 'Lig adı ve kısa adı geçersiz.' using errcode='22023'; end if;
 insert into public.leagues(name) values(v_name) returning id into v_id;
 insert into public.league_admins(league_id,user_id,role) values(v_id,auth.uid(),'main_admin');
 insert into epp_brand_internal.owners(league_id,user_id) values(v_id,auth.uid());
 insert into public.epp_brand_settings(league_id,app_name,league_name,short_name,slogan,notification_title,primary_color,base_color)
 values(v_id,v_name,v_name,v_short,'Birlikte mücadele, birlikte rekabet!',v_short,'#19794e','#10291f');
 -- Start empty. Existing EPP players, seasons, matches, ratings, payments,
 -- notification subscriptions and statistics are never copied.
 return v_id;
end
$$;
revoke all on function epp_platform_private.create_league(text,text) from public,anon,authenticated;
commit;

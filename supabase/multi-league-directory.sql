-- Phase 3: league directory and founder-only creation. Test project first.
-- Existing private enable flag stays OFF until the entire rollout is approved.
begin;
create function epp_platform_private.can_read_brand(p_league uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from epp_platform_private.settings s where s.legacy_league_id=p_league)
 or (auth.uid() is not null and (public.is_league_member(p_league) or public.epp_is_brand_owner(p_league)));
$$;
revoke all on function epp_platform_private.can_read_brand(uuid) from public,anon,authenticated;
grant usage on schema epp_platform_private to anon;
grant execute on function epp_platform_private.can_read_brand(uuid) to anon,authenticated;
alter policy epp_brand_public_read on public.epp_brand_settings
 to anon,authenticated using(epp_platform_private.can_read_brand(league_id));

create function public.epp_my_leagues()
returns table(league_id uuid,league_name text,short_name text,role text)
language sql stable security invoker set search_path='' as $$
 select l.id,coalesce(b.league_name,l.name),coalesce(b.short_name,l.name),
 case when public.is_main_admin(l.id) then 'main_admin'
      when public.is_league_admin(l.id) then 'assistant_admin' else 'member' end
 from public.leagues l left join public.epp_brand_settings b on b.league_id=l.id
 where auth.uid() is not null and public.is_league_member(l.id)
 order by coalesce(b.league_name,l.name),l.id;
$$;
revoke all on function public.epp_my_leagues() from public,anon,authenticated;
grant execute on function public.epp_my_leagues() to authenticated;

create or replace function epp_platform_private.create_league(p_name text,p_short_name text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_name text:=trim(p_name); v_short text:=trim(p_short_name);
begin
 if auth.uid() is null or not exists(
   select 1 from epp_platform_private.settings s join auth.users u on u.id=s.founder_user_id
   where s.singleton and s.founder_user_id=auth.uid() and s.league_creation_enabled
     and u.email_confirmed_at is not null and not u.is_anonymous
 ) then raise exception 'Yeni ligi yalnızca kurucu oluşturabilir; özellik henüz etkin değil.' using errcode='42501'; end if;
 if v_name is null or length(v_name) not between 1 and 60 or v_short is null or length(v_short) not between 1 and 20
 then raise exception 'Lig adı ve kısa adı geçersiz.' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':create-league',0));
 if exists(select 1 from public.leagues where lower(trim(name))=lower(v_name))
 or exists(select 1 from public.epp_brand_settings where lower(trim(league_name))=lower(v_name))
 then raise exception 'Bu isimde bir lig zaten var.' using errcode='23505'; end if;
 insert into public.leagues(name) values(v_name) returning id into v_id;
 insert into public.league_admins(league_id,user_id,role) values(v_id,auth.uid(),'main_admin');
 insert into epp_brand_internal.owners(league_id,user_id) values(v_id,auth.uid());
 insert into public.epp_brand_settings(league_id,app_name,league_name,short_name,slogan,notification_title,primary_color,base_color)
 values(v_id,v_name,v_name,v_short,'Birlikte mücadele, birlikte rekabet!',v_short,'#19794e','#10291f');
 return v_id;
end
$$;
revoke all on function epp_platform_private.create_league(text,text) from public,anon,authenticated;
grant execute on function epp_platform_private.create_league(text,text) to authenticated;
create function public.epp_platform_create_league(p_name text,p_short_name text)
returns uuid language sql security invoker set search_path='' as $$
 select epp_platform_private.create_league(p_name,p_short_name);
$$;
revoke all on function public.epp_platform_create_league(text,text) from public,anon,authenticated;
grant execute on function public.epp_platform_create_league(text,text) to authenticated;
commit;


-- Provisioning reference: already applied to production. Founder identity resolved server-side during migration.

-- Brand ownership is independent of membership and league-admin roles.
create schema epp_brand_internal;
revoke all on schema epp_brand_internal from public,anon,authenticated;
grant usage on schema epp_brand_internal to authenticated;
create table epp_brand_internal.owners(
 league_id uuid primary key references public.leagues(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 created_at timestamptz not null default now()
);
alter table epp_brand_internal.owners enable row level security;
revoke all on epp_brand_internal.owners from public,anon,authenticated;
-- Seed the verified founding account; do not expose its identifier to the client or source code.
do $$
declare n integer; l uuid;
begin
 select count(distinct p.auth_user_id), min(p.league_id::text)::uuid into n,l
 from public.players p join public.league_admins a on a.league_id=p.league_id and a.user_id=p.auth_user_id
 where p.league_id='58864905-5ba1-4a6c-83fb-5204b7879718' and p.first_name ilike 'Osman%' and p.last_name ilike 'Erden%' and p.is_active and not p.is_guest and a.role='main_admin';
 if n<>1 then raise exception 'Verified founder must match exactly one account';end if;
 insert into epp_brand_internal.owners(league_id,user_id)
 select distinct p.league_id,p.auth_user_id from public.players p join public.league_admins a on a.league_id=p.league_id and a.user_id=p.auth_user_id
 where p.league_id=l and p.first_name ilike 'Osman%' and p.last_name ilike 'Erden%' and p.is_active and not p.is_guest and a.role='main_admin';
end$$;
create table public.epp_brand_settings(
 league_id uuid primary key references public.leagues(id) on delete cascade,
 app_name text not null check(length(trim(app_name)) between 1 and 60),
 league_name text not null check(length(trim(league_name)) between 1 and 100),
 short_name text not null check(length(trim(short_name)) between 1 and 20),
 slogan text not null check(length(trim(slogan)) between 1 and 120),
 notification_title text not null check(length(trim(notification_title)) between 1 and 50),
 primary_color text not null check(primary_color ~ '^#[0-9A-Fa-f]{6}$'),
 base_color text not null check(base_color ~ '^#[0-9A-Fa-f]{6}$'),
 logo_version uuid,
 revision integer not null default 1 check(revision>0),
 updated_at timestamptz not null default now()
);
alter table public.epp_brand_settings enable row level security;
revoke all on public.epp_brand_settings from public,anon,authenticated;
grant select on public.epp_brand_settings to anon,authenticated,service_role;
create policy epp_brand_public_read on public.epp_brand_settings for select to anon,authenticated using(true);
insert into public.epp_brand_settings(league_id,app_name,league_name,short_name,slogan,notification_title,primary_color,base_color)
select l.id,'EPP Halı Saha Ligi',l.name,'EPP Lig','Birlikte mücadele, birlikte rekabet!','EPP','#19794e','#10291f'
from public.leagues l join epp_brand_internal.owners o on o.league_id=l.id;
create function epp_brand_internal.is_owner(p_league uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from epp_brand_internal.owners o where o.league_id=p_league and o.user_id=auth.uid())
$$;
revoke all on function epp_brand_internal.is_owner(uuid) from public,anon,authenticated;
grant execute on function epp_brand_internal.is_owner(uuid) to authenticated;
create function public.epp_is_brand_owner(p_league uuid) returns boolean language sql stable security invoker set search_path='' as $$select epp_brand_internal.is_owner(p_league)$$;
revoke all on function public.epp_is_brand_owner(uuid) from public,anon,authenticated;
grant execute on function public.epp_is_brand_owner(uuid) to authenticated;
create function epp_brand_internal.guard_league_name() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.name is distinct from old.name and exists(select 1 from epp_brand_internal.owners where league_id=old.id) and not epp_brand_internal.is_owner(old.id)
 then raise exception 'Lig adını yalnızca kurucu hesabı değiştirebilir.';end if;
 return new;
end$$;
revoke all on function epp_brand_internal.guard_league_name() from public,anon,authenticated;
create trigger epp_brand_protect_league_name before update of name on public.leagues for each row execute function epp_brand_internal.guard_league_name();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('epp-brand-assets','epp-brand-assets',true,1048576,array['image/png']::text[]);
create function epp_brand_internal.can_upload(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and p_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/(logo-512|icon-192|icon-180)\.png$'
 and exists(select 1 from epp_brand_internal.owners where user_id=auth.uid() and league_id::text=split_part(p_path,'/',1))
$$;
revoke all on function epp_brand_internal.can_upload(text) from public,anon,authenticated;
grant execute on function epp_brand_internal.can_upload(text) to authenticated;
create policy epp_brand_asset_owner_upload on storage.objects for insert to authenticated with check(bucket_id='epp-brand-assets' and epp_brand_internal.can_upload(name));

create function epp_brand_internal.save(p_league uuid,p_app_name text,p_league_name text,p_short_name text,p_slogan text,p_notification_title text,p_primary_color text,p_base_color text,p_logo_version uuid,p_revision integer)
returns public.epp_brand_settings language plpgsql security definer set search_path='' as $$
declare saved public.epp_brand_settings%rowtype;
begin
 if auth.uid() is null or not epp_brand_internal.is_owner(p_league) then raise exception 'Yalnızca kurucu hesabı marka ayarlarını değiştirebilir.' using errcode='42501';end if;
 if p_revision is null then raise exception 'Sürüm bilgisi eksik.';end if;
 if p_logo_version is not null and (select count(*) from storage.objects where bucket_id='epp-brand-assets' and name in
 (p_league::text||'/'||p_logo_version::text||'/logo-512.png',p_league::text||'/'||p_logo_version::text||'/icon-192.png',p_league::text||'/'||p_logo_version::text||'/icon-180.png'))<>3
 then raise exception 'Logo dosyaları eksik. Tekrar yükleyin.';end if;
 update public.epp_brand_settings b set app_name=trim(p_app_name),league_name=trim(p_league_name),short_name=trim(p_short_name),slogan=trim(p_slogan),
 notification_title=trim(p_notification_title),primary_color=p_primary_color,base_color=p_base_color,logo_version=p_logo_version,revision=b.revision+1,updated_at=now()
 where b.league_id=p_league and b.revision=p_revision returning b.* into saved;
 if not found then raise exception 'Marka ayarları değişti. Sayfayı yenileyip tekrar deneyin.';end if;
 update public.leagues set name=saved.league_name where id=p_league and name is distinct from saved.league_name;
 return saved;
end$$;
revoke all on function epp_brand_internal.save(uuid,text,text,text,text,text,text,text,uuid,integer) from public,anon,authenticated;
grant execute on function epp_brand_internal.save(uuid,text,text,text,text,text,text,text,uuid,integer) to authenticated;
create function public.epp_save_brand(p_league uuid,p_app_name text,p_league_name text,p_short_name text,p_slogan text,p_notification_title text,p_primary_color text,p_base_color text,p_logo_version uuid,p_revision integer)
returns public.epp_brand_settings language sql security invoker set search_path='' as $$select epp_brand_internal.save(p_league,p_app_name,p_league_name,p_short_name,p_slogan,p_notification_title,p_primary_color,p_base_color,p_logo_version,p_revision)$$;
revoke all on function public.epp_save_brand(uuid,text,text,text,text,text,text,text,uuid,integer) from public,anon,authenticated;
grant execute on function public.epp_save_brand(uuid,text,text,text,text,text,text,text,uuid,integer) to authenticated;

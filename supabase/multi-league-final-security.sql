-- Keep the legacy PWA public; every additional league uses authenticated media.
begin;
do $$ begin
 if exists(select 1 from storage.objects o where o.bucket_id='epp-brand-assets' and split_part(o.name,'/',1) is distinct from (select legacy_league_id::text from epp_platform_private.settings where singleton)) then
  raise exception 'Unexpected nonlegacy public logo; review before migration';
 end if;
end $$;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('epp-private-brand-assets','epp-private-brand-assets',false,1048576,array['image/png'])
on conflict(id) do update set public=false,file_size_limit=1048576,allowed_mime_types=array['image/png'];
create or replace function epp_brand_internal.asset_access(p_path text,p_bucket text,p_write boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null
 and p_path ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/(logo-512|icon-192|icon-180)\.png$'
 and exists(select 1 from public.leagues l cross join epp_platform_private.settings s
 where s.singleton and l.id::text=split_part(p_path,'/',1)
 and ((p_bucket='epp-brand-assets' and l.id=s.legacy_league_id) or
 (p_bucket='epp-private-brand-assets' and l.id<>s.legacy_league_id))
 and (epp_brand_internal.is_owner(l.id) or (not p_write and public.is_league_member(l.id))))
$$;
revoke all on function epp_brand_internal.asset_access(text,text,boolean) from public,anon,authenticated;
grant execute on function epp_brand_internal.asset_access(text,text,boolean) to authenticated;
alter policy epp_brand_asset_owner_upload on storage.objects with check (bucket_id='epp-brand-assets' and epp_brand_internal.asset_access(name,bucket_id,true));
drop policy if exists epp_private_brand_read on storage.objects;
create policy epp_private_brand_read on storage.objects for select to authenticated using(bucket_id='epp-private-brand-assets' and epp_brand_internal.asset_access(name,bucket_id,false));
drop policy if exists epp_private_brand_upload on storage.objects;
create policy epp_private_brand_upload on storage.objects for insert to authenticated with check(bucket_id='epp-private-brand-assets' and epp_brand_internal.asset_access(name,bucket_id,true));
CREATE OR REPLACE FUNCTION epp_brand_internal.save(p_league uuid, p_app_name text, p_league_name text, p_short_name text, p_slogan text, p_notification_title text, p_primary_color text, p_base_color text, p_logo_version uuid, p_revision integer)
 RETURNS epp_brand_settings
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare saved public.epp_brand_settings%rowtype;
begin
 if auth.uid() is null or not epp_brand_internal.is_owner(p_league) then raise exception 'Yalnızca kurucu hesabı marka ayarlarını değiştirebilir.' using errcode='42501';end if;
 if p_revision is null then raise exception 'Sürüm bilgisi eksik.';end if;
 if p_logo_version is not null and (select count(*) from storage.objects where bucket_id=(case when p_league=(select legacy_league_id from epp_platform_private.settings where singleton) then 'epp-brand-assets' else 'epp-private-brand-assets' end) and name in
 (p_league::text||'/'||p_logo_version::text||'/logo-512.png',p_league::text||'/'||p_logo_version::text||'/icon-192.png',p_league::text||'/'||p_logo_version::text||'/icon-180.png'))<>3
 then raise exception 'Logo dosyaları eksik. Tekrar yükleyin.';end if;
 update public.epp_brand_settings b set app_name=trim(p_app_name),league_name=trim(p_league_name),short_name=trim(p_short_name),slogan=trim(p_slogan),
 notification_title=trim(p_notification_title),primary_color=p_primary_color,base_color=p_base_color,logo_version=p_logo_version,revision=b.revision+1,updated_at=now()
 where b.league_id=p_league and b.revision=p_revision returning b.* into saved;
 if not found then raise exception 'Marka ayarları değişti. Sayfayı yenileyip tekrar deneyin.';end if;
 update public.leagues set name=saved.league_name where id=p_league and name is distinct from saved.league_name;
 return saved;
end$function$
;
-- Only the validated administration RPCs can mutate administrator memberships.
revoke insert,update,delete on public.league_admins from public,anon,authenticated;
commit;


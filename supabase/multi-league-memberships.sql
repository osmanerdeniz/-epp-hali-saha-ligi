-- Multi-league phase 2B: invite and account operations.
-- Apply after foundation and relational isolation. League creation stays disabled.
begin;
grant usage on schema epp_tenant_private to authenticated;
create function epp_tenant_private.claim_registration(p_code_hash text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_uid uuid:=auth.uid(); v_email text; v_confirmed timestamptz; v_invite public.player_registration_invites%rowtype;
begin
 if v_uid is null then raise exception 'Önce giriş yapmalısınız.' using errcode='42501'; end if;
 if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then raise exception 'Davet geçersiz veya süresi dolmuş.' using errcode='22023'; end if;
 select email,email_confirmed_at into v_email,v_confirmed from auth.users where id=v_uid and not is_anonymous;
 if v_email is null or v_confirmed is null then raise exception 'E-posta doğrulaması gerekli.' using errcode='42501'; end if;
 select * into v_invite from public.player_registration_invites
 where code_hash=p_code_hash and lower(email)=lower(v_email) and used_at is null and expires_at>now() for update;
 if not found then raise exception 'Davet geçersiz veya süresi dolmuş.' using errcode='42501'; end if;
 -- The emailed code determines the target league; a client-supplied league ID never does.
 if exists(select 1 from public.players where league_id=v_invite.league_id and auth_user_id=v_uid)
 then raise exception 'Bu ligde zaten hesabına bağlı bir oyuncu var.' using errcode='23505'; end if;
 update public.players set auth_user_id=v_uid,updated_at=now()
 where id=v_invite.player_id and league_id=v_invite.league_id and auth_user_id is null and is_active and not is_guest and account_deleted_at is null;
 if not found then raise exception 'Oyuncu profili zaten bağlı veya uygun değil.' using errcode='42501'; end if;
 update public.player_registration_invites set used_at=now(),used_by=v_uid where id=v_invite.id;
 return v_invite.league_id;
end
$$;
revoke all on function epp_tenant_private.claim_registration(text) from public,anon,authenticated;
grant execute on function epp_tenant_private.claim_registration(text) to authenticated;
create function public.claim_player_registration_invite_v2(p_code_hash text)
returns uuid language sql security invoker set search_path='' as $$select epp_tenant_private.claim_registration(p_code_hash)$$;
revoke all on function public.claim_player_registration_invite_v2(text) from public,anon,authenticated;
grant execute on function public.claim_player_registration_invite_v2(text) to authenticated;
-- Old clients can still claim a single-league invite; the same checks apply.
create or replace function public.claim_player_registration_invite(p_code_hash text)
returns void language plpgsql security invoker set search_path='' as $$
begin perform epp_tenant_private.claim_registration(p_code_hash);end
$$;
revoke all on function public.claim_player_registration_invite(text) from public,anon,authenticated;
grant execute on function public.claim_player_registration_invite(text) to authenticated;

create function epp_account_internal.authorize_v2(p_user uuid,p_session uuid,p_action text,p_league uuid)
returns void language plpgsql stable security definer set search_path='' as $$
begin
 if p_action is null or p_action not in ('leave','delete') or p_user is null or p_session is null then raise exception 'Geçersiz işlem.';end if;
 if not exists(select 1 from auth.users where id=p_user and not is_anonymous)
 or not exists(select 1 from auth.sessions where id=p_session and user_id=p_user and created_at>now()-interval '5 minutes' and (not_after is null or not_after>now()))
 then raise exception 'Güvenlik için şifrenle tekrar giriş yapmalısın.' using errcode='42501';end if;
 if p_action='delete' then
  if exists(select 1 from epp_brand_internal.owners where user_id=p_user)
   or exists(select 1 from epp_platform_private.settings where founder_user_id=p_user)
  then raise exception 'Kurucu hesabı korunuyor. Kalıcı silme işlemi bu hesaba açık değil.' using errcode='42501';end if;
  if exists(select 1 from public.league_admins where user_id=p_user)
  then raise exception 'Aktif yönetici hesabı bu işlemi yapamaz. Önce yönetici yetkisi kaldırılmalıdır.' using errcode='42501';end if;
 else
  if p_league is null or not exists(select 1 from public.players where auth_user_id=p_user and league_id=p_league and is_active and not is_guest and account_deleted_at is null)
  then raise exception 'Aktif lig üyeliği bulunamadı.' using errcode='42501';end if;
  if exists(select 1 from public.league_admins where user_id=p_user and league_id=p_league)
  then raise exception 'Aktif yönetici hesabı bu işlemi yapamaz. Önce bu ligdeki yönetici yetkisi kaldırılmalıdır.' using errcode='42501';end if;
 end if;
end
$$;
revoke all on function epp_account_internal.authorize_v2(uuid,uuid,text,uuid) from public,anon,authenticated,service_role;

create function epp_account_internal.plan_v2(p_user uuid,p_session uuid,p_action text,p_league uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare paths text[];
begin
 perform epp_account_internal.authorize_v2(p_user,p_session,p_action,p_league);
 if p_action='leave' then return jsonb_build_object('photo_paths','[]'::jsonb);end if;
 if exists(select 1 from storage.objects s where (s.owner_id=p_user::text or s.owner=p_user)
  and not(s.bucket_id='epp-player-photos' and exists(select 1 from public.players p where p.auth_user_id=p_user and s.name=p.id::text||'.jpg')))
 then raise exception 'Hesaba bağlı başka dosyalar bulunuyor. Diğer oyuncuların dosyalarını korumak için silme durduruldu.';end if;
 select array_agg(s.name) into paths from storage.objects s where s.bucket_id='epp-player-photos'
 and exists(select 1 from public.players p where p.auth_user_id=p_user and s.name=p.id::text||'.jpg');
 return jsonb_build_object('photo_paths',coalesce(to_jsonb(paths),'[]'::jsonb));
end
$$;
revoke all on function epp_account_internal.plan_v2(uuid,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function epp_account_internal.plan_v2(uuid,uuid,text,uuid) to service_role;

create function epp_account_internal.execute_action_v2(p_user uuid,p_session uuid,p_action text,p_league uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare player_row public.players%rowtype; own_email text; player_ids uuid[];
begin
 perform pg_advisory_xact_lock(hashtextextended(p_user::text||':account-action',0));
 select email into own_email from auth.users where id=p_user for update;
 if not found then raise exception 'Hesap bulunamadı.';end if;
 perform epp_account_internal.authorize_v2(p_user,p_session,p_action,p_league);
 if p_action='leave' then
  select * into strict player_row from public.players where auth_user_id=p_user and league_id=p_league for update;
  perform epp_account_internal.cancel_future(player_row.id);
  update public.players set is_active=false where id=player_row.id;
  delete from epp_presence.poll_waitlist q using public.weekly_polls w where q.poll_id=w.id and q.player_id=player_row.id and w.league_id=p_league and w.status in ('planned','open');
  delete from public.epp_push_subscriptions where user_id=p_user and league_id=p_league;
  delete from epp_presence.active_users where user_id=p_user and league_id=p_league;
  return jsonb_build_object('ok',true,'action','leave','league_id',p_league);
 end if;
 -- Global Auth deletion deliberately includes all memberships, but no other person's records.
 if exists(select 1 from storage.objects s where s.owner_id=p_user::text or s.owner=p_user
  or (s.bucket_id='epp-player-photos' and exists(select 1 from public.players p where p.auth_user_id=p_user and s.name=p.id::text||'.jpg')))
 then raise exception 'Hesaba ait dosyalar tamamen kaldırılamadı. Tekrar dene.';end if;
 select coalesce(array_agg(id),'{}'::uuid[]) into player_ids from public.players where auth_user_id=p_user;
 for player_row in select * from public.players where id=any(player_ids) order by id for update loop
  perform epp_account_internal.cancel_future(player_row.id);
  delete from public.player_preferred_positions where player_id=player_row.id;
  delete from public.player_preferred_feet where player_id=player_row.id;
  delete from epp_presence.poll_waitlist q using public.weekly_polls w where q.poll_id=w.id and q.player_id=player_row.id and w.league_id=player_row.league_id and w.status in ('planned','open');
  update public.players set first_name='Silinen',last_name='Oyuncu '||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6)),
   is_active=false,is_guest=false,auth_user_id=null,photo_path=null,created_by=null,account_deleted_at=now() where id=player_row.id;
 end loop;
 delete from public.player_registration_invites where player_id=any(player_ids) or used_by=p_user or (own_email is not null and lower(trim(email))=lower(trim(own_email)));
 delete from auth.users where id=p_user;
 if found then return jsonb_build_object('ok',true,'action','delete');end if;
 raise exception 'Hesap silinemedi.';
end
$$;
revoke all on function epp_account_internal.execute_action_v2(uuid,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function epp_account_internal.execute_action_v2(uuid,uuid,text,uuid) to service_role;
create function public.epp_account_action_plan_v2(p_user uuid,p_session uuid,p_action text,p_league uuid)
returns jsonb language sql security invoker set search_path='' as $$select epp_account_internal.plan_v2(p_user,p_session,p_action,p_league)$$;
create function public.epp_account_action_execute_v2(p_user uuid,p_session uuid,p_action text,p_league uuid)
returns jsonb language sql security invoker set search_path='' as $$select epp_account_internal.execute_action_v2(p_user,p_session,p_action,p_league)$$;
revoke all on function public.epp_account_action_plan_v2(uuid,uuid,text,uuid) from public,anon,authenticated,service_role;
revoke all on function public.epp_account_action_execute_v2(uuid,uuid,text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.epp_account_action_plan_v2(uuid,uuid,text,uuid) to service_role;
grant execute on function public.epp_account_action_execute_v2(uuid,uuid,text,uuid) to service_role;

-- Old clients have no league argument. Do not guess when there is more than one active membership.
create function epp_account_internal.legacy_scope(p_user uuid,p_action text)
returns uuid language plpgsql stable security definer set search_path='' as $$
declare v_league uuid; n integer;
begin
 if p_action<>'leave' then return null;end if;
 select count(*),min(league_id::text)::uuid into n,v_league from public.players
 where auth_user_id=p_user and is_active and not is_guest and account_deleted_at is null;
 if n<>1 then raise exception 'Lig seçimi gerekli; uygulamayı güncelleyip tekrar deneyin.' using errcode='42501';end if;
 return v_league;
end
$$;
revoke all on function epp_account_internal.legacy_scope(uuid,text) from public,anon,authenticated,service_role;
create or replace function epp_account_internal.plan(p_user uuid,p_session uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 return epp_account_internal.plan_v2(p_user,p_session,p_action,epp_account_internal.legacy_scope(p_user,p_action));
end
$$;
create or replace function epp_account_internal.execute_action(p_user uuid,p_session uuid,p_action text)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 return epp_account_internal.execute_action_v2(p_user,p_session,p_action,epp_account_internal.legacy_scope(p_user,p_action));
end
$$;
commit;

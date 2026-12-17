-- Provisioning reference: applied to production. No real accounts were modified during migration.

create schema epp_account_internal;
revoke all on schema epp_account_internal from public,anon,authenticated;
grant usage on schema epp_account_internal to service_role;

alter table public.players add column account_deleted_at timestamptz;
alter table public.players add constraint epp_deleted_player_anonymous check(account_deleted_at is null or
 (not is_active and not is_guest and auth_user_id is null and photo_path is null and first_name='Silinen' and last_name~'^Oyuncu [0-9A-F]{6}$'));
create function epp_account_internal.guard_deleted_player() returns trigger language plpgsql set search_path='' as $$
begin
 if old.account_deleted_at is not null and (new.account_deleted_at is distinct from old.account_deleted_at or new.first_name is distinct from old.first_name or new.last_name is distinct from old.last_name or new.auth_user_id is distinct from old.auth_user_id or new.is_active or new.is_guest or new.photo_path is not null or new.league_id is distinct from old.league_id) then
   raise exception 'Silinmiş hesap geçmiş kaydıdır; yeniden etkinleştirilemez.';
 end if;
 if old.account_deleted_at is null and new.account_deleted_at is not null and current_user not in ('postgres','supabase_admin') then
   raise exception 'Hesap silme işlemi yalnızca güvenli hesap silme servisi üzerinden yapılabilir.';
 end if;
 return new;
end$$;
revoke all on function epp_account_internal.guard_deleted_player() from public,anon,authenticated;
create trigger epp_guard_deleted_player before update on public.players for each row execute function epp_account_internal.guard_deleted_player();

-- The only caller is the verified account-action Edge Function using the service role.
-- Fresh session ID is derived from the verified JWT, never from user input.
create function epp_account_internal.authorize(p_user uuid,p_session uuid,p_action text) returns void language plpgsql stable security definer set search_path='' as $$
begin
 if p_action not in ('leave','delete') or p_user is null or p_session is null then raise exception 'Geçersiz işlem.';end if;
 if not exists(select 1 from auth.users where id=p_user and not is_anonymous) or not exists(select 1 from auth.sessions where id=p_session and user_id=p_user and created_at>now()-interval '5 minutes' and (not_after is null or not_after>now())) then
   raise exception 'Güvenlik için şifrenle tekrar giriş yapmalısın.' using errcode='42501';
 end if;
 if p_action='delete' and exists(select 1 from epp_brand_internal.owners where user_id=p_user) then
   raise exception 'Kurucu hesabı korunuyor. Kalıcı silme işlemi bu hesaba açık değil.' using errcode='42501';
 end if;
 if exists(select 1 from public.league_admins where user_id=p_user) then
   raise exception 'Aktif yönetici hesabı bu işlemi yapamaz. Önce yönetici yetkisi kaldırılmalıdır.' using errcode='42501';
 end if;
 if p_action='leave' and not exists(select 1 from public.players where auth_user_id=p_user and is_active and not is_guest and account_deleted_at is null) then
   raise exception 'Aktif lig üyeliği bulunamadı.';
 end if;
end$$;
revoke all on function epp_account_internal.authorize(uuid,uuid,text) from public,anon,authenticated;

-- Read-only preflight. Never remove photos belonging to other players (e.g. from an old admin role).
create function epp_account_internal.plan(p_user uuid,p_session uuid,p_action text) returns jsonb language plpgsql security definer set search_path='' as $$
declare paths text[]; own_path text;
begin
 perform epp_account_internal.authorize(p_user,p_session,p_action);
 if p_action='leave' then return jsonb_build_object('photo_paths','[]'::jsonb);end if;
 select id::text||'.jpg' into own_path from public.players where auth_user_id=p_user;
 if exists(select 1 from storage.objects s where (s.owner_id=p_user::text or s.owner=p_user)
   and not (s.bucket_id='epp-player-photos' and s.name=coalesce(own_path,''))) then
   raise exception 'Hesaba bağlı başka dosyalar bulunuyor. Diğer oyuncuların dosyalarını korumak için silme durduruldu.';
 end if;
 select array_agg(name) into paths from storage.objects where bucket_id='epp-player-photos' and name=own_path;
 return jsonb_build_object('photo_paths',coalesce(to_jsonb(paths),'[]'::jsonb));
end$$;
revoke all on function epp_account_internal.plan(uuid,uuid,text) from public,anon,authenticated;
grant execute on function epp_account_internal.plan(uuid,uuid,text) to service_role;
create function public.epp_account_action_plan(p_user uuid,p_session uuid,p_action text) returns jsonb language sql security invoker set search_path='' as $$select epp_account_internal.plan(p_user,p_session,p_action)$$;
revoke all on function public.epp_account_action_plan(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.epp_account_action_plan(uuid,uuid,text) to service_role;

-- Preserve historic matches, evaluations, attendance and payments. Remove only future commitments.
create function epp_account_internal.cancel_future(p_player uuid) returns void language plpgsql set search_path='' as $$
declare pid uuid;
begin
 for pid in
  select w.id from public.weekly_polls w join public.weekly_poll_responses r on r.poll_id=w.id and r.player_id=p_player
  left join public.matches m on m.id=w.match_id
  where w.status in ('open','closed') and not exists(select 1 from public.attendance_bonuses b where b.poll_id=w.id)
  and ((m.status='planned' and ((m.match_date+m.start_time) at time zone 'Europe/Istanbul')>now()) or
       (w.match_id is null and w.status='open' and (w.closes_at is null or w.closes_at>now())))
  for update of w
 loop
  delete from public.weekly_poll_responses where poll_id=pid and player_id=p_player;
  update public.weekly_polls set reduced_match_count=null where id=pid and reduced_match_count is not null;
 end loop;
 delete from public.match_players mp using public.matches m where mp.match_id=m.id and mp.player_id=p_player and m.status='planned' and ((m.match_date+m.start_time) at time zone 'Europe/Istanbul')>now();
end$$;
revoke all on function epp_account_internal.cancel_future(uuid) from public,anon,authenticated;

create function epp_account_internal.execute_action(p_user uuid,p_session uuid,p_action text) returns jsonb language plpgsql security definer set search_path='' as $$
declare player_row public.players%rowtype; own_email text; own_path text;
begin
 -- Lock the account and player so concurrent requests cannot anonymize or remove another user.
 perform pg_advisory_xact_lock(hashtextextended(p_user::text||':account-action',0));
 select email into own_email from auth.users where id=p_user for update;
 if not found then raise exception 'Hesap bulunamadı.';end if;
 perform epp_account_internal.authorize(p_user,p_session,p_action);
 select * into player_row from public.players where auth_user_id=p_user for update;
 if p_action='delete' then
  own_path:=case when player_row.id is not null then player_row.id::text||'.jpg' end;
  if exists(select 1 from storage.objects s where s.owner_id=p_user::text or s.owner=p_user or (s.bucket_id='epp-player-photos' and s.name=own_path)) then
   raise exception 'Hesaba ait dosyalar tamamen kaldırılamadı. Tekrar dene.';
  end if;
 end if;
 if player_row.id is not null then
  perform epp_account_internal.cancel_future(player_row.id);
  -- Keep the sign-in linkage for a reversible league departure.
  if p_action='leave' then
   update public.players set is_active=false where id=player_row.id;
  else
   delete from public.player_preferred_positions where player_id=player_row.id;
   update public.players set first_name='Silinen',last_name='Oyuncu '||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6)),
    is_active=false,is_guest=false,auth_user_id=null,photo_path=null,created_by=null,account_deleted_at=now()
   where id=player_row.id;
  end if;
 end if;
 if p_action='leave' then
  delete from public.epp_push_subscriptions where user_id=p_user and league_id=player_row.league_id;
  delete from epp_presence.active_users where user_id=p_user and league_id=player_row.league_id;
  return jsonb_build_object('ok',true,'action','leave');
 end if;
 -- Remove invitation email/code records belonging to this account, not unrelated invitations it created.
 delete from public.player_registration_invites where player_id=player_row.id or used_by=p_user or (own_email is not null and lower(trim(email))=lower(trim(own_email)));
 -- Managed Auth deletion is supported after Storage objects have been removed. One transaction protects app+Auth consistency.
 -- ON DELETE CASCADE removes push subscriptions, inbox, preferences, presence and Auth sessions/identities.
 delete from auth.users where id=p_user;
 if found then return jsonb_build_object('ok',true,'action','delete');end if;
 raise exception 'Hesap silinemedi.';
end$$;
revoke all on function epp_account_internal.execute_action(uuid,uuid,text) from public,anon,authenticated;
grant execute on function epp_account_internal.execute_action(uuid,uuid,text) to service_role;
create function public.epp_account_action_execute(p_user uuid,p_session uuid,p_action text) returns jsonb language sql security invoker set search_path='' as $$select epp_account_internal.execute_action(p_user,p_session,p_action)$$;
revoke all on function public.epp_account_action_execute(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.epp_account_action_execute(uuid,uuid,text) to service_role;

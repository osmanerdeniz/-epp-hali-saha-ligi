-- V2.53: administrative read-only matrix of notification preferences.
-- Only effective/explicit category states and presence of an enabled push
-- subscription are returned. Device identifiers, keys, endpoints, and delivery
-- history are intentionally never exposed.
create function epp_presence.notification_matrix(p_league_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
 v_rows jsonb;
begin
 if auth.uid() is null or not coalesce(public.is_league_admin(p_league_id),false)
 then raise exception 'Bu rapor yalnızca lig yöneticilerine açıktır.' using errcode='42501'; end if;
 with roster as (
  select distinct on(coalesce(p.auth_user_id,p.id))
   p.id,p.first_name,p.last_name,p.auth_user_id
  from public.players p
  where p.league_id=p_league_id and p.is_active and not p.is_guest
  order by coalesce(p.auth_user_id,p.id),p.created_at,p.id
 ), categories(kind) as (
  values ('poll_open'),('poll_reminder'),('roster_full'),('teams'),('match_reminder'),
   ('result'),('rating'),('mvp'),('cancelled'),('announcement')
 ), chosen as (
  select r.auth_user_id,jsonb_object_agg(c.kind,jsonb_build_object(
   'enabled',coalesce(p.enabled,epp_push_internal.pref(r.auth_user_id,p_league_id,c.kind)),
   'explicit',p.enabled is not null
  )) as preferences
  from roster r join auth.users u on u.id=r.auth_user_id cross join categories c
  left join public.epp_notification_preferences p
    on p.league_id=p_league_id and p.user_id=r.auth_user_id and p.kind=c.kind
  group by r.auth_user_id
 ), active_subscription as (
  select distinct s.user_id from public.epp_push_subscriptions s
  join roster r on r.auth_user_id=s.user_id
  where s.league_id=p_league_id and s.enabled
 )
 select coalesce(jsonb_agg(jsonb_build_object(
  'player_id',r.id,'name',concat_ws(' ',r.first_name,r.last_name),
  'registered',u.id is not null,
  'active_subscription',case when u.id is not null then a.user_id is not null else null end,
  'preferences',coalesce(c.preferences,'{}'::jsonb)
 ) order by r.first_name,r.last_name,r.id),'[]'::jsonb)
 into v_rows
 from roster r left join auth.users u on u.id=r.auth_user_id
 left join chosen c on c.auth_user_id=r.auth_user_id
 left join active_subscription a on a.user_id=r.auth_user_id;
 return jsonb_build_object('players',v_rows);
end;
$$;
create function public.epp_user_notification_matrix(p_league_id uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$select epp_presence.notification_matrix(p_league_id);$$;
revoke all on function epp_presence.notification_matrix(uuid),public.epp_user_notification_matrix(uuid) from public,anon,authenticated;
grant execute on function epp_presence.notification_matrix(uuid),public.epp_user_notification_matrix(uuid) to authenticated;

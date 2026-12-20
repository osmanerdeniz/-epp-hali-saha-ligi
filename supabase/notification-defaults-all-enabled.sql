-- V2.56: default all supported phone notification categories to enabled.
-- Keep explicit per-user choices and device permissions unchanged.
create or replace function epp_push_internal.pref(p_user uuid,p_league uuid,p_kind text)
returns boolean language sql stable set search_path='' as $$
 select coalesce((select enabled from public.epp_notification_preferences where user_id=p_user and league_id=p_league and kind=p_kind),p_kind in ('poll_open','poll_reminder','roster_full','teams','match_reminder','result','rating','mvp','cancelled','announcement'))
$$;

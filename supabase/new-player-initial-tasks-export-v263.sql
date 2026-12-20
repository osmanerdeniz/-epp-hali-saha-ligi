-- Integrate onboarding into the existing task list and explicit league data export.
create or replace function public.epp_week_actions(p_league uuid) returns jsonb
language sql stable set search_path to '' as $$
 select jsonb_set(d.data,'{member,new_initial}',to_jsonb(exists(select 1 from jsonb_array_elements(epp_presence.new_initial_view(p_league)->'rows') x where coalesce((x->>'eligible')::boolean,false) and not coalesce((x->>'rated')::boolean,false))),true)
 from (select epp_presence.week_actions(p_league) data) d
$$;
create or replace function epp_presence.initial_onboarding_export(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
 if auth.uid() is null or not public.is_league_admin(p_league) then raise exception 'Yönetici yetkisi gerekli.';end if;
 return jsonb_build_object('new_initial_rounds',(select coalesce(jsonb_agg(to_jsonb(o)),'[]'::jsonb) from epp_presence.initial_onboarding o where o.league_id=p_league),
 'new_initial_feedback',(select coalesce(jsonb_agg(to_jsonb(f)),'[]'::jsonb) from epp_presence.initial_onboarding_feedback f where f.league_id=p_league));
end $$;
revoke all on function epp_presence.initial_onboarding_export(uuid) from public,anon;
grant execute on function epp_presence.initial_onboarding_export(uuid) to authenticated;
create or replace function public.epp_export_league_records(p_league uuid) returns jsonb language sql set search_path to '' as $$
select epp_presence.export_league_records(p_league)||epp_presence.initial_onboarding_export(p_league)
$$;
revoke all on function public.epp_week_actions(uuid),public.epp_export_league_records(uuid) from public,anon;
grant execute on function public.epp_week_actions(uuid),public.epp_export_league_records(uuid) to authenticated;

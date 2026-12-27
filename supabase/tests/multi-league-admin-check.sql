-- Only on the dedicated synthetic Alpha/Beta test project, never in production.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$ begin
 perform public.set_assistant_admin('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000003',true);
 if not exists(select 1 from public.league_admins where league_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and user_id='10000000-0000-4000-8000-000000000003' and role='assistant_admin') then raise exception 'Legitimate promotion failed';end if;
 begin perform public.set_assistant_admin('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000004',true); raise exception 'Foreign promotion accepted'; exception when raise_exception then if sqlerrm not like 'Yardımcı yönetici aktif%' then raise;end if;end;
 perform public.transfer_main_admin('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000003');
 if exists(select 1 from public.league_admins where league_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' and user_id='10000000-0000-4000-8000-000000000001' and role='main_admin') then raise exception 'Transfer failed';end if;
 if not exists(select 1 from public.league_admins where league_id='802193fc-83ff-4190-8c3f-8296380fa985' and user_id='10000000-0000-4000-8000-000000000001' and role='main_admin') then raise exception 'Other league admin changed';end if;
 if not (public.epp_platform_founder_status()->>'is_founder')::boolean then raise exception 'Founder lost platform rights';end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$ begin
 if not public.is_main_admin('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa') or public.is_main_admin('802193fc-83ff-4190-8c3f-8296380fa985') then raise exception 'Transfer scope failed';end if;
 if (public.epp_platform_founder_status()->>'is_founder')::boolean then raise exception 'Admin gained platform right';end if;
end $$;
select 'Scoped administrator promotion and transfer succeeded; founder right stayed separate' result;
rollback;

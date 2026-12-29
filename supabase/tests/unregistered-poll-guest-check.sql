-- Only on the dedicated synthetic Alpha/Beta test project, never in production.
-- Run while both fixture polls are open and empty; all test mutations are rolled back.
begin;
select set_config('request.jwt.claim.sub',(select user_id::text from public.league_admins where league_id='802193fc-83ff-4190-8c3f-8296380fa985' and role='assistant_admin' limit 1),true);
set local role authenticated;
do $$
declare x uuid; y uuid; a uuid:='60000000-0000-4000-8000-000000000002'; b uuid:='60000000-0000-4000-8000-000000000001';
begin
  x:=public.epp_add_unregistered_poll_guest(a,'  Örnek   TestMisafir  ');
  y:=public.epp_add_unregistered_poll_guest(a,'Örnek TestMisafir');
  if x<>y or not exists(select 1 from public.players where id=x and league_id='802193fc-83ff-4190-8c3f-8296380fa985' and is_guest and auth_user_id is null and first_name='Örnek' and last_name='TestMisafir') or (select count(*) from public.weekly_poll_responses where poll_id=a and player_id=x and response='accepted')<>1 then raise exception 'guest test failed';end if;
  begin
    perform public.epp_add_unregistered_poll_guest(b,'İzinsiz TestMisafir');
    raise exception 'cross-league test failed';
  exception when others then if sqlerrm<>'Anket bulunamadı veya yönetici yetkiniz yok.' then raise;end if;end;
  update public.weekly_polls set player_limit=1 where id=a;
  begin
    perform public.epp_add_unregistered_poll_guest(a,'Kontenjan TestMisafir');
    raise exception 'capacity test failed';
  exception when others then if sqlerrm<>'Katılımcı kontenjanı doldu.' then raise;end if;end;
  if exists(select 1 from public.players where last_name='TestMisafir' and first_name='Kontenjan') then raise exception 'orphan test failed';end if;
end $$;
rollback;
select 'manual guest, repeat, cross-league isolation, full capacity and atomic rollback passed' as result;

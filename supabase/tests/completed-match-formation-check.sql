-- Dedicated synthetic Alpha/Beta test project only. All fixture changes roll back.
begin;
insert into public.players(id,league_id,first_name,last_name,is_active,is_guest)
values('20000000-0000-4000-8000-000000000024','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Formation','Attended',true,false),
      ('20000000-0000-4000-8000-000000000025','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Formation','Absent',true,false);
insert into public.matches(id,league_id,venue_id,season_id,match_date,start_time,end_time,status,score_a,score_b)
select '50000000-0000-4000-8000-000000000024',league_id,venue_id,season_id,'2026-12-01',start_time,end_time,'completed',2,1
from public.matches where id='50000000-0000-4000-8000-000000000001';
insert into public.matches(id,league_id,venue_id,season_id,match_date,start_time,end_time,status)
select '50000000-0000-4000-8000-000000000025',league_id,venue_id,season_id,'2026-12-02',start_time,end_time,'cancelled'
from public.matches where id='50000000-0000-4000-8000-000000000001';
insert into public.match_players(match_id,player_id,team,attendance_status) values
 ('50000000-0000-4000-8000-000000000024','20000000-0000-4000-8000-000000000001','A','attended'),
 ('50000000-0000-4000-8000-000000000024','20000000-0000-4000-8000-000000000003','A','attended'),
 ('50000000-0000-4000-8000-000000000024','20000000-0000-4000-8000-000000000024','B','attended'),
 ('50000000-0000-4000-8000-000000000024','20000000-0000-4000-8000-000000000025','B','excused');
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$ begin
 begin
  insert into public.match_formations(match_id,team_a,team_b) values ('50000000-0000-4000-8000-000000000024',array['20000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000003']::uuid[],array['20000000-0000-4000-8000-000000000024']::uuid[]);
  raise exception 'Non-admin formation insert accepted';
 exception when insufficient_privilege then null;
 when raise_exception then if sqlerrm not like 'Yalnızca lig yöneticileri%' then raise; end if;
 end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$
declare
 m constant uuid:='50000000-0000-4000-8000-000000000024';
 a1 constant uuid:='20000000-0000-4000-8000-000000000001';
 a2 constant uuid:='20000000-0000-4000-8000-000000000003';
 b1 constant uuid:='20000000-0000-4000-8000-000000000024';
 absent constant uuid:='20000000-0000-4000-8000-000000000025';
begin
 insert into public.match_formations(match_id,team_a,team_b) values(m,array[a1,a2],array[b1]);
 if not exists(select 1 from public.match_formations where match_id=m and revision=1) then raise exception 'Completed insert failed'; end if;
 update public.match_formations set team_a=array[a2,a1] where match_id=m and revision=1;
 if not exists(select 1 from public.match_formations where match_id=m and revision=2 and team_a=array[a2,a1] and team_b=array[b1]) then raise exception 'Completed reorder failed'; end if;
 begin
  update public.match_formations set team_b=array[b1,absent] where match_id=m;
  raise exception 'Absent player accepted';
 exception when raise_exception then if sqlerrm not like 'Maç kadrosu değişti%' then raise; end if; end;
 begin
  update public.match_formations set team_a=array[a1,b1],team_b=array[a2] where match_id=m;
  raise exception 'Team transfer accepted';
 exception when raise_exception then if sqlerrm not like 'Maç kadrosu değişti%' then raise; end if; end;
 begin
  update public.match_formations set team_a=array[a1,a1] where match_id=m;
  raise exception 'Duplicate accepted';
 exception when raise_exception then if sqlerrm not like 'Dizilişte geçersiz%' then raise; end if; end;
 begin
  insert into public.match_formations(match_id,team_a,team_b) values ('50000000-0000-4000-8000-000000000025',array[]::uuid[],array[]::uuid[]);
  raise exception 'Cancelled formation accepted';
 exception when insufficient_privilege then null;
 when raise_exception then if sqlerrm not like 'Yalnızca lig yöneticileri%' then raise; end if; end;
 -- Existing planned-match workflow accepts its pending roster.
 insert into public.match_formations(match_id,team_a,team_b)
 values('50000000-0000-4000-8000-000000000001',array[a1],array[]::uuid[]);
 if not exists(select 1 from public.match_formations where match_id='50000000-0000-4000-8000-000000000001' and revision=1) then raise exception 'Planned insert broken'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$ begin
 update public.match_formations set team_a=team_a where match_id='50000000-0000-4000-8000-000000000024';
 if found then raise exception 'Normal member update accepted'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
do $$ begin
 update public.match_formations set team_a=team_a where match_id='50000000-0000-4000-8000-000000000024';
 if found then raise exception 'Other-league administrator update accepted'; end if;
end $$;
reset role;
do $$ begin
 if not exists(select 1 from public.matches where id='50000000-0000-4000-8000-000000000024' and status='completed' and score_a=2 and score_b=1) then raise exception 'Score/status changed'; end if;
 if (select count(*) from public.match_players where match_id='50000000-0000-4000-8000-000000000024')<>4 or
    (select count(*) from public.match_players where match_id='50000000-0000-4000-8000-000000000024' and attendance_status='attended')<>3 then raise exception 'Roster changed'; end if;
end $$;
select 'Completed insert/update, roster, cancelled, member and cross-league checks passed' as result;
rollback;

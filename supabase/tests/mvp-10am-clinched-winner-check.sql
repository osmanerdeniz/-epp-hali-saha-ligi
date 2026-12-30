-- Run in the dedicated synthetic Alpha/Beta test project only, never production.
begin;
insert into auth.users(id,aud,role,email) values ('a1100000-0000-4000-8000-000000000001','authenticated','authenticated','mvp-test-1@example.invalid'),('a1100000-0000-4000-8000-000000000002','authenticated','authenticated','mvp-test-2@example.invalid'),('a1100000-0000-4000-8000-000000000003','authenticated','authenticated','mvp-test-3@example.invalid'),('a1100000-0000-4000-8000-000000000004','authenticated','authenticated','mvp-test-4@example.invalid'),('a1100000-0000-4000-8000-000000000005','authenticated','authenticated','mvp-test-5@example.invalid');
insert into public.players(id,league_id,auth_user_id,first_name,last_name,is_active,is_guest) values ('a2200000-0000-4000-8000-000000000001','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','a1100000-0000-4000-8000-000000000001','Test 1','MVP',true,false),('a2200000-0000-4000-8000-000000000002','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','a1100000-0000-4000-8000-000000000002','Test 2','MVP',true,false),('a2200000-0000-4000-8000-000000000003','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','a1100000-0000-4000-8000-000000000003','Test 3','MVP',true,false),('a2200000-0000-4000-8000-000000000004','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','a1100000-0000-4000-8000-000000000004','Test 4','MVP',true,false),('a2200000-0000-4000-8000-000000000005','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','a1100000-0000-4000-8000-000000000005','Test 5','MVP',true,false);
insert into public.matches(id,league_id,season_id,venue_id,match_date,start_time,status,score_a,score_b)
select x.id,league_id,season_id,venue_id,x.d,x.t,'completed',0,0 from public.matches cross join (values ('a3300000-0000-4000-8000-000000000001'::uuid,(now() at time zone 'Europe/Istanbul')::date,time '19:00'),('a3300000-0000-4000-8000-000000000002'::uuid,(now() at time zone 'Europe/Istanbul')::date,time '20:00'),('a3300000-0000-4000-8000-000000000003'::uuid,date '2026-12-23',time '19:00')) x(id,d,t) where public.matches.id='50000000-0000-4000-8000-000000000001';
insert into public.match_players(match_id,player_id,team,attendance_status) select x.id,p.id,case when p.first_name in ('Test 1','Test 2','Test 3') then 'A' else 'B' end,'attended' from (values ('a3300000-0000-4000-8000-000000000001'::uuid),('a3300000-0000-4000-8000-000000000002'::uuid)) x(id) cross join public.players p where p.id in ('a2200000-0000-4000-8000-000000000001','a2200000-0000-4000-8000-000000000002','a2200000-0000-4000-8000-000000000003','a2200000-0000-4000-8000-000000000004','a2200000-0000-4000-8000-000000000005');
do $t$ begin
 if (select to_char(epp_internal.mvp_deadline(m) at time zone 'Europe/Istanbul','HH24:MI') from public.matches m where id='a3300000-0000-4000-8000-000000000001') <> '10:00' then raise exception 'new deadline failed'; end if;
 if (select to_char(epp_internal.mvp_deadline(m) at time zone 'Europe/Istanbul','HH24:MI') from public.matches m where id='a3300000-0000-4000-8000-000000000003') <> '18:00' then raise exception 'old deadline failed'; end if;
 if has_table_privilege('authenticated','epp_internal.match_mvp_early_results','SELECT') or has_function_privilege('authenticated','epp_internal.mvp_try_early_close(public.matches)','EXECUTE') then raise exception 'private permissions failed'; end if;
end $t$;
set local role authenticated;
do $t$
declare s jsonb;
begin
 perform set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000002',true);
 s:=public.cast_match_mvp_vote('a3300000-0000-4000-8000-000000000001','a2200000-0000-4000-8000-000000000001');
 if (s->>'closed')::boolean or jsonb_array_length(s->'winners')<>0 then raise exception 'first vote closed'; end if;
 perform set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000003',true);
 s:=public.cast_match_mvp_vote('a3300000-0000-4000-8000-000000000001','a2200000-0000-4000-8000-000000000001');
 if (s->>'closed')::boolean or jsonb_array_length(s->'winners')<>0 then raise exception 'second vote closed'; end if;
 perform set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000004',true);
 s:=public.cast_match_mvp_vote('a3300000-0000-4000-8000-000000000001','a2200000-0000-4000-8000-000000000001');
 if not (s->>'closed')::boolean or s->>'closed_reason'<>'clinched' or s->'winners'->0->>'player_id'<>'a2200000-0000-4000-8000-000000000001' or (s->>'total_votes')::int<>3 or (s->>'eligible_count')::int<>5 then raise exception 'guaranteed winner failed: %',s; end if;
 perform set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000005',true);
 s:=public.get_match_mvp('a3300000-0000-4000-8000-000000000001');
 if (s->>'can_vote')::boolean then raise exception 'post-close can vote'; end if;
 begin
   perform public.cast_match_mvp_vote('a3300000-0000-4000-8000-000000000001','a2200000-0000-4000-8000-000000000001');
   raise exception 'post-close vote unexpectedly accepted';
 exception when raise_exception then
   if sqlerrm not like 'Oylama kapalı%' then raise; end if;
 end;
 s:=public.get_match_mvp_reactions('a3300000-0000-4000-8000-000000000001');
 if not (s->>'visible')::boolean or not (s->>'can_react')::boolean then raise exception 'reactions unavailable'; end if;
 -- Two tied leaders can still win, so no early close.
 perform set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000001',true);
 perform public.cast_match_mvp_vote('a3300000-0000-4000-8000-000000000002','a2200000-0000-4000-8000-000000000002');
 perform set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000002',true);
 perform public.cast_match_mvp_vote('a3300000-0000-4000-8000-000000000002','a2200000-0000-4000-8000-000000000001');
 perform set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000003',true);
 perform public.cast_match_mvp_vote('a3300000-0000-4000-8000-000000000002','a2200000-0000-4000-8000-000000000001');
 perform set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000004',true);
 s:=public.cast_match_mvp_vote('a3300000-0000-4000-8000-000000000002','a2200000-0000-4000-8000-000000000002');
 if (s->>'closed')::boolean or jsonb_array_length(s->'winners')<>0 then raise exception 'tie closed early'; end if;
 perform set_config('request.jwt.claim.sub','a1100000-0000-4000-8000-000000000005',true);
 s:=public.cast_match_mvp_vote('a3300000-0000-4000-8000-000000000002','a2200000-0000-4000-8000-000000000003');
 if not (s->>'closed')::boolean or s->>'closed_reason'<>'all_voted' or jsonb_array_length(s->'winners')<>2 then raise exception 'tie final failed: %',s; end if;
end $t$;
reset role;
do $t$
begin
 if not exists(select 1 from epp_push_internal.candidates() where event_key='mvp:a3300000-0000-4000-8000-000000000001') then raise exception 'early push candidate missing'; end if;
 if (select count(*) from epp_internal.match_mvp_early_results where match_id='a3300000-0000-4000-8000-000000000001')<>1 then raise exception 'snapshot absent'; end if;
end $t$;
select 'PASS: deadline, 3/5 clinch, vote lock, reactions, notification, tied final and privacy' as result;
rollback;
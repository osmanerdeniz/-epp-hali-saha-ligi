-- Only on the dedicated synthetic Alpha/Beta test project, never in production.
begin;
update public.players set is_active=true,first_name='Alpha',last_name='Ortak' where id='20000000-0000-4000-8000-000000000003';
update public.players set first_name='Beta',last_name='Ortak' where id='20000000-0000-4000-8000-000000000004';
insert into public.players(id,league_id,auth_user_id,first_name,last_name) values('20000000-0000-4000-8000-000000000099','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','10000000-0000-4000-8000-000000000001','Alpha','Kurucu');
insert into public.matches(id,league_id,season_id,venue_id,match_date,start_time,end_time,status,score_a,score_b) values('50000000-0000-4000-8000-000000000099','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',(now() at time zone 'Europe/Istanbul')::date-3,'20:00','21:00','completed',2,1);
insert into public.match_players(match_id,player_id,team,attendance_status) values('50000000-0000-4000-8000-000000000099','20000000-0000-4000-8000-000000000003','A','attended'),('50000000-0000-4000-8000-000000000099','20000000-0000-4000-8000-000000000099','B','attended');
insert into epp_internal.match_mvp_votes(match_id,voter_player_id,candidate_player_id) values('50000000-0000-4000-8000-000000000099','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000099');
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
update public.leagues set initial_ratings_locked_at=null where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
insert into public.player_initial_ratings(league_id,rater_player_id,rated_player_id,rating,passing,shooting,effort,defending,teamwork,speed,ball_control,dribbling,stamina,positioning,attack,saves) values('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000099',7,7,7,7,7,7,7,7,7,7,7,7,7);
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
update public.leagues set initial_ratings_locked_at=now()-interval '5 days' where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
insert into public.player_ratings(match_id,rater_player_id,rated_player_id,rating,passing,shooting,effort,defending,teamwork,speed,ball_control,dribbling,stamina,positioning,attack,saves) values('50000000-0000-4000-8000-000000000099','20000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000099',7,7,7,7,7,7,7,7,7,7,7,7,7);
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
do $$ declare r jsonb; begin
 r:=public.set_match_mvp_reaction('50000000-0000-4000-8000-000000000099','20000000-0000-4000-8000-000000000099','clap');
 if r#>>'{winners,0,reactors,clap,0}' is distinct from 'Alpha Ortak' then raise exception 'Wrong same-league reaction name: %',r; end if;
 if (select count(*) from public.player_initial_ratings where rated_player_id='20000000-0000-4000-8000-000000000099')<>1 or (select count(*) from public.player_ratings where match_id='50000000-0000-4000-8000-000000000099')<>1 then raise exception 'Voter cannot see own votes'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
do $$ declare r jsonb; begin
 r:=public.get_match_mvp_reactions('50000000-0000-4000-8000-000000000099');
 if r#>>'{winners,0,reactors,clap,0}' is distinct from 'Alpha Ortak' then raise exception 'Nonattendee cannot see reaction: %',r; end if;
 if (select count(*) from public.player_initial_ratings where rated_player_id='20000000-0000-4000-8000-000000000099')<>0 or (select count(*) from public.player_ratings where match_id='50000000-0000-4000-8000-000000000099')<>0 then raise exception 'Raw rating leaked to ordinary member'; end if;
 if exists(select 1 from public.get_card_category_averages_v2('802193fc-83ff-4190-8c3f-8296380fa985')) then raise exception 'Foreign score leak'; end if;
 if exists(select 1 from public.get_season_player_stats('802193fc-83ff-4190-8c3f-8296380fa985','40000000-0000-4000-8000-000000000002')) then raise exception 'Foreign stats leak'; end if;
 if exists(select 1 from public.get_initial_rating_summary('802193fc-83ff-4190-8c3f-8296380fa985')) then raise exception 'Foreign rating leak'; end if;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
do $$ begin
 if (public.get_match_mvp_reactions('50000000-0000-4000-8000-000000000099')->>'visible')::boolean then raise exception 'Foreign reactions leaked'; end if;
 if (public.get_match_mvp('50000000-0000-4000-8000-000000000099')->>'visible')::boolean then raise exception 'Foreign MVP leaked'; end if;
 if exists(select 1 from public.player_initial_ratings where rated_player_id='20000000-0000-4000-8000-000000000099') or exists(select 1 from public.player_ratings where match_id='50000000-0000-4000-8000-000000000099') then raise exception 'Foreign individual rating leaked';end if;
 begin perform public.set_match_mvp_reaction('50000000-0000-4000-8000-000000000099','20000000-0000-4000-8000-000000000099','fire'); raise exception 'Foreign reaction accepted'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
do $$ begin
 if (select count(*) from public.player_initial_ratings where rated_player_id='20000000-0000-4000-8000-000000000099')<>1 or (select count(*) from public.player_ratings where match_id='50000000-0000-4000-8000-000000000099')<>1 then raise exception 'Admin cannot see same league votes'; end if;
 if has_table_privilege('public.league_admins','INSERT') or has_table_privilege('public.league_admins','UPDATE') or has_table_privilege('public.league_admins','DELETE') then raise exception 'Direct admin grant permitted'; end if;
end $$;
select 'MVP names: nonattendee allowed, foreign league denied; private votes: only voter/admin; direct admin writes denied' result;
rollback;

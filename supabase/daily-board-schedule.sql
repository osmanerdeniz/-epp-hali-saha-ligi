-- Production only. Every dispatch uses a short-lived, single-use random job ID
-- rather than putting a persistent credential in the pg_net request queue.
begin;
create schema if not exists epp_daily_internal;
revoke all on schema epp_daily_internal from public,anon,authenticated;
create or replace function epp_daily_internal.dispatch(p_kind text) returns bigint
 language plpgsql set search_path='' as $$
 declare v_job uuid; v_request bigint;
 begin
  if p_kind not in ('news','standings','matches') then raise exception 'Invalid board job'; end if;
  if p_kind='matches' and not exists(select 1 from vault.secrets where name='epp_api_football_key') then return null; end if;
  delete from public.epp_daily_board_jobs where expires_at<now();
  insert into public.epp_daily_board_jobs(kind) values(p_kind) returning id into v_job;
  select net.http_post(url:='https://qdmtdthaviveqhffdbue.supabase.co/functions/v1/epp-daily-board',
     headers:=jsonb_build_object('Content-Type','application/json'),
     body:=jsonb_build_object('job',v_job),
     timeout_milliseconds:=60000) into v_request;
  return v_request;
 end $$;
revoke all on function epp_daily_internal.dispatch(text) from public,anon,authenticated;
-- UTC schedules: Türkiye 08:00,12:00,16:00,19:00,21:00,00:00 and 22:30.
select cron.schedule('epp-daily-board-news','0 5,9,13,16,18,21 * * *',$$select epp_daily_internal.dispatch('news')$$);
select cron.schedule('epp-daily-board-standings','30 19 * * *',$$select epp_daily_internal.dispatch('standings')$$);
select cron.schedule('epp-daily-board-scores','*/2 * * * *',$$select epp_daily_internal.dispatch('matches')$$);
commit;

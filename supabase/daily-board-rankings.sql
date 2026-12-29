-- Separate free European standings credential. Never available to browser roles.
begin;
create or replace function public.epp_daily_board_rankings_key() returns text
 language sql security definer stable set search_path='' as $$
 select decrypted_secret from vault.decrypted_secrets where name='epp_football_data_key' limit 1;
$$;
revoke all on function public.epp_daily_board_rankings_key() from public,anon,authenticated;
grant execute on function public.epp_daily_board_rankings_key() to service_role;
commit;

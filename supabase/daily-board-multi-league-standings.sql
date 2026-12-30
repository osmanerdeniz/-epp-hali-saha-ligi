-- Extend the existing isolated public-read sports cache; no changes to player data or access policy.
alter table public.epp_daily_board drop constraint epp_daily_board_kind_check;
alter table public.epp_daily_board add constraint epp_daily_board_kind_check check(kind in ('news','standings','matches','standings_europe'));
insert into public.epp_daily_board(kind,payload,status) values('standings_europe','{"tables":[],"source":"Football-Data.org"}'::jsonb,'pending') on conflict(kind) do nothing;

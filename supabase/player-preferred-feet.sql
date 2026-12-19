-- Optional, self-declared preferred foot. Independent from rating/position data.
create table public.player_preferred_feet (
  player_id uuid primary key references public.players(id) on delete cascade,
  foot text not null check (foot in ('R','L','B'))
);
alter table public.player_preferred_feet enable row level security;
revoke all on public.player_preferred_feet from public, anon;
grant select, insert, update, delete on public.player_preferred_feet to authenticated;
create policy preferred_feet_member_read on public.player_preferred_feet
  for select to authenticated using (
    exists (select 1 from public.players p where p.id = player_preferred_feet.player_id and public.is_league_member(p.league_id))
  );
create policy preferred_feet_own_insert on public.player_preferred_feet
  for insert to authenticated with check (
    exists (select 1 from public.players p where p.id = player_preferred_feet.player_id and p.auth_user_id = (select auth.uid()) and p.is_active and not p.is_guest and public.is_league_member(p.league_id))
  );
create policy preferred_feet_own_update on public.player_preferred_feet
  for update to authenticated using (
    exists (select 1 from public.players p where p.id = player_preferred_feet.player_id and p.auth_user_id = (select auth.uid()) and p.is_active and not p.is_guest and public.is_league_member(p.league_id))
  ) with check (
    exists (select 1 from public.players p where p.id = player_preferred_feet.player_id and p.auth_user_id = (select auth.uid()) and p.is_active and not p.is_guest and public.is_league_member(p.league_id))
  );
create policy preferred_feet_own_delete on public.player_preferred_feet
  for delete to authenticated using (
    exists (select 1 from public.players p where p.id = player_preferred_feet.player_id and p.auth_user_id = (select auth.uid()) and p.is_active and not p.is_guest and public.is_league_member(p.league_id))
  );

-- Multi-league phase 2A: relational isolation; initial separate staging validation passed; not approved for production.
-- Apply after multi-league-foundation.sql. Does not open league creation.
begin;
-- Existing records must be valid before installing write-time checks.
do $$
declare bad record;
begin
 for bad in
 select 'public.matches' as relation,count(*) invalid_rows from public.matches n where (n.league_id) is null or ((select league_id from public.venues where id=n.venue_id) is distinct from (n.league_id)) or (n.season_id is not null and (select league_id from public.league_periods where id=n.season_id) is distinct from (n.league_id))
union all
select 'public.match_players' as relation,count(*) invalid_rows from public.match_players n where ((select league_id from public.matches where id=n.match_id)) is null or ((select league_id from public.players where id=n.player_id) is distinct from ((select league_id from public.matches where id=n.match_id)))
union all
select 'public.match_goals' as relation,count(*) invalid_rows from public.match_goals n where ((select league_id from public.matches where id=n.match_id)) is null or ((select league_id from public.players where id=n.player_id) is distinct from ((select league_id from public.matches where id=n.match_id)))
union all
select 'public.match_assists' as relation,count(*) invalid_rows from public.match_assists n where ((select league_id from public.matches where id=n.match_id)) is null or ((select league_id from public.players where id=n.player_id) is distinct from ((select league_id from public.matches where id=n.match_id)))
union all
select 'public.match_comments' as relation,count(*) invalid_rows from public.match_comments n where ((select league_id from public.matches where id=n.match_id)) is null or (n.author_player_id is not null and (select league_id from public.players where id=n.author_player_id) is distinct from ((select league_id from public.matches where id=n.match_id)))
union all
select 'public.player_ratings' as relation,count(*) invalid_rows from public.player_ratings n where ((select league_id from public.matches where id=n.match_id)) is null or ((select league_id from public.players where id=n.rater_player_id) is distinct from ((select league_id from public.matches where id=n.match_id))) or ((select league_id from public.players where id=n.rated_player_id) is distinct from ((select league_id from public.matches where id=n.match_id)))
union all
select 'public.player_initial_ratings' as relation,count(*) invalid_rows from public.player_initial_ratings n where (n.league_id) is null or ((select league_id from public.players where id=n.rater_player_id) is distinct from (n.league_id)) or ((select league_id from public.players where id=n.rated_player_id) is distinct from (n.league_id))
union all
select 'public.player_registration_invites' as relation,count(*) invalid_rows from public.player_registration_invites n where (n.league_id) is null or ((select league_id from public.players where id=n.player_id) is distinct from (n.league_id))
union all
select 'public.player_period_jerseys' as relation,count(*) invalid_rows from public.player_period_jerseys n where ((select league_id from public.league_periods where id=n.period_id)) is null or ((select league_id from public.players where id=n.player_id) is distinct from ((select league_id from public.league_periods where id=n.period_id)))
union all
select 'public.weekly_polls' as relation,count(*) invalid_rows from public.weekly_polls n where (n.league_id) is null or (n.match_id is not null and (select league_id from public.matches where id=n.match_id) is distinct from (n.league_id)) or (n.season_id is not null and (select league_id from public.league_periods where id=n.season_id) is distinct from (n.league_id)) or exists(select 1 from unnest(n.invite_only_player_ids) as ref(id) where ref.id is not null and (select p.league_id from public.players p where p.id=ref.id) is distinct from (n.league_id)) or exists(select 1 from unnest(n.invited_player_ids) as ref(id) where ref.id is not null and (select p.league_id from public.players p where p.id=ref.id) is distinct from (n.league_id))
union all
select 'public.weekly_poll_responses' as relation,count(*) invalid_rows from public.weekly_poll_responses n where ((select league_id from public.weekly_polls where id=n.poll_id)) is null or ((select league_id from public.players where id=n.player_id) is distinct from ((select league_id from public.weekly_polls where id=n.poll_id)))
union all
select 'public.attendance_bonuses' as relation,count(*) invalid_rows from public.attendance_bonuses n where ((select league_id from public.weekly_polls where id=n.poll_id)) is null or ((select league_id from public.players where id=n.player_id) is distinct from ((select league_id from public.weekly_polls where id=n.poll_id)))
union all
select 'public.match_formations' as relation,count(*) invalid_rows from public.match_formations n where ((select league_id from public.matches where id=n.match_id)) is null or exists(select 1 from unnest(n.team_a) as ref(id) where ref.id is not null and (select p.league_id from public.players p where p.id=ref.id) is distinct from ((select league_id from public.matches where id=n.match_id))) or exists(select 1 from unnest(n.team_b) as ref(id) where ref.id is not null and (select p.league_id from public.players p where p.id=ref.id) is distinct from ((select league_id from public.matches where id=n.match_id)))
union all
select 'epp_internal.match_fee_records' as relation,count(*) invalid_rows from epp_internal.match_fee_records n where ((select league_id from public.matches where id=n.match_id)) is null or ((select league_id from public.weekly_polls where id=n.poll_id) is distinct from ((select league_id from public.matches where id=n.match_id))) or ((select league_id from public.venues where id=n.venue_id) is distinct from ((select league_id from public.matches where id=n.match_id)))
union all
select 'epp_internal.match_mvp_votes' as relation,count(*) invalid_rows from epp_internal.match_mvp_votes n where ((select league_id from public.matches where id=n.match_id)) is null or ((select league_id from public.players where id=n.voter_player_id) is distinct from ((select league_id from public.matches where id=n.match_id))) or ((select league_id from public.players where id=n.candidate_player_id) is distinct from ((select league_id from public.matches where id=n.match_id)))
union all
select 'epp_internal.match_payment_entries' as relation,count(*) invalid_rows from epp_internal.match_payment_entries n where ((select league_id from public.matches where id=n.match_id)) is null or ((select league_id from public.players where id=n.player_id) is distinct from ((select league_id from public.matches where id=n.match_id)))
union all
select 'epp_presence.initial_onboarding' as relation,count(*) invalid_rows from epp_presence.initial_onboarding n where (n.league_id) is null or ((select league_id from public.players where id=n.player_id) is distinct from (n.league_id))
union all
select 'epp_presence.initial_onboarding_feedback' as relation,count(*) invalid_rows from epp_presence.initial_onboarding_feedback n where (n.league_id) is null or ((select league_id from public.players where id=n.rater_player_id) is distinct from (n.league_id)) or ((select league_id from public.players where id=n.rated_player_id) is distinct from (n.league_id))
union all
select 'epp_presence.poll_waitlist' as relation,count(*) invalid_rows from epp_presence.poll_waitlist n where ((select league_id from public.weekly_polls where id=n.poll_id)) is null or ((select league_id from public.players where id=n.player_id) is distinct from ((select league_id from public.weekly_polls where id=n.poll_id)))
union all
select 'epp_reactions_private.mvp_reactions' as relation,count(*) invalid_rows from epp_reactions_private.mvp_reactions n where ((select league_id from public.matches where id=n.match_id)) is null or ((select league_id from public.players where id=n.winner_player_id) is distinct from ((select league_id from public.matches where id=n.match_id)))
union all
select 'public.epp_notifications' as relation,count(*) invalid_rows from public.epp_notifications n where (n.league_id) is null or ((select league_id from epp_push_internal.events where id=n.event_id) is distinct from (n.league_id))
union all
select 'epp_push_internal.jobs' as relation,count(*) invalid_rows from epp_push_internal.jobs n where ((select league_id from public.epp_push_subscriptions where id=n.subscription_id)) is null or (n.poll_id is not null and (select league_id from public.weekly_polls where id=n.poll_id) is distinct from ((select league_id from public.epp_push_subscriptions where id=n.subscription_id))) or (n.notification_id is not null and (select league_id from public.epp_notifications where id=n.notification_id) is distinct from ((select league_id from public.epp_push_subscriptions where id=n.subscription_id))) or n.notification_id is not null and (select user_id from public.epp_notifications where id=n.notification_id) is distinct from (select user_id from public.epp_push_subscriptions where id=n.subscription_id)
union all
select 'public.matches league' as relation,count(*) invalid_rows from public.matches n where not exists(select 1 from public.leagues l where l.id=n.league_id)
union all
select 'public.venues league' as relation,count(*) invalid_rows from public.venues n where not exists(select 1 from public.leagues l where l.id=n.league_id)
union all
select 'public.player_registration_invites league' as relation,count(*) invalid_rows from public.player_registration_invites n where not exists(select 1 from public.leagues l where l.id=n.league_id) order by relation
 loop
  if bad.invalid_rows<>0 then raise exception 'Lig ilişkisi tutarsız: % (% kayıt)',bad.relation,bad.invalid_rows; end if;
 end loop;
end
$$;

create schema epp_tenant_private;
revoke all on schema epp_tenant_private from public,anon,authenticated;
-- Parent scopes cannot be reassigned by a user who administers multiple leagues.
create function epp_tenant_private.immutable_league() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.league_id is distinct from old.league_id then
  raise exception 'Kayıt başka bir lige taşınamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.immutable_league() from public,anon,authenticated;

create trigger epp_tenant_immutable_league before update of league_id on public.players for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on public.matches for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on public.venues for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on public.league_periods for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on public.weekly_polls for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on public.league_admins for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on public.player_initial_ratings for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on public.player_registration_invites for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on public.epp_notifications for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on public.epp_notification_preferences for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on public.epp_push_subscriptions for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on public.epp_brand_settings for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on epp_brand_internal.owners for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on epp_presence.initial_onboarding for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on epp_presence.initial_onboarding_feedback for each row execute function epp_tenant_private.immutable_league();
create trigger epp_tenant_immutable_league before update of league_id on epp_push_internal.events for each row execute function epp_tenant_private.immutable_league();

-- The existing single-row identity restriction is replaced with one membership per league.
alter table public.players drop constraint players_auth_user_id_key;
drop index public.players_auth_user_id_unique;
create unique index players_league_auth_user_unique on public.players(league_id,auth_user_id) where auth_user_id is not null;

-- Prevent clients from binding arbitrary Auth IDs directly (membership is by
-- emailed invitation / the trusted account service, not a guessed UUID).
create function epp_tenant_private.guard_player_link() returns trigger
language plpgsql set search_path='' as $$
begin
 if current_user in ('authenticated','anon') then
  if tg_op='INSERT' and new.auth_user_id is not null then
   raise exception 'Hesap eşleştirmesi yalnızca güvenli davet üzerinden yapılabilir.' using errcode='42501';
  elsif tg_op='UPDATE' and new.auth_user_id is distinct from old.auth_user_id then
   raise exception 'Hesap eşleştirmesi yalnızca güvenli davet üzerinden yapılabilir.' using errcode='42501';
  end if;
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_player_link() from public,anon,authenticated;
create trigger epp_tenant_guard_player_link before insert or update of auth_user_id on public.players for each row execute function epp_tenant_private.guard_player_link();

-- These three league IDs were not backed by an FK in the original schema.
alter table public.matches add constraint matches_league_id_fkey foreign key(league_id) references public.leagues(id) on delete restrict;
alter table public.venues add constraint venues_league_id_fkey foreign key(league_id) references public.leagues(id) on delete restrict;
alter table public.player_registration_invites add constraint player_registration_invites_league_id_fkey foreign key(league_id) references public.leagues(id) on delete cascade;

-- A private trigger may examine parent scope regardless of the writer's RLS
-- visibility; it never returns that data and can only reject mismatches.
-- Existing FK locks + immutable parent scopes prevent a scope-change race.

create function epp_tenant_private.guard_matches() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (new.league_id) is null
  or ((select league_id from public.venues where id=new.venue_id) is distinct from (new.league_id))
  or (new.season_id is not null and (select league_id from public.league_periods where id=new.season_id) is distinct from (new.league_id)) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_matches() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.matches for each row execute function epp_tenant_private.guard_matches();

create function epp_tenant_private.guard_match_players() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.matches where id=new.match_id)) is null
  or ((select league_id from public.players where id=new.player_id) is distinct from ((select league_id from public.matches where id=new.match_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_match_players() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.match_players for each row execute function epp_tenant_private.guard_match_players();

create function epp_tenant_private.guard_match_goals() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.matches where id=new.match_id)) is null
  or ((select league_id from public.players where id=new.player_id) is distinct from ((select league_id from public.matches where id=new.match_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_match_goals() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.match_goals for each row execute function epp_tenant_private.guard_match_goals();

create function epp_tenant_private.guard_match_assists() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.matches where id=new.match_id)) is null
  or ((select league_id from public.players where id=new.player_id) is distinct from ((select league_id from public.matches where id=new.match_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_match_assists() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.match_assists for each row execute function epp_tenant_private.guard_match_assists();

create function epp_tenant_private.guard_match_comments() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.matches where id=new.match_id)) is null
  or (new.author_player_id is not null and (select league_id from public.players where id=new.author_player_id) is distinct from ((select league_id from public.matches where id=new.match_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_match_comments() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.match_comments for each row execute function epp_tenant_private.guard_match_comments();

create function epp_tenant_private.guard_player_ratings() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.matches where id=new.match_id)) is null
  or ((select league_id from public.players where id=new.rater_player_id) is distinct from ((select league_id from public.matches where id=new.match_id)))
  or ((select league_id from public.players where id=new.rated_player_id) is distinct from ((select league_id from public.matches where id=new.match_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_player_ratings() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.player_ratings for each row execute function epp_tenant_private.guard_player_ratings();

create function epp_tenant_private.guard_player_initial_ratings() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (new.league_id) is null
  or ((select league_id from public.players where id=new.rater_player_id) is distinct from (new.league_id))
  or ((select league_id from public.players where id=new.rated_player_id) is distinct from (new.league_id)) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_player_initial_ratings() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.player_initial_ratings for each row execute function epp_tenant_private.guard_player_initial_ratings();

create function epp_tenant_private.guard_player_registration_invites() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (new.league_id) is null
  or ((select league_id from public.players where id=new.player_id) is distinct from (new.league_id)) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_player_registration_invites() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.player_registration_invites for each row execute function epp_tenant_private.guard_player_registration_invites();

create function epp_tenant_private.guard_player_period_jerseys() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.league_periods where id=new.period_id)) is null
  or ((select league_id from public.players where id=new.player_id) is distinct from ((select league_id from public.league_periods where id=new.period_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_player_period_jerseys() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.player_period_jerseys for each row execute function epp_tenant_private.guard_player_period_jerseys();

create function epp_tenant_private.guard_weekly_polls() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (new.league_id) is null
  or (new.match_id is not null and (select league_id from public.matches where id=new.match_id) is distinct from (new.league_id))
  or (new.season_id is not null and (select league_id from public.league_periods where id=new.season_id) is distinct from (new.league_id))
  or exists(select 1 from unnest(new.invite_only_player_ids) as ref(id) where ref.id is not null and (select p.league_id from public.players p where p.id=ref.id) is distinct from (new.league_id))
  or exists(select 1 from unnest(new.invited_player_ids) as ref(id) where ref.id is not null and (select p.league_id from public.players p where p.id=ref.id) is distinct from (new.league_id)) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_weekly_polls() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.weekly_polls for each row execute function epp_tenant_private.guard_weekly_polls();

create function epp_tenant_private.guard_weekly_poll_responses() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.weekly_polls where id=new.poll_id)) is null
  or ((select league_id from public.players where id=new.player_id) is distinct from ((select league_id from public.weekly_polls where id=new.poll_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_weekly_poll_responses() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.weekly_poll_responses for each row execute function epp_tenant_private.guard_weekly_poll_responses();

create function epp_tenant_private.guard_attendance_bonuses() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.weekly_polls where id=new.poll_id)) is null
  or ((select league_id from public.players where id=new.player_id) is distinct from ((select league_id from public.weekly_polls where id=new.poll_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_attendance_bonuses() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.attendance_bonuses for each row execute function epp_tenant_private.guard_attendance_bonuses();

create function epp_tenant_private.guard_match_formations() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.matches where id=new.match_id)) is null
  or exists(select 1 from unnest(new.team_a) as ref(id) where ref.id is not null and (select p.league_id from public.players p where p.id=ref.id) is distinct from ((select league_id from public.matches where id=new.match_id)))
  or exists(select 1 from unnest(new.team_b) as ref(id) where ref.id is not null and (select p.league_id from public.players p where p.id=ref.id) is distinct from ((select league_id from public.matches where id=new.match_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_match_formations() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.match_formations for each row execute function epp_tenant_private.guard_match_formations();

create function epp_tenant_private.guard_match_fee_records() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.matches where id=new.match_id)) is null
  or ((select league_id from public.weekly_polls where id=new.poll_id) is distinct from ((select league_id from public.matches where id=new.match_id)))
  or ((select league_id from public.venues where id=new.venue_id) is distinct from ((select league_id from public.matches where id=new.match_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_match_fee_records() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on epp_internal.match_fee_records for each row execute function epp_tenant_private.guard_match_fee_records();

create function epp_tenant_private.guard_match_mvp_votes() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.matches where id=new.match_id)) is null
  or ((select league_id from public.players where id=new.voter_player_id) is distinct from ((select league_id from public.matches where id=new.match_id)))
  or ((select league_id from public.players where id=new.candidate_player_id) is distinct from ((select league_id from public.matches where id=new.match_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_match_mvp_votes() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on epp_internal.match_mvp_votes for each row execute function epp_tenant_private.guard_match_mvp_votes();

create function epp_tenant_private.guard_match_payment_entries() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.matches where id=new.match_id)) is null
  or ((select league_id from public.players where id=new.player_id) is distinct from ((select league_id from public.matches where id=new.match_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_match_payment_entries() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on epp_internal.match_payment_entries for each row execute function epp_tenant_private.guard_match_payment_entries();

create function epp_tenant_private.guard_initial_onboarding() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (new.league_id) is null
  or ((select league_id from public.players where id=new.player_id) is distinct from (new.league_id)) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_initial_onboarding() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on epp_presence.initial_onboarding for each row execute function epp_tenant_private.guard_initial_onboarding();

create function epp_tenant_private.guard_initial_onboarding_feedback() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (new.league_id) is null
  or ((select league_id from public.players where id=new.rater_player_id) is distinct from (new.league_id))
  or ((select league_id from public.players where id=new.rated_player_id) is distinct from (new.league_id)) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_initial_onboarding_feedback() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on epp_presence.initial_onboarding_feedback for each row execute function epp_tenant_private.guard_initial_onboarding_feedback();

create function epp_tenant_private.guard_poll_waitlist() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.weekly_polls where id=new.poll_id)) is null
  or ((select league_id from public.players where id=new.player_id) is distinct from ((select league_id from public.weekly_polls where id=new.poll_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_poll_waitlist() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on epp_presence.poll_waitlist for each row execute function epp_tenant_private.guard_poll_waitlist();

create function epp_tenant_private.guard_mvp_reactions() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.matches where id=new.match_id)) is null
  or ((select league_id from public.players where id=new.winner_player_id) is distinct from ((select league_id from public.matches where id=new.match_id))) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_mvp_reactions() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on epp_reactions_private.mvp_reactions for each row execute function epp_tenant_private.guard_mvp_reactions();

create function epp_tenant_private.guard_epp_notifications() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if (new.league_id) is null
  or ((select league_id from epp_push_internal.events where id=new.event_id) is distinct from (new.league_id)) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_epp_notifications() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on public.epp_notifications for each row execute function epp_tenant_private.guard_epp_notifications();

create function epp_tenant_private.guard_jobs() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if ((select league_id from public.epp_push_subscriptions where id=new.subscription_id)) is null
  or (new.poll_id is not null and (select league_id from public.weekly_polls where id=new.poll_id) is distinct from ((select league_id from public.epp_push_subscriptions where id=new.subscription_id)))
  or (new.notification_id is not null and (select league_id from public.epp_notifications where id=new.notification_id) is distinct from ((select league_id from public.epp_push_subscriptions where id=new.subscription_id)))
  or new.notification_id is not null and (select user_id from public.epp_notifications where id=new.notification_id) is distinct from (select user_id from public.epp_push_subscriptions where id=new.subscription_id) then
  raise exception 'Birbirinden farklı liglere ait kayıtlar bağlanamaz.' using errcode='23514';
 end if;
 return new;
end
$$;
revoke all on function epp_tenant_private.guard_jobs() from public,anon,authenticated;
create trigger epp_tenant_validate_links before insert or update on epp_push_internal.jobs for each row execute function epp_tenant_private.guard_jobs();

commit;

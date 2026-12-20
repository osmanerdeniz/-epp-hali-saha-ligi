-- V2.63: separate onboarding after the league's original initial vote is locked.
create table epp_presence.initial_onboarding (
 player_id uuid primary key references public.players(id) on delete cascade,
 league_id uuid not null references public.leagues(id) on delete cascade,
 opened_at timestamptz not null default clock_timestamp(),
 locked_at timestamptz
);
alter table epp_presence.initial_onboarding enable row level security;
revoke all on table epp_presence.initial_onboarding from public,anon,authenticated;
create index epp_initial_onboarding_league_idx on epp_presence.initial_onboarding(league_id,locked_at);
create table epp_presence.initial_onboarding_feedback (
 league_id uuid not null references public.leagues(id) on delete cascade,
 rater_player_id uuid not null references public.players(id) on delete cascade,
 rated_player_id uuid not null references public.players(id) on delete cascade,
 created_at timestamptz not null default clock_timestamp(),
 scores jsonb not null, rating numeric not null check(rating between 1 and 10),
 primary key(league_id,rater_player_id,rated_player_id), check(rater_player_id<>rated_player_id)
);
alter table epp_presence.initial_onboarding_feedback enable row level security;
revoke all on table epp_presence.initial_onboarding_feedback from public,anon,authenticated;
create index epp_initial_onboarding_feedback_target_idx on epp_presence.initial_onboarding_feedback(league_id,rated_player_id);

-- A new real player added after the global lock automatically receives an individual ballot.
create or replace function epp_presence.register_initial_onboarding() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
 if new.is_active and not new.is_guest and new.rented_keeper_slot is null and exists(
  select 1 from public.leagues l where l.id=new.league_id and l.initial_ratings_locked_at is not null and new.created_at>=l.initial_ratings_locked_at
 ) then
  insert into epp_presence.initial_onboarding(player_id,league_id) values(new.id,new.league_id) on conflict(player_id) do nothing;
 end if;
 return null;
end $$;
revoke all on function epp_presence.register_initial_onboarding() from public,anon,authenticated;
create trigger epp_register_initial_onboarding after insert or update of is_active,is_guest,rented_keeper_slot on public.players for each row execute function epp_presence.register_initial_onboarding();
insert into epp_presence.initial_onboarding(player_id,league_id)
select p.id,p.league_id from public.players p join public.leagues l on l.id=p.league_id
where p.is_active and not p.is_guest and p.rented_keeper_slot is null and l.initial_ratings_locked_at is not null and p.created_at>=l.initial_ratings_locked_at
on conflict(player_id) do nothing;

-- Retain the original global lock. Only individually registered, unlocked targets can receive baseline votes.
create or replace function epp_internal.guard_initial_vote() returns trigger
language plpgsql security definer set search_path to '' as $$
declare lock_time timestamptz; target_lock timestamptz;
begin
 if auth.uid() is null or not public.is_league_member(new.league_id) then raise exception 'Lig üyeliği gerekli.';end if;
 if not exists(select 1 from public.players p where p.id=new.rater_player_id and p.league_id=new.league_id and p.auth_user_id=auth.uid() and p.is_active and not p.is_guest and p.rented_keeper_slot is null)
 or not exists(select 1 from public.players p where p.id=new.rated_player_id and p.league_id=new.league_id and p.is_active and not p.is_guest and p.rented_keeper_slot is null)
 or new.rater_player_id=new.rated_player_id then raise exception 'Geçerli iki farklı lig oyuncusu gerekli.';end if;
 select l.initial_ratings_locked_at into lock_time from public.leagues l where l.id=new.league_id for share;
 if not found then raise exception 'Lig bulunamadı.';end if;
 if lock_time is not null then
  select o.locked_at into target_lock from epp_presence.initial_onboarding o where o.player_id=new.rated_player_id and o.league_id=new.league_id for update;
  if not found or target_lock is not null then raise exception 'Bu oyuncunun başlangıç puanı sabitlenmiş.';end if;
  if (select count(*) from public.player_initial_ratings r where r.league_id=new.league_id and r.rated_player_id=new.rated_player_id)>=15 then raise exception '15 değerlendirme tamamlanmış.';end if;
 end if;
 new.created_at:=clock_timestamp();
 return new;
end $$;
revoke all on function epp_internal.guard_initial_vote() from public,anon,authenticated;

create or replace function epp_presence.close_initial_onboarding() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
 update epp_presence.initial_onboarding o set locked_at=clock_timestamp()
 where o.player_id=new.rated_player_id and o.league_id=new.league_id and o.locked_at is null
 and (select count(*) from public.player_initial_ratings r where r.league_id=new.league_id and r.rated_player_id=new.rated_player_id)>=15;
 return null;
end $$;
revoke all on function epp_presence.close_initial_onboarding() from public,anon,authenticated;
create trigger epp_close_initial_onboarding after insert on public.player_initial_ratings for each row execute function epp_presence.close_initial_onboarding();

-- Active members see eligible targets, their own vote status, and public aggregate onboarding progress.
create or replace function epp_presence.new_initial_view(p_league uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
declare me uuid; is_new boolean; is_admin boolean; result jsonb;
begin
 if auth.uid() is null or not public.is_league_member(p_league) then raise exception 'Lig üyeliği gerekli.';end if;
 is_admin:=public.is_league_admin(p_league);
 select p.id into me from public.players p where p.league_id=p_league and p.auth_user_id=auth.uid() and p.is_active and not p.is_guest and p.rented_keeper_slot is null limit 1;
 is_new:=exists(select 1 from epp_presence.initial_onboarding o where o.player_id=me and o.league_id=p_league);
 select coalesce(jsonb_agg(jsonb_build_object(
  'player_id',p.id,'is_new',o.player_id is not null,'locked',o.locked_at is not null,'vote_count',coalesce(s.vote_count,0),
  'rated',exists(select 1 from public.player_initial_ratings v where v.league_id=p_league and v.rater_player_id=me and v.rated_player_id=p.id)
    or exists(select 1 from epp_presence.initial_onboarding_feedback v where v.league_id=p_league and v.rater_player_id=me and v.rated_player_id=p.id),
  'eligible',me is not null and p.id<>me and (is_new or (o.player_id is not null and o.locked_at is null)),
  'counts',o.player_id is not null and o.locked_at is null
 ) order by p.first_name,p.last_name,p.id),'[]'::jsonb) into result
 from public.players p left join epp_presence.initial_onboarding o on o.player_id=p.id
 left join lateral (select count(*) vote_count from public.player_initial_ratings r where r.league_id=p_league and r.rated_player_id=p.id) s on o.player_id is not null
 where p.league_id=p_league and p.is_active and not p.is_guest and p.rented_keeper_slot is null
 and (o.player_id is not null or is_new);
 return jsonb_build_object('is_new',is_new,'rows',result);
end $$;
revoke all on function epp_presence.new_initial_view(uuid) from public,anon;
grant execute on function epp_presence.new_initial_view(uuid) to authenticated;

-- Accept 11 mandatory scores and the existing optional goalkeeper score, exactly as the established system.
-- Votes from a newcomer for a frozen player are private feedback and never enter the baseline ratings table.
create or replace function epp_presence.submit_new_initial(p_league uuid,p_target uuid,p_scores jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare me uuid; target_lock timestamptz; has_onboarding boolean; is_new boolean; k text; raw text; avg_score numeric; valid_scores jsonb:='{}'::jsonb; mandatory text[]:=array['passing','shooting','effort','defending','teamwork','speed','ball_control','dribbling','stamina','positioning','attack']; s numeric:=0;
begin
 if auth.uid() is null or not public.is_league_member(p_league) then raise exception 'Lig üyeliği gerekli.';end if;
 if not exists(select 1 from public.leagues where id=p_league and initial_ratings_locked_at is not null) then raise exception 'Önce başlangıç oylamasını kullanın.';end if;
 select p.id into me from public.players p where p.league_id=p_league and p.auth_user_id=auth.uid() and p.is_active and not p.is_guest and p.rented_keeper_slot is null limit 1;
 if me is null or me=p_target or not exists(select 1 from public.players p where p.id=p_target and p.league_id=p_league and p.is_active and not p.is_guest and p.rented_keeper_slot is null) then raise exception 'Geçerli iki farklı lig oyuncusu gerekli.';end if;
 if jsonb_typeof(p_scores) is distinct from 'object' then raise exception 'Puanlar eksik.';end if;
 foreach k in array mandatory loop
  raw:=p_scores->>k;
  if raw is null or raw !~ '^(10|[1-9])$' then raise exception 'Her zorunlu kriter 1–10 arası tam sayı olmalı.';end if;
  s:=s+raw::int;valid_scores:=valid_scores||jsonb_build_object(k,raw::int);
 end loop;
 raw:=p_scores->>'saves';
 if raw is not null and raw !~ '^(10|[1-9])$' then raise exception 'Kurtarış 1–10 arası tam sayı veya boş olmalı.';end if;
 valid_scores:=valid_scores||jsonb_build_object('saves',raw::int);
 avg_score:=round(s/11,2);
 is_new:=exists(select 1 from epp_presence.initial_onboarding o where o.player_id=me and o.league_id=p_league);
 select o.locked_at into target_lock from epp_presence.initial_onboarding o where o.player_id=p_target and o.league_id=p_league for update;
 has_onboarding:=found;
 if exists(select 1 from public.player_initial_ratings v where v.league_id=p_league and v.rater_player_id=me and v.rated_player_id=p_target)
 or exists(select 1 from epp_presence.initial_onboarding_feedback v where v.league_id=p_league and v.rater_player_id=me and v.rated_player_id=p_target) then raise exception 'Bu oyuncuyu zaten değerlendirdin.';end if;
 if has_onboarding and target_lock is null then
  insert into public.player_initial_ratings(league_id,rater_player_id,rated_player_id,rating,passing,shooting,effort,defending,teamwork,speed,ball_control,dribbling,stamina,positioning,attack,saves)
  values(p_league,me,p_target,avg_score,(valid_scores->>'passing')::int,(valid_scores->>'shooting')::int,(valid_scores->>'effort')::int,(valid_scores->>'defending')::int,(valid_scores->>'teamwork')::int,(valid_scores->>'speed')::int,(valid_scores->>'ball_control')::int,(valid_scores->>'dribbling')::int,(valid_scores->>'stamina')::int,(valid_scores->>'positioning')::int,(valid_scores->>'attack')::int,(valid_scores->>'saves')::int);
  return jsonb_build_object('counts',true,'locked',(select locked_at is not null from epp_presence.initial_onboarding where player_id=p_target));
 elsif is_new then
  insert into epp_presence.initial_onboarding_feedback(league_id,rater_player_id,rated_player_id,scores,rating) values(p_league,me,p_target,valid_scores,avg_score);
  return jsonb_build_object('counts',false,'locked',true);
 else
  raise exception 'Bu oyuncunun başlangıç puanı sabitlenmiş.';
 end if;
end $$;
revoke all on function epp_presence.submit_new_initial(uuid,uuid,jsonb) from public,anon;
grant execute on function epp_presence.submit_new_initial(uuid,uuid,jsonb) to authenticated;

create or replace function epp_presence.new_initial_feedback(p_league uuid,p_target uuid) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
 if auth.uid() is null or not public.is_league_admin(p_league) then raise exception 'Yönetici yetkisi gerekli.';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('rater_player_id',f.rater_player_id,'created_at',f.created_at,'rating',f.rating,'scores',f.scores) order by f.created_at),'[]'::jsonb) from epp_presence.initial_onboarding_feedback f where f.league_id=p_league and f.rated_player_id=p_target);
end $$;
revoke all on function epp_presence.new_initial_feedback(uuid,uuid) from public,anon;
grant execute on function epp_presence.new_initial_feedback(uuid,uuid) to authenticated;

create or replace function public.epp_new_initial_view(p_league uuid) returns jsonb language sql stable set search_path to '' as $$select epp_presence.new_initial_view(p_league)$$;
create or replace function public.epp_submit_new_initial(p_league uuid,p_target uuid,p_scores jsonb) returns jsonb language sql set search_path to '' as $$select epp_presence.submit_new_initial(p_league,p_target,p_scores)$$;
create or replace function public.epp_new_initial_feedback(p_league uuid,p_target uuid) returns jsonb language sql stable set search_path to '' as $$select epp_presence.new_initial_feedback(p_league,p_target)$$;
revoke all on function public.epp_new_initial_view(uuid),public.epp_submit_new_initial(uuid,uuid,jsonb),public.epp_new_initial_feedback(uuid,uuid) from public,anon;
grant execute on function public.epp_new_initial_view(uuid),public.epp_submit_new_initial(uuid,uuid,jsonb),public.epp_new_initial_feedback(uuid,uuid) to authenticated;

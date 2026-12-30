-- Administrators may correct the spatial lineup of a completed match without
-- editing its score, attendance, team membership or any player statistics.
alter policy formations_admin_insert on public.match_formations
  with check (exists (select 1 from public.matches m
    where m.id=match_formations.match_id and m.status in ('planned','completed')
      and public.is_league_admin(m.league_id)));

alter policy formations_admin_update on public.match_formations
  using (exists (select 1 from public.matches m
    where m.id=match_formations.match_id and m.status in ('planned','completed')
      and public.is_league_admin(m.league_id)))
  with check (exists (select 1 from public.matches m
    where m.id=match_formations.match_id and m.status in ('planned','completed')
      and public.is_league_admin(m.league_id)));

CREATE OR REPLACE FUNCTION epp_internal.validate_match_formation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_status text;
begin
 if tg_op='UPDATE' then
   if new.match_id<>old.match_id then raise exception 'Maç değiştirilemez.'; end if;
 end if;
 select m.status into v_status from public.matches m
 where m.id=new.match_id and m.status in ('planned','completed')
   and auth.uid() is not null and public.is_league_admin(m.league_id);
 if not found then
   raise exception 'Yalnızca lig yöneticileri planlanmış veya tamamlanmış maçın dizilişini düzenleyebilir.';
 end if;
 if coalesce(array_ndims(new.team_a),1)<>1 or coalesce(array_ndims(new.team_b),1)<>1 or
    array_position(new.team_a,null) is not null or array_position(new.team_b,null) is not null or
    cardinality(new.team_a)+cardinality(new.team_b)<>(select count(distinct id) from unnest(new.team_a||new.team_b) as x(id)) then
   raise exception 'Dizilişte geçersiz veya mükerrer oyuncu var.';
 end if;
 -- Completed formations must represent only players who actually attended.
 -- Planned formations still use the complete saved roster, including pending players.
 if cardinality(new.team_a)<>(select count(*) from public.match_players mp where mp.match_id=new.match_id and mp.team='A' and (v_status='planned' or mp.attendance_status='attended'))
 or cardinality(new.team_b)<>(select count(*) from public.match_players mp where mp.match_id=new.match_id and mp.team='B' and (v_status='planned' or mp.attendance_status='attended'))
 or exists(select 1 from unnest(new.team_a) as x(id) where not exists(select 1 from public.match_players mp where mp.match_id=new.match_id and mp.team='A' and mp.player_id=x.id and (v_status='planned' or mp.attendance_status='attended')))
 or exists(select 1 from unnest(new.team_b) as x(id) where not exists(select 1 from public.match_players mp where mp.match_id=new.match_id and mp.team='B' and mp.player_id=x.id and (v_status='planned' or mp.attendance_status='attended'))) then
   raise exception 'Maç kadrosu değişti. Dizilişi güncel kadroyla tekrar oluşturun.';
 end if;
 if tg_op='UPDATE' then
   new.revision:=old.revision+1;
 else new.revision:=1;
 end if;
 new.updated_at:=now();
 return new;
end;
$function$;

-- V2.58: invited-only weekly poll access, frozen per poll.
-- Existing regular/legacy guest flag and previous polls remain intact.
alter table public.players add column if not exists invite_only boolean not null default false;
alter table public.weekly_polls add column if not exists invite_only_player_ids uuid[] not null default '{}'::uuid[];
alter table public.weekly_polls add column if not exists invited_player_ids uuid[] not null default '{}'::uuid[];

create or replace function epp_presence.snapshot_poll_guest_status()
returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' or (old.status='planned' and new.status='open') then
   new.invite_only_player_ids:=array(select p.id from public.players p where p.league_id=new.league_id and p.is_active and not p.is_guest and p.invite_only order by p.id);
   new.invited_player_ids:='{}'::uuid[];
 end if;
 return new;
end $$;
revoke all on function epp_presence.snapshot_poll_guest_status() from public,anon,authenticated;
create trigger epp_snapshot_poll_guest_status before insert or update of status on public.weekly_polls
 for each row execute function epp_presence.snapshot_poll_guest_status();

-- Admins retain the existing manage policy. Members see actionable polls only if eligible.
-- Historical records stay readable to preserve rankings and historical match data.
alter policy weekly_polls_members_read on public.weekly_polls
 using (public.is_league_member(league_id) and
   (status in ('closed','cancelled') or exists(select 1 from public.matches m where m.id=weekly_polls.match_id and m.status in ('completed','cancelled')) or not exists (
      select 1 from public.players p where p.league_id=weekly_polls.league_id
        and p.auth_user_id=auth.uid() and p.id=any(weekly_polls.invite_only_player_ids)
        and not(p.id=any(weekly_polls.invited_player_ids))
   )));

create or replace function public.epp_set_poll_guest_status(p_league_id uuid,p_changes jsonb)
returns integer language plpgsql security invoker set search_path='' as $$
declare changed integer;
begin
 if auth.uid() is null or not coalesce(public.is_league_admin(p_league_id),false) then raise exception 'Yönetici yetkisi gerekli.';end if;
 if p_changes is null or jsonb_typeof(p_changes)<>'object' then raise exception 'Geçersiz oyuncu seçimi.';end if;
 if exists(select 1 from jsonb_each(p_changes) j where jsonb_typeof(j.value)<>'boolean'
   or not exists(select 1 from public.players p where p.id=j.key::uuid and p.league_id=p_league_id and p.is_active and not p.is_guest and p.rented_keeper_slot is null and p.account_deleted_at is null))
 then raise exception 'Seçimde geçersiz veya pasif oyuncu var.';end if;
 update public.players p set invite_only=(j.value::text)::boolean
 from jsonb_each(p_changes) j where p.id=j.key::uuid and p.league_id=p_league_id and p.invite_only is distinct from (j.value::text)::boolean;
 get diagnostics changed=row_count;
 update public.weekly_polls w set invite_only_player_ids=array(select p.id from public.players p where p.league_id=p_league_id and p.is_active and not p.is_guest and p.invite_only order by p.id)
 where w.league_id=p_league_id and (w.status='planned' or (w.status='open' and w.opens_at>now()));
 return changed;
end $$;
revoke all on function public.epp_set_poll_guest_status(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.epp_set_poll_guest_status(uuid,jsonb) to authenticated;

create or replace function epp_presence.invite_poll_guests(p_poll_id uuid,p_player_ids uuid[])
returns integer language plpgsql security definer set search_path='' as $$
declare w public.weekly_polls%rowtype; candidate record; n integer:=0; expiry timestamptz;
begin
 if auth.uid() is null then raise exception 'Giriş gerekli.';end if;
 select * into w from public.weekly_polls where id=p_poll_id and public.is_league_admin(league_id) for update;
 if not found then raise exception 'Anket bulunamadı veya yönetici yetkiniz yok.';end if;
 if w.status<>'open' or w.opens_at>now() or (w.closes_at is not null and w.closes_at<=now()) or
   (w.match_id is not null and not exists(select 1 from public.matches m where m.id=w.match_id and m.league_id=w.league_id and m.status='planned' and now()<((m.match_date+m.start_time) at time zone 'Europe/Istanbul')-interval '1 hour'))
 then raise exception 'Davet yalnızca cevaplamaya açık ankette gönderilebilir.';end if;
 if (select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted')>=w.player_limit then raise exception 'Katılım kontenjanı doldu.';end if;
 if coalesce(cardinality(p_player_ids),0)=0 then return 0;end if;
 if exists(select 1 from unnest(p_player_ids) x(id) where x.id is null or not(x.id=any(w.invite_only_player_ids)) or not exists(select 1 from public.players p where p.id=x.id and p.league_id=w.league_id and p.is_active and not p.is_guest and p.auth_user_id is not null and exists(select 1 from auth.users u where u.id=p.auth_user_id)))
 then raise exception 'Yalnızca bu anketin aktif ve hesabı eşleşmiş misafir oyuncuları davet edilebilir.';end if;
 expiry:=least(coalesce(w.closes_at,now()+interval '1 day'),now()+interval '1 day');
 for candidate in select distinct p.id,p.auth_user_id from public.players p where p.id=any(p_player_ids) and not(p.id=any(w.invited_player_ids)) loop
   w.invited_player_ids:=array_append(w.invited_player_ids,candidate.id);
   perform epp_push_internal.emit(w.league_id,'poll_open:'||w.id||':invite:'||candidate.id,'poll_open','⚽ Maç davetin var!','Bu haftaki maç için davet edildin. Katılım durumunu bildir.','participation',expiry,array[candidate.auth_user_id],auth.uid());
   n:=n+1;
 end loop;
 if n>0 then update public.weekly_polls set invited_player_ids=w.invited_player_ids where id=w.id;end if;
 return n;
end $$;
create or replace function public.epp_invite_poll_guests(p_poll_id uuid,p_player_ids uuid[])
returns integer language sql security invoker set search_path='' as $$select epp_presence.invite_poll_guests(p_poll_id,p_player_ids)$$;
revoke all on function epp_presence.invite_poll_guests(uuid,uuid[]),public.epp_invite_poll_guests(uuid,uuid[]) from public,anon,authenticated;
grant execute on function epp_presence.invite_poll_guests(uuid,uuid[]),public.epp_invite_poll_guests(uuid,uuid[]) to authenticated;

CREATE OR REPLACE FUNCTION public.respond_to_weekly_poll(p_poll_id uuid, p_response text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
    v_poll public.weekly_polls%ROWTYPE;
    v_player_id uuid;
    v_current_response text;
    v_accepted_count integer;
BEGIN

    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Önce giriş yapmalısınız.';
    END IF;

    IF p_response IS NULL OR p_response NOT IN (
        'accepted', 'declined', 'undecided'
    ) THEN
        RAISE EXCEPTION 'Geçersiz cevap.';
    END IF;

    SELECT *
    INTO v_poll
    FROM public.weekly_polls
    WHERE id = p_poll_id
    AND public.is_league_member(league_id)
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Anket bulunamadı.';
    END IF;

    IF (v_poll.match_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.matches m WHERE m.id=v_poll.match_id AND (m.status<>'planned' OR now()>=((m.match_date+m.start_time) at time zone 'Europe/Istanbul')-interval '1 hour')))
        OR v_poll.status <> 'open'
        OR now() < v_poll.opens_at
        OR (
            v_poll.closes_at IS NOT NULL
            AND now() >= v_poll.closes_at
        )
    THEN
        RAISE EXCEPTION 'Anket cevap vermeye açık değil.';
    END IF;

    SELECT id
    INTO v_player_id
    FROM public.players
    WHERE auth_user_id = auth.uid()
    AND league_id = v_poll.league_id
    AND is_active = true
    AND is_guest = false;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Geçerli oyuncu hesabı gerekli.';
    END IF;

    IF v_player_id = ANY(v_poll.invite_only_player_ids) AND NOT (v_player_id = ANY(v_poll.invited_player_ids)) THEN
        RAISE EXCEPTION 'Bu ankete henüz davet edilmediniz.';
    END IF;

    SELECT response
    INTO v_current_response
    FROM public.weekly_poll_responses
    WHERE poll_id = p_poll_id
    AND player_id = v_player_id;

    IF p_response = 'accepted'
        AND v_current_response IS DISTINCT FROM 'accepted'
    THEN

        SELECT COUNT(*)
        INTO v_accepted_count
        FROM public.weekly_poll_responses
        WHERE poll_id = p_poll_id
        AND response = 'accepted';

        IF v_accepted_count >= v_poll.player_limit THEN
            RAISE EXCEPTION 'Katılımcı kontenjanı doldu.';
        END IF;

    END IF;

    INSERT INTO public.weekly_poll_responses (
        poll_id,
        player_id,
        response
    )
    VALUES (
        p_poll_id,
        v_player_id,
        p_response
    )
    ON CONFLICT (poll_id, player_id)
    DO UPDATE SET
        response = EXCLUDED.response,
        responded_at = CASE
            WHEN public.weekly_poll_responses.response
                 IS DISTINCT FROM EXCLUDED.response
            THEN clock_timestamp()
            ELSE public.weekly_poll_responses.responded_at
        END,
        updated_at = clock_timestamp();

END;
$function$
;
CREATE OR REPLACE FUNCTION public.admin_set_weekly_poll_response(p_poll_id uuid, p_player_id uuid, p_response text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_poll public.weekly_polls%rowtype;
  v_previous text;
  v_match public.matches%rowtype;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısınız.'; end if;
  if p_response is null or p_response not in ('accepted','declined','undecided','remove') then raise exception 'Geçersiz cevap.'; end if;
  select * into v_poll from public.weekly_polls
    where id=p_poll_id and public.is_league_admin(league_id) for update;
  if not found then raise exception 'Anket bulunamadı veya yönetici yetkiniz yok.'; end if;
  if v_poll.status not in ('open','closed') or now() < v_poll.opens_at
    or exists(select 1 from public.attendance_bonuses where poll_id=p_poll_id)
  then raise exception 'Bu anketin cevapları değiştirilemez.'; end if;
  if v_poll.match_id is not null then
    select * into v_match from public.matches where id=v_poll.match_id and league_id=v_poll.league_id;
    if not found or v_match.status <> 'planned' or v_match.start_time is null or
       now() >= ((v_match.match_date + v_match.start_time) at time zone 'Europe/Istanbul')
    then raise exception 'Maç başladı veya tamamlandı; anket değiştirilemez.'; end if;
  elsif v_poll.status <> 'open' or (v_poll.closes_at is not null and now() >= v_poll.closes_at)
    or (now() at time zone 'Europe/Istanbul')::date >= v_poll.week_start + 7
  then raise exception 'Maç bağlantısı olmayan kapalı veya geçmiş anket değiştirilemez.'; end if;
  if not exists(select 1 from public.players where id=p_player_id and league_id=v_poll.league_id
    and rented_keeper_slot is null and (p_response='remove' or (is_active and (not is_guest or p_response='accepted'))))
  then raise exception 'Oyuncu bu ankete uygun değil.'; end if;
  if p_response='remove' then
    delete from public.weekly_poll_responses where poll_id=p_poll_id and player_id=p_player_id;
    return;
  end if;
  if p_player_id=any(v_poll.invite_only_player_ids) and not(p_player_id=any(v_poll.invited_player_ids)) then
    raise exception 'Önce bu oyuncuya anket daveti gönderin.';
  end if;
  select response into v_previous from public.weekly_poll_responses where poll_id=p_poll_id and player_id=p_player_id;
  if p_response='accepted' and v_previous is distinct from 'accepted'
    and (select count(*) from public.weekly_poll_responses where poll_id=p_poll_id and response='accepted') >= v_poll.player_limit
  then raise exception 'Katılımcı kontenjanı doldu.'; end if;
  insert into public.weekly_poll_responses(poll_id,player_id,response) values(p_poll_id,p_player_id,p_response)
  on conflict(poll_id,player_id) do update set response=excluded.response,
    responded_at=case when public.weekly_poll_responses.response is distinct from excluded.response then clock_timestamp() else public.weekly_poll_responses.responded_at end,
    updated_at=clock_timestamp();
end; $function$
;
CREATE OR REPLACE FUNCTION epp_push_internal.candidates()
 RETURNS TABLE(league_id uuid, event_key text, kind text, title text, body text, route text, expires_at timestamp with time zone, users uuid[])
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with polls as (
  select w.*,m.status as match_status,((m.match_date+m.start_time) at time zone 'Europe/Istanbul') as match_start,
   (select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted') as accepted
  from public.weekly_polls w left join public.matches m on m.id=w.match_id
 ), ms as (
  select m.*,((m.match_date+m.start_time) at time zone 'Europe/Istanbul') as starts,
    ((m.match_date+1+time '18:00') at time zone 'Europe/Istanbul') as mvp_end,
    array(select distinct p.auth_user_id from public.match_players mp join public.players p on p.id=mp.player_id
      where mp.match_id=m.id and mp.attendance_status='attended' and p.league_id=m.league_id and p.is_active and not p.is_guest and p.auth_user_id is not null) as attended_users,
    array(select distinct p.auth_user_id from public.match_players mp join public.players p on p.id=mp.player_id
      where mp.match_id=m.id and mp.team in ('A','B') and p.league_id=m.league_id and p.is_active and not p.is_guest and p.auth_user_id is not null
      union select distinct p.auth_user_id from public.weekly_polls w join public.weekly_poll_responses r on r.poll_id=w.id and r.response='accepted' join public.players p on p.id=r.player_id
      where w.match_id=m.id and w.status in ('open','closed') and p.league_id=m.league_id and p.is_active and not p.is_guest and p.auth_user_id is not null) as playing_users,
    (select count(*) from epp_internal.match_mvp_votes v
      join public.match_players vp on vp.match_id=v.match_id and vp.player_id=v.voter_player_id and vp.attendance_status='attended'
      join public.match_players cp on cp.match_id=v.match_id and cp.player_id=v.candidate_player_id and cp.attendance_status='attended'
      join public.players voter on voter.id=v.voter_player_id and voter.league_id=m.league_id and voter.is_active and not voter.is_guest and voter.auth_user_id is not null
      join public.players candidate on candidate.id=v.candidate_player_id and candidate.league_id=m.league_id and not candidate.is_guest
      where v.match_id=m.id) as votes
   from public.matches m
 )
 select w.league_id,'poll_open:'||w.id,'poll_open','⚽ Katılım anketi açıldı!','Bu haftaki maç için katılım durumunu bildir. Kontenjan '||w.player_limit||' kişi.','participation',
  least(coalesce(w.closes_at,now()+interval '1 day'),now()+interval '1 day'),
  array(select distinct m.user_id from epp_push_internal.members(w.league_id) m
    where not exists(select 1 from public.players p where p.league_id=w.league_id and p.auth_user_id=m.user_id and p.id=any(w.invite_only_player_ids)))
 from polls w where w.status='open' and w.opens_at<=now() and (w.closes_at is null or w.closes_at>now()) and (w.match_status is null or w.match_status='planned')
 union all
 select w.league_id,'poll_reminder:'||w.id,'poll_reminder','⏳ Katılım hatırlatması','Henüz ankete cevap vermedin. Katılım durumunu bildir.','participation',
  least(coalesce(w.closes_at,now()+interval '12 hours'),now()+interval '12 hours'),
  array(select distinct p.auth_user_id from public.players p where p.league_id=w.league_id and p.is_active and not p.is_guest and p.auth_user_id is not null
    and (not(p.id=any(w.invite_only_player_ids)) or p.id=any(w.invited_player_ids))
    and not exists(select 1 from public.weekly_poll_responses r where r.poll_id=w.id and r.player_id=p.id))
 from polls w where w.status='open' and w.opens_at<=now()-interval '24 hours' and (w.closes_at is null or w.closes_at>now()) and w.accepted<w.player_limit and (w.match_status is null or w.match_status='planned')
 union all
 select w.league_id,'roster_full:'||w.id,'roster_full','✅ Kadro kontenjanı doldu','Katılım anketinde '||w.player_limit||' kişilik kontenjana ulaşıldı.','participation',
  least(coalesce(w.match_start,now()+interval '1 day'),now()+interval '1 day'),
  array(select distinct m.user_id from epp_push_internal.members(w.league_id) m
    where not exists(select 1 from public.players p where p.league_id=w.league_id and p.auth_user_id=m.user_id and p.id=any(w.invite_only_player_ids) and not(p.id=any(w.invited_player_ids))))
 from polls w where w.status in ('open','closed') and w.opens_at<=now() and w.accepted>=w.player_limit
 and (w.match_status='planned' and w.match_start>now() or w.match_id is null and w.status='open' and (w.closes_at is null or w.closes_at>now()))
 union all
 select m.league_id,'teams:'||m.id,'teams','👕 Takım dizilişleri açıklandı','Maç kadrosu ve saha dizilişleri hazır.','matches',least(m.starts,now()+interval '1 day'),null::uuid[]
 from ms m join public.match_formations f on f.match_id=m.id where m.status='planned' and m.starts>now()
   and cardinality(f.team_a)>0 and cardinality(f.team_b)>0
   and f.team_a @> array(select player_id from public.match_players where match_id=m.id and team='A')
   and f.team_b @> array(select player_id from public.match_players where match_id=m.id and team='B')
   and f.team_a <@ array(select player_id from public.match_players where match_id=m.id and team='A')
   and f.team_b <@ array(select player_id from public.match_players where match_id=m.id and team='B')
 union all
 select m.league_id,'match_reminder:'||m.id,'match_reminder','⚽ Maçına 2 saat kaldı!',to_char(m.match_date,'DD.MM.YYYY')||' saat '||to_char(m.start_time,'HH24:MI')||' maçını unutma.','matches',m.starts,m.playing_users
 from ms m where m.status='planned' and m.starts>now() and m.starts<=now()+interval '2 hours'
 union all
 select m.league_id,'result:'||m.id,'result','📊 Maç sonucu açıklandı',coalesce(m.team_a_name,'A Takımı')||' '||m.score_a||' – '||m.score_b||' '||coalesce(m.team_b_name,'B Takımı')||'.','matches',now()+interval '1 day',null::uuid[]
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null
 union all
 select m.league_id,'rating:'||m.id,'rating','⭐ Performans değerlendirmesi açıldı','Oynadığın maçtaki oyuncuları değerlendirebilirsin.','ratings',now()+interval '1 day',m.attended_users
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null
 union all
 select m.league_id,'mvp:'||m.id,'mvp','🏆 Maçın adamı belli oldu!','Maçın adamı oylamasının sonucunu uygulamadan görebilirsin.','ratings',now()+interval '1 day',null::uuid[]
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null and m.votes>0
 and (now()>=m.mvp_end or (cardinality(m.attended_users)>0 and m.votes>=cardinality(m.attended_users)))
 union all
 select m.league_id,'cancelled:match:'||m.id,'cancelled','❌ Maç iptal edildi',to_char(m.match_date,'DD.MM.YYYY')||' tarihli maç iptal edildi.','matches',now()+interval '1 day',null::uuid[]
 from ms m where m.status='cancelled'
 union all
 select w.league_id,'cancelled:poll:'||w.id,'cancelled','❌ Katılım anketi iptal edildi','Bu haftaki katılım anketi iptal edildi. Ayrıntılar için Katılım ekranına bak.','participation',now()+interval '1 day',
  array(select distinct m.user_id from epp_push_internal.members(w.league_id) m
    where not exists(select 1 from public.players p where p.league_id=w.league_id and p.auth_user_id=m.user_id and p.id=any(w.invite_only_player_ids) and not(p.id=any(w.invited_player_ids))))
 from polls w where w.status='cancelled' and w.match_status is distinct from 'cancelled'
$function$
;
CREATE OR REPLACE FUNCTION epp_push_internal.deliverable(n epp_notifications)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare k text; source_id uuid;
begin
 if n.expires_at<=now() then return false;end if;
 if n.kind not in ('poll_open','poll_reminder','roster_full','teams','match_reminder') then return true;end if;
 select event_key into k from epp_push_internal.events where id=n.event_id and league_id=n.league_id;
 if not found then return false;end if;
 source_id:=split_part(k,':',2)::uuid;
 if n.kind in ('poll_open','poll_reminder','roster_full') then
  return exists(select 1 from public.weekly_polls w left join public.matches m on m.id=w.match_id where w.id=source_id and w.league_id=n.league_id
   and not exists(select 1 from public.players p where p.league_id=w.league_id and p.auth_user_id=n.user_id and p.id=any(w.invite_only_player_ids) and not(p.id=any(w.invited_player_ids)))
   and (split_part(k,':',3)<>'invite' or (select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted')<w.player_limit)
   and (w.match_id is null or (m.status='planned' and now()<((m.match_date+m.start_time) at time zone 'Europe/Istanbul')))
   and (n.kind='roster_full' and w.status in ('open','closed') and (select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted')>=w.player_limit
    or n.kind in ('poll_open','poll_reminder') and w.status='open' and w.opens_at<=now() and (w.closes_at is null or w.closes_at>now()) and
       (n.kind='poll_open' or (select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted')<w.player_limit
         and not exists(select 1 from public.weekly_poll_responses r join public.players p on p.id=r.player_id where r.poll_id=w.id and p.auth_user_id=n.user_id))));
 end if;
 return exists(select 1 from public.matches m where m.id=source_id and m.league_id=n.league_id and m.status='planned'
   and now()<((m.match_date+m.start_time) at time zone 'Europe/Istanbul')
   and (n.kind='teams' or now()>=((m.match_date+m.start_time) at time zone 'Europe/Istanbul')-interval '2 hours'));
end$function$
;
CREATE OR REPLACE FUNCTION public.get_season_consistency_rankings(p_league_id uuid, p_season_id uuid)
 RETURNS TABLE(player_id uuid, first_name text, last_name text, attended_count bigint, excused_count bigint, unexcused_count bigint, cancelled_bonus_count bigint, consistency_points bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$

    WITH attendance_stats AS (
        SELECT
            mp.player_id,
            COUNT(*) FILTER (
                WHERE mp.attendance_status = 'attended'
            ) AS attended,
            COUNT(*) FILTER (
                WHERE mp.attendance_status = 'excused'
            ) AS excused,
            COUNT(*) FILTER (
                WHERE mp.attendance_status = 'unexcused'
            ) AS unexcused
        FROM public.match_players mp
        JOIN public.matches m
            ON m.id = mp.match_id
        WHERE m.league_id = p_league_id
        AND m.season_id = p_season_id
        AND m.status = 'completed'
        AND (mp.attendance_status='attended' OR NOT EXISTS (
          SELECT 1 FROM public.weekly_polls w WHERE w.match_id=m.id AND mp.player_id=ANY(w.invite_only_player_ids)
            AND NOT(mp.player_id=ANY(w.invited_player_ids))
        ))
        GROUP BY mp.player_id
    ),

    cancellation_stats AS (
        SELECT
            r.player_id,
            COUNT(*) AS cancelled_count
        FROM public.weekly_poll_responses r
        JOIN public.weekly_polls wp
            ON wp.id = r.poll_id
        JOIN public.league_periods lp
            ON lp.id = p_season_id
            AND lp.league_id = wp.league_id
        LEFT JOIN public.matches m
            ON m.id = wp.match_id
            AND m.league_id = wp.league_id
        WHERE wp.league_id = p_league_id
        AND wp.status = 'cancelled'
        AND wp.cancellation_reason = 'insufficient_players'
        AND r.response = 'accepted'
        AND (
            wp.season_id = p_season_id
            OR (
                wp.season_id IS NULL
                AND m.season_id = p_season_id
            )
            OR (
                wp.season_id IS NULL
                AND wp.match_id IS NULL
                AND lp.start_date IS NOT NULL
                AND lp.end_date IS NOT NULL
                AND wp.week_start BETWEEN
                    lp.start_date AND lp.end_date
            )
        )
        GROUP BY r.player_id
    )

    SELECT
        p.id,
        p.first_name,
        p.last_name,
        COALESCE(a.attended, 0),
        COALESCE(a.excused, 0),
        COALESCE(a.unexcused, 0),
        COALESCE(c.cancelled_count, 0),
        COALESCE(a.attended, 0)
        - COALESCE(a.unexcused, 0)
        + COALESCE(c.cancelled_count, 0)

    FROM public.players p

    LEFT JOIN attendance_stats a
        ON a.player_id = p.id

    LEFT JOIN cancellation_stats c
        ON c.player_id = p.id

    WHERE p.league_id = p_league_id
    AND p.is_guest = false
    AND public.is_league_member(p_league_id)
    AND EXISTS (
        SELECT 1
        FROM public.league_periods lp
        WHERE lp.id = p_season_id
        AND lp.league_id = p_league_id
    )

    ORDER BY
        8 DESC,
        4 DESC,
        p.first_name,
        p.last_name;

$function$
;


-- Free-package operations: waitlist, admin change log, task/report/export RPCs.
create table epp_presence.poll_waitlist (
 poll_id uuid not null references public.weekly_polls(id) on delete cascade,
 player_id uuid not null references public.players(id) on delete cascade,
 status text not null default 'waiting' check(status in ('waiting','offered','accepted','withdrawn')),
 joined_at timestamptz not null default now(), offered_at timestamptz,
 primary key(poll_id,player_id)
);
alter table epp_presence.poll_waitlist enable row level security;
revoke all on table epp_presence.poll_waitlist from public,anon,authenticated;
create index if not exists epp_waitlist_player_idx on epp_presence.poll_waitlist(player_id);

create or replace function epp_presence.valid_poll_open(w public.weekly_polls)
 returns boolean language sql stable set search_path to '' as $$
 select w.status='open' and w.opens_at<=now() and (w.closes_at is null or w.closes_at>now())
 and (w.match_id is null or exists(select 1 from public.matches m where m.id=w.match_id and m.status='planned' and now()<((m.match_date+m.start_time) at time zone 'Europe/Istanbul')-interval '1 hour'))
 $$;
revoke all on function epp_presence.valid_poll_open(public.weekly_polls) from public,anon,authenticated;

create or replace function epp_presence.waitlist_view(p_poll uuid) returns jsonb
 language plpgsql stable security definer set search_path to '' as $$
 declare w public.weekly_polls%rowtype; me uuid; adm boolean; taken int;
 begin
  select * into w from public.weekly_polls where id=p_poll and auth.uid() is not null and public.is_league_member(league_id);
  if not found then raise exception 'Anket bulunamadı.';end if;
  adm:=public.is_league_admin(w.league_id);
  select p.id into me from public.players p where p.league_id=w.league_id and p.auth_user_id=auth.uid() and p.is_active and not p.is_guest limit 1;
  if not adm and (me is null or me=any(w.invite_only_player_ids) and not(me=any(w.invited_player_ids))) then return jsonb_build_object('visible',false);end if;
  select count(*) into taken from public.weekly_poll_responses where poll_id=w.id and response='accepted';
  return jsonb_build_object('visible',true,'open',epp_presence.valid_poll_open(w),'available',greatest(0,w.player_limit-taken),
   'my_status',(select status from epp_presence.poll_waitlist where poll_id=w.id and player_id=me),
   'can_join',me is not null and epp_presence.valid_poll_open(w) and taken>=w.player_limit and not exists(select 1 from public.weekly_poll_responses where poll_id=w.id and player_id=me and response='accepted'),
   'rows',case when adm then (select coalesce(jsonb_agg(jsonb_build_object('player_id',q.player_id,'name',concat_ws(' ',p.first_name,p.last_name),'status',q.status,'joined_at',q.joined_at) order by q.joined_at,q.player_id),'[]'::jsonb) from epp_presence.poll_waitlist q join public.players p on p.id=q.player_id where q.poll_id=w.id and q.status in ('waiting','offered') and p.is_active and p.auth_user_id is not null and not p.is_guest) else '[]'::jsonb end);
 end $$;
create or replace function epp_presence.set_waitlist(p_poll uuid,p_join boolean) returns void
 language plpgsql security definer set search_path to '' as $$
 declare w public.weekly_polls%rowtype; me uuid;
 begin
  select * into w from public.weekly_polls where id=p_poll and auth.uid() is not null and public.is_league_member(league_id) for update;
  if not found or not epp_presence.valid_poll_open(w) then raise exception 'Anket açık değil.';end if;
  select p.id into me from public.players p where p.league_id=w.league_id and p.auth_user_id=auth.uid() and p.is_active and not p.is_guest limit 1;
  if me is null or me=any(w.invite_only_player_ids) and not(me=any(w.invited_player_ids)) then raise exception 'Bu anket için davet gerekir.';end if;
  if not p_join then update epp_presence.poll_waitlist set status='withdrawn',offered_at=null where poll_id=w.id and player_id=me and status in ('waiting','offered');return;end if;
  if exists(select 1 from public.weekly_poll_responses where poll_id=w.id and player_id=me and response='accepted') then raise exception 'Zaten kadrodasın.';end if;
  if (select count(*) from public.weekly_poll_responses where poll_id=w.id and response='accepted')<w.player_limit then raise exception 'Boş yer var; Geliyorum cevabını kullan.';end if;
  insert into epp_presence.poll_waitlist(poll_id,player_id) values(w.id,me)
  on conflict(poll_id,player_id) do update set status='waiting',joined_at=now(),offered_at=null where epp_presence.poll_waitlist.status in ('withdrawn','accepted');
 end $$;
create or replace function epp_presence.offer_waitlist(p_poll uuid,p_player uuid) returns void
 language plpgsql security definer set search_path to '' as $$
 declare w public.weekly_polls%rowtype; u uuid; free int;
 begin
  select * into w from public.weekly_polls where id=p_poll and auth.uid() is not null and public.is_league_admin(league_id) for update;
  if not found or not epp_presence.valid_poll_open(w) then raise exception 'Açık anket ve yönetici yetkisi gerekli.';end if;
  free:=w.player_limit-(select count(*) from public.weekly_poll_responses where poll_id=w.id and response='accepted');
  if free<=0 then raise exception 'Kontenjan dolu.';end if;
  if (select count(*) from epp_presence.poll_waitlist where poll_id=w.id and status='offered')>=free then raise exception 'Boş yerler için zaten davet gönderilmiş.';end if;
  select p.auth_user_id into u from public.players p join epp_presence.poll_waitlist q on q.player_id=p.id and q.poll_id=w.id and q.status='waiting' where p.id=p_player and p.league_id=w.league_id and p.is_active and not p.is_guest and p.auth_user_id is not null and (not(p.id=any(w.invite_only_player_ids)) or p.id=any(w.invited_player_ids));
  if not found then raise exception 'Uygun yedek oyuncu yok.';end if;
  update epp_presence.poll_waitlist set status='offered',offered_at=now() where poll_id=w.id and player_id=p_player;
  perform epp_push_internal.emit(w.league_id,'poll_open:'||w.id||':waitlist_offer:'||p_player||':'||gen_random_uuid(),'poll_open','⚽ Yedek listeden maç daveti','Kontenjanda yer açıldı. Katılım ekranında Geliyorum cevabını seç. Yer kesinleşmeden dolabilir.','participation',least(coalesce(w.closes_at,now()+interval '12 hours'),now()+interval '12 hours'),array[u],auth.uid());
 end $$;

create or replace function epp_presence.on_waitlist_response() returns trigger
 language plpgsql security definer set search_path to '' as $$
 declare w public.weekly_polls%rowtype; v_poll_id uuid; v_player_id uuid; lost boolean:=false; free int; admins uuid[];
 begin
  if tg_op='DELETE' then v_poll_id:=old.poll_id;v_player_id:=old.player_id;lost:=old.response='accepted';
  else v_poll_id:=new.poll_id;v_player_id:=new.player_id;
   if new.response='accepted' then update epp_presence.poll_waitlist set status='accepted' where poll_id=v_poll_id and player_id=v_player_id and status in ('waiting','offered');end if;
   if tg_op='UPDATE' then lost:=old.response='accepted' and new.response<>'accepted';end if;
  end if;
  select * into w from public.weekly_polls where public.weekly_polls.id=v_poll_id;
  if found and epp_presence.valid_poll_open(w) then
   free:=w.player_limit-(select count(*) from public.weekly_poll_responses r where r.poll_id=w.id and r.response='accepted');
   if free<=0 then update epp_presence.poll_waitlist set status='waiting',offered_at=null where poll_id=w.id and status='offered';end if;
   if lost and free>0 and exists(select 1 from epp_presence.poll_waitlist q where q.poll_id=w.id and q.status='waiting') then
    select array_agg(a.user_id) into admins from public.league_admins a where a.league_id=w.league_id and a.role in ('main_admin','assistant_admin');
    if cardinality(admins)>0 then
     perform epp_push_internal.emit(w.league_id,'waitlist_vacancy:'||w.id||':'||gen_random_uuid(),'announcement','📋 Yedek listesinden oyuncu çağır','Kontenjanda boş yer açıldı. Katılım yönetiminden yedek oyuncu seçebilirsin.','participation',least(coalesce(w.closes_at,now()+interval '12 hours'),now()+interval '12 hours'),admins,null);
    end if;
   end if;
  end if;
  return null;
 end $$;
revoke all on function epp_presence.on_waitlist_response() from public,anon,authenticated;
create trigger epp_waitlist_response_change after insert or update of response or delete on public.weekly_poll_responses for each row execute function epp_presence.on_waitlist_response();

-- A reminder is relevant only when an actual attendee still has peers to evaluate.
create or replace function epp_presence.match_rating_pending(p_user uuid,p_match uuid)
 returns boolean language sql stable security definer set search_path to '' as $$
 select exists(select 1 from public.matches m join public.match_players my on my.match_id=m.id and my.attendance_status='attended'
 join public.players me on me.id=my.player_id and me.auth_user_id=p_user and me.is_active and not me.is_guest and me.league_id=m.league_id
 where m.id=p_match and m.status='completed' and m.score_a is not null and m.score_b is not null
 and exists(select 1 from public.match_players oth join public.players p on p.id=oth.player_id and not p.is_guest and p.league_id=m.league_id
  where oth.match_id=m.id and oth.attendance_status='attended' and oth.player_id<>me.id and not exists(select 1 from public.player_ratings r where r.match_id=m.id and r.rater_player_id=me.id and r.rated_player_id=oth.player_id)))
 $$;
revoke all on function epp_presence.match_rating_pending(uuid,uuid) from public,anon,authenticated;
grant execute on function epp_presence.match_rating_pending(uuid,uuid) to service_role;

CREATE OR REPLACE FUNCTION epp_push_internal.audience(p_user uuid, p_league uuid, p_kind text, p_key text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
 declare source_id uuid; w public.weekly_polls%rowtype; v_match uuid; v_poll boolean;
 begin
  if p_kind in ('result','mvp','cancelled','announcement') then return true; end if;
  if p_kind not in ('poll_open','poll_reminder','roster_full','teams','match_reminder','rating','schedule_change') then return false;end if;
  source_id:=split_part(p_key,':',2)::uuid;
  -- Targeted waitlist offer: it becomes invalid if withdrawn, accepted, or full.
  if p_kind='poll_open' and split_part(p_key,':',3)='waitlist_offer' then
   select * into w from public.weekly_polls where id=source_id and league_id=p_league;
   if not found or not epp_presence.valid_poll_open(w) then return false;end if;
   return (select count(*) from public.weekly_poll_responses where poll_id=w.id and response='accepted')<w.player_limit
    and exists(select 1 from epp_presence.poll_waitlist q join public.players p on p.id=q.player_id where q.poll_id=w.id and q.status='offered' and q.player_id::text=split_part(p_key,':',4) and p.auth_user_id=p_user and p.league_id=p_league and p.is_active and not p.is_guest);
  end if;
  if p_kind='rating' and split_part(p_key,':',3)='reminder' then
    return epp_presence.match_rating_pending(p_user,source_id);
  end if;
  v_poll:=p_kind in ('poll_open','poll_reminder','roster_full');
  if v_poll then
    select * into w from public.weekly_polls where id=source_id and league_id=p_league;
    if not found then return false;end if;
    v_match:=w.match_id;
  else
    v_match:=source_id;
    if not exists(select 1 from public.matches m where m.id=v_match and m.league_id=p_league) then return false;end if;
    select * into w from public.weekly_polls where league_id=p_league and match_id=v_match and status in ('open','closed') order by opens_at desc,id desc limit 1;
  end if;
  return exists(
    select 1 from public.players p
    left join public.weekly_poll_responses r on r.player_id=p.id and r.poll_id=w.id
    left join public.match_players mp on mp.player_id=p.id and mp.match_id=v_match
    where p.league_id=p_league and p.auth_user_id=p_user and p.is_active and not p.is_guest
    and (p_kind<>'poll_open' or case when split_part(p_key,':',3)='invite' then p.id::text=split_part(p_key,':',4) else not coalesce(p.id=any(w.invite_only_player_ids),false) end)
    and epp_push_internal.audience_rule(p_kind,r.response,
        case when w.id is null then not p.invite_only else not coalesce(p.id=any(w.invite_only_player_ids),false) or coalesce(p.id=any(w.invited_player_ids),false) end,
        -- A roster assignment after a refusal is an explicit admin override; a later refusal wins.
        mp.id is not null and mp.team in ('A','B') and mp.attendance_status in ('pending','attended')
          and (r.response is distinct from 'declined' or mp.created_at>r.updated_at or mp.attendance_status='attended')
          and (not v_poll or not coalesce(p.id=any(w.invite_only_player_ids),false) or coalesce(p.id=any(w.invited_player_ids),false)),
        mp.attendance_status='attended'
    )
  );
 end $function$;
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
  null::uuid[]
 from polls w where w.status='open' and w.opens_at<=now() and (w.closes_at is null or w.closes_at>now()) and (w.match_status is null or w.match_status='planned')
 union all
 select w.league_id,'poll_reminder:'||w.id,'poll_reminder','⏳ Katılım hatırlatması','Katılım durumun henüz kesinleşmedi. Katılabilecek misin?','participation',
  least(coalesce(w.closes_at,now()+interval '12 hours'),now()+interval '12 hours'),
  null::uuid[]
 from polls w where w.status='open' and w.opens_at<=now()-interval '24 hours' and (w.closes_at is null or w.closes_at>now()) and w.accepted<w.player_limit and (w.match_status is null or w.match_status='planned')
 union all
 select w.league_id,'roster_full:'||w.id,'roster_full','✅ Kadro kontenjanı doldu','Katılım anketinde '||w.player_limit||' kişilik kontenjana ulaşıldı.','participation',
  least(coalesce(w.match_start,now()+interval '1 day'),now()+interval '1 day'),
  null::uuid[]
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
 select m.league_id,'match_reminder:'||m.id,'match_reminder','⚽ Maçına 2 saat kaldı!',to_char(m.match_date,'DD.MM.YYYY')||' saat '||to_char(m.start_time,'HH24:MI')||' maçını unutma.','matches',m.starts,null::uuid[]
 from ms m where m.status='planned' and m.starts>now() and m.starts<=now()+interval '2 hours'
 union all
 select m.league_id,'result:'||m.id,'result','📊 Maç sonucu açıklandı',coalesce(m.team_a_name,'A Takımı')||' '||m.score_a||' – '||m.score_b||' '||coalesce(m.team_b_name,'B Takımı')||'.','matches',now()+interval '1 day',null::uuid[]
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null
 union all
 select m.league_id,'rating:'||m.id,'rating','⭐ Performans değerlendirmesi açıldı','Oynadığın maçtaki oyuncuları değerlendirebilirsin.','ratings',now()+interval '1 day',null::uuid[]
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null
 union all
 select m.league_id,'rating:'||m.id||':reminder','rating','⏳ Maç değerlendirmesi hatırlatması','Henüz tüm takım arkadaşlarını değerlendirmedin. Değerlendirme ekranından kaldığın yerden devam edebilirsin.','ratings',
 ((m.match_date + case when m.end_time<m.start_time then 1 else 0 end + m.end_time) at time zone 'Europe/Istanbul')+interval '72 hours',null::uuid[]
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null
 and now()>=((m.match_date + case when m.end_time<m.start_time then 1 else 0 end + m.end_time) at time zone 'Europe/Istanbul')+interval '24 hours'
 and now()<((m.match_date + case when m.end_time<m.start_time then 1 else 0 end + m.end_time) at time zone 'Europe/Istanbul')+interval '72 hours'
 union all
 select m.league_id,'mvp:'||m.id,'mvp','🏆 Maçın adamı belli oldu!','Maçın adamı oylamasının sonucunu uygulamadan görebilirsin.','ratings',now()+interval '1 day',null::uuid[]
 from ms m where m.status='completed' and m.score_a is not null and m.score_b is not null and m.votes>0
 and (now()>=m.mvp_end or (cardinality(m.attended_users)>0 and m.votes>=cardinality(m.attended_users)))
 union all
 select m.league_id,'cancelled:match:'||m.id,'cancelled','❌ Maç iptal edildi',to_char(m.match_date,'DD.MM.YYYY')||' tarihli maç iptal edildi.','matches',now()+interval '1 day',null::uuid[]
 from ms m where m.status='cancelled'
 union all
 select w.league_id,'cancelled:poll:'||w.id,'cancelled','❌ Katılım anketi iptal edildi','Bu haftaki katılım anketi iptal edildi. Ayrıntılar için Katılım ekranına bak.','participation',now()+interval '1 day',
  null::uuid[]
 from polls w where w.status='cancelled' and w.match_status is distinct from 'cancelled'
$function$;

revoke all on function epp_presence.waitlist_view(uuid),epp_presence.set_waitlist(uuid,boolean),epp_presence.offer_waitlist(uuid,uuid) from public,anon;
grant execute on function epp_presence.waitlist_view(uuid),epp_presence.set_waitlist(uuid,boolean),epp_presence.offer_waitlist(uuid,uuid) to authenticated;
grant execute on function epp_presence.valid_poll_open(public.weekly_polls) to service_role;
grant select on epp_presence.poll_waitlist to service_role;
create or replace function public.epp_waitlist_view(p_poll uuid) returns jsonb language sql stable set search_path to '' as $$select epp_presence.waitlist_view(p_poll)$$;
create or replace function public.epp_set_waitlist(p_poll uuid,p_join boolean) returns void language sql set search_path to '' as $$select epp_presence.set_waitlist(p_poll,p_join)$$;
create or replace function public.epp_offer_waitlist(p_poll uuid,p_player uuid) returns void language sql set search_path to '' as $$select epp_presence.offer_waitlist(p_poll,p_player)$$;
revoke all on function public.epp_waitlist_view(uuid),public.epp_set_waitlist(uuid,boolean),public.epp_offer_waitlist(uuid,uuid) from public,anon;
grant execute on function public.epp_waitlist_view(uuid),public.epp_set_waitlist(uuid,boolean),public.epp_offer_waitlist(uuid,uuid) to authenticated;

-- Add only a paid-player aggregate to the existing authorized fee RPC.
-- Applied to production as match_fee_paid_count_summary; no payment data changes.
begin;
set local lock_timeout='4s';
do $$ begin if md5(pg_get_functiondef('public.get_match_fee(uuid)'::regprocedure))<>'376fbec82db8cf94fc1125abf6eba6b0' then raise exception 'Unexpected match fee function version'; end if; end $$;
CREATE OR REPLACE FUNCTION public.get_match_fee(p_match_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 m public.matches%rowtype; v public.venues%rowtype; w public.weekly_polls%rowtype;
 f epp_internal.match_fee_records%rowtype; is_admin boolean; my_id uuid; n integer; k integer; current_k integer; water_n integer; total numeric; unit numeric;
 has_record boolean; costs epp_internal.match_variable_costs%rowtype; editable boolean:=false; roster_changed boolean:=false; has_paid boolean:=false; accepted_now boolean:=false;
 can_publish boolean:=false; can_pay boolean:=false; cancelled boolean:=false; entries jsonb; own_paid boolean;
begin
 if auth.uid() is null then return jsonb_build_object('visible',false); end if;
 select * into m from public.matches where id=p_match_id and public.is_league_member(league_id);
 if not found then return jsonb_build_object('visible',false); end if;
 is_admin:=public.is_league_admin(m.league_id);
 select id into my_id from public.players where league_id=m.league_id and auth_user_id=auth.uid() and is_active and not is_guest limit 1;
 select * into f from epp_internal.match_fee_records where match_id=m.id;
 has_record:=found;
 if has_record then select * into w from public.weekly_polls where id=f.poll_id;
 else select * into w from public.weekly_polls where match_id=m.id and league_id=m.league_id order by week_start desc limit 1;
 end if;
 select count(*) filter(where p.rented_keeper_slot is null), count(*) filter(where p.rented_keeper_slot is not null) into n,k from public.weekly_poll_responses r join public.players p on p.id=r.player_id where r.poll_id=w.id and r.response='accepted';
 select * into v from public.venues where id=m.venue_id and league_id=m.league_id;
 select * into costs from epp_internal.match_variable_costs where match_id=m.id;
 v.water_fee:=coalesce(costs.water_fee,f.water_fee,v.water_fee);
 v.keeper_fee:=coalesce(costs.keeper_fee,f.keeper_fee,v.keeper_fee);
 current_k:=k;
 water_n:=n+k;
 accepted_now:=exists(select 1 from public.weekly_poll_responses where poll_id=w.id and player_id=my_id and response='accepted');
 if not is_admin and not accepted_now then return jsonb_build_object('visible',false); end if;
 cancelled:=m.status='cancelled' or coalesce(w.status='cancelled',false);
 if has_record then
   has_paid:=exists(select 1 from epp_internal.match_payment_entries where match_id=m.id and paid_at is not null);
   roster_changed:=w.match_id is distinct from m.id or f.venue_id is distinct from m.venue_id or
     (costs.match_id is not null and (f.water_fee is distinct from costs.water_fee or f.keeper_fee is distinct from costs.keeper_fee)) or
     ((coalesce(w.rented_keepers_configured,false) or (m.status='planned' and not has_paid)) and (f.keeper_count is distinct from k or coalesce(f.water_participant_count,f.participant_count) is distinct from water_n)) or
     exists(select r.player_id from public.weekly_poll_responses r join public.players p on p.id=r.player_id where r.poll_id=w.id and r.response='accepted' and p.rented_keeper_slot is null
       except select player_id from epp_internal.match_payment_entries where match_id=m.id)
     or exists(select player_id from epp_internal.match_payment_entries where match_id=m.id
       except select r.player_id from public.weekly_poll_responses r join public.players p on p.id=r.player_id where r.poll_id=w.id and r.response='accepted' and p.rented_keeper_slot is null);
   has_paid:=exists(select 1 from epp_internal.match_payment_entries where match_id=m.id and paid_at is not null);
 end if;
 editable:=is_admin and m.status='planned' and now()<((m.match_date+m.start_time) at time zone 'Europe/Istanbul') and not has_paid and not cancelled;
 can_publish:=is_admin and m.status='planned' and now()<((m.match_date+m.start_time) at time zone 'Europe/Istanbul')
   and coalesce(w.status in ('open','closed'),false) and w.match_id=m.id and now()>=w.opens_at and n>0 and not has_paid
   and (select count(*) from public.weekly_polls where match_id=m.id and league_id=m.league_id)=1;
 can_pay:=has_record and not cancelled and not roster_changed;
 if not is_admin and (cancelled or not has_record or not can_pay) then
   return jsonb_build_object('visible',true,'published',has_record,'pending',true,'cancelled',cancelled);
 end if;
 if not has_record then
   if m.status<>'planned' then return jsonb_build_object('visible',true,'published',false,'historical',true); end if;
   total:=v.field_fee+v.water_fee*water_n+v.keeper_fee*current_k;
   unit:=case when n>0 then total/n else null end;
   return jsonb_build_object('visible',true,'published',false,'poll_linked',w.id is not null,'participant_count',n,'paid_count',0,'current_count',n,'water_participant_count',water_n,'current_water_count',water_n,'current_keeper_count',current_k,
     'field_fee',v.field_fee,'water_fee',v.water_fee,'keeper_fee',v.keeper_fee,'keeper_count',current_k,
     'can_edit_costs',editable,'draft_water_fee',case when editable then v.water_fee end,'draft_keeper_fee',case when editable then v.keeper_fee end,'total_fee',total,'per_person',round(unit,2),'collect_fee',ceil(unit/50)*50,'can_publish',can_publish,'cancelled',cancelled);
 end if;
 if is_admin then
   select coalesce(jsonb_agg(jsonb_build_object('player_id',e.player_id,'name',concat_ws(' ',p.first_name,p.last_name),'paid',e.paid_at is not null)
     order by p.first_name,p.last_name),'[]'::jsonb) into entries
   from epp_internal.match_payment_entries e join public.players p on p.id=e.player_id where e.match_id=m.id;
 else
   select paid_at is not null into own_paid from epp_internal.match_payment_entries where match_id=m.id and player_id=my_id;
 end if;
 return jsonb_build_object('visible',true,'published',true,'poll_linked',true,'participant_count',f.participant_count,'paid_count',(select count(*) from epp_internal.match_payment_entries pe where pe.match_id=m.id and pe.paid_at is not null),'current_count',n,'water_participant_count',coalesce(f.water_participant_count,f.participant_count),'current_water_count',water_n,'current_keeper_count',current_k,
   'field_fee',f.field_fee,'water_fee',f.water_fee,'keeper_fee',f.keeper_fee,'keeper_count',f.keeper_count,
   'total_fee',f.total_fee,'per_person',round(f.total_fee/f.participant_count,2),'collect_fee',f.collect_fee,
   'account_holder',case when is_admin or can_pay then f.account_holder end,'iban',case when is_admin or can_pay then f.iban end,
   'draft_field_fee',case when is_admin and can_publish then v.field_fee end,'can_edit_costs',editable,'draft_water_fee',case when editable then v.water_fee end,'draft_keeper_fee',case when editable then v.keeper_fee end,
   'roster_changed',roster_changed,'has_paid',has_paid,'can_publish',can_publish,'can_pay',can_pay,'cancelled',cancelled,
   'payments',entries,'own_paid',own_paid);
end; $function$
;
commit;
-- Add an accountless guest and their accepted response in one transaction.
-- Derive the league from the poll; keep existing RLS and response rules.
create or replace function public.epp_add_unregistered_poll_guest(p_poll_id uuid, p_name text)
returns uuid
language plpgsql security invoker set search_path=''
as $$
declare
  v_league uuid;
  v_name text := btrim(regexp_replace(coalesce(p_name,''), '[[:space:]]+', ' ', 'g'));
  v_key text;
  v_player uuid;
  v_count integer;
  v_first text;
  v_last text;
begin
  if auth.uid() is null then raise exception 'Önce giriş yapmalısınız.'; end if;
  if char_length(v_name) not between 2 and 120 then
    raise exception 'Misafir adı 2–120 karakter olmalıdır.';
  end if;
  select league_id into v_league from public.weekly_polls
    where id=p_poll_id and public.is_league_admin(league_id) for update;
  if not found then raise exception 'Anket bulunamadı veya yönetici yetkiniz yok.'; end if;

  v_key := lower(translate(v_name,'Iİ','ıi'));
  -- Serialize manually entered names within the same league, including retries.
  perform pg_advisory_xact_lock(hashtextextended(v_league::text||':'||v_key,0));
  select count(*) into v_count from public.players p
    where p.league_id=v_league and p.rented_keeper_slot is null
      and lower(translate(btrim(regexp_replace(concat_ws(' ',p.first_name,p.last_name),'[[:space:]]+',' ','g')),'Iİ','ıi'))=v_key;
  if v_count>1 then raise exception 'Bu isimle birden fazla oyuncu var. Mevcut oyuncuyu listeden seçin.'; end if;
  if v_count=1 then
    select p.id into v_player from public.players p
      where p.league_id=v_league and p.rented_keeper_slot is null and p.is_active
        and p.is_guest and p.auth_user_id is null and p.account_deleted_at is null
        and lower(translate(btrim(regexp_replace(concat_ws(' ',p.first_name,p.last_name),'[[:space:]]+',' ','g')),'Iİ','ıi'))=v_key;
    if not found then raise exception 'Bu isimde kayıtlı veya pasif oyuncu var. Oyuncu listesini kontrol edin.'; end if;
  else
    v_last := case when strpos(v_name,' ')>0 then regexp_replace(v_name,'^.* ','') else '' end;
    v_first := case when v_last='' then v_name else left(v_name,char_length(v_name)-char_length(v_last)-1) end;
    insert into public.players (league_id,first_name,last_name,is_guest,is_active,created_by)
      values(v_league,v_first,v_last,true,true,auth.uid()) returning id into v_player;
  end if;

  -- Existing RPC enforces capacity, match timing, eligibility and admin rights.
  -- Failure rolls back the new player, so no orphan guest is created.
  perform public.admin_set_weekly_poll_response(p_poll_id,v_player,'accepted');
  return v_player;
end;
$$;
revoke all on function public.epp_add_unregistered_poll_guest(uuid,text) from public,anon,authenticated;
grant execute on function public.epp_add_unregistered_poll_guest(uuid,text) to authenticated;

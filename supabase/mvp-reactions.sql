-- Separate, private, one reaction per signed-in member and MVP winner.
create schema if not exists epp_reactions_private;
revoke all on schema epp_reactions_private from public, anon, authenticated;
grant usage on schema epp_reactions_private to authenticated;

create table epp_reactions_private.mvp_reactions (
  match_id uuid not null references public.matches(id) on delete cascade,
  winner_player_id uuid not null references public.players(id) on delete cascade,
  reactor_user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null check (reaction in ('clap','fire','star','trophy','strong')),
  updated_at timestamptz not null default now(),
  primary key (match_id,winner_player_id,reactor_user_id)
);
create index mvp_reactions_winner_idx on epp_reactions_private.mvp_reactions(winner_player_id);
create index mvp_reactions_reactor_idx on epp_reactions_private.mvp_reactions(reactor_user_id);
alter table epp_reactions_private.mvp_reactions enable row level security;
revoke all on table epp_reactions_private.mvp_reactions from public, anon, authenticated;

create function epp_reactions_private.get_reactions(p_match_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_status jsonb;
  v_can_react boolean;
  v_winners jsonb;
begin
  if v_uid is null then return jsonb_build_object('visible',false,'can_react',false,'winners','[]'::jsonb); end if;
  -- Existing MVP function enforces league membership and completed/closed results.
  v_status := public.get_match_mvp(p_match_id);
  if not coalesce((v_status->>'visible')::boolean,false)
     or not coalesce((v_status->>'closed')::boolean,false) then
    return jsonb_build_object('visible',false,'can_react',false,'winners','[]'::jsonb);
  end if;
  select exists(
    select 1 from public.players p join public.matches m on m.league_id=p.league_id
    where m.id=p_match_id and p.auth_user_id=v_uid and p.is_active and not p.is_guest
  ) into v_can_react;
  select coalesce(jsonb_agg(jsonb_build_object(
    'player_id',w.winner_id,
    'counts',coalesce((
      select jsonb_object_agg(c.reaction,c.n)
      from (select r.reaction,count(*) as n from epp_reactions_private.mvp_reactions r
        where r.match_id=p_match_id and r.winner_player_id=w.winner_id
        group by r.reaction) c
    ),'{}'::jsonb),
    'reactors',coalesce((
      select jsonb_object_agg(c.reaction,c.names)
      from (
        select r.reaction,jsonb_agg(coalesce(member.name,'Eski üye') order by member.name nulls last,r.reactor_user_id) as names
        from epp_reactions_private.mvp_reactions r
        join public.matches m on m.id=r.match_id
        left join lateral (
          select nullif(trim(concat_ws(' ',p.first_name,p.last_name)),'') as name
          from public.players p
          where p.league_id=m.league_id and p.auth_user_id=r.reactor_user_id and not p.is_guest
          order by p.is_active desc,p.id
          limit 1
        ) member on true
        where r.match_id=p_match_id and r.winner_player_id=w.winner_id
        group by r.reaction
      ) c
    ),'{}'::jsonb),
    'own_reaction',(
      select r.reaction from epp_reactions_private.mvp_reactions r
      where r.match_id=p_match_id and r.winner_player_id=w.winner_id and r.reactor_user_id=v_uid
    )
  ) order by w.ordinality),'[]'::jsonb) into v_winners
  from (
    select (x.item->>'player_id')::uuid as winner_id,x.ordinality
    from jsonb_array_elements(coalesce(v_status->'winners','[]'::jsonb)) with ordinality as x(item,ordinality)
  ) w;
  return jsonb_build_object('visible',true,'can_react',v_can_react,'winners',v_winners);
end
$$;

create function epp_reactions_private.set_reaction(p_match_id uuid,p_winner_id uuid,p_reaction text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid:=auth.uid(); v_snapshot jsonb;
begin
  if v_uid is null then raise exception 'Giriş gerekli.' using errcode='42501'; end if;
  if p_match_id is null or p_winner_id is null or (p_reaction is not null and p_reaction not in ('clap','fire','star','trophy','strong')) then
    raise exception 'Geçersiz tebrik seçimi.' using errcode='22023';
  end if;
  -- Do not lock or expose an unrelated league's match.
  perform 1 from public.matches m where m.id=p_match_id and public.is_league_member(m.league_id) for share;
  if not found then raise exception 'Bu maça erişimin yok.' using errcode='42501'; end if;
  v_snapshot:=epp_reactions_private.get_reactions(p_match_id);
  if not coalesce((v_snapshot->>'visible')::boolean,false)
     or not coalesce((v_snapshot->>'can_react')::boolean,false)
     or not exists(select 1 from jsonb_array_elements(v_snapshot->'winners') r where r->>'player_id'=p_winner_id::text) then
    raise exception 'Yalnızca açıklanmış maçın oyuncusunu aktif lig üyeleri tebrik edebilir.' using errcode='42501';
  end if;
  if p_reaction is null then
    delete from epp_reactions_private.mvp_reactions r
    where r.match_id=p_match_id and r.winner_player_id=p_winner_id and r.reactor_user_id=v_uid;
  else
    insert into epp_reactions_private.mvp_reactions(match_id,winner_player_id,reactor_user_id,reaction)
    values(p_match_id,p_winner_id,v_uid,p_reaction)
    on conflict(match_id,winner_player_id,reactor_user_id) do update
      set reaction=excluded.reaction,updated_at=now();
  end if;
  return epp_reactions_private.get_reactions(p_match_id);
end
$$;

-- Only explicitly granted RPCs are exposed. The private schema has no direct table grants.
revoke all on function epp_reactions_private.get_reactions(uuid) from public, anon, authenticated;
revoke all on function epp_reactions_private.set_reaction(uuid,uuid,text) from public, anon, authenticated;
grant execute on function epp_reactions_private.get_reactions(uuid) to authenticated;
grant execute on function epp_reactions_private.set_reaction(uuid,uuid,text) to authenticated;

create function public.get_match_mvp_reactions(p_match_id uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$ select epp_reactions_private.get_reactions(p_match_id) $$;
create function public.set_match_mvp_reaction(p_match_id uuid,p_winner_id uuid,p_reaction text)
returns jsonb language sql volatile security invoker set search_path=''
as $$ select epp_reactions_private.set_reaction(p_match_id,p_winner_id,p_reaction) $$;
revoke all on function public.get_match_mvp_reactions(uuid) from public, anon, authenticated;
revoke all on function public.set_match_mvp_reaction(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.get_match_mvp_reactions(uuid) to authenticated;
grant execute on function public.set_match_mvp_reaction(uuid,uuid,text) to authenticated;
notify pgrst, 'reload schema';

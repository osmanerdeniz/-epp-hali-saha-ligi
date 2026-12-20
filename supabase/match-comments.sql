-- V2.59: private, match-scoped comments and moderation.
create table public.match_comments (
 id uuid primary key default gen_random_uuid(),
 match_id uuid not null references public.matches(id) on delete cascade,
 author_player_id uuid references public.players(id) on delete set null,
 author_user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 400 and body ~ '[^[:space:]]'),
 created_at timestamptz not null default now()
);
alter table public.match_comments enable row level security;
revoke all on public.match_comments from public,anon,authenticated;
grant select(id,match_id,author_player_id,body,created_at),insert(match_id,author_player_id,body),delete on public.match_comments to authenticated;
create index match_comments_match_recent_idx on public.match_comments(match_id,created_at desc,id desc);
create index match_comments_author_user_idx on public.match_comments(author_user_id);
create index match_comments_author_player_idx on public.match_comments(author_player_id) where author_player_id is not null;
create policy match_comments_members_read on public.match_comments for select to authenticated
 using(exists(select 1 from public.matches m where m.id=match_comments.match_id and public.is_league_member(m.league_id)));
create policy match_comments_members_post on public.match_comments for insert to authenticated
 with check(author_user_id=(select auth.uid()) and exists(
  select 1 from public.matches m where m.id=match_comments.match_id and public.is_league_member(m.league_id)
  and ((match_comments.author_player_id is null and public.is_league_admin(m.league_id)) or exists(
    select 1 from public.players p where p.id=match_comments.author_player_id and p.league_id=m.league_id
       and p.auth_user_id=(select auth.uid()) and p.is_active and not p.is_guest
  ))
 ));
create policy match_comments_owner_or_admin_delete on public.match_comments for delete to authenticated
 using(exists(select 1 from public.matches m where m.id=match_comments.match_id and public.is_league_member(m.league_id)
 and (match_comments.author_user_id=(select auth.uid()) or public.is_league_admin(m.league_id))));

-- Mask common Turkish / English profanity and explicit words before storing.
-- Token boundaries avoid masking ordinary words merely containing a short syllable.
-- The UTF-8 encoded regex stays server-side; no original unmasked text is retained.
create or replace function epp_presence.mask_match_comment()
returns trigger language plpgsql set search_path='' as $$
declare v_part text[]; v_token text; v_body text; v_out text:=''; v_pattern text:=convert_from(decode('5e283f3a616d6b2b7c616d717c61717c6171712b7c6d6b7c6fc3a77c6f637c6fc3a76c61727c6f636c61727c6f726f7370755b5b3a616c7068613a5d5d2a7c6f726f73705b5b3a616c7068613a5d5d2a7c6f726f737075636f637567757c6f726f737075636f6375c49f757c705b69c4b15dc3a7283f3a6c65727c6c696b7c696e7c697c657c74656e7c73696e7c73696e697a293f7c706963283f3a6c65727c6c696b7c696e7c697c657c74656e7c73696e7c73696e697a293f7c7075c59f745b5b3a616c7068613a5d5d2a7c707573745b5b3a616c7068613a5d5d2a7c69626e655b5b3a616c7068613a5d5d2a7c735b69315d6b283f3a7469725b5b3a616c7068613a5d5d2a7c74695b5b3a616c7068613a5d5d2a7c696b5b5b3a616c7068613a5d5d2a7c696d5b5b3a616c7068613a5d5d2a7c65725b5b3a616c7068613a5d5d2a7c69c59f5b5b3a616c7068613a5d5d2a7c69735b5b3a616c7068613a5d5d2a7c6d656b7c6d657c6d69c59f5b5b3a616c7068613a5d5d2a7c6d69735b5b3a616c7068613a5d5d2a7c656e7c6563656b5b5b3a616c7068613a5d5d2a7c696e7c696e5b5b3a616c7068613a5d5d2a7c293f7c67c3b674283f3ac3bc7cc3bc6e7cc3bc6e657cc3bc6e64656e7c6c65727c6cc3bc6b7cc3bc6ec3bc7a7cc3bc6ec3bc7ac3bc7cc3bc6ec3bc7cc3bc6ec3bc7a657cc3bc6e657c74656e7c65293f7c626f6b283f3a757c756e7c756e617c74616e7c7475727c6c61727c6c757c6c756b293f7c796172725b61655d6b5b5b3a616c7068613a5d5d2a7c796172616b5b5b3a616c7068613a5d5d2a7c7461c59fc59f616b5b5b3a616c7068613a5d5d2a7c74617373616b5b5b3a616c7068613a5d5d2a7c6461c59fc59f616b5b5b3a616c7068613a5d5d2a7c73656b735b5b3a616c7068613a5d5d2a7c736578283f3a75616c7c75616c6c797c696e677c79293f7c706f726e6f5b5b3a616c7068613a5d5d2a7c706f726e283f3a6f6772617068797c6f677261706869637c6f293f7c70656e69735b5b3a616c7068613a5d5d2a7c76616a696e615b5b3a616c7068613a5d5d2a7c6d5b61c3bc5d73745bc3bc755d72626173796f6e5b5b3a616c7068613a5d5d2a7c6675636b5b5b3a616c7068613a5d5d2a7c6d6f746865726675636b5b5b3a616c7068613a5d5d2a7c736869745b5b3a616c7068613a5d5d2a7c62697463685b5b3a616c7068613a5d5d2a7c617373686f6c655b5b3a616c7068613a5d5d2a7c6469636b283f3a737c68656164293f7c63756e745b5b3a616c7068613a5d5d2a7c70757373795b5b3a616c7068613a5d5d2a7c77686f72655b5b3a616c7068613a5d5d2a7c736c75745b5b3a616c7068613a5d5d2a2924','hex'),'UTF8');
begin
 if new.body is null then return new;end if;
 if char_length(new.body)>400 then raise exception 'Yorum en fazla 400 karakter olabilir.';end if;
 v_body:=new.body;
 v_body:=regexp_replace(v_body,convert_from(decode('5c6d5b61415d5b2e5f202d5d2b5b6d4d5d5b2e5f202d5d2b5b6b4b71515d5c4d','hex'),'UTF8'),'***','g');
 v_body:=regexp_replace(v_body,convert_from(decode('5c6d5b73535d5b2e5f202d5d2b5b69c4b049315d5b2e5f202d5d2b5b6b4b5d5c4d','hex'),'UTF8'),'***','g');
 v_body:=regexp_replace(v_body,convert_from(decode('5c6d5b6f4f5d5b2e5f202d5d2b5b6343c3a7c3875d5c4d','hex'),'UTF8'),'**','g');
 for v_part in select regexp_matches(v_body,'[[:alnum:]]+|[^[:alnum:]]+','g') loop
   v_token:=lower(translate(v_part[1],'İŞĞÜÖÇ','işğüöç'));
   if v_token ~ v_pattern then v_out:=v_out||repeat('*',char_length(v_part[1]));
   else v_out:=v_out||v_part[1];end if;
 end loop;
 new.body:=v_out;
 return new;
end $$;
revoke all on function epp_presence.mask_match_comment() from public,anon,authenticated;
create trigger match_comments_mask_before_write before insert or update of body on public.match_comments
 for each row execute function epp_presence.mask_match_comment();

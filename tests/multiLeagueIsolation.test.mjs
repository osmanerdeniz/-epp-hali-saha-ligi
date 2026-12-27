import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=name=>readFileSync(new URL('../supabase/'+name,import.meta.url),'utf8');
const isolation=read('multi-league-isolation.sql');
const membership=read('multi-league-memberships.sql');
test('phase 2 adds per-league player uniqueness and prevents direct account linking',()=>{
 assert.match(isolation,/create unique index players_league_auth_user_unique on public\.players\(league_id,auth_user_id\) where auth_user_id is not null/);
 assert.match(isolation,/create trigger epp_tenant_guard_player_link/);
 assert.equal((isolation.match(/create trigger epp_tenant_validate_links /g)||[]).length,22);
 assert.equal((isolation.match(/create trigger epp_tenant_immutable_league /g)||[]).length,16);
});
test('invite claim matches verified identity and invite league',()=>{
 assert.match(membership,/v_confirmed is null/);
 assert.match(membership,/lower\(email\)=lower\(v_email\)/);
 assert.match(membership,/where league_id=v_invite\.league_id and auth_user_id=v_uid/);
 assert.match(membership,/where id=v_invite\.player_id and league_id=v_invite\.league_id/);
});
test('account operation is scoped and unavailable to client roles',()=>{
 assert.match(membership,/where auth_user_id=p_user and league_id=p_league for update/);
 assert.match(membership,/delete from public\.epp_push_subscriptions where user_id=p_user and league_id=p_league/);
 assert.match(membership,/if n<>1 then raise exception/);
 assert.match(membership,/revoke all on function public\.epp_account_action_execute_v2\(uuid,uuid,text,uuid\) from public,anon,authenticated,service_role/);
 assert.match(membership,/grant execute on function public\.epp_account_action_execute_v2\(uuid,uuid,text,uuid\) to service_role/);
});

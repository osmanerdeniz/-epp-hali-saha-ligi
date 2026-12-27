import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chooseLeague,normalizeLeagueDirectory} from '../src/leagueDirectory.mjs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const alpha='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',beta='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',unknown='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const rows=[{league_id:alpha,league_name:'Alpha',role:'member'},{league_id:beta,league_name:'Beta',role:'main_admin'}];
test('only IDs in a fresh authorized directory can be selected',()=>{
 assert.equal(chooseLeague(rows,unknown,beta),beta);
 assert.equal(chooseLeague([rows[0]],beta),alpha);
 assert.equal(chooseLeague([],unknown),null);
});
test('malformed directory fails closed and duplicate rows are removed',()=>{
 assert.throws(()=>normalizeLeagueDirectory(null));
 assert.throws(()=>normalizeLeagueDirectory([{league_id:'malformed'}]));
 assert.throws(()=>normalizeLeagueDirectory([{...rows[0],role:'founder'}]));
 assert.deepEqual(normalizeLeagueDirectory([...rows,rows[0]]),rows);
});
test('founder provisioning is server guarded and off by default',()=>{
 const sql=read('supabase/multi-league-directory.sql');
 assert.match(sql,/s\.founder_user_id=auth\.uid\(\) and s\.league_creation_enabled/);
 assert.match(sql,/u\.email_confirmed_at is not null and not u\.is_anonymous/);
 assert.match(sql,/where auth\.uid\(\) is not null and public\.is_league_member\(l\.id\)/);
 assert.match(sql,/revoke all on function public\.epp_platform_create_league\(text,text\) from public,anon,authenticated/);
 assert.match(read('src/LeagueWorkspace.jsx'),/VITE_MULTI_LEAGUE_ENABLED==='true'/);
 assert.match(read('src/LeagueWorkspace.jsx'),/if\(directory\?\.uid!==uid\)/);
 assert.match(read('src/AuthPanel.jsx'),/claim_player_registration_invite_v2/);
});

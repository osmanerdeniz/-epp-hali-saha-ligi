import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildPushPayload} from '../supabase/functions/epp-push-dispatch/payload.mjs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const alpha='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',beta='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const job={kind:'notification',job_id:'job',notification_id:'note',title:'Maç',body:'Duyuru',route:'matches'};
test('push payload explicitly names and routes to its own league',()=>{
 const a=buildPushPayload({...job,league_id:alpha},{title:'Alpha',icon:'/league-default.png'});
 const b=buildPushPayload({...job,league_id:beta},{title:'Beta',icon:'/league-default.png'});
 assert.equal(a.title,'Alpha · Maç');assert.equal(b.title,'Beta · Maç');
 assert.equal(a.url,'/?league='+alpha+'&section=matches');
 assert.equal(b.url,'/?league='+beta+'&section=matches');
 assert.notEqual(a.tag,b.tag);
 assert.throws(()=>buildPushPayload(job,{title:'Unknown'}));
 assert.equal(buildPushPayload({...job,league_id:alpha,route:'https://example.invalid'},{title:'Alpha'}).url,'/?league='+alpha+'&section=participation');
});
test('device ownership and event uniqueness are independent by league, worker RPC service-only',()=>{
 const sql=read('supabase/multi-league-notifications.sql');
 assert.match(sql,/unique\(user_id,league_id,endpoint\)/);
 assert.match(sql,/foreign key\(endpoint,user_id\) references epp_push_internal\.device_owners/);
 assert.match(sql,/unique\(league_id,event_key\)/);
 assert.match(sql,/on conflict\(league_id,event_key\)/);
 assert.match(sql,/x\.league_id=c\.league_id and x\.event_key=c\.event_key/);
 assert.match(sql,/grant execute on function public\.epp_push_worker_claim_v2\(\) to service_role/);
 assert.match(sql,/revoke all on function public\.epp_push_worker_claim_v2\(\) from public,anon,authenticated,service_role/);
 const edge=read('supabase/functions/epp-push-dispatch/index.ts');
 assert.match(edge,/\.in\("league_id",leagueIds\)/);
 assert.match(edge,/epp_push_worker_validate_v2/);
});
test('scoped disable retains shared physical subscription; sign-out removes all device rows',()=>{
 const ui=read('src/PushSettings.jsx');
 assert.match(ui,/if\(preserveDevice\)\{\s*checked\(await supabase\.from\('epp_push_subscriptions'\)\.delete\(\)\.eq\('user_id',userId\)\.eq\('league_id',leagueId\)\.eq\('endpoint',subscription\.endpoint\)\);\s*return;/);
 assert.match(ui,/onConflict:v2\?'user_id,league_id,endpoint':'endpoint'/);
 assert.match(ui,/disableAllDevicePush[\s\S]*?\.delete\(\)\.eq\('user_id',userId\)\.eq\('endpoint',sub\.endpoint\)/);
});
test('weekly poll scheduler skips already-linked matches, protects same week and other league operations',()=>{
 const sql=read('supabase/multi-league-scheduling.sql');
 assert.match(sql,/m\.league_id=cfg\.id/);
 assert.match(sql,/not exists\(select 1 from public\.weekly_polls linked where linked\.match_id=m\.id\)/);
 assert.match(sql,/on conflict\(league_id,week_start\)/);
 assert.match(sql,/w\.league_id=league\.id/);
 assert.match(sql,/exception when unique_violation/);
});
test('account action v2 includes selected league only for leave and does not sign out other memberships',()=>{
 const ui=read('src/AccountActions.jsx');
 assert.match(ui,/api_version:2/);
 assert.match(ui,/action==='leave'\?\{league_id:leagueId\}/);
 assert.match(ui,/result\.data\.league_id!==leagueId/);
 const edge=read('supabase/functions/epp-account-actions/index.ts');
 assert.match(edge,/p_league:action==="leave"\?input\.league_id:null/);
 assert.match(edge,/epp_account_action_execute_v2/);
 assert.match(read('src/App.jsx'),/if\(action==='leave'\)\{await workspace\?\.onLeave\?\.\(\);return;\}/);
});

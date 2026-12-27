import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const sourceFiles=readdirSync(new URL('../src/',import.meta.url)).filter(file=>/\.(js|jsx|mjs)$/.test(file));
const legacyId='58864905-5ba1-4a6c-83fb-5204b7879718';
test('the legacy client league ID has one source; no page pins its own league',()=>{
 const matches=sourceFiles.filter(file=>read('src/'+file).includes(legacyId));
 assert.deepEqual(matches,['LeagueScope.jsx']);
 assert.match(read('src/LeagueWorkspace.jsx'),/if\(!MULTI_LEAGUE_ENABLED\)return <Scope id=\{LEGACY_LEAGUE_ID\}/);
});
test('league-scope changes remount page state and profile prefetch is scope-keyed',()=>{
 assert.match(read('src/LeagueScope.jsx'),/LeagueScope\.Provider key=\{leagueId\}/);
 const profiles=read('src/PlayerProfiles.jsx');
 assert.match(profiles,/\[userId, LEAGUE_ID, generation/);
 assert.match(profiles,/cacheKey\(LEAGUE_ID\)/);
 assert.match(read('src/App.jsx'),/warmProfilePage\(session\.user\.id, currentPeriod\?\.id, LEAGUE_ID\)/);
 for(const file of ['Matches.jsx','Rankings.jsx','Venues.jsx']) assert.match(read('src/'+file),/readViewSnapshot\(userId, LEAGUE_ID\+/);
});
test('provisioning draft is deny-by-default and independent of admin role',()=>{
 const sql=read('supabase/multi-league-foundation.sql');
 assert.match(sql,/league_creation_enabled boolean not null default false/);
 assert.match(sql,/s\.founder_user_id=auth\.uid\(\) and s\.league_creation_enabled/);
 assert.match(sql,/revoke all on function epp_platform_private\.create_league\(text,text\) from public,anon,authenticated/);
 assert.doesNotMatch(sql,/grant execute on function epp_platform_private\.create_league/i);
 assert.doesNotMatch(sql,/create function public\.epp_create_league/i);
});

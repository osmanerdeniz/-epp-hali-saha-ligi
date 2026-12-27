import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('new league assets are private and the original PWA public bucket is restricted to its existing league',()=>{
 const sql=read('supabase/multi-league-final-security.sql');
 assert.match(sql,/epp-private-brand-assets','epp-private-brand-assets',false/);
 assert.match(sql,/p_bucket='epp-brand-assets' and l\.id=s\.legacy_league_id/);
 assert.match(sql,/p_bucket='epp-private-brand-assets' and l\.id<>s\.legacy_league_id/);
 assert.match(sql,/not p_write and public\.is_league_member\(l\.id\)/);
 assert.match(sql,/alter policy epp_brand_asset_owner_upload[\s\S]*?asset_access/);
});
test(' private branding uses authenticated downloads and is not shared in the app icon or push payload',()=>{
 const ui=read('src/Brand.jsx');
 assert.match(ui,/data\.league_id===LEGACY_LEAGUE_ID&&data\.logo_version/);
 assert.match(ui,/from\('epp-private-brand-assets'\)\.download/);
 assert.match(ui,/cache:'no-store'/);
 assert.match(ui,/URL\.revokeObjectURL/);
 assert.match(ui,/if\(leagueId===LEGACY_LEAGUE_ID\)localStorage\.setItem/);
 assert.match(read('src/BrandSettings.jsx'),/leagueId===LEGACY_LEAGUE_ID\?'epp-brand-assets':'epp-private-brand-assets'/);
 assert.match(read('supabase/functions/epp-push-dispatch/index.ts'),/brand\.league_id===legacy&&brand\.logo_version\?/);
});
test('only validated administrator RPCs can write league_admins; player preference fetches are scoped',()=>{
 assert.match(read('supabase/multi-league-final-security.sql'),/revoke insert,update,delete on public\.league_admins from public,anon,authenticated/);
 const profiles=read('src/PlayerProfiles.jsx');
 assert.match(profiles,/player_preferred_positions'\)\.select\('player_id,position,players!inner\(league_id\)'\)\.eq\('players.league_id',LEAGUE_ID\)/);
 assert.match(profiles,/player_preferred_feet'\)\.select\('player_id,foot,players!inner\(league_id\)'\)\.eq\('players.league_id',LEAGUE_ID\)/);
});

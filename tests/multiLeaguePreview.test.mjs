import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {previewConfig} from '../src/previewEnv.mjs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
test('isolated preview guard blocks incorrect backend, preserves normal configuration',()=>{
 assert.deepEqual(previewConfig('true','https://micrmmvmirpqojkumwyv.supabase.co'),{enabled:true,valid:true,leagueId:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'});
 assert.equal(previewConfig('true','https://qdmtdthaviveqhffdbue.supabase.co').valid,false);
 assert.equal(previewConfig('true',undefined).valid,false);
 assert.deepEqual(previewConfig(undefined,'https://qdmtdthaviveqhffdbue.supabase.co'),{enabled:false,valid:true,leagueId:null});
 assert.match(read('src/supabase.js'),/Boolean\(url && publishableKey && isolatedPreview\.valid\)/);
 assert.match(read('src/main.jsx'),/import\.meta\.env\.PROD && !isolatedPreview\.enabled/);
 assert.match(read('api/manifest.js'),/process\.env\.VITE_EPP_STAGING==='true'/);
});
test('production multi-league install prompt is retained when device features are enabled',()=>{
 assert.match(read('src/App.jsx'),/workspace\?\.pushEnabled\)\&\&<InstallPrompt/);
 assert.match(read('src/InstallPrompt.jsx'),/leagueBrand\.league_id===LEGACY_LEAGUE_ID\?leagueBrand/);
});

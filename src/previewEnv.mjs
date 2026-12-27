// When the existing Vercel project's preview branch is explicitly marked as
// staging, never instantiate a client to any backend other than the dedicated
// synthetic-data test project. No secret values are stored here.
const STAGING_URL='https://micrmmvmirpqojkumwyv.supabase.co';
const STAGING_LEGACY_ID='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
export function previewConfig(flag,url){
 const enabled=flag==='true';
 return {enabled,valid:!enabled||url===STAGING_URL,leagueId:enabled?STAGING_LEGACY_ID:null};
}

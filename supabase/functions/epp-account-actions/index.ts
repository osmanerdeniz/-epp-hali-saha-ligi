import {createClient} from "npm:@supabase/supabase-js@2.49.1";
const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
const allowedOrigin=Deno.env.get("EPP_ALLOWED_ORIGIN")||"https://epp-hali-saha-ligi.vercel.app";
const cors={"Access-Control-Allow-Origin":allowedOrigin,"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"authorization, apikey, x-client-info, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version","Vary":"Origin","Cache-Control":"no-store"};
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8"}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function claimsFromVerifiedToken(token:string){
 const raw=token.split(".")[1];const s=raw.replace(/-/g,"+").replace(/_/g,"/");
 return JSON.parse(atob(s+"=".repeat((4-s.length%4)%4)));
}
function userError(message:string){
 // Expose only deliberate account-action errors, not internal schema or personal data.
 const known=["Kurucu hesabı korunuyor.","Aktif yönetici hesabı","Aktif lig üyeliği bulunamadı.","Lig seçimi gerekli","Güvenlik için şifrenle tekrar","Hesaba bağlı başka dosyalar","Hesaba ait dosyalar tamamen kaldırılamadı."];
 return known.some(k=>message.startsWith(k))?message:"İşlem tamamlanamadı. Bilgilerin kontrol edilerek tekrar deneyebilirsin.";
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return reply({error:"Geçersiz istek."},405);
 if(req.headers.get("origin")&&req.headers.get("origin")!==allowedOrigin)return reply({error:"Geçersiz kaynak."},403);
 const token=req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return reply({error:"Giriş gerekli."},401);
 try{
  const {data,error}=await db.auth.getUser(token);
  if(error||!data.user||data.user.is_anonymous)return reply({error:"Güvenlik için yeniden giriş yap."},401);
  // getUser verifies the signed token. Only then inspect its authentication-method and session claims.
  const c=claimsFromVerifiedToken(token),now=Math.floor(Date.now()/1000);
  if(c.sub!==data.user.id||c.role!=="authenticated"||typeof c.session_id!=="string"||!uuid.test(c.session_id)||
   !Array.isArray(c.amr)||!c.amr.some((a:{method?:string,timestamp?:number})=>a.method==="password"&&typeof a.timestamp==="number"&&a.timestamp>=now-300&&a.timestamp<=now+30)){
   return reply({error:"Güvenlik için şifrenle tekrar giriş yapmalısın."},403);
  }
  let input;try{input=await req.json()}catch{return reply({error:"Geçersiz istek."},400)}
  const action=input?.action;
  if(!["leave","delete"].includes(action)||input.confirmation!==(action==="leave"?"AYRIL":"SİL"))return reply({error:"İşlem onayı eksik."},400);
  const version2=input.api_version===2||input.league_id!==undefined;
  if(version2&&action==="leave"&&(typeof input.league_id!=="string"||!uuid.test(input.league_id)))return reply({error:"Geçerli lig seçimi gerekli."},400);
  // Old clients keep the safe legacy RPC. New clients specify the selected
  // league for leave; delete deliberately operates on the entire Auth account.
  const args={p_user:data.user.id,p_session:c.session_id,p_action:action,...(version2?{p_league:action==="leave"?input.league_id:null}:{})};
  const plan=await db.rpc(version2?"epp_account_action_plan_v2":"epp_account_action_plan",args);
  if(plan.error)return reply({error:userError(plan.error.message)},403);
  if(action==="delete"){
   const paths=plan.data?.photo_paths||[];
   if(!Array.isArray(paths)||paths.some((v:unknown)=>typeof v!=="string"||!(/^[0-9a-f-]{36}\.jpg$/i.test(v))))return reply({error:"Profil dosyaları doğrulanamadı."},500);
   if(paths.length){
    const removed=await db.storage.from("epp-player-photos").remove(paths);
    if(removed.error)return reply({error:"Profil fotoğrafı kaldırılamadı. Tekrar dene."},409);
   }
  }
  const outcome=await db.rpc(version2?"epp_account_action_execute_v2":"epp_account_action_execute",args);
  if(outcome.error)return reply({error:userError(outcome.error.message)},409);
  if(!outcome.data?.ok)return reply({error:"İşlem doğrulanamadı."},500);
  if(version2&&action==="leave"&&outcome.data.league_id!==input.league_id)return reply({error:"Lig doğrulanamadı."},500);
  return reply({ok:true,action,...(version2&&action==="leave"?{league_id:outcome.data.league_id}:{})});
 }catch{
  // Never log access tokens, account IDs, email addresses or other personal data.
  return reply({error:"İşlem tamamlanamadı. Tekrar dene."},500);
 }
});

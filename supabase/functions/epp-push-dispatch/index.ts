import { createClient } from "npm:@supabase/supabase-js@2.49.1";
import webpush from "npm:web-push@3.6.7";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const response=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
function same(a:string,b:string) {
  if(a.length!==b.length)return false;
  let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
function allowedEndpoint(endpoint:string) {
  try {
    const u=new URL(endpoint);
    if(u.protocol!=="https:"||u.port||u.username||u.password||u.href.length>2048)return false;
    const host=u.hostname;
    return host==="fcm.googleapis.com"||host==="updates.push.services.mozilla.com"||
      host==="web.push.apple.com"||host.endsWith(".push.apple.com")||host.endsWith(".notify.windows.com");
  }catch{return false;}
}
async function rpc(name:string,args:Record<string,unknown>={}) {
 const {data,error}=await db.rpc(name,args);
 if(error)throw new Error("Database operation failed: "+name);
 return data;
}
type Job={job_id:string,lease_id:string,subscription_id:string,endpoint:string,p256dh:string,auth_key:string,kind:string,poll_id:string|null,player_limit:number|null,title?:string,body?:string,route?:string,notification_id?:string,ttl?:number};
Deno.serve(async (req)=>{
  if(req.method!=="POST")return response({error:"Method not allowed"},405);
  const provided=req.headers.get("x-epp-dispatch-token")||"";
  if(!provided)return response({error:"Unauthorized"},401);
  try {
    let cfg=await rpc("epp_push_worker_config");
    if(!cfg?.token||!same(provided,cfg.token))return response({error:"Unauthorized"},401);
    if(!cfg.public_key||!cfg.private_key){
      const keys=webpush.generateVAPIDKeys();
      await rpc("epp_push_worker_set_keys",{p_public:keys.publicKey,p_private:keys.privateKey});
      cfg=await rpc("epp_push_worker_config");
    }
    webpush.setVapidDetails("https://epp-hali-saha-ligi.vercel.app",cfg.public_key,cfg.private_key);
    const jobs:Job[]=[...(await rpc("epp_push_worker_claim")||[]),...(await rpc("epp_push_worker_claim_notifications")||[])];
    let brandTitle="EPP",brandIcon="/epp-icon-192.png";
    if(jobs.length){
      const {data:brand}=await db.from("epp_brand_settings").select("notification_title,logo_version").eq("league_id","58864905-5ba1-4a6c-83fb-5204b7879718").maybeSingle();
      if(brand?.notification_title)brandTitle=brand.notification_title;
      if(brand?.logo_version)brandIcon=db.storage.from("epp-brand-assets").getPublicUrl("58864905-5ba1-4a6c-83fb-5204b7879718/"+brand.logo_version+"/icon-192.png").data.publicUrl;
    }
    let sent=0,failed=0;
    async function deliver(j:Job) {
      let result="failed";
      if(allowedEndpoint(j.endpoint)){
        const test=j.kind==="test";
        const modern=j.kind==="notification";
        const route=modern&&["matches","ratings","notifications","participation"].includes(j.route||"")?j.route:"participation";
        const payload={
          title:modern?(brandTitle+" · "+j.title):test?(brandTitle+" bildirim testi"):(brandTitle+" · ⚽ Haftalık katılım anketi açıldı!"),
          icon:brandIcon,
          body:modern?j.body:test?"Telefon bildirimlerin çalışıyor.":"Bu haftaki maç için katılım durumunu bildir. Kontenjan "+(j.player_limit??16)+" kişi.",
          url:"/?section="+route,
          tag:modern?"epp-notification-"+j.notification_id:test?"epp-test-"+j.job_id:"epp-poll-"+j.poll_id,
        };
        try {
          await webpush.sendNotification({endpoint:j.endpoint,keys:{p256dh:j.p256dh,auth:j.auth_key}},JSON.stringify(payload),{
            TTL:modern?(j.ttl||300):test?300:1800,urgency:"high",timeout:8000,
            ...((j.notification_id||j.poll_id)?{topic:(j.notification_id||j.poll_id)!.replaceAll("-","")}:{})
          });
          result="sent";sent++;
        }catch(e){
          const status=(e as {statusCode?:number}).statusCode;
          result=status===404||status===410?"expired":(!status||status===429||status>=500)?"retry":"failed";
        }
      }
      if(result!=="sent")failed++;
      // Only numeric counts are logged; endpoints, tokens and payload keys stay private.
      await rpc("epp_push_worker_finish",{p_job:j.job_id,p_lease:j.lease_id,p_result:result});
    }
    for(let i=0;i<jobs.length;i+=20)await Promise.allSettled(jobs.slice(i,i+20).map(deliver));
    return response({ok:true,claimed:jobs.length,sent,failed});
  }catch(e){
    console.error("EPP push worker failed",e instanceof Error?e.message:"Unknown error");
    return response({error:"Worker failed"},500);
  }
});

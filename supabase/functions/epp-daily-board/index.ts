import {createClient} from "npm:@supabase/supabase-js@2.49.1";
import {NEWS_URL,TFF_URL,MAJOR_LEAGUES,teamKey,parseEuropeanStandings,parseEuropeanTable,needsEuropeanRefresh,europeanTables,parseNews,parseStandings,decodeTff,istanbulDay,seasonFor,selectMatches,needsLivePoll,liveInterval} from "./core.mjs";

const db=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
const reply=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
async function rpc(name:string,args:Record<string,unknown>={}){
 const {data,error}=await db.rpc(name,args);if(error)throw Error("Internal database operation failed");return data;
}
async function published(kind:string,payload:unknown,status="ready"){
 const {error}=await db.from("epp_daily_board").upsert({kind,payload,status,updated_at:new Date().toISOString()});if(error)throw Error("Publish failed");
}
async function statusOnly(kind:string,status:string){
 const {error}=await db.from("epp_daily_board").update({status}).eq("kind",kind);if(error)throw Error("Update failed");
}
async function fetchPublic(url:string){
 const r=await fetch(url,{signal:AbortSignal.timeout(10000),headers:{Accept:"application/rss+xml, application/xml, text/html;q=0.8","User-Agent":"EPP Daily Board/1.0"}});
 if(!r.ok)throw Error("Source unavailable");return r;
}
async function refreshNews(){
 const r=await fetchPublic(NEWS_URL);
 await published("news",{items:parseNews(await r.text()),source:"TRT Haber"});
}
async function refreshStandings(){
 const r=await fetchPublic(TFF_URL);
 await published("standings",{items:parseStandings(decodeTff(await r.arrayBuffer(),r.headers.get("content-type")||"")),source:"TFF"});
}
async function requestFootball(key:string,endpoint:string,params:Record<string,string>,live=false){
 // Each request is reserved transactionally before it leaves the server.
 if(!await rpc("epp_daily_board_reserve",{p_live:live}))throw Error("Daily free quota exhausted");
 const u=new URL("https://v3.football.api-sports.io/"+endpoint);
 for(const [k,v] of Object.entries(params))u.searchParams.set(k,v);
 const r=await fetch(u,{headers:{"x-apisports-key":key},signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error("Football provider unavailable");
 const j=await r.json();
 if((j.errors&&Object.keys(j.errors).length)||!Array.isArray(j.response))throw Error("Football response unavailable");
 return j.response;
}
async function loadState(){const {data,error}=await db.from("epp_daily_board_worker").select("meta,quota_day,used,live_used").eq("singleton",true).single();if(error)throw Error("State unreadable");return data;}
async function saveMeta(meta:unknown){const {error}=await db.from("epp_daily_board_worker").update({meta}).eq("singleton",true);if(error)throw Error("State write failed");}
const EUROPE_CODES:Record<number,string>={39:"PL",140:"PD",135:"SA",78:"BL1",61:"FL1"};
async function rankingState(meta:any,now:Date,day:string){
 const time=now.getTime();
 const top:Record<number,string[]>={};
 let allTurkey:string[]=[];
 const {data:tff,error}=await db.from("epp_daily_board").select("payload,updated_at").eq("kind","standings").single();
 if(error)throw Error("Standings cache unavailable");
 const tffRows=tff?.payload?.items;
 if(Array.isArray(tffRows)&&tffRows.length>=16&&tffRows.every((r:any,i:number)=>r.rank===i+1&&r.team)){
  allTurkey=tffRows.map((r:any)=>teamKey(r.team));
  top[203]=allTurkey.slice(0,5);
 }
 let euro=meta.euro_rankings||{},checked=Number(meta.euro_checked||0),euroErrors=meta.euro_errors||{};
 // A separate free standings service. Check at most every 15 minutes until configured.
 const cycle=istanbulDay(new Date(time-22.5*3600000)),season=seasonFor(day);
 if(time-checked>=15*60000&&Object.keys(EUROPE_CODES).some(id=>needsEuropeanRefresh(euro[id],cycle,season))){
  checked=time;
  const rankingKey=await rpc("epp_daily_board_rankings_key");
  if(rankingKey){
   for(const [id,code] of Object.entries(EUROPE_CODES)){
    if(!needsEuropeanRefresh(euro[id],cycle,season))continue;
    try{
     const r=await fetch("https://api.football-data.org/v4/competitions/"+code+"/standings",{headers:{"X-Auth-Token":rankingKey},signal:AbortSignal.timeout(6500)});
     if(!r.ok){euroErrors[id]="HTTP "+r.status;continue;}
     const data=await r.json();
     if(Number(String(data.season?.startDate||"").slice(0,4))!==season){euroErrors[id]="Season mismatch";continue;}
     euro[id]={teams:parseEuropeanStandings(data),items:parseEuropeanTable(data),cycle,season,at:time};delete euroErrors[id];
    }catch(e){
     // Record only a fixed error category, never URLs, headers or provider credentials.
     const category=e instanceof Error&&["Unexpected league table","Invalid league ranks","Invalid table row"].includes(e.message)?e.message:"Source unavailable";
     euroErrors[id]=category;
    }
   }
  }
 }
 // This is a separate public read-only cache; leave the TFF and live-score timestamps untouched.
 const tables=europeanTables(euro,cycle,season);
 const tablesFingerprint=JSON.stringify(tables.map(t=>[t.league_id,t.updated_at,t.status]));
 if(meta.europe_tables_fingerprint!==tablesFingerprint){
  await published("standings_europe",{tables,source:"Football-Data.org"},tables.some(t=>t.items.length)?"ready":"pending");
 }
 const stale:number[]=[];
 for(const id of Object.keys(EUROPE_CODES)){
  const entry=euro[id];
  if(entry?.season===season&&time-entry.at<48*3600000&&Array.isArray(entry.teams)&&entry.teams.length>=5){
   top[Number(id)]=entry.teams;if(entry.cycle!==cycle)stale.push(Number(id));
  }
 }
 const unfiltered=MAJOR_LEAGUES.filter(id=>!top[id]?.length);
 const fingerprint=JSON.stringify({top,allTurkey,unfiltered,stale});
 return {meta:{...meta,euro_rankings:euro,euro_checked:checked,euro_errors:euroErrors,europe_tables_fingerprint:tablesFingerprint},top,allTurkey,unfiltered,stale,fingerprint};
}
async function refreshMatches(){
 if(!await rpc("epp_daily_board_worker_claim"))return;
 try{
  const key=await rpc("epp_daily_board_football_key");
  if(!key){await published("matches",{items:[],configured:false},"unconfigured");return;}
  const now=new Date(),time=now.getTime(),day=istanbulDay(now);
  let state=await loadState(),meta=state.meta||{};
  const current=await db.from("epp_daily_board").select("payload").eq("kind","matches").single();
  if(current.error)throw Error("Match cache unreadable");
  if(current.data.payload?.configured!==true){
    const {error}=await db.from("epp_daily_board").update({payload:{items:[],configured:true},status:"pending"}).eq("kind","matches");
    if(error)throw Error("Match activation failed");
  }
  try{
   const rankings=await rankingState(meta,now,day);
   meta=rankings.meta;
   await saveMeta(meta);
   if(meta.retry_after>time)return;
   const {data:board,error}=await db.from("epp_daily_board").select("payload,status,updated_at").eq("kind","matches").single();
   if(error)throw Error("Match cache unreadable");
   const old=Array.isArray(board.payload?.items)?board.payload.items:[];
   const isNewDay=meta.fixture_day!==day;
   const rankingsChanged=meta.rankings_fingerprint!==rankings.fingerprint;
   const utcDay=now.toISOString().slice(0,10);
   const remaining=state.quota_day===utcDay?Math.min(90-state.live_used,100-state.used):90;
   const interval=liveInterval(old,time,remaining);
   const mustPoll=needsLivePoll(old,time);
   // One daily fixture request even when no matches; after that only refresh
   // during a selected match window. A date query includes full-time results.
   if(!isNewDay&&!rankingsChanged&&(!mustPoll||time-(meta.last_poll||0)<interval*60000)){
    if(board.status!=="ready"&&board.payload?.configured!==true)await statusOnly("matches","pending");
    return;
   }
   const raw=await requestFootball(key,"fixtures",{date:day,timezone:"Europe/Istanbul"},!isNewDay&&!rankingsChanged);
   let items=selectMatches(raw,rankings.top,rankings.allTurkey,day,{unfilteredLeagues:rankings.unfiltered});
   // Keep matches spanning Turkish midnight until their confirmed final score.
   const carry=old.filter((m:any)=>m.day!==day&&needsLivePoll([m],time));
   if(carry.length){
    const prevDay=carry[0].day;
    const extra=await requestFootball(key,"fixtures",{date:prevDay,timezone:"Europe/Istanbul"},true);
    items=[...selectMatches(extra,rankings.top,rankings.allTurkey,prevDay,{unfilteredLeagues:rankings.unfiltered}).filter((m:any)=>carry.some((c:any)=>c.id===m.id)),...items];
   }
   await published("matches",{items,configured:true,day,source:"API-Football",channels_verified:false,unfiltered_leagues:rankings.unfiltered,stale_rankings:rankings.stale,europe_rankings:MAJOR_LEAGUES.some(id=>id!==203&&rankings.top[id]?.length)});
   await saveMeta({...meta,fixture_day:day,last_poll:time,retry_after:0,rankings_fingerprint:rankings.fingerprint});
  }catch{
   // Do not retry rapidly when a free season is unavailable or quota is exhausted.
   await saveMeta({...meta,retry_after:time+60*60000});
   await statusOnly("matches","error");
  }
 }finally{await rpc("epp_daily_board_worker_release");}
}
Deno.serve(async req=>{
 if(req.method!=="POST")return reply({error:"Method not allowed"},405);
 try{
  const body=await req.json(),job=String(body.job||"");
  if(!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(job))return reply({error:"Unauthorized"},401);
  const kind=await rpc("epp_daily_board_take_job",{p_job:job});
  if(!kind)return reply({error:"Unauthorized"},401);
  try{
   if(kind==="news")await refreshNews();else if(kind==="standings")await refreshStandings();else if(kind==="matches")await refreshMatches();
   else return reply({error:"Invalid job"},400);
   return reply({ok:true,kind});
  }catch{
   await statusOnly(kind,"error");
   return reply({ok:false,kind},502);
  }
 }catch{return reply({error:"Internal failure"},500);}
});

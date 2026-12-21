import React,{useEffect,useState} from 'react';
import {supabase} from './supabase';

const dayFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'});
const dayNow=()=>dayFormatter.format(new Date());
const read=key=>{try{return localStorage.getItem(key);}catch{return null;}};
const write=(key,value)=>{try{localStorage.setItem(key,value);}catch{}};
const choiceEvent='epp-activity-time-choice';

// The latest timestamp is optional; only an explicit player choice enables it.
function useActivityChoice(leagueId,userId){
 const [choice,setChoice]=useState(null),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{
  let live=true;
  setReady(false);setChoice(null);setError('');
  if(!supabase||!leagueId||!userId)return;
  const sync=e=>{if(e.detail?.leagueId===leagueId&&e.detail?.userId===userId){setChoice(e.detail.choice);setReady(true);setError('');}};
  window.addEventListener(choiceEvent,sync);
  supabase.rpc('epp_activity_time_preference',{p_league_id:leagueId}).then(({data,error:err})=>{
   if(!live)return;
   if(err)throw err;
   setChoice(typeof data==='boolean'?data:null);
  }).catch(()=>{if(live)setError('Tercih bilgisi yüklenemedi.');}).finally(()=>{if(live)setReady(true);});
  return()=>{live=false;window.removeEventListener(choiceEvent,sync);};
 },[leagueId,userId]);
 async function choose(value){
  if(!leagueId||!userId||busy)return;
  setBusy(true);setError('');
  try{
   const {data,error:err}=await supabase.rpc('epp_set_activity_time_preference',{p_league_id:leagueId,p_share:value});
   if(err||data!==value)throw err||new Error('Tercih kaydedilemedi.');
   setChoice(value);setReady(true);
   window.dispatchEvent(new CustomEvent(choiceEvent,{detail:{leagueId,userId,choice:value}}));
  }catch{setError('Tercih kaydedilemedi. Tekrar dene.');}
  finally{setBusy(false);}
 }
 return {choice,ready,busy,error,choose};
}

function ChoiceButtons({choice,busy,choose}){
 return <div className="epp-activity-choice-actions">
  {choice!==true&&<button type="button" className="primary" disabled={busy} onClick={()=>choose(true)}>Son kullanım zamanını paylaş</button>}
  {choice!==false&&<button type="button" disabled={busy} onClick={()=>choose(false)}>Yalnızca gün bilgisi</button>}
 </div>;
}

export function ActivityNotice({leagueId,userId}){
 const {choice,ready,busy,error,choose}=useActivityChoice(leagueId,userId);
 const usageKey='epp-usage-day-v1:'+leagueId+':'+userId;
 const timeKey='epp-usage-last-v1:'+leagueId+':'+userId;
 const share=ready&&choice===true;
 useEffect(()=>{
  if(!supabase||!userId)return;
  let live=true,pending=false,lastRecorded=read(usageKey),lastTime=Number(read(timeKey))||0,nextAttempt=0,timer=0,idle=false;
  const send=async()=>{
   timer=0;
   if(!live||document.visibilityState!=='visible'){pending=false;return;}
   try{
    const {data,error}=await supabase.rpc(share?'epp_record_usage_activity':'epp_record_usage_day',{p_league_id:leagueId});
    if(!live)return;
    if(!error&&typeof data==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(data)){
     lastRecorded=data;write(usageKey,data);
     if(share){lastTime=Date.now();write(timeKey,String(lastTime));}
    }else nextAttempt=Date.now()+60000;
   }catch{nextAttempt=Date.now()+60000;}
   finally{pending=false;}
  };
  const interact=event=>{
   if(!event.isTrusted||!live||pending||document.visibilityState!=='visible'||Date.now()<nextAttempt)return;
   if(event.target instanceof Element&&event.target.closest('[data-activity-notice]'))return;
   const day=dayNow(),sameDay=lastRecorded===day||read(usageKey)===day;
   if(share){
    const latest=Math.max(lastTime,Number(read(timeKey))||0);
    if(sameDay&&Date.now()-latest<60000)return;
   }else if(sameDay)return;
   pending=true;
   if(typeof window.requestIdleCallback==='function'){
    idle=true;timer=window.requestIdleCallback(send,{timeout:900});
   }else{idle=false;timer=window.setTimeout(send,250);}
  };
  const events=['pointerdown','touchstart','click','keydown','wheel'];
  for(const event of events)document.addEventListener(event,interact,{capture:true,passive:true});
  return()=>{live=false;for(const event of events)document.removeEventListener(event,interact,true);
   if(timer){if(idle)window.cancelIdleCallback(timer);else window.clearTimeout(timer);}
  };
 },[leagueId,userId,usageKey,timeKey,share]);
 if(!ready||choice!==null)return null;
 return <aside className="epp-activity-notice epp-activity-choice-notice" data-activity-notice>
  <span><strong>Kullanım bilgisi:</strong> Aktif olduğun günler yalnızca lig yöneticilerine gösterilir. İstersen son aktif kullanım zamanını da paylaşabilirsin. Yalnızca en son zaman tutulur; gezdiğin sayfalar, konumun ve kullanım süren kaydedilmez. Tercihini profilinden değiştirebilirsin.</span>
  <ChoiceButtons choice={choice} busy={busy} choose={choose}/>
  {error&&<small role="status">{error}</small>}
 </aside>;
}

export function ActivityPrivacyInfo({leagueId,userId}){
 const {choice,ready,busy,error,choose}=useActivityChoice(leagueId,userId);
 return <section className="panel epp-activity-privacy" data-activity-notice><h3>Kullanım bilgisi</h3>
  <p className="muted">Aktif kullanım günleri en fazla 365 gün tutulur ve lig yöneticilerine gösterilir. İzin verirsen yalnızca son aktif kullanım zamanın, uygulamada gerçekten etkileşim yaptığında en sık dakikada bir güncellenir. Arka planda açık kalan uygulama, gezdiğin sayfalar, konumun ve kullanım süren kaydedilmez. Gün bilgisine döndüğünde önceki son kullanım zamanı silinir. Önceki hesap girişleri ve lig işlemlerinden ayrı bir tahmini geçmiş de oluşturulmuştur.</p>
  {ready&&<><p className="muted">Tercihin: {choice===true?'Son kullanım zamanı ve aktif günler':choice===false?'Yalnızca aktif günler':'Henüz seçmedin'}</p><ChoiceButtons choice={choice} busy={busy} choose={choose}/></>}
  {error&&<p role="status">{error}</p>}
 </section>;
}

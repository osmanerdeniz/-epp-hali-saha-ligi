import React,{useEffect,useState} from 'react';
import {supabase} from './supabase';

const dayFormatter=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'});
const dayNow=()=>dayFormatter.format(new Date());
const read=key=>{try{return localStorage.getItem(key);}catch{return null;}};
const write=(key,value)=>{try{localStorage.setItem(key,value);}catch{}};

// No background timer, no page/gesture content sent, one successful RPC/day/device.
// An actual foreground interaction (including a scroll or accessible click) is required.
export function ActivityNotice({leagueId,userId}){
 const noticeKey='epp-usage-notice-v2:'+leagueId+':'+userId;
 const usageKey='epp-usage-day-v1:'+leagueId+':'+userId;
 const [notice,setNotice]=useState(()=>read(noticeKey)!=='1');
 useEffect(()=>{
  if(!supabase||!userId)return;
  let live=true,pending=false,lastRecorded=read(usageKey),nextAttempt=0,timer=0,idle=false;
  const send=async()=>{
   timer=0;
   if(!live||document.visibilityState!=='visible'){pending=false;return;}
   try{
    const {data,error}=await supabase.rpc('epp_record_usage_day',{p_league_id:leagueId});
    if(!live)return;
    if(!error&&typeof data==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(data)){lastRecorded=data;write(usageKey,data);}
    else nextAttempt=Date.now()+60000;
   }catch{nextAttempt=Date.now()+60000;}
   finally{pending=false;}
  };
  const interact=event=>{
   if(!event.isTrusted||!live||pending||document.visibilityState!=='visible'||Date.now()<nextAttempt)return;
   if(event.target instanceof Element&&event.target.closest('[data-activity-notice]'))return;
   const day=dayNow();
   if(lastRecorded===day||read(usageKey)===day)return;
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
 },[leagueId,userId,usageKey]);
 if(!notice)return null;
 return <aside className="epp-activity-notice" data-activity-notice>
  <span><strong>Kullanım bilgisi:</strong> Uygulamayı aktif kullandığın günler, en fazla 365 gün boyunca yalnızca lig yöneticilerine gösterilir. Önceki hesap girişleri ve lig işlemlerinden tahmini geçmiş de gösterilir. Gezdiğin sayfalar, konumun ve kullanım süren kaydedilmez.</span>
  <button type="button" onClick={()=>{write(noticeKey,'1');setNotice(false);}}>Anladım</button>
 </aside>;
}

export function ActivityPrivacyInfo(){
 return <section className="panel epp-activity-privacy"><h3>Kullanım bilgisi</h3>
  <p className="muted">Yalnızca uygulamayı aktif kullandığın günler (bir gün için tek kayıt), en fazla 365 gün tutulur ve lig yöneticilerine gösterilir. Önceki hesap girişleri ve lig işlemlerinden ayrı bir tahmini geçmiş de oluşturulmuştur. Arka planda açık kalan uygulama, gezdiğin sayfalar, konumun ve kullanım süren kaydedilmez.</p>
 </section>;
}


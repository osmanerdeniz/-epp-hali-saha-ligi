import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {supabase} from './supabase';

const choices=[
 {value:'accepted',label:'Geliyorum',icon:'✓'},
 {value:'undecided',label:'Kararsızım',icon:'?'},
 {value:'declined',label:'Gelemiyorum',icon:'×'}
];
const SNOOZE_MS=30*60*1000;
const storageKey=(uid,pollId)=>'epp-home-poll-snooze-v1:'+uid+':'+pollId;
const readSnooze=key=>{try{return Number(sessionStorage.getItem(key))||0;}catch{return 0;}};
const saveSnooze=(key,until)=>{try{sessionStorage.setItem(key,String(until));}catch{}};
const dayText=day=>day?new Date(day.slice(0,10)+'T12:00:00+03:00').toLocaleDateString('tr-TR',{timeZone:'Europe/Istanbul',weekday:'long',day:'numeric',month:'long'}):'';

export function isPollAvailable(poll,match,now=Date.now()){
 if(!poll||poll.status!=='open'||!(Date.parse(poll.opens_at)<=now)||(poll.closes_at&&!(Date.parse(poll.closes_at)>now)))return false;
 if(!poll.match_id)return true;
 // The existing vote RPC closes linked polls no later than one hour before kickoff.
 if(!match||match.id!==poll.match_id||match.status!=='planned')return false;
 const starts=Date.parse(match.match_date+'T'+(match.start_time||'').slice(0,5)+':00+03:00');
 return Number.isFinite(starts)&&now<starts-3600000;
}

export default function HomePollPrompt({poll,match,playerId,userId,active,onResponded,onPollChanged}){
 const dialog=useRef(null),requestId=useRef(0),busyRef=useRef(false),refreshRef=useRef(null);
 const key=storageKey(userId,poll.id);
 const [snapshot,setSnapshot]=useState(null),[clock,setClock]=useState(Date.now);
 const [snoozedUntil,setSnoozedUntil]=useState(()=>readSnooze(key));
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const available=isPollAvailable(poll,match,clock);
 const show=active&&available&&snapshot?.ownResponse===null&&clock>=snoozedUntil;
 const limit=Number(poll.player_limit);
 const full=snapshot?.accepted!=null&&Number.isFinite(limit)&&snapshot.accepted>=limit;

 useEffect(()=>{
  const timer=setInterval(()=>setClock(Date.now()),1000);
  return()=>clearInterval(timer);
 },[]);

 useEffect(()=>{
  let live=true,reading=false;
  ++requestId.current;busyRef.current=false;
  setBusy(false);setMessage('');setSnapshot(null);setSnoozedUntil(readSnooze(key));
  if(!poll.id||!playerId||!userId)return;
  async function load(){
   if(!live||reading||busyRef.current||document.hidden)return;
   reading=true;const id=++requestId.current;
   try{
    // Use the same member-authorized responses API as the participation page.
    const {data,error}=await supabase.from('weekly_poll_responses').select('player_id,response').eq('poll_id',poll.id);
    if(error)throw error;
    const rows=data||[];
    if(live&&id===requestId.current)setSnapshot({
     ownResponse:rows.find(r=>r.player_id===playerId)?.response||null,
     accepted:rows.filter(r=>r.response==='accepted').length
    });
   }catch{
    // Do not display an automatic vote prompt if the user's answer could not be verified.
    if(live&&id===requestId.current)setSnapshot(null);
   }finally{reading=false;}
  }
  refreshRef.current=load;void load();
  const timer=setInterval(()=>void load(),10000);
  const visible=()=>{if(!document.hidden)void load();};
  document.addEventListener('visibilitychange',visible);
  return()=>{live=false;++requestId.current;refreshRef.current=null;clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
 },[poll.id,playerId,userId,key]);

 // Respect other native dialogs and the app's Android/browser history handling.
 useEffect(()=>{
  const element=dialog.current;
  if(!element)return;
  if(!show){if(element.open&&!busyRef.current)element.close();return;}
  const tryOpen=()=>{
   if(document.hidden||element.open||!element.isConnected)return;
   if(document.querySelector('dialog[open],.epp-page-viewport.epp-is-sliding')||window.history.state?.eppPage?.modal)return;
   try{element.showModal();}catch{}
  };
  const initial=setTimeout(tryOpen,800);
  const waiting=setInterval(tryOpen,1000);
  return()=>{clearTimeout(initial);clearInterval(waiting);};
 },[show,busy]);

 function dismiss(){
  if(busyRef.current)return;
  const until=Date.now()+SNOOZE_MS;
  saveSnooze(key,until);setSnoozedUntil(until);setClock(Date.now());setMessage('');
  if(dialog.current?.open)dialog.current.close();
 }
 async function respond(value){
  if(busyRef.current||!isPollAvailable(poll,match)||snapshot?.ownResponse!==null||(value==='accepted'&&full))return;
  const request=++requestId.current;
  busyRef.current=true;setBusy(true);setMessage('');
  try{
   const {error}=await supabase.rpc('respond_to_weekly_poll',{p_poll_id:poll.id,p_response:value});
   if(error)throw error;
   if(request!==requestId.current)return;
   setSnapshot(previous=>({...previous,ownResponse:value,accepted:(previous?.accepted||0)+(value==='accepted'?1:0)}));
   if(dialog.current?.open)dialog.current.close();
   onResponded?.(choices.find(c=>c.value===value)?.label||value);
  }catch(error){
   if(request===requestId.current){setMessage(error.message||'Cevabın kaydedilemedi. Tekrar dene.');if(/anket cevap vermeye açık değil/i.test(error.message||''))onPollChanged?.();}
  }finally{
   if(request===requestId.current){
    busyRef.current=false;setBusy(false);
    void refreshRef.current?.();
   }
  }
 }
 if(!poll.id||!playerId||!userId)return null;
 return createPortal(
  <dialog ref={dialog} className="epp-home-poll-dialog" aria-labelledby="epp-home-poll-title" aria-describedby="epp-home-poll-description"
   onCancel={event=>{event.preventDefault();dismiss();}}>
   <div className="epp-home-poll-body">
    <div className="epp-home-poll-top">
     <span className="epp-home-poll-icon" aria-hidden="true"><svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="5" width="20" height="24" rx="3"/><rect x="11" y="2" width="10" height="6" rx="2"/><path d="m10 15 2 2 5-5m-7 10 2 2 5-5m2-3h3m-3 7h3"/></svg></span>
     <button type="button" className="epp-home-poll-close" aria-label="Daha sonra cevapla" disabled={busy} onClick={dismiss}>×</button>
    </div>
    <h2 id="epp-home-poll-title">Katılım Oyu Kullan</h2>
    <p id="epp-home-poll-description">Haftalık katılım anketi açık. Maça katılıp katılamayacağını bildir.</p>
    <div className="epp-home-poll-match">
     <strong>{match?.venues?.name||'Haftalık maç'}</strong>
     <span>{dayText(match?.match_date||poll.week_start)}{match?.start_time?' · '+match.start_time.slice(0,5):''}{match?.end_time?' – '+match.end_time.slice(0,5):''}</span>
    </div>
    {snapshot?.accepted!=null&&limit>0&&<div className="epp-home-poll-capacity">
     <div><span>Katılım</span><strong>{snapshot.accepted}/{limit}</strong></div>
     <progress value={Math.min(snapshot.accepted,limit)} max={limit} aria-label="Katılan oyuncu sayısı"/>
     {full&&<p>Kontenjan doldu. Diğer seçenekleri kullanabilirsin.</p>}
    </div>}
    <div className="epp-home-poll-options" role="group" aria-label="Katılım cevabın">
     {choices.map(({value,label,icon})=><button type="button" key={value} className={'epp-home-poll-choice choice-'+value}
      disabled={busy||!available||snapshot?.ownResponse!==null||(value==='accepted'&&full)} onClick={()=>respond(value)}>
      <span aria-hidden="true">{icon}</span>{label}
     </button>)}
    </div>
    <div className="epp-home-poll-status" role="status">{busy?'Cevabın kaydediliyor…':message}</div>
    <button type="button" className="epp-home-poll-later" disabled={busy} onClick={dismiss}>Daha sonra</button>
   </div>
  </dialog>,document.body
 );
}

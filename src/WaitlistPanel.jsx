import React,{useCallback,useEffect,useState} from 'react';
import {supabase} from './supabase';
export default function WaitlistPanel({pollId,isAdmin,remaining,onChanged}){
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const load=useCallback(async()=>{const {data,error}=await supabase.rpc('epp_waitlist_view',{p_poll:pollId});if(error){setMessage('Yedek liste yüklenemedi.');return;}setData(data);},[pollId]);
 useEffect(()=>{void load();const timer=setInterval(()=>{if(!document.hidden)void load()},30000);return()=>clearInterval(timer)},[load,remaining]);
 async function act(rpc,args,success){setBusy(true);setMessage('');try{const {error}=await supabase.rpc(rpc,args);if(error)throw error;setMessage(success);await load();onChanged?.()}catch(e){setMessage(e.message||'İşlem tamamlanamadı.')}finally{setBusy(false)}}
 if(!data?.visible)return message?<p className="muted" role="status">{message}</p>:null;
 const queued=['waiting','offered'].includes(data.my_status);
 if(!isAdmin&&!queued&&!data.can_join)return null;
 return <section className="panel epp-ops-waitlist"><div className="panelhead"><h3>Yedek Liste</h3><button type="button" onClick={load}>Yenile</button></div>
 {queued&&<p className="notice" role="status">{data.my_status==='offered'?'Sana davet gönderildi. Boş yer varsa Geliyorum cevabını seç.':'Yedek listedesin. Yönetici boş yer açıldığında seni davet edebilir.'}</p>}
 {data.can_join&&!queued&&<button type="button" className="primary" disabled={busy} onClick={()=>act('epp_set_waitlist',{p_poll:pollId,p_join:true},'Yedek listeye eklendin.')}>Yedek listeye katıl</button>}
 {queued&&<button type="button" disabled={busy||!data.open} onClick={()=>act('epp_set_waitlist',{p_poll:pollId,p_join:false},'Yedek listeden ayrıldın.')}>Yedek listeden ayrıl</button>}
 {isAdmin&&<><p className="muted">{data.available} boş yer · {data.rows.length} bekleyen veya davet edilmiş oyuncu</p>{data.rows.length===0?<p>Yedek oyuncu yok.</p>:data.rows.map((row,index)=><div className="epp-ops-row" key={row.player_id}><span>{index+1}. {row.name} · {row.status==='offered'?'Davet edildi':'Bekliyor'}</span><button type="button" disabled={busy||!data.open||data.available<=0||row.status==='offered'} onClick={()=>{if(window.confirm(row.name+' adlı oyuncuya boş kontenjan daveti gönderilsin mi?'))void act('epp_offer_waitlist',{p_poll:pollId,p_player:row.player_id},'Davet gönderildi.')}}>Davet et</button></div>)}</>}
 {message&&<p role="status">{message}</p>}
 </section>;
}

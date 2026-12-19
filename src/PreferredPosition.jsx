import React,{useEffect,useState} from 'react';
import {supabase} from './supabase';
export const preferredPositionLabels={KL:'Kaleci',DF:'Defans',OS:'Orta saha',FV:'Forvet'};
export default function PreferredPosition({playerId,value,onSaved,disabled=false}){
 const [choice,setChoice]=useState(value),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{setChoice(value);},[value]);
 async function save(e){e.preventDefault();if(busy||disabled)return;setBusy(true);setMessage('');
 try{const result=choice?await supabase.from('player_preferred_positions').upsert({player_id:playerId,position:choice},{onConflict:'player_id'}):await supabase.from('player_preferred_positions').delete().eq('player_id',playerId);
 if(result.error)throw result.error;
 onSaved(choice);setMessage('Mevki tercihin kaydedildi.');
 }catch(error){setMessage(error.message||'Mevki kaydedilemedi.');}finally{setBusy(false);}}
 return <section className="panel epp-preferred-panel"><h3>Kendi mevki tercihim</h3><p className="muted epp-preferred-explanation">Beyan ettiğin mevki ile yetenek puanlarından hesaplanan mevki farklı olabilir. Bu durum puanlamanı etkilemez.</p>
 <form onSubmit={save}><label>Mevki seç<select value={choice} disabled={busy||disabled} onChange={e=>setChoice(e.target.value)}><option value="">Belirtilmedi</option>{Object.entries(preferredPositionLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label><button type="submit" className="primary" disabled={busy||disabled||choice===value}>Mevkimi kaydet</button></form>
 {message&&<p className="notice" role="status">{message}</p>}</section>;
}
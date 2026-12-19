import React,{useEffect,useState} from 'react';
import {supabase} from './supabase';

export const preferredPositionLabels={KL:'Kaleci',DF:'Defans',OS:'Orta saha',FV:'Forvet'};
export const preferredFootLabels={R:'Sağ ayak',L:'Sol ayak',B:'Her iki ayak'};
const preferenceFields={
 position:{table:'player_preferred_positions',column:'position',labels:preferredPositionLabels,title:'Kendi mevki tercihim',label:'Mevki seç',submit:'Mevkimi kaydet',success:'Mevki tercihin kaydedildi.',description:'Mevki tercihin, mevki uygunluğu hesaplamasında kullanılır; ham yetenek puanlarını değiştirmez.'},
 foot:{table:'player_preferred_feet',column:'foot',labels:preferredFootLabels,title:'Kullandığım ayak',label:'Ayak seç',submit:'Ayak tercihimi kaydet',success:'Ayak tercihin kaydedildi.',description:'Yalnızca profil kartında gösterilir, puanlamayı etkilemez.'}
};

export default function PreferredPosition({playerId,value,onSaved,disabled=false,kind='position'}){
 const field=preferenceFields[kind];
 const [choice,setChoice]=useState(value),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{setChoice(value);},[value]);
 async function save(e){
  e.preventDefault();
  if(busy||disabled||choice===value)return;
  setBusy(true);setMessage('');
  try{
   const result=choice
    ?await supabase.from(field.table).upsert({player_id:playerId,[field.column]:choice},{onConflict:'player_id'})
    :await supabase.from(field.table).delete().eq('player_id',playerId);
   if(result.error)throw result.error;
   onSaved(choice);setMessage(field.success);
  }catch(error){setMessage(error.message||'Tercih kaydedilemedi.');}
  finally{setBusy(false);}
 }
 return <section className="panel epp-preferred-panel">
  <h3>{field.title}</h3>
  <p className="muted epp-preferred-explanation">{field.description}</p>
  <form onSubmit={save}>
   <label>{field.label}<select value={choice} disabled={busy||disabled} onChange={e=>setChoice(e.target.value)}>
    <option value="">Belirtilmedi</option>{Object.entries(field.labels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
   </select></label>
   <button type="submit" className="primary" disabled={busy||disabled||choice===value}>{busy?'Kaydediliyor…':field.submit}</button>
  </form>
  {message&&<p className="notice" role="status">{message}</p>}
 </section>;
}

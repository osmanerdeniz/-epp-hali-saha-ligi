import React,{useState} from 'react';
import {supabase} from './supabase';

export default function GuestStatusManager({players,leagueId,onSaved}){
 const [open,setOpen]=useState(false),[draft,setDraft]=useState({}),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const rows=players.filter(p=>p.is_active&&!p.is_guest&&!p.account_deleted_at);
 const value=p=>draft[p.id]??Boolean(p.invite_only);
 const changes=Object.fromEntries(rows.filter(p=>value(p)!==Boolean(p.invite_only)).map(p=>[p.id,value(p)]));
 const count=Object.keys(changes).length,guests=rows.filter(value).length;
 async function save(){
   if(busy||!count)return;
   setBusy(true);setMessage('');
   try{
     const {data,error}=await supabase.rpc('epp_set_poll_guest_status',{p_league_id:leagueId,p_changes:changes});
     if(error)throw error;
     setDraft({});
     await onSaved();
     setMessage(data+' oyuncunun statüsü kaydedildi. Yeni anketlerde geçerli.');
   }catch(e){setMessage(e.message||'Statüler kaydedilemedi.');}
   finally{setBusy(false);}
 }
 return <section className="panel epp-guest-manager">
  <div className="panelhead"><h3>Anket oyuncu statüleri</h3><button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Gizle':'Düzenle'}</button></div>
  <p className="muted">{rows.length-guests} asıl · {guests} misafir</p>
  {open&&<>
    <p className="muted">Misafir olarak seçilen üyeler yalnızca yönetici davetiyle yeni anketlere katılır. Profil, puan ve geçmiş kayıtlar korunur.</p>
    <div className="epp-guest-list">{rows.map((p,index)=><label className="epp-guest-row" key={p.id}>
      <span className="epp-guest-rank">{index+1}.</span><span className="epp-guest-name"><strong>{p.first_name} {p.last_name}</strong>{!p.auth_user_id&&<small>Hesap eşleşmemiş</small>}</span>
      <select aria-label={p.first_name+' '+p.last_name+' statüsü'} disabled={busy} value={value(p)?'guest':'regular'} onChange={e=>setDraft(d=>({...d,[p.id]:e.target.value==='guest'}))}><option value="regular">Asıl</option><option value="guest">Misafir</option></select>
    </label>)}</div>
    <div className="actions"><button type="button" className="primary" disabled={!count||busy} onClick={save}>{busy?'Kaydediliyor…':count+' değişikliği kaydet'}</button><button type="button" disabled={!count||busy} onClick={()=>setDraft({})}>Vazgeç</button></div>
  </>}
  {message&&<p role="status">{message}</p>}
 </section>;
}

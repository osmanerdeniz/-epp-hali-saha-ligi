import React,{useState} from 'react';
import {supabase} from './supabase';

export default function PollGuestInvites({poll,players,remaining,canInvite,canAddManual,loading,onInvited}){
 const [open,setOpen]=useState(false),[selected,setSelected]=useState([]),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [manualName,setManualName]=useState('');
 const name=manualName.trim().replace(/\s+/g,' ');
 const invited=new Set(poll.invited_player_ids||[]),restricted=new Set(poll.invite_only_player_ids||[]);
 const rows=players.filter(p=>p.is_active&&!p.is_guest&&restricted.has(p.id)).sort((a,b)=>(a.first_name+' '+a.last_name).localeCompare(b.first_name+' '+b.last_name,'tr'));
 const chosen=selected.filter(id=>rows.some(p=>p.id===id&&p.auth_user_id)&&!invited.has(id));
 async function send(){
   if(!canInvite||loading||busy||!chosen.length)return;
   if(!window.confirm(chosen.length+' misafir oyuncuya bu maçın anket daveti gönderilsin mi?'))return;
   setBusy(true);setMessage('');
   try{
     const {data,error}=await supabase.rpc('epp_invite_poll_guests',{p_poll_id:poll.id,p_player_ids:chosen});
     if(error)throw error;
     setSelected([]);
     setMessage(data+' oyuncuya davet kaydedildi. Telefon izni ve anket bildirimi açık olan cihazlara bildirim gönderilecek.');
     await onInvited();
   }catch(e){setMessage(e.message||'Davet gönderilemedi.');}
   finally{setBusy(false);}
 }
 async function addManualGuest(){
   if(!canAddManual||loading||busy||name.length<2||name.length>120)return;
   if(!window.confirm(name+' kayıtsız misafir olarak Geliyorum listesine eklensin mi?'))return;
   setBusy(true);setMessage('');
   try{
     const {error}=await supabase.rpc('epp_add_unregistered_poll_guest',{p_poll_id:poll.id,p_name:name});
     if(error)throw error;
     setManualName('');
     setMessage(name+' kayıtsız misafir olarak katılım listesine eklendi.');
     try{await onInvited();}catch{setMessage(name+' eklendi. Güncel listeyi görmek için Listeyi yenile seçeneğini kullan.');}
   }catch(e){setMessage(e.message||'Misafir eklenemedi.');}
   finally{setBusy(false);}
 }
 if(!rows.length&&!canAddManual&&!open)return null;
 return <section className="panel epp-guest-manager">
   <div className="panelhead"><h3>Misafir davetleri</h3><button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)} disabled={!open&&!canInvite&&!canAddManual&&!invited.size}>{open?'Gizle':'Misafir Davet Et'}</button></div>
   <p className="muted">{remaining} boş yer · {invited.size} davet gönderildi</p>
   {open&&<>
     {rows.length>0&&<>
     <div className="epp-guest-list">{rows.map((p,index)=><label className="epp-guest-row" key={p.id}>
       <span className="epp-guest-rank">{index+1}.</span><span className="epp-guest-name"><strong>{p.first_name} {p.last_name}</strong><small>{invited.has(p.id)?'Davet edildi':!p.auth_user_id?'Hesap eşleşmemiş':'Davet bekliyor'}</small></span>
       <input type="checkbox" aria-label={p.first_name+' '+p.last_name+' davet et'} checked={invited.has(p.id)||chosen.includes(p.id)} disabled={invited.has(p.id)||!p.auth_user_id||!canInvite||loading||busy} onChange={e=>setSelected(prev=>e.target.checked?[...prev,p.id]:prev.filter(id=>id!==p.id))}/>
     </label>)}</div>
     <button type="button" className="primary" disabled={!canInvite||loading||busy||!chosen.length} onClick={send}>{busy?'Gönderiliyor…':chosen.length+' kişiye davet gönder'}</button>
     <p className="muted">Davet, bu maçın anketini açar; yer ayırmaz. İlk dolan kontenjan geçerlidir.</p>
     </>}
     <div className="actions" style={{alignItems:'end',flexWrap:'wrap'}}>
       <label style={{flex:'1 1 180px'}}>Kayıtsız misafir – ad soyad
         <input type="text" placeholder="Ad soyad yaz" maxLength={120} value={manualName} disabled={!canAddManual||loading||busy} onChange={e=>setManualName(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();addManualGuest();}}}/>
       </label>
       <button type="button" className="primary" disabled={!canAddManual||loading||busy||name.length<2||name.length>120} onClick={addManualGuest}>{busy?'İşleniyor…':'Misafir ekle'}</button>
     </div>
     <p className="muted">Hesabı olmayan, katılımı onaylanmış misafirleri ekle. Kontenjana dahil edilir; telefon bildirimi gönderilmez.</p>
   </>}
   {message&&<p role="status">{message}</p>}
 </section>;
}

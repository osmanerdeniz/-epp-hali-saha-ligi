import React,{useState} from 'react';
export function LeagueControls({workspace}){
 const [open,setOpen]=useState(false),[name,setName]=useState(''),[short,setShort]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 if(!workspace?.rows)return null;
 const canCreate=workspace.canCreate===true;
 if(workspace.rows.length<2&&!canCreate)return null;
 async function submit(event){
  event.preventDefault();if(busy||!canCreate||!name.trim()||!short.trim())return;
  setBusy(true);setMessage('');
  try{await workspace.onCreate(name,short);setOpen(false);setName('');setShort('');}catch(err){setMessage(err.message||'Lig oluşturulamadı.');}finally{setBusy(false);}
 }
 return <section className="epp-league-controls" data-no-page-swipe>
  <div className="epp-league-controls-row">
   {workspace.rows.length>1&&<label htmlFor="epp-league-select">Liglerim<select id="epp-league-select" value={workspace.selected||''} disabled={busy||workspace.pending} onChange={e=>void workspace.onSelect(e.target.value)}>{workspace.rows.map(row=><option key={row.league_id} value={row.league_id}>{row.league_name}</option>)}</select></label>}
   {canCreate&&<button type="button" className="primary" disabled={busy||workspace.pending} aria-expanded={open} onClick={()=>{setOpen(v=>!v);setMessage('');}}>+ Yeni Lig</button>}
  </div>
  {open&&canCreate&&<form className="epp-new-league-form" onSubmit={submit}>
   <h3>Yeni lig oluştur</h3><p>Yeni lig boş olarak oluşturulur. Mevcut liglerinin kayıtları değişmez.</p>
   <label>Lig adı<input required maxLength={60} value={name} disabled={busy} onChange={e=>setName(e.target.value)} placeholder="Örn. Hafta Sonu Halı Saha Ligi"/></label>
   <label>Kısa ad<input required maxLength={20} value={short} disabled={busy} onChange={e=>setShort(e.target.value)} placeholder="Örn. HSH"/></label>
   {message&&<p role="alert" className="notice">{message}</p>}
   <div className="actions"><button type="button" disabled={busy} onClick={()=>setOpen(false)}>Vazgeç</button><button type="submit" className="primary" disabled={busy||!name.trim()||!short.trim()}>{busy?'Oluşturuluyor…':'Ligi oluştur'}</button></div>
  </form>}
 </section>;
}

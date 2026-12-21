import React,{useState,useEffect,useRef,useCallback} from 'react';
import {createPortal} from 'react-dom';
import {supabase} from './supabase';

const PAGE=30,MAX=400;
const authorName=row=>row.author?[row.author.first_name,row.author.last_name].filter(Boolean).join(' ')||'Lig üyesi':'Lig üyesi';
const dateTime=ts=>new Date(ts).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
const fieldList='id,body,created_at,author_player_id,author:players!match_comments_author_player_id_fkey(first_name,last_name)';

export default function MatchComments({match,session,playerId,isAdmin=false,active=true,onDetails}){
 const [open,setOpen]=useState(false),[limit,setLimit]=useState(PAGE),[rows,setRows]=useState(null),[more,setMore]=useState(false),[loading,setLoading]=useState(false),[loadError,setLoadError]=useState(''),[text,setText]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const dialog=useRef(null),trigger=useRef(null),request=useRef(0),abort=useRef(null),busyRef=useRef(false);
 const userId=session?.user?.id,matchId=match.id,canWrite=Boolean(userId&&(playerId||isAdmin));
 const load=useCallback(async()=>{
  if(!userId||!active)return;
  const seq=++request.current;abort.current?.abort();
  const controller=new AbortController();abort.current=controller;
  setLoading(true);
  const deadline=setTimeout(()=>controller.abort(),10000);
  try{
   const count=open?limit:1;
   const {data,error}=await supabase.from('match_comments').select(fieldList).eq('match_id',matchId).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(count+(open?1:0)).abortSignal(controller.signal);
   if(error)throw error;
   if(seq===request.current){setRows((data||[]).slice(0,count));setMore(open&&(data||[]).length>count);setLoadError('');}
  }catch(e){if(seq===request.current)setLoadError('Yorumlar alınamadı. Tekrar dene.');}
  finally{clearTimeout(deadline);if(seq===request.current)setLoading(false);}
 },[userId,matchId,active,open,limit]);
 useEffect(()=>{
  void load();
  const refresh=()=>{if(!document.hidden)void load();};
  const timer=setInterval(refresh,15000);
  document.addEventListener('visibilitychange',refresh);
  return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);++request.current;abort.current?.abort();};
 },[load]);
 useEffect(()=>{
  if(!open)return;
  const element=dialog.current;
  if(element&&!element.open)element.showModal();
  return()=>{if(element?.open)element.close();};
 },[open]);
 function show(){setMessage('');setLimit(PAGE);setOpen(true);}
 function close(){if(busyRef.current)return;setOpen(false);trigger.current?.focus({preventScroll:true});}
 async function post(event){
  event.preventDefault();
  const body=text.trim();
  if(!canWrite||busyRef.current||!body||body.length>MAX)return;
  busyRef.current=true;setBusy(true);setMessage('');
  try{
    const {error}=await supabase.from('match_comments').insert({match_id:matchId,author_player_id:playerId||null,body});
    if(error)throw error;
    setText('');setMessage('Yorum gönderildi.');await load();
  }catch(e){setMessage('Yorum gönderilemedi. Tekrar dene.');}
  finally{busyRef.current=false;setBusy(false);}
 }
 async function remove(id){
  if(busyRef.current||!window.confirm('Bu yorum silinsin mi?'))return;
  busyRef.current=true;setBusy(true);setMessage('');
  try{
    const {data,error}=await supabase.from('match_comments').delete().eq('match_id',matchId).eq('id',id).select('id');
    if(error||!data?.length)throw error||new Error('Yorum silinemedi.');
    setMessage('Yorum silindi.');await load();
  }catch(e){setMessage('Yorum silinemedi. Tekrar dene.');}
  finally{busyRef.current=false;setBusy(false);}
 }
 const latest=rows?.[0];
 return <>
  <div className="epp-match-footer">
   <button type="button" className="epp-comments-trigger" ref={trigger} aria-haspopup="dialog" onClick={show}>Yorumlar</button>
   <span className="epp-last-comment" title={latest?authorName(latest)+': '+latest.body:undefined}>
    {latest?<><strong>{authorName(latest)}:</strong> {latest.body}</>:loadError?'Yorumlar alınamadı':rows?'Henüz yorum yok':'Yorumlar yükleniyor…'}
   </span>
   {onDetails&&<button type="button" className="epp-match-details-trigger" onClick={onDetails}>Maç detayları</button>}
  </div>
  {open&&createPortal(<dialog className="epp-comment-dialog" ref={dialog} aria-label="Maç yorumları" onCancel={e=>{e.preventDefault();close();}}>
    <header className="epp-comment-dialog-head"><div><h3>Maç yorumları</h3><small>{match.team_a_name||'A Takımı'} – {match.team_b_name||'B Takımı'}</small></div><button type="button" onClick={close} disabled={busy} aria-label="Yorumları kapat">Kapat ✕</button></header>
    {canWrite?<form className="epp-comment-form" onSubmit={post}>
     <label>Yorum yaz<textarea value={text} maxLength={MAX} rows={3} placeholder="Maç hakkındaki yorumun…" disabled={busy} onChange={e=>setText(e.target.value)} required/></label>
     <div><small>{text.length}/{MAX} · Uygunsuz kelimeler otomatik maskelenir.</small><button type="submit" className="primary" disabled={busy||!text.trim()}>{busy?'İşleniyor…':'Gönder'}</button></div>
    </form>:<p>Yorum yazmak için aktif oyuncu hesabı gerekli.</p>}
    {message&&<p className="epp-comment-status" role="status">{message}</p>}
    {loadError&&<p role="alert" className="epp-comment-status">{loadError} <button type="button" disabled={loading} onClick={load}>Yenile</button></p>}
    <div className="epp-comment-list" aria-busy={loading}>
     {!rows&&!loadError?<p>Yorumlar yükleniyor…</p>:rows?.length===0&&!loadError?<p>Henüz yorum yazılmamış.</p>:rows?.map(row=><article className="epp-comment-item" key={row.id}>
       <div className="epp-comment-meta"><strong>{authorName(row)}</strong><time dateTime={row.created_at}>{dateTime(row.created_at)}</time>{(isAdmin||Boolean(playerId&&row.author_player_id===playerId))&&<button type="button" disabled={busy} onClick={()=>remove(row.id)} aria-label="Yorumu sil">Sil</button>}</div>
       <p>{row.body}</p>
     </article>)}
     {more&&<button type="button" disabled={loading} onClick={()=>setLimit(n=>n+PAGE)}>Daha eski yorumlar</button>}
    </div>
  </dialog>,document.body)}
 </>;
}

import React,{useEffect,useState} from 'react';
import {supabase} from './supabase';
import {Portrait} from './RankingPodium';

function useMvp(matchId,session,active=true){
 const [state,setState]=useState(null),[error,setError]=useState('');
 useEffect(()=>{
  let live=true,pending=false;
  setState(null);setError('');
  if(!matchId||!session?.user?.id||!active)return;
  async function load(){
   if(pending)return;
   pending=true;
   try{const {data,error}=await supabase.rpc('get_match_mvp',{p_match_id:matchId});if(error)throw error;if(live){setState({id:matchId,data});setError('');}}
   catch(e){if(live)setError(e.message);}
   finally{pending=false;}
  }
  void load();const timer=setInterval(()=>{if(!document.hidden)void load();},15000);
  return()=>{live=false;clearInterval(timer);};
 },[matchId,session?.user?.id,active]);
 return {data:state?.id===matchId?state.data:null,error,setData:data=>setState({id:matchId,data})};
}
const dateText=value=>value?new Date(value).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}):'';
function Trophy(){return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3h8v6a4 4 0 0 1-8 0V3ZM8 5H4v2a5 5 0 0 0 5 5M16 5h4v2a5 5 0 0 1-5 5M12 13v6M8 21h8M9 19h6"/></svg>}
function VoteStatus({data}){
 return <><p className="epp-mvp-progress"><strong>{data.total_votes}/{data.eligible_count}</strong> oy kullanıldı</p>
 {!data.closed&&<><progress value={data.total_votes} max={Math.max(1,data.eligible_count)} aria-label="Kullanılan oylar"/><small>Oylama: {dateText(data.deadline)} tarihine kadar veya herkes oy kullanana kadar.</small></>}</>;
}
function WinnerCelebration(){
 return <span className="epp-mvp-celebration" aria-hidden="true">
  {Array.from({length:10},(_,i)=><i key={i} style={{'--i':i,'--x':(i%2===0?1:-1)*(18+Math.floor(i/2)*13)+'px','--y':(-12-(i%3)*12)+'px','--confetti-color':['#ffe49a','#e2ab42','#fff7d3','#a3edaa'][i%4]}}>{i%3===0?'✦':'▰'}</i>)}
 </span>;
}
function Winners({data,session,match,celebrate=false}){
 return <div className="epp-mvp-winners">{data.winners.map(p=><div className={'epp-mvp-winner'+(celebrate?' is-celebrated':'')} key={p.player_id}><div className="epp-mvp-photo"><Portrait playerId={p.player_id} userId={session?.user?.id} name={p.name}/></div><div><div className="epp-mvp-name"><strong>{p.name}</strong>{celebrate&&<WinnerCelebration/>}</div><small>{p.team==='A'?match?.team_a_name:match?.team_b_name}</small><b>{p.votes} oy</b></div></div>)}</div>;
}
export function MvpVote({match,session}){
 const {data,error,setData}=useMvp(match?.id,session);
 const [choice,setChoice]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [ownName,setOwnName]=useState('');
 const selected=data?.candidates?.find(c=>c.player_id===choice);
 async function vote(){
  if(!selected||busy||!data?.can_vote||!window.confirm(selected.name+' için Maçın Oyuncusu oyu verilsin mi? Oy sonradan değiştirilemez.'))return;
  setBusy(true);setMessage('');
  try{const {data:next,error}=await supabase.rpc('cast_match_mvp_vote',{p_match_id:match.id,p_candidate_id:choice});if(error)throw error;setOwnName(selected.name);setData(next);setChoice('');setMessage('Oyun kaydedildi.');}
  catch(e){setMessage(e.message);}
  finally{setBusy(false);}
 }
 if(error&&!data)return <p role="status">Maçın oyuncusu bilgisi alınamadı: {error}</p>;
 if(!data)return <p>Maçın oyuncusu oylaması yükleniyor…</p>;
 if(!data.visible)return null;
 return <section className="epp-mvp-card"><h3><Trophy/> Maçın Oyuncusu</h3><VoteStatus data={data}/>
 {data.closed?(data.winners.length?<Winners data={data} session={session} match={match}/>:<p>Oylama tamamlandı; oy kullanılmadı.</p>):
 data.own_vote?<p className="notice">Oyun kaydedildi.{ownName?' '+ownName:''}</p>:
 data.can_vote?<><p>Maçta en iyi performans gösteren oyuncuyu seç. Yalnızca bir oy kullanabilirsin.</p>
 <div className="epp-mvp-choice"><label>Oyuncu seçimi<select value={choice} onChange={e=>setChoice(e.target.value)} disabled={busy}><option value="">Oyuncu seç</option>{data.candidates.map(c=><option key={c.player_id} value={c.player_id}>{c.name} · {c.team==='A'?match.team_a_name:match.team_b_name}</option>)}</select></label>{selected&&<div className="epp-mvp-photo"><Portrait key={choice} playerId={choice} userId={session?.user?.id} name={selected.name}/></div>}</div>
 <button type="button" className="primary" disabled={!selected||busy} onClick={vote}>{busy?'Kaydediliyor…':'Oyumu kaydet'}</button></>:<p>Bu maçta oy kullanma hakkın yok.</p>}
 {message&&<p role="status">{message}</p>}
 </section>;
}
export function MvpResult({match,session,active,onVote}){
 const {data,error}=useMvp(match?.id,session,active);
 if(!data?.visible)return error?<p className="epp-result-message">Maçın oyuncusu bilgisi alınamadı.</p>:null;
 return <section className="epp-mvp-card epp-mvp-result"><h3><Trophy/> {data.closed&&data.winners.length>1?'Maçın Oyuncuları':'Maçın Oyuncusu'}</h3>
 {data.closed?(data.winners.length?<Winners data={data} session={session} match={match} celebrate/>:<p>Oylama tamamlandı; oy kullanılmadı.</p>):<><VoteStatus data={data}/><p>Sonuç, oylama tamamlandığında açıklanacak.</p>{data.can_vote&&onVote&&<button type="button" onClick={onVote}>Oyunu kullan</button>}</>}
 </section>;
}

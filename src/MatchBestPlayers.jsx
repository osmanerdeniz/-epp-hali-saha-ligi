import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Portrait} from './RankingPodium';
import {loadBoard} from './MatchPerformanceBoard';
import {selectMatchBestPlayers,formatBestScore,canPublishMatchBest,minimumBestEvaluations} from './matchBestPlayers.mjs';

function MatchBestDialog({match,session,published,onClose}){
 const dialog=useRef(null);
 const [result,setResult]=useState(null),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 const userId=session?.user?.id;
 useEffect(()=>{
  const element=dialog.current;
  if(element&&!element.open)element.showModal();
  return()=>{if(element?.open)element.close();};
 },[]);
 useEffect(()=>{
  if(!published||!match?.id||!userId){setResult(null);setError(false);return;}
  let alive=true,running=false,controller;
  async function load(){
   if(!alive||running||document.hidden)return;
   running=true;controller=new AbortController();
   const timer=setTimeout(()=>controller.abort(),10000);
   try{
    const next=selectMatchBestPlayers(await loadBoard(match.id,controller.signal));
    if(alive){setResult(next);setError(false);}
   }catch{if(alive)setError(true);}
   finally{clearTimeout(timer);running=false;}
  }
  void load();
  const refresh=window.setInterval(load,45000);
  document.addEventListener('visibilitychange',load);
  return()=>{alive=false;controller?.abort();window.clearInterval(refresh);document.removeEventListener('visibilitychange',load);};
 },[match?.id,userId,retry,published]);
 return createPortal(<dialog ref={dialog} className="epp-best-dialog" aria-label="Maçın En İyileri" onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===dialog.current)onClose();}}>
  <div className="epp-best-dialog-inner">
   <header className="epp-best-dialog-head"><div><h3>Maçın En İyileri</h3><small>{match.match_date?.split('-').reverse().join('.')} · {match.team_a_name||'A Takımı'} {match.score_a} – {match.score_b} {match.team_b_name||'B Takımı'}</small></div><button type="button" autoFocus aria-label="Maçın En İyileri ekranını kapat" onClick={onClose}>×</button></header>
   {!published?<p className="epp-best-message" role="status">Maçın En İyileri, Maçın Oyuncusu oylaması sonuçlandığında açıklanacak.</p>:<>
   {error&&<p className="epp-best-message" role="status">{result?'Son alınan sonuçlar gösteriliyor.':'Maç değerlendirmeleri alınamadı.'} <button type="button" onClick={()=>setRetry(n=>n+1)}>Tekrar dene</button></p>}
   {!result&&!error&&<p className="epp-best-message" role="status">Maçın en iyileri hesaplanıyor…</p>}
   {result?.status==='formation_missing'&&<p className="epp-best-message" role="status">Geçerli maç dizilişi kayıtlı olmadığı için mevkiler belirlenemedi.</p>}
   {result?.status==='ready'&&<>
    <p className="epp-best-method">Bu maçın performans ortalamaları · En az {minimumBestEvaluations} değerlendirme · Yeni puanlarla güncellenir.</p>
    <div className="epp-best-categories">{result.categories.map(category=><section className="epp-best-category" key={category.role} aria-label={category.label}>
     <h4>{category.label}</h4>
     {!category.winners.length?<p className="epp-best-message">Henüz en az {minimumBestEvaluations} değerlendirme alan oyuncu yok.</p>:category.winners.map(winner=><article key={winner.player_id} className="epp-best-player">
      <div className="epp-best-photo"><Portrait playerId={winner.player_id} userId={userId} name={winner.name}/></div>
      <div className="epp-best-name"><strong>{winner.name}</strong><small>{winner.team==='A'?(match.team_a_name||'A Takımı'):(match.team_b_name||'B Takımı')} · {winner.count} değerlendirme</small></div>
      <div className="epp-best-score"><strong>{formatBestScore(winner.score)}</strong><small>/ 10</small></div>
     </article>)}
    </section>)}</div>
   </>}
   </>}
  </div>
 </dialog>,document.body);
}
export function MatchBestButton({match,session,mvpData}){
 const [open,setOpen]=useState(false),trigger=useRef(null);
 function close(){setOpen(false);window.requestAnimationFrame(()=>trigger.current?.focus());}
 if(match?.status!=='completed'||!session?.user?.id)return null;
 return <><button ref={trigger} type="button" className="epp-mvp-best-trigger" aria-haspopup="dialog" onClick={()=>setOpen(true)}>Maçın En İyileri</button>{open&&<MatchBestDialog key={match.id+':'+session.user.id} match={match} session={session} published={canPublishMatchBest(mvpData)} onClose={close}/>}</>;
}

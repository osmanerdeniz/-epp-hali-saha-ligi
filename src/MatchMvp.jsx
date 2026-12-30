import React,{useEffect,useRef,useState} from 'react';
import {supabase,readViewSnapshot,writeViewSnapshot,viewSnapshotGeneration} from './supabase';
import {Portrait} from './RankingPodium';
import {MatchBestButton} from './MatchBestPlayers';

export function useMvp(matchId,session,active=true,homeDisplay=false){
 const userId=session?.user?.id;
 const cacheKey='home-final-mvp:'+matchId;
 const cachedState=()=>{
  const data=homeDisplay&&matchId?readViewSnapshot(userId,cacheKey):null;
  return data?{id:matchId,userId,data,error:''}:null;
 };
 const [state,setState]=useState(cachedState);
 useEffect(()=>{
  let live=true,pending=false,controller;
  setState(cachedState());
  if(!matchId||!userId||!active)return;
  const generation=viewSnapshotGeneration();
  async function load(){
   if(pending)return;
   pending=true;
   controller=new AbortController();
   const deadline=setTimeout(()=>controller?.abort(),10000);
   try{
    const {data,error}=await supabase.rpc('get_match_mvp',{p_match_id:matchId}).abortSignal(controller.signal);
    if(error)throw error;
    if(live){
     setState({id:matchId,userId,data,error:''});
     // Only finalized read-only winner display is cached. Eligibility,
     // open votes and interactive reaction state always come from the server.
     if(homeDisplay){
      const finalResult=data?.visible&&data?.closed&&Array.isArray(data.winners)?{
       visible:true,closed:true,closed_reason:data.closed_reason,winners:data.winners.map(({player_id,name,team,votes})=>({player_id,name,team,votes}))
      }:null;
      writeViewSnapshot(userId,cacheKey,finalResult,generation);
     }
    }
   }catch(e){
    if(live)setState(previous=>({id:matchId,userId,data:previous?.id===matchId&&previous.userId===userId?previous.data:null,error:e?.message||'Maçın oyuncusu bilgisi alınamadı.'}));
   }finally{clearTimeout(deadline);pending=false;controller=null;}
  }
  void load();
  const timer=setInterval(()=>{if(!document.hidden)void load();},15000);
  return()=>{live=false;clearInterval(timer);controller?.abort();};
 },[matchId,userId,active,homeDisplay]);
 const current=state?.id===matchId&&state?.userId===userId?state:null;
 return {data:current?.data??null,error:current?.error||'',settled:Boolean(current),setData:data=>setState({id:matchId,userId,data,error:''})};
}
const dateText=value=>value?new Date(value).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}):'';
function Trophy(){return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M8 3h8v6a4 4 0 0 1-8 0V3ZM8 5H4v2a5 5 0 0 0 5 5M16 5h4v2a5 5 0 0 1-5 5M12 13v6M8 21h8M9 19h6"/></svg>}
function MvpHeading({match,session,mvpData,multiple=false}){
 return <div className="epp-mvp-heading"><h3><Trophy/> {multiple?'Maçın Oyuncuları':'Maçın Oyuncusu'}</h3><MatchBestButton key={match?.id+':'+session?.user?.id} match={match} session={session} mvpData={mvpData}/></div>;
}
function VoteStatus({data}){
 return <><p className="epp-mvp-progress"><strong>{data.total_votes}/{data.eligible_count}</strong> oy kullanıldı</p>
 {!data.closed&&<><progress value={data.total_votes} max={Math.max(1,data.eligible_count)} aria-label="Kullanılan oylar"/><small>Oylama: {dateText(data.deadline)} tarihine kadar veya sonuç kesinleşene kadar.</small></>}</>;
}
function ClinchedNotice({data}){
 return data.closed_reason==='clinched'?<p className="notice" role="status">Sonuç matematiksel olarak kesinleşti.</p>:null;
}
function WinnerCelebration(){
 return <span className="epp-mvp-celebration" aria-hidden="true">
  {Array.from({length:10},(_,i)=><i key={i} style={{'--i':i,'--x':(i%2===0?1:-1)*(18+Math.floor(i/2)*13)+'px','--y':(-12-(i%3)*12)+'px','--confetti-color':['#ffe49a','#e2ab42','#fff7d3','#a3edaa'][i%4]}}>{i%3===0?'✦':'▰'}</i>)}
 </span>;
}
const reactionOptions=[
 {key:'clap',emoji:'👏',label:'Tebrikler'},
 {key:'fire',emoji:'🔥',label:'Müthiş performans'},
 {key:'star',emoji:'⭐',label:'Yıldız'},
 {key:'trophy',emoji:'🏆',label:'Şampiyon'},
 {key:'strong',emoji:'💪',label:'Helal olsun'}
];

function useMvpReactions(matchId,userId){
 const [snapshot,setSnapshot]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const requestId=useRef(0),busyRef=useRef(false),refreshRef=useRef(null);
 useEffect(()=>{
  let live=true,reading=false;
  ++requestId.current;
  busyRef.current=false;setBusy(false);setSnapshot(null);setError('');
  if(!matchId||!userId)return;
  async function load(){
   if(!live||reading||busyRef.current)return;
   reading=true;const request=++requestId.current;
   try{
    const {data,error}=await supabase.rpc('get_match_mvp_reactions',{p_match_id:matchId});
    if(error)throw error;
    if(live&&request===requestId.current){setSnapshot(data);setError('');}
   }catch{
    if(live&&request===requestId.current)setError('Tebrikler alınamadı. Tekrar dene.');
   }finally{reading=false;}
  }
  refreshRef.current=load;void load();
  const timer=setInterval(()=>{if(!document.hidden)void load();},15000);
  const onVisible=()=>{if(!document.hidden)void load();};
  document.addEventListener('visibilitychange',onVisible);
  return()=>{live=false;++requestId.current;refreshRef.current=null;clearInterval(timer);document.removeEventListener('visibilitychange',onVisible);};
 },[matchId,userId]);
 async function choose(winnerId,key){
  if(busyRef.current||!snapshot?.visible||!snapshot?.can_react)return;
  const winner=snapshot.winners.find(w=>w.player_id===winnerId);
  if(!winner)return;
  const reaction=winner.own_reaction===key?null:key;
  const request=++requestId.current;
  busyRef.current=true;setBusy(true);setError('');
  try{
   const {data,error}=await supabase.rpc('set_match_mvp_reaction',{p_match_id:matchId,p_winner_id:winnerId,p_reaction:reaction});
   if(error)throw error;
   if(request===requestId.current)setSnapshot(data);
  }catch{
   if(request===requestId.current)setError('Tebrik kaydedilemedi. Tekrar dene.');
  }finally{
   if(request===requestId.current){busyRef.current=false;setBusy(false);}
  }
 }
 return {snapshot,busy,error,choose,retry:()=>refreshRef.current?.()};
}

function WinnerReactions({winner,reactions}){
 const {snapshot,busy,error,choose,retry}=reactions;
 const [openReaction,setOpenReaction]=useState(null);
 const result=snapshot?.winners?.find(w=>w.player_id===winner.player_id);
 const enabled=Boolean(snapshot?.can_react&&result&&!busy);
 const selectedOption=reactionOptions.find(option=>option.key===openReaction);
 const namesFor=key=>Array.isArray(result?.reactors?.[key])?result.reactors[key]:[];
 const names=namesFor(openReaction);
 const detailCount=Number(result?.counts?.[openReaction]||0);
 const namesAvailable=Boolean(result?.reactors);
 return <>
 <div className="epp-mvp-vote-line">
  <b className="epp-mvp-vote-count">{winner.votes} oy</b>
  <div className="epp-mvp-reactions" role="group" aria-label={winner.name+' için tebrikler'} aria-busy={busy}>
   {reactionOptions.map(({key,emoji,label})=>{
    const selected=result?.own_reaction===key;
    const count=result?Number(result.counts?.[key]||0):null;
    const reactorNames=namesFor(key);
    const tooltip=label+(count==null?'':': '+count)+(reactorNames.length?' — '+reactorNames.join(', '):count===0?' — Henüz tebrik yok':'');
    return <div key={key} className={'epp-mvp-reaction-pair'+(selected?' is-selected':'')}>
     <button type="button" className={'epp-mvp-reaction epp-mvp-reaction-action'+(selected?' is-selected':'')}
      aria-pressed={selected} disabled={!enabled}
      aria-label={label+(selected?' — kaldır':' — tebrik et')}
      title={tooltip+(selected?' · Kaldır':' · Tebrik et')} onClick={()=>choose(winner.player_id,key)}>
      <span className="epp-mvp-reaction-emoji" aria-hidden="true">{emoji}</span>
     </button>
     <button type="button" className={'epp-mvp-reaction epp-mvp-reaction-people'+(selected?' is-selected':'')+(openReaction===key?' is-open':'')}
      disabled={!result} aria-expanded={openReaction===key}
      aria-label={label+': '+(count??'–')+' — tebrik edenleri göster'}
      title={tooltip+' · İsimleri göster'}
      onClick={()=>setOpenReaction(previous=>previous===key?null:key)}>
      <span className="epp-mvp-reaction-count">{count??'–'}</span>
     </button>
    </div>;
   })}
   {error&&<button type="button" className="epp-mvp-reaction epp-mvp-retry" title={error} aria-label={error} onClick={retry}>↻</button>}
  </div>
  <span className="epp-mvp-reaction-status" role="status">{error|| (busy?'Tebrik kaydediliyor.':'')}</span>
 </div>
 {selectedOption&&<div className="epp-mvp-reactors" role="region" aria-label={selectedOption.label+' — Tebrik edenler'}>
  <div className="epp-mvp-reactors-header">
   <strong>{selectedOption.emoji} {selectedOption.label} ({detailCount})</strong>
   <button type="button" className="epp-mvp-reactors-close" aria-label="Tebrik edenleri kapat" onClick={()=>setOpenReaction(null)}>✕</button>
  </div>
  {!namesAvailable?<small>İsimler henüz yüklenemedi.</small>:names.length===0?<small>Henüz bu tepkiyi veren yok.</small>:
   <ul>{names.map((name,index)=><li key={index}>{name}</li>)}</ul>}
 </div>}
 </>;
}
function Winners({data,session,match,celebrate=false}){
 const reactions=useMvpReactions(match?.id,session?.user?.id);
 return <div className="epp-mvp-winners">{data.winners.map(p=><div className={'epp-mvp-winner'+(celebrate?' is-celebrated':'')} key={p.player_id}><div className="epp-mvp-photo"><Portrait playerId={p.player_id} userId={session?.user?.id} name={p.name}/></div><div className="epp-mvp-winner-main"><div className="epp-mvp-name"><strong>{p.name}</strong>{celebrate&&<WinnerCelebration/>}</div><small>{p.team==='A'?match?.team_a_name:match?.team_b_name}</small><WinnerReactions winner={p} reactions={reactions}/></div></div>)}</div>;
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
 return <section className="epp-mvp-card"><MvpHeading match={match} session={session} mvpData={data}/><VoteStatus data={data}/><ClinchedNotice data={data}/>
 {data.closed?(data.winners.length?<Winners key={match?.id+':'+session?.user?.id} data={data} session={session} match={match}/>:<p>Oylama tamamlandı; oy kullanılmadı.</p>):
 data.own_vote?<p className="notice">Oyun kaydedildi.{ownName?' '+ownName:''}</p>:
 data.can_vote?<><p>Maçta en iyi performans gösteren oyuncuyu seç. Yalnızca bir oy kullanabilirsin.</p>
 <div className="epp-mvp-choice"><label>Oyuncu seçimi<select value={choice} onChange={e=>setChoice(e.target.value)} disabled={busy}><option value="">Oyuncu seç</option>{data.candidates.map(c=><option key={c.player_id} value={c.player_id}>{c.name} · {c.team==='A'?match.team_a_name:match.team_b_name}</option>)}</select></label>{selected&&<div className="epp-mvp-photo"><Portrait key={choice} playerId={choice} userId={session?.user?.id} name={selected.name}/></div>}</div>
 <button type="button" className="primary" disabled={!selected||busy} onClick={vote}>{busy?'Kaydediliyor…':'Oyumu kaydet'}</button></>:<p>Bu maçta oy kullanma hakkın yok.</p>}
 {message&&<p role="status">{message}</p>}
 </section>;
}
export function MvpResult({match,session,data,error,settled,onVote}){
 const pending=!settled;
 return <section className="epp-mvp-card epp-mvp-result" aria-busy={pending}>
  <MvpHeading match={match} session={session} mvpData={data} multiple={Boolean(data?.visible&&data.closed&&data.winners.length>1)}/>
  <div className="epp-mvp-result-body">
   {pending?<div className="epp-mvp-winner epp-mvp-loading" role="status">
    <div className="epp-mvp-photo epp-mvp-loading-avatar" aria-hidden="true"/>
    <div className="epp-mvp-winner-main"><span className="epp-mvp-loading-line" aria-hidden="true"/><small>Sonuç yükleniyor…</small><span className="epp-mvp-loading-line is-short" aria-hidden="true"/></div>
   </div>:!data?.visible?<p className="epp-mvp-empty-state" role={error?'status':undefined}>{error?'Maçın oyuncusu bilgisi alınamadı.':'Bu maç için henüz gösterilecek bir sonuç yok.'}</p>:
    data.closed?(data.winners.length?<><ClinchedNotice data={data}/><Winners key={match?.id+':'+session?.user?.id} data={data} session={session} match={match} celebrate/></>:<p>Oylama tamamlandı; oy kullanılmadı.</p>):<><VoteStatus data={data}/><p>Sonuç, oylama tamamlandığında açıklanacak.</p>{data.can_vote&&onVote&&<button type="button" onClick={onVote}>Oyunu kullan</button>}</>}
  </div>
 </section>;
}

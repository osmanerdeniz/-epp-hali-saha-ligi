import {useBrand} from './Brand';
import React,{useEffect,useState} from 'react';
import {supabase,readViewSnapshot,writeViewSnapshot,viewSnapshotGeneration} from './supabase';
import MatchPromo,{Crest} from './MatchPromo';
import { MvpResult, useMvp } from './MatchMvp';
import MatchPerformanceBoard from './MatchPerformanceBoard';
import MatchComments from './MatchComments';
import {selectMatchdayDisplay} from './matchdayDisplay.mjs';

function checked(r){if(r.error)throw r.error;return r.data;}
const matchKey=m=>m?m.match_date+'T'+(m.start_time||'00:00'):'';
function dateString(){return new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Istanbul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());}
function weekStart(day){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-((d.getUTCDay()+6)%7));return d.toISOString().slice(0,10);}
function useLiveMatchData(match,session,active,resultMode,pollId){
 const id=match?.id,userId=session?.user?.id;
 const requestedPollId=pollId||null;
 const cacheKey='home-completed-match:'+id;
 const readCached=()=>resultMode&&id?readViewSnapshot(userId,cacheKey):null;
 const [state,setState]=useState(readCached);
 useEffect(()=>{
  let alive=true,running=false,controller;
  setState(readCached());
  if(!id||!userId||!active)return;
  const generation=viewSnapshotGeneration();
  async function load(){
   if(running)return;
   running=true;
   controller=new AbortController();
   const deadline=setTimeout(()=>controller?.abort(),10000);
   try{
    const requests=[
     supabase.from('match_players').select('player_id,team,attendance_status,own_goal_count').eq('match_id',id),
     ...(resultMode?[
      supabase.from('match_goals').select('player_id,goal_count').eq('match_id',id),
      supabase.from('match_assists').select('player_id,assist_count').eq('match_id',id)
     ]:[
      supabase.from('match_formations').select('team_a,team_b,formation_a,formation_b').eq('match_id',id).maybeSingle(),
      ...(pollId?[supabase.from('weekly_poll_responses').select('player_id').eq('poll_id',pollId).eq('response','accepted')]:[])
     ])
    ];
    const [members,extra,third]=(await Promise.all(requests.map(request=>request.abortSignal(controller.signal)))).map(checked);
    let names={};
    if(resultMode){
     const ids=[...new Set([...(members||[]),...(extra||[]),...(third||[])].map(r=>r.player_id))];
     const people=ids.length?checked(await supabase.from('players').select('id,first_name,last_name').in('id',ids).abortSignal(controller.signal)):[];
     names=Object.fromEntries((people||[]).map(p=>[p.id,[p.first_name,p.last_name].filter(Boolean).join(' ')]));
    }
    if(alive){
     const snapshot={id,pollId:requestedPollId,members:members||[],extra,third,names};
     setState(snapshot);
     if(resultMode)writeViewSnapshot(userId,cacheKey,snapshot,generation);
    }
   }catch(error){if(alive)setState(previous=>previous?.id===id&&(resultMode||previous.pollId===requestedPollId)&&!previous.error?previous:{id,pollId:requestedPollId,error:error?.message||'Maç bilgileri alınamadı.'});}
   finally{clearTimeout(deadline);running=false;controller=null;}
  }
  void load();
  const timer=setInterval(()=>{if(!document.hidden)void load();},resultMode?45000:30000);
  const onFocus=()=>{if(!document.hidden)void load();};
  document.addEventListener('visibilitychange',onFocus);
  return()=>{alive=false;clearInterval(timer);controller?.abort();document.removeEventListener('visibilitychange',onFocus);};
 },[id,session?.user?.id,active,resultMode,pollId]);
 return state&&state.id===id&&(resultMode||state.pollId===requestedPollId)?state:null;
}
function MatchResult({match,data,session,playerId,isAdmin,active,onDetails}){
  const {brand}=useBrand();
 const [showRatings,setShowRatings]=useState(false);
 const a=match.team_a_name||'A Takımı',b=match.team_b_name||'B Takımı';
 const date=match.match_date?.split('-').reverse().join('.')||'';
 function entries(team){
  const ids=new Set((data?.members||[]).filter(m=>m.team===team).map(m=>m.player_id));
  const names=data?.names||{};
  const byPlayer=new Map();
  for(const [rows,key] of [[data?.extra,'goal_count'],[data?.third,'assist_count']]){
   for(const row of rows||[]){
    const count=Number(row[key]);
    if(!ids.has(row.player_id)||!(count>0))continue;
    const entry=byPlayer.get(row.player_id)||{player_id:row.player_id,name:names[row.player_id]||'Oyuncu',goal_count:0,assist_count:0};
    entry[key]+=count;
    byPlayer.set(row.player_id,entry);
   }
  }
  const regular=[...byPlayer.values()].sort((a,b)=>b.goal_count-a.goal_count||b.assist_count-a.assist_count||a.name.localeCompare(b.name,'tr'));
  const ownGoals=(data?.members||[]).filter(m=>m.team===(team==='A'?'B':'A')&&m.attendance_status==='attended'&&Number(m.own_goal_count)>0)
   .map(m=>({player_id:m.player_id,name:names[m.player_id]||'Oyuncu',goal_count:Number(m.own_goal_count),assist_count:0,ownGoal:true}))
   .sort((a,b)=>b.goal_count-a.goal_count||a.name.localeCompare(b.name,'tr'));
  return [...regular,...ownGoals];
 }
 function statCell(count,icon,label){
  return <span style={{display:'inline-flex',justifyContent:'flex-end',alignItems:'center',gap:'0.2em',whiteSpace:'nowrap',fontVariantNumeric:'tabular-nums'}}>
   {count>0&&<><span className="epp-result-stat-icon" role="img" aria-label={label} title={label}>{icon}</span><strong style={{minWidth:'1.2ch',textAlign:'right'}}>{count}</strong></>}
  </span>;
 }
 return <section className="epp-match-promo epp-match-result" aria-label="Maç sonucu">
  <div className="epp-promo-top"><span><img src={brand.logoUrl} alt=""/> {brand.mark} MATCHDAY</span><button type="button" className="epp-performance-trigger" aria-haspopup="dialog" onClick={()=>setShowRatings(true)}>Oyuncu puanlarını göster</button></div>
  <div className="epp-promo-screen epp-result-screen"><div className="epp-promo-lights" aria-hidden="true"/><div className="epp-promo-scene">
   <img className="epp-result-logo" src={brand.logoUrl} alt={brand.app_name}/>
   <div className="epp-promo-kicker">MAÇ TAMAMLANDI</div>
   <div className="epp-promo-duel epp-result-duel">
    <div className="epp-result-team-heading epp-result-side-a"><Crest team="A" name={a}/><h3>{a}</h3></div>
    <strong className="epp-result-score">{match.score_a} : {match.score_b}</strong>
    <div className="epp-result-team-heading epp-result-side-b"><Crest team="B" name={b}/><h3>{b}</h3></div>
    {data?.error?<p className="epp-result-inline-message" role="status">Gol ve asist bilgileri alınamadı.</p>:!data?<p className="epp-result-inline-message">Gol ve asist bilgileri yükleniyor…</p>:
     <div style={{display:'grid',gridColumn:'1 / -1',gridRow:2,gridTemplateColumns:'repeat(2,minmax(0,1fr))',alignItems:'start',width:'100%',margin:'0 auto',columnGap:'clamp(10px,3vw,28px)'}}>
      {['A','B'].map(team=><div className="epp-result-inline-stats" style={{gridRow:'auto',minWidth:0,textAlign:'left',width:'100%',maxWidth:290,justifySelf:'center',boxSizing:'border-box'}} key={team}>
       {entries(team).map(row=><div className="epp-result-stat" key={(row.ownGoal?'own-':'')+row.player_id} style={{display:'grid',gridTemplateColumns:'minmax(0,1fr) 2.8em 2.8em',alignItems:'center',columnGap:'clamp(5px,1.1vw,10px)'}}>
        <span className="epp-result-stat-name" style={{display:'flex',alignItems:'center',gap:'0.25em',minWidth:0,whiteSpace:'nowrap'}} title={row.name+(row.ownGoal?' (KK)':'')}><span style={{display:'block',minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{row.name}</span>{row.ownGoal&&<span style={{flex:'0 0 auto'}}>(KK)</span>}</span>
        {statCell(row.goal_count,'⚽',row.ownGoal?'Kendi kalesine gol':'Gol')}
        {statCell(row.assist_count,'👟','Asist')}
       </div>)}
      </div>)}
     </div>}
   </div>
   {data?.members?.some(m=>Number(m.own_goal_count)>0)&&<small className="muted">KK: Kendi kalesine gol</small>}
   <div className="epp-promo-when">{date} · {match.venues?.name||'Saha'}</div>
  </div></div>
  {showRatings&&<MatchPerformanceBoard match={match} session={session} matchStats={data} onClose={()=>setShowRatings(false)}/>}
  <MatchComments match={match} session={session} playerId={playerId} isAdmin={isAdmin} active={active} onDetails={onDetails}/>
 </section>;
}
export function CompletedMatchFeature({match,session,playerId,isAdmin,active=true,onDetails,onVote,matchData}){
 const liveData=useLiveMatchData(match,session,active&&!matchData,true);
 const mvp=useMvp(match?.id,session,active,true);
 return <>
  <MatchResult match={match} data={matchData||liveData} session={session} playerId={playerId} isAdmin={isAdmin} active={active} onDetails={onDetails}/>
  <MvpResult match={match} session={session} data={mvp.data} error={mvp.error} settled={mvp.settled} onVote={onVote}/>
 </>;
}
export default function MatchDayFeature({matches,polls,session,playerId,isAdmin,active,pausePromo=false,onDetails,onVote,children}){
  const {brand}=useBrand();
 const today=dateString(), week=weekStart(today);
 const last=[...matches].filter(m=>m.status==='completed'&&m.score_a!=null&&m.score_b!=null).sort((a,b)=>matchKey(b).localeCompare(matchKey(a)))[0];
 const next=[...matches].filter(m=>m.status==='planned'&&m.match_date>=today&&weekStart(m.match_date)===week&&(!last||matchKey(m)>matchKey(last))).sort((a,b)=>matchKey(a).localeCompare(matchKey(b)))[0];
 const poll=polls.find(p=>p.match_id===next?.id);
 const roster=useLiveMatchData(next,session,active,false,poll?.id);
 const display=selectMatchdayDisplay({next,last,roster,poll});
 // An unknown roster is not an unpublished promo. Wait for the current match
 // before rendering the previous result, so an old card cannot flash on launch.
 const lastResult=display==='result'&&<CompletedMatchFeature key={last.id} match={last} session={session} playerId={playerId} isAdmin={isAdmin} active={active} onDetails={onDetails} onVote={onVote}/>;
 let promotion=null;
 if(display==='promo'){
  const signature=roster.members.filter(m=>m.team==='A'||m.team==='B').map(m=>m.player_id+':'+m.team).sort().join('|')+JSON.stringify(roster.extra||null);
  promotion=<MatchPromo key={next.id+':'+session.user.id+':'+signature} match={next} session={session} playerId={playerId} isAdmin={isAdmin} active={active&&!pausePromo} onDetails={onDetails}/>;
 }else if(display==='pending'||display==='upcoming'){
  promotion=<section className="epp-match-promo"><div className="epp-promo-top"><span><img src={brand.logoUrl} alt=""/> {brand.mark} MATCHDAY</span><span>YENİ MAÇ</span></div><div className="epp-result-message" role="status">{display==='pending'?(roster?.error?'Yeni maç bilgileri alınamadı, yeniden deneniyor…':'Yeni maç bilgileri yükleniyor…'):'Yeni maç tanıtımı, kadrolar hazır olduğunda yayımlanacak.'}</div>{display==='upcoming'&&<MatchComments key={next.id} match={next} session={session} playerId={playerId} isAdmin={isAdmin} active={active} onDetails={onDetails}/>}</section>;
 }
 return <>{promotion}{lastResult}{children}</>;
}

import {useBrand} from './Brand';
import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';
import MatchComments from './MatchComments';
import {useLeagueId} from './LeagueScope';
import {loadBalanceProfiles, teamBalanceSummary, formationRowRole, formationRoleLabels, positionPower, formatStrength, teamStrengthText} from './teamBalance.mjs';
const duration=18;
const scenes=[{start:0,end:3},{start:3,end:6},{start:6,end:10},{start:10,end:14},{start:14,end:18}];
const styles=['1-3-2-1','1-2-3-1','1-3-1-2','1-2-2-2','1-1-3-2'];
function checked(r){if(r.error)throw r.error;return r.data;}
function sameIds(a,b){return Array.isArray(a)&&a.length===b.length&&new Set(a).size===a.length&&a.every(id=>b.includes(id));}
function sizes(n,style){
  if(n===7)return (styles.includes(style)?style:'1-3-2-1').split('-').map(Number);
  if(n===8)return [1,3,3,1];
  if(n<=4)return Array.from({length:n},()=>1);
  if(n===5)return [1,2,1,1];
  if(n===6)return [1,2,2,1];
  const attack=Math.max(1,Math.floor((n-1)/4)),defense=Math.ceil((n-1-attack)/2);
  return [1,defense,n-1-defense-attack,attack].filter(Boolean);
}
export function Crest({team,name}){
  const initial=(name||team).trim().split(/\s+/).map(s=>s[0]).slice(0,4).join('');
  return <svg viewBox="0 0 110 132" className={'epp-promo-crest team-'+team.toLowerCase()} aria-hidden="true">
    <path d="M55 3 105 23 97 78Q89 111 55 128 21 111 13 78L5 23Z" fill="var(--promo-team)" stroke="#eae8d5" strokeWidth="3"/>
    <path d="M55 12 95 29 88 76Q80 104 55 117 30 104 22 76L15 29Z" fill="#07121e" stroke="#c9b478" strokeWidth="1.5"/>
    <circle cx="55" cy="42" r="17" fill="#e6e9e4"/><path d="m55 32 10 7-4 11H49l-4-11Zm-17 3 8 4m19 0 7-4m-21 14-5 8m16-8 5 8" fill="#111c28" stroke="#111c28" strokeWidth="2"/>
    <path d="M13 64H97L93 88H17Z" fill="var(--promo-team)" stroke="#e3d4b4"/>
    <text x="55" y="81" textAnchor="middle" fill="#fff" fontSize="19" fontWeight="900">{initial.toLocaleUpperCase('tr-TR')}</text>
    <path d="m55 95 4 8 9 1-7 6 2 9-8-5-8 5 2-9-7-6 9-1Z" fill="#dbbe77"/>
  </svg>;
}
function Shirt({team,power}){
  return <svg viewBox="0 0 64 54" className={'epp-promo-shirt team-'+team.toLowerCase()+' has-power'} role="img" aria-label={'Mevki gücü: '+formatStrength(power)}>
    <path d="M22 4 7 10 1 26 13 32 17 25 17 50Q32 54 47 50V25L51 32 63 26 57 10 42 4 37 8H27Z" fill="var(--promo-team)" stroke="#f7f4e9" strokeWidth="1.5" strokeLinejoin="round"/>
    <path d="M22 4Q32 22 42 4M17 13V25M47 13V25M3 26 13 31M51 31 61 26" fill="none" stroke="#e9e9e9" strokeWidth="1.6"/>
    <path d="M23 16V48M40 16V48" stroke="#000" opacity=".19" strokeWidth="6"/>
    <text className="epp-jersey-power" x="32" y="35" textAnchor="middle" fontSize={formatStrength(power).length>4?12:14}>{formatStrength(power)}</text>
  </svg>;
}
function TeamRoster({team,name,roster,formation,profiles,summary,unavailable}){
  const list=roster||[], valid=sameIds(formation?.ids,list.map(p=>p.id)), ordered=valid?formation.ids.map(id=>list.find(p=>p.id===id)):list;
  let offset=0;
  const shape=valid?sizes(list.length,formation.style):[];
  const rows=shape.map((n,index)=>{const row=ordered.slice(offset,offset+n);offset+=n;return {row,role:formationRowRole(index,shape.length)};}).reverse();
  const shirt=(p,role)=><Shirt team={team} power={positionPower(profiles?.[p.id],role)}/>;
  return <div className={'epp-promo-roster team-'+team.toLowerCase()}>
    <div className="epp-promo-roster-heading"><Crest team={team} name={name}/><div><small>{valid?'TAKIM DİZİLİŞİ':'TAKIM KADROSU'}</small><h3>{name}</h3>{valid&&<p>{shape.join(' - ')}</p>}{list.length>0&&<p className="epp-promo-team-power">Ort. güç: <strong>{teamStrengthText(summary)}</strong></p>}</div></div>
    {valid&&list.length>0?<div className="epp-promo-pitch">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true" className="epp-promo-pitch-lines"><g fill="none" stroke="#e5f6dc" strokeWidth=".6"><rect x="3" y="3" width="94" height="94"/><path d="M3 50H97M30 3V18H70V3M30 97V82H70V97"/><ellipse cx="50" cy="50" rx="13" ry="10"/></g></svg>
      {rows.map(({row,role},i)=><div className="epp-promo-pitch-row" key={i} aria-label={formationRoleLabels[role]}>{row.map(p=><div className="epp-promo-player" key={p.id}>{shirt(p,role)}<span>{p.name}</span></div>)}</div>)}
    </div>:list.length?<div className="epp-promo-roster-list">{list.map(p=><div key={p.id}>{shirt(p,profiles?.[p.id]?.role)}<span>{p.name}</span></div>)}</div>:<p className="epp-promo-empty">{unavailable?'Kadro bilgisi alınamadı.':'Kadro henüz açıklanmadı.'}</p>}
    {!valid&&list.length>0&&<small className="epp-promo-roster-note">Saha dizilişi henüz kaydedilmedi. Forma puanları tercih edilen veya en güçlü mevkiye aittir.</small>}
  </div>;
}
const PromoDeck=React.memo(function PromoDeck({a,b,date,time,venue,data,error,stage}){
  const {brand}=useBrand();
  const attrs=i=>({className:'epp-promo-frame'+(stage===i?' is-visible':''), 'aria-hidden':stage!==i});
  return <div className="epp-promo-deck">
    <div {...attrs(0)}><div className="epp-promo-opening epp-promo-scene"><img src={brand.logoUrl} alt={brand.app_name}/><div className="epp-promo-kicker">{brand.league_name.toLocaleUpperCase("tr-TR")}</div><h3>SAHNE SENİN</h3><p>{brand.slogan}</p></div></div>
    <div {...attrs(1)}><div className="epp-promo-versus epp-promo-scene">
      <div className="epp-promo-kicker">SIRADAKİ MAÇ</div>
      <div className="epp-promo-duel"><div><Crest team="A" name={a}/><h3>{a}</h3></div><strong>VS</strong><div><Crest team="B" name={b}/><h3>{b}</h3></div></div>
      <div className="epp-promo-when">{date}{time?' · '+time:''} · {venue}</div>
    </div></div>
    <div {...attrs(2)}><div className="epp-promo-scene epp-promo-roster-scene"><TeamRoster team="A" name={a} roster={data?.roster.A} formation={data?.formations.A} profiles={data?.profiles} summary={data?.summary?.A} unavailable={error}/></div></div>
    <div {...attrs(3)}><div className="epp-promo-scene epp-promo-roster-scene"><TeamRoster team="B" name={b} roster={data?.roster.B} formation={data?.formations.B} profiles={data?.profiles} summary={data?.summary?.B} unavailable={error}/></div></div>
    <div {...attrs(4)}><div className="epp-promo-final epp-promo-scene"><div className="epp-promo-kicker">{brand.league_name.toLocaleUpperCase("tr-TR")}</div><h3>MAÇ GÜNÜ</h3><div className="epp-promo-final-duel"><Crest team="A" name={a}/><span>{a} <b>VS</b> {b}</span><Crest team="B" name={b}/></div><strong>{date}{time?' · '+time:''}</strong><p>{venue}</p></div></div>
  </div>;
});
export default function MatchPromo({match,session,playerId,isAdmin,active=true,onDetails}){
  const {brand}=useBrand();
  const leagueId=useLeagueId();
  const [playing,setPlaying]=useState(false);
  const [muted,setMuted]=useState(false);
  const [audioNotice,setAudioNotice]=useState('');
  const [audioStarting,setAudioStarting]=useState(false);
  const audioRef=useRef(null);
  const audioClock=useRef(false);
  const playAttempt=useRef(0);
  const startingRef=useRef(false);
  const [elapsed,setElapsed]=useState(0);
  const [stage,setStage]=useState(0);
  const progressRef=useRef(null);
  const playingRef=useRef(false);
  const startRef=useRef(null);
  const prepareFrame=useRef(null);
  const [started,setStarted]=useState(false);
  const [loading,setLoading]=useState(false);
  const [data,setData]=useState(null);
  const [error,setError]=useState(false);
  const generation=useRef(0),elapsedRef=useRef(0),loadingRef=useRef(false),activeRef=useRef(active);
  activeRef.current=active;
  const a=match.team_a_name||'A Takımı',b=match.team_b_name||'B Takımı';
  const date=match.match_date?.split('-').reverse().join('.')||'Tarih açıklanacak';
  const time=[match.start_time?.slice(0,5),match.end_time?.slice(0,5)].filter(Boolean).join(' – ');
  const venue=match.venues?.name||'Saha açıklanacak';
  const pageSwiping=()=>Boolean(document.querySelector('.epp-page-viewport.epp-is-sliding'));
  function paintTime(value){
    const next=Math.max(0,Math.min(duration,value));
    elapsedRef.current=next;
    if(progressRef.current)progressRef.current.style.transform='scaleX('+(next/duration)+')';
    const second=Math.floor(next);
    setElapsed(previous=>previous===second?previous:second);
    const phase=next>=duration?4:scenes.findIndex(s=>next<s.end);
    setStage(previous=>previous===phase?previous:phase);
  }
  function pause(){
    playAttempt.current++;
    startingRef.current=false;setAudioStarting(false);
    if(prepareFrame.current!==null){window.cancelAnimationFrame(prepareFrame.current);prepareFrame.current=null;}
    const audio=audioRef.current;
    if(playingRef.current&&startRef.current!==null){
      paintTime(audioClock.current&&audio?audio.currentTime:(performance.now()-startRef.current)/1000);
    }
    audio?.pause();
    audioClock.current=false;playingRef.current=false;startRef.current=null;setPlaying(false);
  }
  async function play(){
    if(!activeRef.current||document.hidden||pageSwiping()||startingRef.current||playingRef.current)return;
    const audio=audioRef.current,attempt=++playAttempt.current;
    startingRef.current=true;setAudioStarting(true);setAudioNotice('');
    let synced=false;
    try{
      if(!audio)throw new Error('Ses dosyası bulunamadı.');
      if(Math.abs(audio.currentTime-elapsedRef.current)>.05)audio.currentTime=elapsedRef.current;
      await audio.play();
      synced=true;
    }catch(e){
      if(attempt!==playAttempt.current)return;
      if(e?.name==='NotAllowedError'){
        setAudioNotice('Sesli oynatmak için Devam et düğmesine dokun.');
        startingRef.current=false;setAudioStarting(false);return;
      }
      audio?.pause();
      setAudioNotice('Müzik yüklenemedi. Tanıtım sessiz oynatılıyor.');
    }
    if(attempt!==playAttempt.current)return;
    startingRef.current=false;setAudioStarting(false);
    if(!activeRef.current||document.hidden||pageSwiping()){audio?.pause();return;}
    audioClock.current=synced;
    startRef.current=performance.now()-elapsedRef.current*1000;
    playingRef.current=true;setPlaying(true);
  }
  useEffect(()=>{
    const audio=audioRef.current;
    const onSwipe=()=>{if(playingRef.current||startingRef.current||prepareFrame.current!==null||loadingRef.current)pause();};
    document.addEventListener('epp:page-swipe-start',onSwipe);
    return()=>{document.removeEventListener('epp:page-swipe-start',onSwipe);generation.current++;playAttempt.current++;loadingRef.current=false;startingRef.current=false;playingRef.current=false;audio?.pause();if(prepareFrame.current!==null)window.cancelAnimationFrame(prepareFrame.current);};
  },[]);
  useEffect(()=>{if(!active)pause();},[active]);
  useEffect(()=>{
    if(!playing)return;
    let frame=null;
    // Update the compositor-only progress transform continuously; React changes
    // only at whole seconds / scene boundaries, not on every frame.
    let lastSecond=-1,lastPhase=-1;
    const tick=now=>{
      if(!playingRef.current||startRef.current===null)return;
      const audio=audioRef.current;
      const position=audioClock.current&&audio?(audio.ended?duration:audio.currentTime):(now-startRef.current)/1000;
      const next=Math.max(0,Math.min(duration,position));
      elapsedRef.current=next;
      if(progressRef.current)progressRef.current.style.transform='scaleX('+(next/duration)+')';
      const second=Math.floor(next),phase=next>=duration?4:scenes.findIndex(s=>next<s.end);
      if(second!==lastSecond){
        lastSecond=second;setElapsed(second);
      }
      if(phase!==lastPhase){lastPhase=phase;setStage(phase);}
      if(next>=duration){audio?.pause();audioClock.current=false;playingRef.current=false;startRef.current=null;setPlaying(false);return;}
      frame=window.requestAnimationFrame(tick);
    };
    frame=window.requestAnimationFrame(tick);
    const visibility=()=>{if(document.hidden)pause();};
    document.addEventListener('visibilitychange',visibility);
    return()=>{if(frame!==null)window.cancelAnimationFrame(frame);document.removeEventListener('visibilitychange',visibility);};
  },[playing]);
  async function begin(){
    if(!active||pageSwiping()||loadingRef.current||!session?.user?.id)return;
    pause();setStarted(true);setError(false);paintTime(0);
    if(audioRef.current)try{audioRef.current.currentTime=0;}catch{}
    if(!data){
      const request=++generation.current;
      loadingRef.current=true;setLoading(true);
      try{
        const [membersResult,formationResult]=await Promise.all([
          supabase.from('match_players').select('player_id,team').eq('match_id',match.id),
          supabase.from('match_formations').select('team_a,team_b,formation_a,formation_b').eq('match_id',match.id).maybeSingle()
        ]);
        const members=checked(membersResult)||[];
        const ids=[...new Set(members.map(p=>p.player_id))];
        const people=ids.length?checked(await supabase.from('players').select('id,first_name,last_name,rented_keeper_slot').eq('league_id',leagueId).in('id',ids)):[];
        const names=new Map((people||[]).map(p=>[p.id,[p.first_name,p.last_name].filter(Boolean).join(' ')]));
        const f=formationResult.error?null:formationResult.data;
        const roster={A:[],B:[]};
        members.forEach(p=>{if(roster[p.team])roster[p.team].push({id:p.player_id,name:names.get(p.player_id)||'Oyuncu'});});
        let profiles=null,summary=null;
        try {
          profiles=await loadBalanceProfiles(supabase,leagueId,match.season_id,people||[]);
          summary=teamBalanceSummary(Object.fromEntries(members.filter(p=>p.team==='A'||p.team==='B').map(p=>[p.player_id,p.team])),profiles);
        } catch { /* A score fetch must never block the match promotion. */ }
        if(request!==generation.current)return;
        setData({roster,profiles,summary,formations:{A:{ids:f?.team_a,style:f?.formation_a},B:{ids:f?.team_b,style:f?.formation_b}}});
      }catch(e){if(request===generation.current)setError(true);}
      finally{if(request===generation.current){setLoading(false);loadingRef.current=false;}}
      if(request!==generation.current)return;
    }
    // Give the prepared scene deck one paint before starting the playback clock.
    if(activeRef.current&&!document.hidden&&!pageSwiping()){
      prepareFrame.current=window.requestAnimationFrame(()=>{
        prepareFrame.current=window.requestAnimationFrame(()=>{
          prepareFrame.current=null;play();
        });
      });
    }
  }
  function toggle(){
    if(loading||audioStarting)return;
    if(!started||elapsed>=duration){begin();return;}
    if(playing){pause();return;}
    if(active)play();
  }
  return <section className="epp-match-promo" aria-label="Gündemdeki maç tanıtımı">
    <audio ref={audioRef} src="/epp-match-music%20(1).mp3" preload="none" muted={muted} onError={()=>{if(audioClock.current){audioClock.current=false;startRef.current=performance.now()-elapsedRef.current*1000;setAudioNotice('Müzik bağlantısı kesildi. Tanıtım sessiz devam ediyor.');}}}/>
    <div className="epp-promo-top"><span><img src={brand.logoUrl} alt=""/> {brand.mark} MATCHDAY</span><span>MAÇ TANITIMI · 00:18</span></div>
    <div className={'epp-promo-screen epp-promo-smooth'+(started&&!loading?' is-ready':'')} data-promo-scene={started&&!loading?stage:-1}>
      <div className="epp-promo-lights" aria-hidden="true"/>
      {started&&!loading?<PromoDeck a={a} b={b} date={date} time={time} venue={venue} data={data} error={error} stage={stage}/>:<div className="epp-promo-versus epp-promo-scene">
        <div className="epp-promo-kicker">{loading?'KADROLAR HAZIRLANIYOR':'SIRADAKİ MAÇ'}</div>
        <div className="epp-promo-duel"><div><Crest team="A" name={a}/><h3>{a}</h3></div><strong>VS</strong><div><Crest team="B" name={b}/><h3>{b}</h3></div></div>
        <div className="epp-promo-when">{date}{time?' · '+time:''} · {venue}</div>
      </div>}
      {!started&&!loading&&<button type="button" className="epp-promo-big-play" onClick={begin} disabled={!active} aria-label="Maç tanıtımını oynat"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 5 12 7-12 7Z" fill="currentColor"/></svg></button>}
    </div>
    <div className="epp-promo-controls">
      <button type="button" onClick={toggle} disabled={loading||audioStarting||!active}>{loading||audioStarting?'Hazırlanıyor…':playing?'Duraklat':elapsed>=duration?'Tekrar oynat':started?'Devam et':'Tanıtımı izle'}</button>
      <div className="epp-promo-progress" role="progressbar" aria-label="Tanıtım ilerlemesi" aria-valuemin={0} aria-valuemax={duration} aria-valuenow={Math.floor(elapsed)}><span ref={progressRef}/></div>
      <span className="epp-promo-clock">00:{String(elapsed).padStart(2,'0')} / 00:18</span>
      <button type="button" aria-pressed={muted} onClick={()=>setMuted(v=>!v)}>{muted?'Sesi aç':'Sesi kapat'}</button>
    </div>
    <div className="epp-promo-music"><small>♫ MrClaps_ – Stadium · <a href="https://pixabay.com/music/rock-stadium-487147/" target="_blank" rel="noopener noreferrer">Pixabay lisansı</a></small>
      {audioNotice&&<p role="status" className="epp-promo-audio-notice">{audioNotice}</p>}
    </div>
    <MatchComments match={match} session={session} playerId={playerId} isAdmin={isAdmin} active={active} onDetails={onDetails}/>
  </section>;
}

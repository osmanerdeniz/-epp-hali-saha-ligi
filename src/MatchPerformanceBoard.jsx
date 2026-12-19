import {useBrand} from './Brand';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from './supabase';
import { Shirt, TeamCrest, PitchLines, rowSizes } from './MatchFormation';

const criteria = ['passing','shooting','effort','defending','teamwork','speed','ball_control','dribbling','stamina','positioning','attack'];
const formatScore = value => value == null ? '—' : (value / 10).toLocaleString('tr-TR',{minimumFractionDigits:1,maximumFractionDigits:1});
function checked(result) {
  if (result.error) throw result.error;
  return result.data;
}
function voteValue(vote) {
  // Match the existing season-performance calculation: 11 field criteria, with legacy rating fallback.
  const all = criteria.every(key => vote[key] != null && Number.isFinite(Number(vote[key])));
  const value = all ? Math.round(criteria.reduce((sum,key)=>sum+Number(vote[key]),0)/criteria.length*100)/100 :
    vote.rating == null ? NaN : Number(vote.rating);
  return value >= 1 && value <= 10 ? value : null;
}
export function summarizeMatchVotes(votes, members, players) {
  const regulars = new Set(players.filter(p=>p.is_guest===false).map(p=>p.id));
  const eligible = new Set(members.filter(m=>m.attendance_status==='attended'&&regulars.has(m.player_id)).map(m=>m.player_id));
  const totals = new Map();
  for (const v of votes) {
    if (!eligible.has(v.rater_player_id) || !eligible.has(v.rated_player_id) ||
        v.rater_player_id===v.rated_player_id) continue;
    const value=voteValue(v);
    if (value==null) continue;
    const item=totals.get(v.rated_player_id)||{sum:0,count:0};
    item.sum+=value; item.count++;
    totals.set(v.rated_player_id,item);
  }
  return new Map([...totals].map(([id,{sum,count}])=>[id,{score:Math.round(sum/count*1000)/100,count}]));
}
async function loadBoard(matchId) {
  const [members, formation] = (await Promise.all([
    supabase.from('match_players').select('player_id,team,attendance_status').eq('match_id',matchId).order('created_at'),
    supabase.from('match_formations').select('team_a,team_b,formation_a,formation_b').eq('match_id',matchId).maybeSingle()
  ])).map(checked);
  const ids=[...new Set((members||[]).filter(m=>m.attendance_status==='attended').map(m=>m.player_id))];
  const people=ids.length ? checked(await supabase.from('players').select('id,first_name,last_name,is_guest').in('id',ids))||[] : [];
  const votes=[];
  const limit=500;
  // Page explicitly, so no score depends on the API's default maximum row count.
  for(let from=0;;from+=limit){
    const page=checked(await supabase.from('player_ratings')
      .select(['id','rater_player_id','rated_player_id','rating',...criteria].join(','))
      .eq('match_id',matchId).order('id').range(from,from+limit-1))||[];
    votes.push(...page);
    if(page.length<limit)break;
  }
  return {members:members||[],formation,people,scores:summarizeMatchVotes(votes,members||[],people)};
}
export function matchEventCounts(rows,key) {
  const counts=new Map();
  for(const row of rows||[]){
    const count=Number(row[key]);
    if(row.player_id&&Number.isInteger(count)&&count>0)counts.set(row.player_id,(counts.get(row.player_id)||0)+count);
  }
  return counts;
}
function EventBadge({icon,count,label}) {
  if(!count)return null;
  return <div className="epp-performance-event" role="img" aria-label={count+' '+label} title={count+' '+label}>
    {icon}{count>1&&<b>{count}</b>}
  </div>;
}
function PlayerSlot({id,team,people,scores,goals,assists}) {
  const player=people.get(id);
  const rating=scores.get(id);
  const display=formatScore(rating?.score);
  return <div className="epp-formation-slot">
    <div className="epp-performance-events">
      <EventBadge icon="⚽" count={goals.get(id)} label="gol"/>
      <EventBadge icon="👟" count={assists.get(id)} label="asist"/>
    </div>
    <div className="epp-performance-shirt-wrap">
      <Shirt team={team}/>
      <strong className="epp-performance-score" aria-label={rating ? display+' / 10' : 'Henüz puan yok'} title={rating ? rating.count+' değerlendirme' : 'Henüz puan yok'}>{display}</strong>
    </div>
    <span className="epp-formation-name">{player?<>{player.first_name}<b>{player.last_name}</b></>:'Oyuncu'}</span>
  </div>;
}
function TeamBoard({team,match,data,goals,assists}) {
  const suffix=team.toLowerCase();
  const name=match['team_'+suffix+'_name']||team+' Takımı';
  const ids=data.members.filter(m=>m.team===team&&m.attendance_status==='attended').map(m=>m.player_id);
  const saved=data.formation?.['team_'+suffix];
  const valid=Array.isArray(saved)&&saved.length===ids.length&&new Set(saved).size===ids.length&&saved.every(id=>ids.includes(id));
  const sizes=valid?rowSizes(ids.length,data.formation?.['formation_'+suffix]):[];
  let offset=0;
  const rows=sizes.map((count,index)=>{
    const row=saved.slice(offset,offset+count);
    offset+=count;
    return {row,label:index===0?'Kaleci':index===sizes.length-1?'Forvet':index===1?'Savunma':'Orta saha'};
  }).reverse();
  const people=new Map(data.people.map(p=>[p.id,p]));
  const slot=id=><PlayerSlot key={id} id={id} team={team} people={people} scores={data.scores} goals={goals} assists={assists}/>;
  return <section className={'epp-formation-team team-'+suffix} aria-label={name}>
    <div className="epp-formation-banner"><TeamCrest team={team} name={name}/><h4>{name}</h4></div>
    <div className="epp-pro-team-meta"><span>{ids.length} oyuncu</span><span>{valid?sizes.join(' - '):'Kadro'}</span></div>
    {valid&&ids.length>0?<div className="epp-formation-pitch">
      <PitchLines/>
      <div className="epp-formation-rows">{rows.map(({row,label},index)=><div className="epp-formation-line" key={index} aria-label={label}>
        <span className="epp-formation-position" aria-hidden="true">{label}</span>{row.map(slot)}
      </div>)}</div>
    </div>:<div className="epp-performance-fallback">{ids.length?ids.map(slot):<p>Katılan oyuncu kaydı yok.</p>}</div>}
    {!valid&&ids.length>0&&<p className="epp-performance-note">Geçerli saha dizilişi kayıtlı değil.</p>}
  </section>;
}
export default function MatchPerformanceBoard({match,session,matchStats,onClose}) {
  const {brand}=useBrand();
  const goals=matchEventCounts(matchStats?.extra,'goal_count');
  const assists=matchEventCounts(matchStats?.third,'assist_count');
  const dialog=useRef(null);
  const [data,setData]=useState(null);
  const [error,setError]=useState(false);
  const [refresh,setRefresh]=useState(0);
  useEffect(()=>{
    const element=dialog.current;
    if(element&&!element.open)element.showModal();
    return()=>{if(element?.open)element.close();};
  },[]);
  useEffect(()=>{
    if(!session?.user?.id)return;
    let alive=true,running=false;
    async function load(){
      if(running||document.hidden)return;
      running=true;
      try{
        const next=await loadBoard(match.id);
        if(alive){setData(next);setError(false);}
      }catch(e){if(alive)setError(true);}
      finally{running=false;}
    }
    void load();
    const timer=setInterval(load,15000);
    document.addEventListener('visibilitychange',load);
    return()=>{alive=false;clearInterval(timer);document.removeEventListener('visibilitychange',load);};
  },[match.id,session?.user?.id,refresh]);
  return createPortal(<dialog ref={dialog} className="epp-performance-dialog" aria-label="Oyuncu maç performans puanları" onCancel={e=>{e.preventDefault();onClose();}}>
    <div className="epp-performance-dialog-head"><strong>Oyuncu puanları</strong><button type="button" autoFocus onClick={onClose} aria-label="Oyuncu puanlarını kapat">×</button></div>
    <div className="epp-performance-body">
      {error&&<div className="epp-performance-note" role="status">Puan bilgileri {data?'yenilenemedi. Son alınan bilgiler gösteriliyor.':'alınamadı.'} <button type="button" onClick={()=>setRefresh(v=>v+1)}>Tekrar dene</button></div>}
      {!data&&!error&&<p role="status">Maç kadrosu ve puanları yükleniyor…</p>}
      {data&&<><p className="epp-performance-mobile-hint">İki takımı yan yana incelemek için yatay kaydır.</p><div className="epp-performance-scroll">
        <div className="epp-formation-poster epp-formation-pro epp-performance-poster">
          <div className="epp-pro-masthead">
            <div className="epp-pro-brand"><img src={brand.logoUrl} alt="" width="36" height="36"/><span>{brand.mark}<span className="epp-pro-brand-secondary">{(brand.league_name.startsWith(brand.mark+" ")?brand.league_name.slice(brand.mark.length+1):brand.league_name).toLocaleUpperCase("tr-TR")}</span></span></div>
            <div className="epp-pro-match-meta"><span>{match.match_date?.split('-').reverse().join('.')}</span>{match.venues?.name&&<span>{match.venues.name}</span>}</div>
          </div>
          <div className="epp-formation-poster-title"><h4>MAÇ PERFORMANSI</h4><div className="epp-performance-result-score">{match.score_a} : {match.score_b}</div><p>Oyuncu ortalamaları / 10</p></div>
          <div className="epp-formation-grid">{['A','B'].map(team=><TeamBoard key={team} team={team} match={match} data={data} goals={goals} assists={assists}/>)}</div>
          {(!matchStats||matchStats.error)&&<p className="epp-performance-note" role="status">{matchStats?.error?'Gol ve asist bilgileri alınamadı.':'Gol ve asist bilgileri yükleniyor…'}</p>}
          <p className="epp-performance-note">{data.scores.size?'Puanlar mevcut maç değerlendirmelerinin ortalamasıdır. — : henüz puan yok.':'Henüz bu maç için performans puanı verilmedi.'}</p>
        </div>
      </div></>}
    </div>
  </dialog>,document.body);
}

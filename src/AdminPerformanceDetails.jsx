import React,{useEffect,useMemo,useState} from 'react';
import {supabase} from './supabase';
import {skillCategories as categories} from './skillCategories';
import {averageScore,performanceVoteScore} from './performanceVoteDetails.mjs';

const fmt=value=>value==null?'—':Number(value).toLocaleString('tr-TR',{maximumFractionDigits:2});
const playerName=p=>[p?.first_name,p?.last_name].filter(Boolean).join(' ')||'Oyuncu kaydı bulunamadı';
const fields=['id','rater_player_id','rated_player_id','rating',...categories.map(c=>c.key)].join(',');
const matchName=m=>`${m.match_number?m.match_number+'. Maç · ':''}${m.match_date?.split('-').reverse().join('.')||'—'} · ${m.team_a_name||'A Takımı'} ${m.score_a??'—'} : ${m.score_b??'—'} ${m.team_b_name||'B Takımı'}`;

export default function AdminPerformanceDetails({players=[],matches=[],session}){
 const [selectedMatch,setSelectedMatch]=useState(''),[target,setTarget]=useState(''),[revision,setRevision]=useState(0);
 const [roster,setRoster]=useState(null),[details,setDetails]=useState(null),[rosterRevision,setRosterRevision]=useState(0);
 const match=matches.find(m=>m.id===selectedMatch)||matches[0];
 const matchId=match?.id||'',userId=session?.user?.id;
 const names=useMemo(()=>new Map(players.map(p=>[p.id,p])),[players]);
 useEffect(()=>{
  setRoster(null);setTarget('');setDetails(null);
  if(!matchId||!userId)return;
  let active=true;
  const controller=new AbortController();
  supabase.from('match_players').select('player_id,team').eq('match_id',matchId).eq('attendance_status','attended').abortSignal(controller.signal)
   .then(({data,error})=>{if(active)setRoster({matchId,userId,rows:data||[],error:error?.message||''});},error=>{if(active)setRoster({matchId,userId,rows:[],error:error.message});});
  return()=>{active=false;controller.abort();};
 },[matchId,userId,rosterRevision]);

 const currentRoster=roster?.matchId===matchId&&roster.userId===userId?roster:null;
 const targets=(currentRoster?.rows||[]).filter(m=>names.has(m.player_id)&&!names.get(m.player_id).is_guest)
   .sort((a,b)=>playerName(names.get(a.player_id)).localeCompare(playerName(names.get(b.player_id)),'tr'));
 const targetId=targets.some(m=>m.player_id===target)?target:'';
 useEffect(()=>{
  setDetails(null);
  if(!matchId||!targetId||!userId)return;
  let active=true;
  const controller=new AbortController();
  supabase.from('player_ratings').select(fields).eq('match_id',matchId).eq('rated_player_id',targetId).abortSignal(controller.signal)
   .then(({data,error})=>{if(active)setDetails({matchId,targetId,userId,rows:data||[],error:error?.message||''});},error=>{if(active)setDetails({matchId,targetId,userId,rows:[],error:error.message});});
  return()=>{active=false;controller.abort();};
 },[matchId,targetId,userId,revision]);

 const currentDetails=details?.matchId===matchId&&details.targetId===targetId&&details.userId===userId?details:null;
 const votes=[...(currentDetails?.rows||[])].sort((a,b)=>playerName(names.get(a.rater_player_id)).localeCompare(playerName(names.get(b.rater_player_id)),'tr')||a.id.localeCompare(b.id));
 const generalAverage=averageScore(votes,performanceVoteScore);
 const busy=Boolean(targetId&&!currentDetails);
 return <section className="panel">
  <h3>Yönetici — verilen maç performansı puanları</h3>
  <p className="muted">Maç ve oyuncu seçerek verilen tüm puanları, değerlendiren oyuncuları ve kriter ortalamalarını incele. Yalnızca yöneticilere açıktır.</p>
  {!matches.length?<p className="muted">Henüz tamamlanan maç yok.</p>:<>
   <label>Maç<select value={matchId} onChange={e=>{setTarget('');setSelectedMatch(e.target.value);}}>{matches.map(m=><option key={m.id} value={m.id}>{matchName(m)}</option>)}</select></label>
   {!currentRoster?<p role="status">Maç kadrosu yükleniyor…</p>:currentRoster.error?<p className="notice" role="alert">Maç kadrosu alınamadı. <button type="button" onClick={()=>setRosterRevision(n=>n+1)}>Tekrar dene</button></p>:<>
   <label>Değerlendirilen oyuncu<select value={targetId} onChange={e=>setTarget(e.target.value)}><option value="">Oyuncu seç</option>{targets.map(m=><option key={m.player_id} value={m.player_id}>{playerName(names.get(m.player_id))} ({m.team==='A'?match.team_a_name||'A Takımı':match.team_b_name||'B Takımı'})</option>)}</select></label>
   {!targets.length&&<p className="muted">Değerlendirmeye uygun katılımcı bulunamadı.</p>}
   </>}
   {targetId&&<button type="button" disabled={busy} onClick={()=>setRevision(n=>n+1)}>Puanları yenile</button>}
   {busy?<p role="status">Puanlar yükleniyor…</p>:currentDetails?.error?<p className="notice" role="alert">Puanlar yüklenemedi. Tekrar deneyin.</p>:targetId&&currentDetails&&<>
    <p><strong>{votes.length} değerlendirme</strong> · Genel ortalama: {generalAverage==null?'—':fmt(generalAverage*10)+'/100'}</p>
    {!votes.length?<p className="muted">Bu oyuncuya henüz performans puanı verilmemiş.</p>:<div className="table-wrap"><table className="ranking-table admin-rating-table">
      <thead><tr><th scope="col">Kriter (10 üzerinden)</th><th scope="col">Ortalama</th>{votes.map(v=><th key={v.id} scope="col">{playerName(names.get(v.rater_player_id))}</th>)}</tr></thead>
      <tbody>{categories.map(c=><tr key={c.key}><th scope="row">{c.label}</th><td>{fmt(averageScore(votes,v=>v[c.key]))}</td>{votes.map(v=><td key={v.id}>{fmt(v[c.key])}</td>)}</tr>)}
      <tr><th scope="row">Genel (100 üzerinden)</th><td>{fmt(generalAverage==null?null:generalAverage*10)}</td>{votes.map(v=>{const rating=performanceVoteScore(v);return <td key={v.id}>{fmt(rating==null?null:rating*10)}</td>;})}</tr></tbody>
    </table></div>}
    {votes.length>0&&<p className="muted">Kurtarış puanı ayrı gösterilir; genel ortalama diğer 11 kriterden hesaplanır.</p>}
   </>}
  </>}
 </section>;
}

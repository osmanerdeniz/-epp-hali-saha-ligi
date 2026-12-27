import {useLeagueId} from './LeagueScope';
import React,{useEffect,useState} from 'react';
import {supabase} from './supabase';
import {skillCategories as categories} from './skillCategories';
import {activeRegularPlayers} from './activeRoster.mjs';
const fmt=value=>value==null?'—':Number(value).toLocaleString('tr-TR',{maximumFractionDigits:2});
export default function AdminRatingDetails({players,session}){
  const LEAGUE_ID = useLeagueId();
 const [target,setTarget]=useState(''),[votes,setVotes]=useState([]),[feedback,setFeedback]=useState([]),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[revision,setRevision]=useState(0);
 useEffect(()=>{let active=true;setVotes([]);setFeedback([]);setMessage('');setBusy(false);if(!target||!session?.user?.id)return;
 setBusy(true);
 const fields=['id','rater_player_id','rating',...categories.map(c=>c.key)].join(',');
 Promise.all([supabase.from('player_initial_ratings').select(fields).eq('league_id',LEAGUE_ID).eq('rated_player_id',target).order('id'),supabase.rpc('epp_new_initial_feedback',{p_league:LEAGUE_ID,p_target:target})])
 .then(([baseline,extra])=>{if(!active)return;if(baseline.error||extra.error)setMessage((baseline.error||extra.error).message);else {setVotes(baseline.data||[]);setFeedback(extra.data||[]);}setBusy(false);})
 .catch(error=>{if(active){setMessage(error.message);setBusy(false);}});
 return()=>{active=false;};},[target,session?.user?.id,revision]);
 useEffect(()=>{if(target&&!activeRegularPlayers(players).some(p=>p.id===target))setTarget('');},[players,target]);
 const voterName=v=>{const p=players.find(p=>p.id===v.rater_player_id);return p?`${p.first_name} ${p.last_name}`:'Oyuncu kaydı bulunamadı';};
 const namedVotes=[...votes].sort((a,b)=>voterName(a).localeCompare(voterName(b),'tr')||a.id.localeCompare(b.id));
 const average=key=>{const scores=votes.filter(v=>v[key]!=null).map(v=>Number(v[key]));return scores.length?scores.reduce((a,b)=>a+b,0)/scores.length:null;};
 const selectedPlayers=activeRegularPlayers(players).sort((a,b)=>(a.first_name+' '+a.last_name).localeCompare(b.first_name+' '+b.last_name,'tr'));
 return <section className="panel"><h3>Yönetici — verilen yetenek puanları</h3><p className="muted">Bir oyuncunun aldığı başlangıç değerlendirmelerini, minimum oy sayısına ulaşmasını beklemeden incele. Her oyun üzerinde değerlendiren oyuncunun adı gösterilir. Bu ekran yalnızca yöneticilere açık ve inceleme amaçlıdır.</p>
 <label>Değerlendirilen oyuncu<select value={target} onChange={e=>setTarget(e.target.value)}><option value="">Oyuncu seç</option>{selectedPlayers.map(p=><option key={p.id} value={p.id}>{p.first_name} {p.last_name}</option>)}</select></label>
 {target&&<button type="button" disabled={busy} onClick={()=>setRevision(n=>n+1)}>Puanları yenile</button>}
 {message&&<p className="notice" role="alert">{message}</p>}
 {busy?<p>Puanlar yükleniyor…</p>:target&&!message&&<><p><strong>{votes.length} değerlendirme</strong> · Genel ortalama: {average('rating')==null?'—':fmt(average('rating')*10)+'/100'}</p>
 {votes.length>0&&<div className="table-wrap"><table className="ranking-table admin-rating-table"><thead><tr><th>Kriter (10 üzerinden)</th><th>Ortalama</th>{namedVotes.map(v=><th key={v.id} scope="col">{voterName(v)}</th>)}</tr></thead><tbody>{categories.map(c=><tr key={c.key}><td>{c.label}</td><td>{fmt(average(c.key))}</td>{namedVotes.map(v=><td key={v.id}>{fmt(v[c.key])}</td>)}</tr>)}
 <tr><td>Genel (100 üzerinden)</td><td>{average('rating')==null?'—':fmt(average('rating')*10)}</td>{namedVotes.map(v=><td key={v.id}>{v.rating==null?'—':fmt(v.rating*10)}</td>)}</tr></tbody></table></div>}
 {feedback.length>0&&<><h4>Yeni oyunculardan ek değerlendirmeler</h4><p className="muted">Bu {feedback.length} değerlendirme sabit başlangıç puanını ve genel ortalamayı değiştirmez.</p><div className="table-wrap"><table className="ranking-table admin-rating-table"><thead><tr><th>Kriter</th>{feedback.map(v=><th key={v.rater_player_id}>{voterName(v)}</th>)}</tr></thead><tbody>{categories.map(c=><tr key={c.key}><td>{c.label}</td>{feedback.map(v=><td key={v.rater_player_id}>{fmt(v.scores?.[c.key])}</td>)}</tr>)}<tr><td>Genel (100 üzerinden)</td>{feedback.map(v=><td key={v.rater_player_id}>{fmt(v.rating*10)}</td>)}</tr></tbody></table></div></>}
 </>}
 </section>;
}
import React,{useEffect,useState} from 'react';
import {supabase} from './supabase';
import {seasonLeaders,idealTeam} from './opsRules';
import {onlyActiveRows} from './activeRoster.mjs';
const number=v=>v==null?'—':Number(v).toLocaleString('tr-TR',{maximumFractionDigits:2});
const score=v=>v==null?'—':number(Number(v)*10)+'/100';
export default function SeasonReport({leagueId,periodId,activeIds}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[reload,setReload]=useState(0);
 useEffect(()=>{
  let active=true;setData(null);setError('');
  supabase.rpc('epp_season_report',{p_league:leagueId,p_season:periodId}).then(({data:result,error:err})=>{if(!active)return;if(err)setError(err.message);else setData(result);});
  return()=>{active=false;};
 },[leagueId,periodId,reload]);
 if(error)return <section className="epp-ops-panel"><p>Sezon raporu yüklenemedi: {error}</p><button type="button" onClick={()=>setReload(v=>v+1)}>Tekrar dene</button></section>;
 if(!data)return <section className="epp-ops-panel">Sezon raporu hazırlanıyor…</section>;
 const players=onlyActiveRows(data.players||[],activeIds),season=data.season||{},me=players.find(p=>p.own);
 const improvements=players.filter(p=>p.played>0&&p.votes>0&&p.initial!=null&&p.current!=null).map(p=>({...p,improvement:Number(p.current)-Number(p.initial)}));
 const awards=[['Gol kralı','goals',players],['Asist kralı','assists',players],['Maçın oyuncusu ödülleri','mvp_wins',players],['İstikrar lideri','consistency',players],['En çok gelişim','improvement',improvements]];
 return <section className="epp-ops-panel">
  <div className="epp-ops-heading"><h3>{season.name} · {season.status==='completed'?'Sezon sonu raporu':'Sezon raporu'}</h3><button type="button" onClick={()=>setReload(v=>v+1)}>Yenile</button></div>
  <p className="muted">{season.status==='completed'?'Tamamlanan sezon':'Geçici rapor · Sezon ilerledikçe güncellenir'} · {data.completed_matches} tamamlanan maç</p>
  <div className="epp-ops-report-grid">{awards.map(([label,key,rows])=>{const leaders=seasonLeaders(rows,key);return <div className="epp-ops-report-card" key={key}><h4>{label}</h4>{leaders.length?leaders.map(p=><div className="epp-ops-row" key={p.player_id}><span>{p.name}</span><strong>{key==='improvement'?'+'+number(p[key]*10):number(p[key])}</strong></div>):<p className="muted">Henüz sonuç yok</p>}</div>;})}</div>
  <h3>Sezonun 7’lisi</h3><p className="muted">Kendi mevkiinde maç değerlendirme ortalaması en yüksek oyuncular (1-2-2-2); eşitlikte değerlendirme sayısı, sonra ad sırası. Verisi olmayan yerler boş bırakılır.</p>
  <div className="epp-ops-report-grid">{idealTeam(players).map(group=><div className="epp-ops-report-card" key={group.position}><h4>{group.label} ({group.players.length}/{group.limit})</h4>{group.players.map((p,i)=><div className="epp-ops-row" key={p.player_id}><span>{i+1}. {p.name}</span><strong>{score(p.average)}</strong></div>)}{group.players.length===0&&<p className="muted">Henüz veri yok</p>}</div>)}</div>
  {me&&<><h3>Benim sezonum</h3><div className="epp-ops-report-grid">{[['Maç',me.played],['Gol',me.goals],['Asist',me.assists],['Galibiyet',me.wins],['İstikrar',me.consistency],['Maçın oyuncusu',me.mvp_wins],['Başlangıç puanı',score(me.initial)],['Güncel puan',score(me.current)],['Maç değerlendirmesi',score(me.average)]].map(([label,value])=><div className="epp-ops-report-card" key={label}><span>{label}</span><strong>{value??'—'}</strong></div>)}</div></>}
 </section>;
}

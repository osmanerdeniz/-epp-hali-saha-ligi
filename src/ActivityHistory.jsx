import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';
const formatDay=day=>day?day.split('-').reverse().join('.'):'—';
export default function ActivityHistory({leagueId}){
 const [data,setData]=useState(null),[error,setError]=useState(false),[loading,setLoading]=useState(true),[reload,setReload]=useState(0),[search,setSearch]=useState(''),[filter,setFilter]=useState('all');
 const generation=useRef(0);
 useEffect(()=>{
  const id=++generation.current;setLoading(true);setError(false);
  supabase.rpc('epp_user_activity_history',{p_league_id:leagueId}).then(({data:result,error})=>{
   if(id!==generation.current)return;
   if(error||!Array.isArray(result?.players)||!Array.isArray(result?.daily))throw error||new Error('Rapor okunamadı.');
   setData(result);
  }).catch(()=>{if(id===generation.current){setData(null);setError(true);}})
  .finally(()=>{if(id===generation.current)setLoading(false);});
  return()=>{generation.current++;};
 },[leagueId,reload]);
 const players=data?.players||[],registered=players.filter(p=>p.registered);
 const evidenceUsers=registered.filter(p=>p.estimated_days>0).length,uncertainUsers=registered.filter(p=>p.uncertain_days>0).length;
 const dayCount=data?.daily?.length||0;
 const ranked=players.filter(p=>{
  if(filter==='evidence')return p.registered&&p.estimated_days>0;
  if(filter==='uncertain')return p.registered&&p.uncertain_days>0;
  if(filter==='unknown')return p.registered&&!p.estimated_days&&!p.uncertain_days;
  if(filter==='unlinked')return !p.registered;
  return true;
 }).sort((a,b)=>Number(b.registered)-Number(a.registered)||b.estimated_days-a.estimated_days||b.uncertain_days-a.uncertain_days||a.name.localeCompare(b.name,'tr'));
 const shown=ranked.map((p,index)=>({...p,displayRank:index+1})).filter(p=>p.name.toLocaleLowerCase('tr-TR').includes(search.trim().toLocaleLowerCase('tr-TR')));
 return <section className="panel epp-user-activity epp-activity-history">
  <div className="panelhead epp-activity-head"><h2>Geçmiş kullanım</h2><button type="button" disabled={loading} onClick={()=>setReload(n=>n+1)}>{loading?'Yükleniyor…':'Yenile'}</button></div>
  {loading&&!data&&<p role="status">Geçmiş kayıtlar yükleniyor…</p>}
  {error&&<p role="alert" className="notice">Geçmiş kullanım raporu yüklenemedi.</p>}
  {data&&!data.history_from&&<p className="muted" role="status">Bu lig için tahmini geçmiş kaydı bulunmuyor.</p>}
  {data?.history_from&&<>
   <p className="epp-activity-history-info"><strong>Tahmini · {formatDay(data.history_from)} – {formatDay(data.history_through)}</strong><span>Hesap aktivasyonu, son giriş ve mevcut oylama/puanlama işlemlerinden çıkarılmıştır. Ekranı yalnızca açıp inceleme tespit edilemez. Yöneticinin oyuncu adına girmiş olabileceği anket cevapları belirsiz olarak ayrılmıştır. Ölçülen aktif gün sayısına eklenmez.</span></p>
   <div className="epp-activity-metrics">
    <div className="epp-activity-metric"><strong>{evidenceUsers}</strong><span>İşlem kaydı olan kullanıcı</span></div>
    <div className="epp-activity-metric"><strong>{registered.reduce((n,p)=>n+p.estimated_days,0)}</strong><span>Tahmini kullanıcı-gün</span></div>
    <div className="epp-activity-metric"><strong>{uncertainUsers}</strong><span>Belirsiz anket kaydı olan</span></div>
   </div>
   <h3 className="epp-history-daily-title">Günlere göre</h3>
   <div className="epp-history-daily" aria-label="Günlere göre tahmini kullanıcı sayısı">
    {data.daily.map(day=><div key={day.day} className="epp-history-day">
     <span>{formatDay(day.day).slice(0,5)}</span>
     <strong>{day.estimated_users}</strong>
     <small>{day.uncertain_users?'+ '+day.uncertain_users+' belirsiz':'—'}</small>
    </div>)}
   </div>
   <div className="epp-activity-filters">
    <label>Görünüm<select value={filter} onChange={event=>setFilter(event.target.value)}>
     <option value="all">Tümü</option><option value="evidence">İşlem kaydı olan</option><option value="uncertain">Belirsiz anket günü olan</option><option value="unknown">Geçmiş kaydı yok</option><option value="unlinked">Hesabı eşleşmemiş</option>
    </select></label>
    <label>Oyuncu ara<input type="search" placeholder="Ad veya soyad" value={search} onChange={event=>setSearch(event.target.value)}/></label>
   </div>
   <div className="epp-activity-list" role="table" aria-label="Tahmini geçmiş kullanım sıklığı">
    <div className="epp-activity-list-head" role="row"><span role="columnheader" className="epp-activity-rank">#</span><span role="columnheader">Oyuncu</span><span role="columnheader">Son işlem</span><span role="columnheader">Gün</span></div>
    {shown.map(p=><div className="epp-activity-row" key={p.player_id} role="row">
     <span role="cell" className="epp-activity-rank">{p.displayRank}</span>
     <div className="epp-activity-name" role="cell"><strong>{p.name}</strong><small className={'epp-activity-status '+(p.estimated_days?'amber':'neutral')}>{!p.registered?'Hesap eşleşmemiş':p.estimated_days?'Tahmini kayıt':p.uncertain_days?'Yalnız belirsiz anket':'Kayıt yok'}</small></div>
     <span className="epp-activity-date" role="cell">{formatDay(p.last_evidence_day)}</span>
     <div className="epp-history-row-count" role="cell"><strong className="epp-activity-days">{p.registered?p.estimated_days+'/'+dayCount:'—'}</strong>{p.uncertain_days>0&&<small>+{p.uncertain_days} belirsiz</small>}</div>
    </div>)}
   </div>
   {!shown.length&&<p className="muted" role="status">Bu filtreye uyan oyuncu yok.</p>}
   <p className="muted epp-activity-note">{shown.length} oyuncu · Aynı gün birden fazla işlem tek gün sayılır. Belirsiz anket günleri tahmini toplamın dışındadır.</p>
  </>}
 </section>;
}

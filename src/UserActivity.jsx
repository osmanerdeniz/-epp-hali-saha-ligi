import React,{useEffect,useState,useRef} from 'react';
import {supabase} from './supabase';
import ActivityHistory from './ActivityHistory';
import {elapsedUsage} from './usageTime.mjs';

const filters=[
 {id:'all',label:'Tümü',field:'days_7'},
 {id:'today',label:'Bugün',field:'days_today'},
 {id:'week',label:'Son 7 gün',field:'days_7'},
 {id:'month',label:'Son 30 gün',field:'days_30'},
 {id:'season',label:'Sezon',field:'days_season'},
 {id:'never',label:'Hiç giriş yapmamış',field:'days_7'},
 {id:'unlinked',label:'Hesabı eşleşmemiş',field:'days_7'},
 {id:'deletable',label:'Silinebilir',field:'days_7'},
 {id:'unknown',label:'Kullanım kaydı yok',field:'days_7'}
];
const dayLabel=value=>value?value.split('-').reverse().join('.'):'—';
function gapDays(first,last){
 if(!first||!last)return 0;
 return Math.max(0,Math.floor((Date.parse(last+'T00:00:00Z')-Date.parse(first+'T00:00:00Z'))/86400000)+1);
}
function status(row,coverage){
 if(!row.registered)return ['Hesap eşleşmemiş','neutral'];
 if(!row.signed_in)return ['Hiç giriş yapmamış','neutral'];
 if(!row.last_day)return ['Henüz kayıt yok','neutral'];
 if(row.days_7>=4)return ['Düzenli','green'];
 if(row.days_7>0)return [coverage<7?'Aktif':'Seyrek','amber'];
 return ['7+ gündür kaydı yok','red'];
}
function MeasuredActivity({leagueId}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[retry,setRetry]=useState(0),[filter,setFilter]=useState('all'),[search,setSearch]=useState('');
 const req=useRef(0);
 const [deleting,setDeleting]=useState(''),[deleteMessage,setDeleteMessage]=useState('');
 async function deleteUnused(row){
  if(deleting||row.can_delete!==true)return;
  if(!window.confirm(row.name+' kalıcı olarak silinsin mi? Kullanılmamış kayıt davetleri de iptal edilir. İşlem geri alınamaz.'))return;
  setDeleting(row.player_id);setDeleteMessage('');
  try{
   const {data:deleted,error:err}=await supabase.rpc('epp_delete_unused_player',{p_league_id:leagueId,p_player_id:row.player_id});
   if(err||deleted!==true)throw err||new Error('Oyuncu silinemedi.');
   req.current++;
   setData(previous=>previous?{...previous,players:previous.players.filter(p=>p.player_id!==row.player_id)}:previous);
   setDeleteMessage('Kayıtsız oyuncu silindi.');setRetry(n=>n+1);
  }catch(err){setDeleteMessage('Silme işlemi yapılamadı: '+(err.message||'Kayıtlar yeniden kontrol edilmeli.'));setRetry(n=>n+1);}
  finally{setDeleting('');}
 }
 const [now,setNow]=useState(()=>Date.now());
 const [clockOffset,setClockOffset]=useState(0);
 useEffect(()=>{
  const tick=()=>setNow(Date.now());
  const refreshVisible=()=>{if(!document.hidden){tick();setRetry(n=>n+1);}};
  const seconds=setInterval(tick,30000);
  const minutes=setInterval(refreshVisible,60000);
  document.addEventListener('visibilitychange',refreshVisible);
  return()=>{clearInterval(seconds);clearInterval(minutes);document.removeEventListener('visibilitychange',refreshVisible);};
 },[]);
 useEffect(()=>{
  const id=++req.current;setLoading(true);setError('');
  supabase.rpc('epp_user_activity_report',{p_league_id:leagueId}).then(({data:result,error})=>{
   if(id!==req.current)return;
   if(error||!Array.isArray(result?.players))throw error||new Error('Rapor okunamadı.');
   const received=Date.now(),serverTime=Date.parse(result.reported_at);
   setNow(received);setClockOffset(Number.isFinite(serverTime)?serverTime-received:0);
   setData(result);
  }).catch(()=>{if(id===req.current){setData(null);setError('Kullanıcı aktivitesi yüklenemedi. Yetkini veya bağlantını kontrol et.');}})
  .finally(()=>{if(id===req.current)setLoading(false);});
  return()=>{req.current++;};
 },[leagueId,retry]);
 const rows=data?.players||[],registered=rows.filter(row=>row.registered);
 const linked=registered.length,coverage=data?Math.min(7,gapDays(data.tracking_since,data.today)):0;
 const seasonAvailable=Boolean(data?.season_start&&data.season_start<=data.today);
 const chosen=filters.find(item=>item.id===filter)||filters[0];
 const field=chosen.field;
 const ranked=rows.filter(row=>{
  if(filter==='all')return true;
  if(filter==='never')return row.registered&&!row.signed_in;
  if(filter==='unlinked')return !row.registered;
  if(filter==='deletable')return row.can_delete===true;
  if(filter==='unknown')return row.registered&&row.signed_in&&!row.last_day;
  return row.registered&&Number(row[field])>0;
 }).sort((a,b)=>(b.registered?1:0)-(a.registered?1:0)||Number(b[field]||0)-Number(a[field]||0)||String(b.last_day||'').localeCompare(String(a.last_day||''))||a.name.localeCompare(b.name,'tr'));
 const shown=ranked.map((row,index)=>({...row,displayRank:index+1})).filter(row=>String(row.name).toLocaleLowerCase('tr-TR').includes(search.toLocaleLowerCase('tr-TR').trim()));
 const metrics=[
  ['Kayıtlı hesap',linked],
  ['Bugün aktif',registered.filter(x=>x.days_today>0).length],
  ['Son 7 gün aktif',registered.filter(x=>x.days_7>0).length],
  ['Son 30 gün aktif',registered.filter(x=>x.days_30>0).length],
  ['7 günde kaydı yok',registered.filter(x=>!x.days_7).length],
  ['Hesabı eşleşmemiş',rows.length-linked]
 ];
 const fieldLabel=field==='days_today'?'Bugün':field==='days_30'?'30 gün':field==='days_season'?'Sezon':'7 gün';
 const seasonFrom=seasonAvailable?(data.season_start>data.tracking_since?data.season_start:data.tracking_since):null;
 const denominator=field==='days_today'?1:field==='days_30'?Math.min(30,gapDays(data?.tracking_since,data?.today)):field==='days_season'?gapDays(seasonFrom,data?.today):coverage;
 return <section className="panel epp-user-activity">
  <div className="panelhead epp-activity-head"><h2>Kullanım özeti</h2><button type="button" disabled={loading} onClick={()=>setRetry(n=>n+1)}>{loading?'Yükleniyor…':'Yenile'}</button></div>
  {loading&&!data&&<p role="status">Kullanım bilgileri yükleniyor…</p>}
  {error&&<p role="alert" className="notice">{error}</p>}
  {deleteMessage&&<p role="status" className="notice">{deleteMessage}</p>}
  {data&&<>
   <p className="muted epp-activity-note">Takip başlangıcı: {dayLabel(data.tracking_since)}. Bu görünüm yalnızca ölçülen kullanımı gösterir. Günlük sayımlar İstanbul saatine göredir. Son kullanım süresi, paylaşmayı seçen oyuncularda son aktif etkileşimden hesaplanır; eski veya yalnızca gün bilgisi olan kayıtlarda gün/tarih gösterilir.</p>
   <div className="epp-activity-metrics">{metrics.map(([label,count])=><div className="epp-activity-metric" key={label}><strong>{count}</strong><span>{label}</span></div>)}</div>
   {coverage<7&&<p className="muted epp-activity-note">İlk {coverage} günün kaydı mevcut; 7 günlük görünüm zamanla tamamlanacaktır.</p>}
   <div className="epp-activity-filters">
    <label>Görünüm<select value={filter} onChange={event=>setFilter(event.target.value)}>{filters.map(f=><option key={f.id} value={f.id} disabled={f.id==='season'&&!seasonAvailable}>{f.label}</option>)}</select></label>
    <label>Oyuncu ara<input type="search" placeholder="Ad veya soyad" value={search} onChange={event=>setSearch(event.target.value)}/></label>
   </div>
   {filter==='season'&&seasonAvailable&&<p className="muted epp-activity-note">Sezon verisi: {dayLabel(seasonFrom)} – {dayLabel(data.today)}.</p>}
   <div className="epp-activity-list" role="table" aria-label="Oyuncu kullanım sıklığı">
    <div className="epp-activity-list-head" role="row"><span role="columnheader" className="epp-activity-rank">#</span><span role="columnheader">Oyuncu</span><span role="columnheader">Son kullanım</span><span role="columnheader">{fieldLabel}</span></div>
    {shown.map(row=>{const [label,color]=status(row,coverage);const elapsed=elapsedUsage(row.last_used_at,now+clockOffset);return <div className="epp-activity-row" role="row" key={row.player_id}>
     <span role="cell" className="epp-activity-rank">{row.displayRank}</span>
     <div role="cell" className="epp-activity-name"><strong>{row.name}</strong><small className={'epp-activity-status '+color}>{label}</small>{row.can_delete===true&&<button type="button" className="danger epp-unused-delete" disabled={Boolean(deleting)||loading} onClick={()=>deleteUnused(row)}>{deleting===row.player_id?'Siliniyor…':'Sil'}</button>}{!row.registered&&row.can_delete===false&&<small className="muted">Lig/profil kaydı var · Silinemez</small>}</div>
     <span role="cell" className="epp-activity-date" title={elapsed?new Date(row.last_used_at).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul'}):row.last_day?'Saat bilgisi yok':undefined} aria-label={elapsed?elapsed+' önce':undefined}>{elapsed??(row.last_day===data.today?'Bugün':dayLabel(row.last_day))}</span>
     <strong role="cell" className="epp-activity-days">{row.registered&&denominator>0?Number(row[field]||0)+'/'+denominator:'—'}</strong>
    </div>;})}
   </div>
   {!shown.length&&<p className="muted" role="status">{filter==='deletable'?'Silme koşullarını sağlayan oyuncu yok.':'Bu filtreye uyan oyuncu yok.'}</p>}
   {(filter==='unlinked'||filter==='deletable')&&<p className="muted epp-activity-note">Yalnızca hesabı hiç eşleşmemiş, puanı ve diğer lig/profil kayıtları olmayan oyuncular kalıcı olarak silinebilir. Geçmişi olanlar oyuncu yönetiminden pasife alınabilir.</p>}
   <p className="muted epp-activity-note">{shown.length} oyuncu · Aktif gün sayısı (ziyaret sayısı değil).</p>
  </>}
 </section>;
}

export default function UserActivity({leagueId}){
 const [view,setView]=useState('measured');
 return <>
  <div className="epp-activity-view-tabs" aria-label="Kullanım verisi türü">
   <button type="button" className={view==='measured'?'primary':''} aria-pressed={view==='measured'} onClick={()=>setView('measured')}>Ölçülen kullanım</button>
   <button type="button" className={view==='history'?'primary':''} aria-pressed={view==='history'} onClick={()=>setView('history')}>Geçmiş (tahmini)</button>
  </div>
  {view==='measured'?<MeasuredActivity leagueId={leagueId}/>:<ActivityHistory leagueId={leagueId}/>}
 </>;
}

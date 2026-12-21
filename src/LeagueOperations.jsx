import React,{useCallback,useEffect,useState} from 'react';
import {supabase} from './supabase';
import {playerActions} from './opsRules';
import './leagueOps.css';

function useWeekActions(leagueId){
 const [data,setData]=useState(null),[error,setError]=useState('');
 const refresh=useCallback(async()=>{
  const {data:result,error:err}=await supabase.rpc('epp_week_actions',{p_league:leagueId});
  if(err){setError(err.message);return;}
  setData(result);setError('');
 },[leagueId]);
 useEffect(()=>{
  void refresh();
  const visible=()=>{if(!document.hidden)void refresh();};
  const interval=setInterval(visible,60000);
  document.addEventListener('visibilitychange',visible);
  window.addEventListener('focus',visible);
  return()=>{clearInterval(interval);document.removeEventListener('visibilitychange',visible);window.removeEventListener('focus',visible);};
 },[refresh]);
 return {data,error,refresh};
}
const dateLabel=v=>v?new Date(v.length===10?v+'T12:00:00+03:00':v).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',dateStyle:'medium',...(v.length>10?{timeStyle:'short'}:{})}):'—';
export function PlayerWeekTasks({leagueId,onNavigate}){
 const {data,error,refresh}=useWeekActions(leagueId);
 const tasks=playerActions(data?.member);
 if(error)return <section className="epp-ops-panel"><span>Haftalık görevler yüklenemedi.</span> <button type="button" onClick={refresh}>Yenile</button></section>;
 if(!tasks.length)return null;
 return <section className="epp-ops-panel"><h3>Yapılacaklar</h3><div className="epp-ops-task-list">{tasks.map(([key,label,route])=><button type="button" key={key} onClick={()=>onNavigate(route,key)}>{key==='new_initial'&&data?.member?.initial_extra_until?`Eksik başlangıç yetenek puanlarını tamamla (son: ${dateLabel(data.member.initial_extra_until)})`:label}<span aria-hidden="true"> →</span></button>)}</div></section>;
}
export function AdminWeekSummary({leagueId,onNavigate}){
 const {data,error,refresh}=useWeekActions(leagueId);
 const [history,setHistory]=useState(null),[historyOpen,setHistoryOpen]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const admin=data?.admin;
 async function historyToggle(){
  if(historyOpen){setHistoryOpen(false);return;}
  setHistoryOpen(true);setHistory(null);setMessage('');
  const {data:items,error:err}=await supabase.rpc('epp_admin_change_history',{p_league:leagueId});
  if(err){setMessage(err.message);return;}setHistory(items||[]);
 }
 async function exportRecords(){
  if(!window.confirm('Lig kayıtlarını JSON olarak indir? Dosya kişisel veriler ve bireysel değerlendirmeler içerebilir. Güvenli saklayın. Bu işlem tam veritabanı yedeği değildir.'))return;
  setBusy(true);setMessage('');
  try{
   const {data:records,error:err}=await supabase.rpc('epp_export_league_records',{p_league:leagueId});
   if(err)throw err;
   const url=URL.createObjectURL(new Blob([JSON.stringify(records,null,2)],{type:'application/json'}));
   const a=document.createElement('a');a.href=url;a.download='epp-lig-kayitlari-'+new Date().toISOString().slice(0,10)+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);
   setMessage('Dışa aktarma dosyası oluşturuldu. İndirmeyi kontrol edin.');void refresh();
  }catch(err){setMessage(err.message||'Dışa aktarma başarısız.');}finally{setBusy(false);}
 }
 if(!admin)return <section className="epp-ops-panel"><h3>Haftalık Kontrol</h3><p>{error?'Kontrol listesi yüklenemedi.':'Kontrol listesi yükleniyor…'}</p>{error&&<button type="button" onClick={refresh}>Yenile</button>}</section>;
 const backupRecent=admin.backup_at&&Date.now()-Date.parse(admin.backup_at)<7*86400000;
 const rows=[
  ['Aktif sezon',admin.season_active,'admin:league',admin.season_active?'Aktif':'Sezonu başlat'],
  ['Sıradaki maç',admin.match_planned,'admin:matches',admin.match_planned?dateLabel(admin.match_date):'Maç planla'],
  ['Maça bağlı anket',admin.poll_linked,'admin:polls',({planned:'Planlandı',open:'Açık',closed:'Kapalı'})[admin.poll_status]||'Henüz yok'],
  ['Katılım',admin.poll_linked&&admin.accepted>=admin.target,'admin:polls',admin.accepted+'/'+(admin.target||'—')+' · '+admin.waitlist+' yedek'],
  ['Takımlar',admin.teams_ready,'admin:matches',admin.teams_ready?'Hazır':'Hazırlanacak'],
  ['Maç ücreti',admin.fee_ready,'admin:fees',admin.fee_ready?'Kayıt var':'Düzenlenecek'],
  ['Son maç değerlendirmeleri',admin.last_eval_total>0&&admin.last_eval_pending===0,'admin:ratings',admin.last_eval_total?admin.last_eval_pending+' oyuncu eksik':'Güncel tamamlanmış maç yok'],
 ];
 return <section className="epp-ops-panel"><div className="epp-ops-heading"><h3>Haftalık Kontrol</h3><button type="button" onClick={refresh}>Yenile</button></div>
 {error&&<p role="status">Güncelleme başarısız; son bilgiler gösteriliyor.</p>}
 <div className="epp-ops-task-list">{rows.map(([label,ready,route,detail])=><button type="button" className="epp-ops-row" key={label} onClick={()=>onNavigate(route)}><span>{label}</span><span className={ready?'epp-ops-ready':'epp-ops-pending'}>{ready?'✓ ':''}{detail} →</span></button>)}</div>
 <div className="epp-ops-row"><span>Lig kayıtlarını dışa aktarma</span><span className={backupRecent?'epp-ops-ready':'epp-ops-pending'}>{admin.backup_at?dateLabel(admin.backup_at):'Henüz oluşturulmadı'}{!backupRecent?' · Önerilir':''}</span></div>
 <div className="epp-ops-actions"><button type="button" disabled={busy} onClick={exportRecords}>{busy?'Hazırlanıyor…':'Lig kayıtlarını indir'}</button><button type="button" onClick={historyToggle}>{historyOpen?'Geçmişi kapat':'İşlem geçmişi'}</button></div>
 {message&&<p role="status">{message}</p>}
 {historyOpen&&<div className="epp-ops-audit"><h4>Son 100 yönetici işlemi</h4>{history===null?<p>{message||'Yükleniyor…'}</p>:history.length===0?<p>Henüz kayıtlı işlem yok.</p>:history.map(x=><details key={x.id}><summary>{dateLabel(x.created_at)} · {x.actor_name} · {({INSERT:'Ekleme',UPDATE:'Düzenleme',DELETE:'Silme'})[x.action]||x.action} · {x.entity}</summary><pre>{JSON.stringify({önce:x.before_data,sonra:x.after_data},null,2)}</pre></details>)}</div>}
 </section>;
}

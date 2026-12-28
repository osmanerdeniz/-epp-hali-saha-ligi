import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabase';
import {notificationCategories} from './Notifications';

const shortLabels={
 poll_open:'Katılım anketi',poll_reminder:'Katılım hatırlatma',roster_full:'Kadro tamamlandı',
 teams:'Takımlar',match_reminder:'Maç hatırlatma',payment_reminder:'Maç ücreti',schedule_change:'Saha / saat',result:'Maç sonucu',
 rating:'Performans',mvp:'Maçın oyuncusu',cancelled:'İptal',announcement:'Duyuru'
};
const columns=notificationCategories.map(([kind,label])=>({kind,label,short:shortLabels[kind]||label}));

function StateCell({pref,registered,label,name}){
 if(!registered||!pref)return <span className="epp-matrix-state neutral" aria-label={name+' · '+label+': tercih bilgisi yok'}>—</span>;
 const enabled=pref.enabled===true;
 const explicit=pref.explicit===true;
 const title=(explicit?'Seçim: ':'Varsayılan: ')+(enabled?'Açık':'Kapalı');
 return <span className={'epp-matrix-state '+(explicit?(enabled?'on':'off'):'default '+(enabled?'default-on':'default-off'))} title={title} aria-label={name+' · '+label+': '+title}>
  <span aria-hidden="true">{explicit?(enabled?'✓':'×'):'○'}</span><small>{enabled?'Açık':'Kapalı'}</small>
 </span>;
}
function SubscriptionCell({row}){
 const registered=row.registered,active=row.active_subscription===true;
 const label=!registered?'Hesap yok':active?'Aktif':'Kayıt yok';
 return <span title={active?'Sunucuda etkin abonelik mevcut; teslim garantisi değildir.':label} className={'epp-matrix-subscription '+(active?'on':'neutral')}><span aria-hidden="true">{active?'●':'○'}</span> {label}</span>;
}
export default function NotificationMatrix({leagueId}){
 const [data,setData]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),[reload,setReload]=useState(0);
 const [search,setSearch]=useState(''),[subscription,setSubscription]=useState('all'),[category,setCategory]=useState('all'),[state,setState]=useState('all');
 const generation=useRef(0);
 useEffect(()=>{
  const id=++generation.current;setLoading(true);setError(false);
  supabase.rpc('epp_user_notification_matrix',{p_league_id:leagueId}).then(({data:result,error})=>{
   if(id!==generation.current)return;
   if(error||!Array.isArray(result?.players))throw error||new Error('Matris okunamadı.');
   setData(result);
  }).catch(()=>{if(id===generation.current){setData(null);setError(true);}})
  .finally(()=>{if(id===generation.current)setLoading(false);});
  return()=>{generation.current++;};
 },[leagueId,reload]);
 const rows=data?.players||[],registered=rows.filter(row=>row.registered),active=registered.filter(row=>row.active_subscription===true);
 const shown=rows.filter(row=>{
  if(search&&!String(row.name).toLocaleLowerCase('tr-TR').includes(search.trim().toLocaleLowerCase('tr-TR')))return false;
  if(subscription==='active'&&row.active_subscription!==true)return false;
  if(subscription==='none'&&(!row.registered||row.active_subscription===true))return false;
  if(subscription==='unlinked'&&row.registered)return false;
  if(category!=='all'&&state!=='all'){
   const pref=row.preferences?.[category];
   if(!row.registered||!pref)return false;
   if(state==='on')return pref.enabled===true;
   if(state==='off')return pref.enabled===false;
   if(state==='explicitOn')return pref.explicit===true&&pref.enabled===true;
   if(state==='explicitOff')return pref.explicit===true&&pref.enabled===false;
   if(state==='default')return pref.explicit===false;
  }
  return true;
 }).sort((a,b)=>a.name.localeCompare(b.name,'tr'));
 const shownRegistered=shown.filter(row=>row.registered);
 const shownActive=shownRegistered.filter(row=>row.active_subscription===true).length;
 const pct=registered.length?Math.round(active.length*100/registered.length):0;
 return <section className="panel epp-user-activity epp-notification-matrix">
  <div className="panelhead epp-activity-head"><h2>Bildirim matrisi</h2><button type="button" disabled={loading} onClick={()=>setReload(n=>n+1)}>{loading?'Yükleniyor…':'Yenile'}</button></div>
  {loading&&!data&&<p role="status">Bildirim matrisi hazırlanıyor…</p>}
  {error&&<p role="alert" className="notice">Bildirim matrisi yüklenemedi. Yetkini veya bağlantını kontrol et.</p>}
  {data&&<>
   <p className="muted epp-activity-note">Aktif abonelik, sunucuda en az bir etkin cihaz kaydı olduğunu gösterir; telefonun anlık izin veya teslim durumu değildir. Tercihler kullanıcıya özeldir ve burada değiştirilemez. Açık olması her maç bildiriminin gideceği anlamına gelmez; sistem katılım cevabını ve misafir davetini ayrıca kontrol eder.</p>
   <div className="epp-activity-metrics epp-matrix-metrics">
    <div className="epp-activity-metric"><strong>{active.length}/{registered.length}</strong><span>Aktif abonelik · %{pct}</span></div>
    <div className="epp-activity-metric"><strong>{registered.length-active.length}</strong><span>Aktif abonelik kaydı yok</span></div>
    <div className="epp-activity-metric"><strong>{rows.length-registered.length}</strong><span>Hesap eşleşmemiş</span></div>
   </div>
   <div className="epp-activity-filters epp-matrix-filters">
    <label>Oyuncu ara<input aria-label="Oyuncu ara" type="search" placeholder="Ad veya soyad" value={search} onChange={event=>setSearch(event.target.value)}/></label>
    <label>Telefon aboneliği<select aria-label="Telefon aboneliği" value={subscription} onChange={event=>setSubscription(event.target.value)}>
     <option value="all">Tümü</option><option value="active">Aktif abonelik</option><option value="none">Aktif kayıt yok</option><option value="unlinked">Hesap eşleşmemiş</option>
    </select></label>
    <label>Bildirim türü<select aria-label="Bildirim türü" value={category} onChange={event=>{setCategory(event.target.value);if(event.target.value==='all')setState('all');}}>
     <option value="all">Tüm türler</option>{columns.map(col=><option value={col.kind} key={col.kind}>{col.short}</option>)}
    </select></label>
    <label>Tercih durumu<select aria-label="Tercih durumu" disabled={category==='all'} value={state} onChange={event=>setState(event.target.value)}>
     <option value="all">Tümü</option><option value="on">Etkin açık</option><option value="off">Etkin kapalı</option><option value="explicitOn">Onay verilmiş</option><option value="explicitOff">Kullanıcı kapatmış</option><option value="default">Varsayılan</option>
    </select></label>
   </div>
   <div className="epp-matrix-legend" aria-label="Matris açıklaması">
    <span><i className="epp-matrix-state on">✓</i> Kullanıcı açmış</span>
    <span><i className="epp-matrix-state off">×</i> Kullanıcı kapatmış</span>
    <span><i className="epp-matrix-state default">○</i> Varsayılan, seçim yok</span>
    <span><i className="epp-matrix-state neutral">—</i> Hesap yok</span>
   </div>
   <p className="muted epp-matrix-scroll-hint">Bildirim türlerini görmek için tabloyu yana kaydır. İsimler ve başlıklar sabit kalır.</p>
   <div className="table-wrap epp-matrix-scroll" data-no-page-swipe tabIndex={0} role="region" aria-label="Bildirim matrisi, yatay ve dikey kaydırılabilir">
    <table className="epp-matrix-table">
     <colgroup><col className="epp-matrix-name-col"/><col className="epp-matrix-phone-col"/>{columns.map(col=><col className="epp-matrix-type-col" key={col.kind}/>)}</colgroup>
     <thead><tr><th scope="col" className="epp-matrix-sticky-name"># · Oyuncu</th><th scope="col">Telefon aboneliği</th>{columns.map(col=><th key={col.kind} scope="col" title={col.label}>{col.short}</th>)}</tr></thead>
     <tbody>{shown.map((row,index)=><tr key={row.player_id}>
      <th scope="row" className="epp-matrix-sticky-name"><span className="epp-matrix-name-content"><span className="epp-activity-rank" aria-label={(index+1)+'. sıra'}>{index+1}</span><span>{row.name}</span></span></th><td><SubscriptionCell row={row}/></td>
      {columns.map(col=><td key={col.kind}><StateCell pref={row.preferences?.[col.kind]} registered={row.registered} label={col.label} name={row.name}/></td>)}
     </tr>)}</tbody>
     <tfoot><tr><th scope="row" className="epp-matrix-sticky-name">Görünen toplam</th><td><strong>{shownActive}/{shownRegistered.length}</strong><small>Abone</small></td>
      {columns.map(col=>{const enabled=shownRegistered.filter(row=>row.preferences?.[col.kind]?.enabled===true).length;const explicit=shownRegistered.filter(row=>row.preferences?.[col.kind]?.enabled===true&&row.preferences?.[col.kind]?.explicit===true).length;
       return <td key={col.kind}><strong>{enabled}/{shownRegistered.length}</strong><small>{explicit} onaylı</small></td>;
      })}
     </tr></tfoot>
    </table>
   </div>
   {!shown.length&&<p className="muted" role="status">Bu filtrelere uyan oyuncu yok.</p>}
   <p className="muted epp-activity-note">{shown.length} oyuncu · Sütun toplamları görüntülenen kayıtlı hesaplar içindir. Varsayılan açık tercihler etkin sayıya dahil, onay sayısına dahil değildir.</p>
  </>}
 </section>;
}

import React,{useCallback,useEffect,useState} from 'react';
import {supabase} from './supabase';
export const notificationRoutes=Object.freeze(Object.assign(Object.create(null),{
 participation:'Katılım',matches:'Maçlar',ratings:'Değerlendirme',notifications:'Bildirimler'
}));
const categories=[
 ['poll_open','Katılım anketi','Anket açıldığında, misafir veya yedek liste daveti geldiğinde','📋'],
 ['poll_reminder','Katılım hatırlatması','24 saat sonra, cevabın yoksa veya kararsızsan','⏳'],
 ['roster_full','Kadro tamamlandı','Kontenjan dolduğunda, maç için hayır demediysen','✅'],
 ['teams','Takımlar açıklandı','Saha dizilişleri kaydedildiğinde, katılacaksan','👕'],
 ['match_reminder','Maç hatırlatması','Maçtan 2 saat önce, katılacaksan','⚽'],
 ['payment_reminder','Maç ücreti hatırlatması','Maç günü 12:45’te, ücretini henüz ödemediysen','💳'],
 ['schedule_change','Saha / saat değişikliği','Maç tarihi, saati veya saha değiştiğinde, katılacaksan','🗓️'],
 ['result','Maç sonucu','Skor açıklandığında','📊'],
 ['rating','Performans değerlendirmesi','Oynadığın maç puanlamaya açıldığında veya eksik değerlendirmen hatırlatıldığında','⭐'],
 ['mvp','Maçın adamı','Oylama sonucu kesinleştiğinde','🏆'],
 ['cancelled','Maç / anket iptali','İptal edildiğinde','❌'],
 ['announcement','Yönetici duyurusu','Sana yönelik lig duyurularında','📢']
];
export const notificationCategories=categories;
export const notificationKinds=categories.map(([kind])=>kind);
const labels=Object.fromEntries(categories.map(([k,t])=>[k,t]));
const signs=Object.fromEntries(categories.map(([k,t,d,i])=>[k,i]));
const check=r=>{if(r.error)throw r.error;return r.data};
const userMessage=e=>e?.message||'Bir sorun oluştu. Tekrar dene.';
const date=v=>new Date(v).toLocaleString('tr-TR',{timeZone:'Europe/Istanbul',dateStyle:'short',timeStyle:'short'});
const inboxChanged=()=>window.dispatchEvent(new Event('epp-notifications-changed'));
function useRefresh(fn){
 useEffect(()=>{
  const update=()=>{if(document.visibilityState==='visible')void fn();};
  update();const timer=setInterval(update,60000);
  window.addEventListener('focus',update);document.addEventListener('visibilitychange',update);window.addEventListener('epp-notifications-changed',update);
  return()=>{clearInterval(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',update);window.removeEventListener('epp-notifications-changed',update);};
 },[fn]);
}
export function NotificationBell({session,leagueId,onOpen}){
 const uid=session?.user?.id;const [count,setCount]=useState(0);
 const refresh=useCallback(async()=>{
  if(!uid)return;
  try{const {count,error}=await supabase.from('epp_notifications').select('id',{count:'exact',head:true}).eq('user_id',uid).eq('league_id',leagueId).is('read_at',null);if(!error)setCount(count||0);}catch{}
 },[uid,leagueId]);
 useRefresh(refresh);
 return <button type="button" className="epp-notification-bell" onClick={onOpen} title="Bildirimler" aria-label={'Bildirimler'+(count?', '+count+' okunmamış':'')}>
  <svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
  {count>0&&<span className="epp-bell-count">{count>99?'99+':count}</span>}
 </button>
}
export function NotificationCenter({session,leagueId,onNavigate}){
 const uid=session.user.id;const [items,setItems]=useState([]),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[error,setError]=useState(''),[limit,setLimit]=useState(40),[unreadOnly,setUnreadOnly]=useState(false);
 const load=useCallback(async()=>{
  try{
   let query=supabase.from('epp_notifications').select('id,kind,title,body,route,created_at,read_at').eq('user_id',uid).eq('league_id',leagueId);
   if(unreadOnly)query=query.is('read_at',null);
   setItems(check(await query.order('created_at',{ascending:false}).order('id',{ascending:false}).limit(limit))||[]);setError('');
  }catch(e){setError('Bildirimler yüklenemedi. '+userMessage(e));}finally{setLoading(false);}
 },[uid,leagueId,limit,unreadOnly]);
 useRefresh(load);
 async function read(item,open){
  if(busy)return;setBusy(true);setError('');
  try{
   if(!item.read_at){check(await supabase.from('epp_notifications').update({read_at:new Date().toISOString()}).eq('id',item.id).eq('user_id',uid).eq('league_id',leagueId).is('read_at',null));await load();inboxChanged();}
   if(open&&notificationRoutes[item.route]&&item.route!=='notifications')onNavigate(notificationRoutes[item.route]);
  }catch(e){setError(userMessage(e));}finally{setBusy(false);}
 }
 async function readAll(){
  if(busy)return;setBusy(true);
  try{check(await supabase.from('epp_notifications').update({read_at:new Date().toISOString()}).eq('user_id',uid).eq('league_id',leagueId).is('read_at',null));await load();inboxChanged();}
  catch(e){setError(userMessage(e));}finally{setBusy(false);}
 }
 return <section className="panel epp-notification-panel">
  <div className="panelhead"><h2>Bildirim merkezi</h2><button type="button" onClick={()=>onNavigate('Giriş')}>Tercihler</button></div>
  <div className="epp-notification-actions"><button type="button" className={!unreadOnly?'primary':''} onClick={()=>setUnreadOnly(false)}>Tümü</button><button type="button" className={unreadOnly?'primary':''} onClick={()=>setUnreadOnly(true)}>Okunmamış</button><button type="button" disabled={busy} onClick={readAll}>Tümünü okundu işaretle</button></div>
  {error&&<p role="alert" className="notice">{error}</p>}
  {loading?<p>Bildirimler yükleniyor…</p>:items.length===0?<p className="muted">{unreadOnly?'Okunmamış bildirimin yok.':'Henüz bildirimin yok. Yeni lig gelişmeleri burada görünecek.'}</p>:
  <div className="epp-notification-list">{items.map(n=><button type="button" key={n.id} className={'epp-notification-row'+(!n.read_at?' unread':'')} disabled={busy} onClick={()=>read(n,true)}>
   <span className="epp-notification-icon" aria-hidden="true">{signs[n.kind]||'🔔'}</span><span className="epp-notification-copy"><strong>{n.title}</strong><span>{n.body}</span><small>{date(n.created_at)} · {!n.read_at?'Yeni':'Okundu'}</small></span>{!n.read_at&&<span className="epp-notification-dot" aria-label="Okunmamış"/>}
  </button>)}</div>}
  {items.length>=limit&&<button type="button" onClick={()=>setLimit(n=>n+40)}>Daha fazla göster</button>}
 </section>
}
function defaultPrefs(){return Object.fromEntries(categories.map(([kind])=>[kind,true]))}
export function NotificationPreferences({session,leagueId}){
 const uid=session.user.id;const [prefs,setPrefs]=useState(defaultPrefs),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 useEffect(()=>{
 let alive=true,request=0;
 function load(){
  const id=++request;setReady(false);
  supabase.from('epp_notification_preferences').select('kind,enabled').eq('user_id',uid).eq('league_id',leagueId).then(r=>{
   if(!alive||id!==request)return;if(r.error){setMessage('Tercihler alınamadı. '+userMessage(r.error));return;}
   const saved=Object.fromEntries((r.data||[]).map(v=>[v.kind,v.enabled]));
   const defaults=defaultPrefs();
   if(!Object.hasOwn(saved,'payment_reminder')&&notificationKinds.filter(k=>k!=='payment_reminder').every(k=>saved[k]===false))defaults.payment_reminder=false;
   setPrefs({...defaults,...saved});setReady(true);
  }).catch(e=>{if(alive&&id===request)setMessage(userMessage(e));});
 }
 const refresh=e=>{if(e.detail?.userId===uid&&e.detail?.leagueId===leagueId)load();};
 load();window.addEventListener('epp-notification-prefs-changed',refresh);
 return()=>{alive=false;window.removeEventListener('epp-notification-prefs-changed',refresh);};
 },[uid,leagueId]);
 async function save(values){
  if(busy||!ready)return;setBusy(true);setMessage('');
  try{check(await supabase.from('epp_notification_preferences').upsert(Object.entries(values).map(([kind,enabled])=>({user_id:uid,league_id:leagueId,kind,enabled})),{onConflict:'user_id,league_id,kind'}));setPrefs(p=>({...p,...values}));setMessage('Bildirim tercihlerin kaydedildi.');}
  catch(e){setMessage(userMessage(e));}finally{setBusy(false);}
 }
 return <section className="panel epp-notification-panel">
  <h2>Bildirim tercihleri</h2><p className="muted">Telefonuna hangi bildirimlerin gelmesini istediğini seç. Bildirimler her maçta katılım cevabına ve davet durumuna göre otomatik süzülür. Gelemiyorum seçersen yalnızca maç sonucu, maçın oyuncusu, iptal ve duyurular gelir. Uygulama içindeki bildirim merkezinde sana yönelik gelişmeleri görebilirsin. Varsayılan olarak tüm türler açıktır; dilediğini kapatabilirsin. Tercihler tüm cihazlarında geçerlidir; telefon izni her cihazda ayrıca açılır. Lig yöneticileri tercihlerini ve aktif abonelik durumunu görüntüleyebilir ancak değiştiremez.</p>
  <div className="epp-notification-actions"><button type="button" disabled={!ready||busy} onClick={()=>save(Object.fromEntries(categories.map(([k])=>[k,true])))}>Tümünü aç</button><button type="button" disabled={!ready||busy} onClick={()=>save(Object.fromEntries(categories.map(([k])=>[k,false])))}>Tümünü kapat</button></div>
  <div className="epp-notification-preferences">{categories.map(([kind,title,description,icon])=><label key={kind} className="epp-notification-pref"><span aria-hidden="true">{icon}</span><span><strong>{title}</strong><small>{description}</small></span><input type="checkbox" checked={Boolean(prefs[kind])} disabled={!ready||busy} onChange={e=>save({[kind]:e.target.checked})}/></label>)}</div>
  {message&&<p role="status">{message}</p>}
 </section>
}
export function NotificationAdmin({session,leagueId}){
 const [title,setTitle]=useState(''),[body,setBody]=useState(''),[mode,setMode]=useState('all'),[players,setPlayers]=useState([]),[chosen,setChosen]=useState([]),[ready,setReady]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[report,setReport]=useState([]),[reportError,setReportError]=useState(''),[search,setSearch]=useState('');
 const refresh=useCallback(async()=>{
  try{setReport(check(await supabase.rpc('epp_notification_report',{p_league:leagueId}))||[]);setReportError('');}catch(e){setReportError(userMessage(e));}
 },[leagueId]);
 useRefresh(refresh);
 useEffect(()=>{let alive=true;supabase.from('players').select('id,first_name,last_name').eq('league_id',leagueId).eq('is_active',true).eq('is_guest',false).not('auth_user_id','is',null).order('first_name').then(r=>{
 if(!alive)return;if(r.error){setMessage('Oyuncu listesi alınamadı: '+userMessage(r.error));return;}setPlayers(r.data||[]);setReady(true);
 }).catch(e=>{if(alive)setMessage(userMessage(e));});return()=>{alive=false;};},[leagueId]);
 async function announce(e){
  e.preventDefault();if(busy||!title.trim()||!body.trim()||mode==='selected'&&(!ready||!chosen.length))return;
  if(!window.confirm(mode==='all'?'Duyuru tüm aktif lig üyelerinin bildirim merkezine eklenecek. Telefon izni ve duyuru tercihi açık cihazlara da gönderilsin mi?':chosen.length+' oyuncuya duyuru gönderilsin mi?'))return;
  setBusy(true);setMessage('');
  try{check(await supabase.rpc('epp_notification_announce',{p_league:leagueId,p_title:title.trim(),p_body:body.trim(),p_players:mode==='selected'?chosen:null}));setTitle('');setBody('');setChosen([]);setMessage('Duyuru oluşturuldu. İzinli cihazlar sıraya alındı.');await refresh();inboxChanged();}
  catch(e){setMessage(userMessage(e));}finally{setBusy(false);}
 }
 const visible=players.filter(p=>(p.first_name+' '+p.last_name).toLocaleLowerCase('tr-TR').includes(search.toLocaleLowerCase('tr-TR')));
 return <section className="panel epp-notification-panel">
  <h2>Yönetici duyurusu</h2>
  <form className="epp-notification-form" onSubmit={announce}>
   <label>Başlık<input required maxLength={80} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Duyuru başlığı"/></label>
   <label>Mesaj<textarea required rows={4} maxLength={300} value={body} onChange={e=>setBody(e.target.value)} placeholder="Oyunculara iletilecek duyuru"/><small>{body.length}/300</small></label>
   <label>Alıcılar<select value={mode} onChange={e=>setMode(e.target.value)}><option value="all">Tüm aktif lig üyeleri</option><option value="selected">Seçili oyuncular</option></select></label>
   {mode==='selected'&&<div className="epp-notification-targets"><label>Oyuncu ara<input value={search} onChange={e=>setSearch(e.target.value)}/></label><small>{chosen.length} oyuncu seçildi</small>{!ready?<p>Oyuncular yükleniyor…</p>:visible.map(p=><label className="epp-notification-target" key={p.id}><input type="checkbox" checked={chosen.includes(p.id)} onChange={e=>setChosen(old=>e.target.checked?[...old,p.id]:old.filter(id=>id!==p.id))}/>{p.first_name} {p.last_name}</label>)}</div>}
   <p className="muted">Telefon bildirimleri yalnızca izin ve ilgili tercih açık cihazlara iletilir. Mesaj kilit ekranında görünebilir.</p>
   <button type="submit" className="primary" disabled={busy||!title.trim()||!body.trim()||mode==='selected'&&(!ready||!chosen.length)}>{busy?'Gönderiliyor…':'Duyuruyu gönder'}</button>
  </form>
  {message&&<p role="status">{message}</p>}
  <div className="panelhead"><h2>Gönderim durumu</h2><button type="button" onClick={refresh}>Yenile</button></div>
  <p className="muted">“Gönderildi” telefon bildirim hizmetinin mesajı kabul ettiğini gösterir; cihazda görüldüğünün garantisi değildir.</p>
  {reportError&&<p role="alert">{reportError}</p>}
  {report.length===0?<p className="muted">Henüz yeni bildirim kaydı yok.</p>:<div className="epp-notification-report">{report.map(r=><article key={r.id}><strong>{r.title}</strong><small>{date(r.created_at)} · {labels[r.kind]||r.kind}</small><div><span>{r.recipients} üye</span><span>{r.devices} cihaz</span><span className="epp-report-success">{r.sent} gönderildi</span><span>{r.pending} sırada</span><span>{r.failed} başarısız</span></div></article>)}</div>}
 </section>
}

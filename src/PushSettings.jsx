import {useBrand} from './Brand';
import React,{useEffect,useRef,useState} from 'react';
import { supabase } from './supabase';
import { notificationKinds } from './Notifications';

const promptKey=(userId,leagueId)=>'epp-push-prompt-v1:'+leagueId+':'+userId;
function readDismissed(userId,leagueId){try{return localStorage.getItem(promptKey(userId,leagueId))==='1';}catch{return false;}}
function setDismissed(userId,leagueId,value){try{if(value)localStorage.setItem(promptKey(userId,leagueId),'1');else localStorage.removeItem(promptKey(userId,leagueId));}catch{}}
const changed=(userId,leagueId,source,dismiss)=>window.dispatchEvent(new CustomEvent('epp-device-push-changed',{detail:{userId,leagueId,source,dismiss}}));

function supported() {
  return typeof window!=='undefined'&&window.isSecureContext&&'Notification' in window&&
    'serviceWorker' in navigator&&'PushManager' in window;
}
function ios() {
  return /iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
}
function keyBytes(value) {
  const s=(value+'='.repeat((4-value.length%4)%4)).replace(/-/g,'+').replace(/_/g,'/');
  return Uint8Array.from(atob(s),c=>c.charCodeAt(0));
}
function checked(result) {if(result.error)throw result.error;return result.data;}
async function registration() {
  const current=await navigator.serviceWorker.getRegistration('/');
  if(!current)await navigator.serviceWorker.register('/sw.js');
  let timer;
  try {
    return await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error('Bildirim servisi hazırlanıyor. Tekrar dene.')),8000);})]);
  } finally {clearTimeout(timer);}
}
export async function unsubscribeLocalPush() {
  if(!('serviceWorker' in navigator)||!('PushManager' in window))return;
  const reg=await navigator.serviceWorker.getRegistration('/');
  const subscription=await reg?.pushManager.getSubscription();
  if(subscription)await subscription.unsubscribe();
  if(reg?.getNotifications)for(const n of await reg.getNotifications())n.close();
}
export async function disableDevicePush(userId,leagueId,preserveDevice=false) {
  if(!('serviceWorker' in navigator)||!('PushManager' in window))return;
  const reg=await navigator.serviceWorker.getRegistration('/');
  const subscription=await reg?.pushManager.getSubscription();
  if(!subscription)return;
  if(preserveDevice){
    checked(await supabase.from('epp_push_subscriptions').delete().eq('user_id',userId).eq('league_id',leagueId).eq('endpoint',subscription.endpoint));
    return;
  }
  let removed=false;
  try {
    if(userId){
      checked(await supabase.from('epp_push_subscriptions').delete().eq('user_id',userId).eq('league_id',leagueId).eq('endpoint',subscription.endpoint));
      removed=true;
    }
  }finally{
    const result=await subscription.unsubscribe().catch(()=>false);
    if(!removed&&!result)throw new Error('Cihaz bildirimi kapatılamadı.');
  }
}
// Signing out is account-wide on this device, unlike disabling one league.
export async function disableAllDevicePush(userId){
 if(!('serviceWorker' in navigator)||!('PushManager' in window))return;
 const reg=await navigator.serviceWorker.getRegistration('/');
 const sub=await reg?.pushManager.getSubscription();
 if(sub){
  let removed=false,unsubscribed=false;
  try{if(userId){checked(await supabase.from('epp_push_subscriptions').delete().eq('user_id',userId).eq('endpoint',sub.endpoint));removed=true;}}catch{}
  try{unsubscribed=await sub.unsubscribe();}catch{}
  if(!removed&&!unsubscribed)throw new Error('Cihaz bildirimleri kapatılamadı. Tekrar dene.');
 }
 if(reg?.getNotifications)for(const n of await reg.getNotifications())n.close();
}
const missingRpc=error=>['PGRST202','42883'].includes(error?.code);
async function deviceStatus(endpoint,multiLeague){
 const r=await supabase.rpc('epp_push_device_owned',{p_endpoint:endpoint||''});
 if(!r.error)return {v2:true,owned:r.data===true};
 // Rollout compatibility: legacy installations have not applied the migration.
 // New multi-league mode fails closed rather than reverting to global endpoint writes.
 if(!multiLeague&&missingRpc(r.error))return {v2:false,owned:false};
 throw r.error;
}
export default function PushSettings({session,leagueId,prompt=false,onOpenSettings,multiLeague=false}) {
  const {brand}=useBrand();
  const userId=session?.user?.id;
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [active,setActive]=useState(null);
  const [permission,setPermission]=useState(supported()?Notification.permission:'unsupported');
  const [message,setMessage]=useState('');
  const [reload,setReload]=useState(0);
  const [dismissed,setPromptDismissed]=useState(()=>readDismissed(userId,leagueId));
  const [initialPrefs,setInitialPrefs]=useState(false);
  const [promptResult,setPromptResult]=useState('');
  const source=useRef({});
  useEffect(()=>{
    const refresh=e=>{
      const detail=e.detail;
      if(detail?.userId!==userId||detail?.leagueId!==leagueId||detail.source===source.current)return;
      if(detail.dismiss!==undefined)setPromptDismissed(detail.dismiss);
      setReload(v=>v+1);
    };
    window.addEventListener('epp-device-push-changed',refresh);
    return()=>window.removeEventListener('epp-device-push-changed',refresh);
  },[userId,leagueId]);
  const prepared=useRef(null);
  const mounted=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    let alive=true;
    prepared.current=null;setReady(false);setActive(null);setMessage('');
    if(!userId||!supported())return;
    async function prepare(){
      try{
        const [reg,keyRow]=await Promise.all([registration(),supabase.from('epp_push_public_key').select('public_key').eq('singleton',true).maybeSingle().then(checked)]);
        if(!keyRow?.public_key)throw new Error('Bildirim servisi henüz hazır değil.');
        const sub=await reg.pushManager.getSubscription();
        const device=await deviceStatus(sub?.endpoint,multiLeague);
        const own=sub?checked(await supabase.from('epp_push_subscriptions').select('id,enabled').eq('endpoint',sub.endpoint).eq('league_id',leagueId).eq('user_id',userId).maybeSingle()):null;
        let firstPrefs=false;
        if(prompt&&!own?.enabled){
          const pref=await supabase.from('epp_notification_preferences').select('kind').eq('league_id',leagueId).eq('user_id',userId).limit(1);
          firstPrefs=!pref.error&&(pref.data||[]).length===0;
        }
        if(alive){
          setInitialPrefs(firstPrefs);
          prepared.current={reg,key:keyBytes(keyRow.public_key),own,v2:device.v2};
          setActive(own?.enabled&&Notification.permission==='granted'?own.id:null);
          setPermission(Notification.permission);
          setReady(true);
        }
      }catch(e){if(alive)setMessage('Bildirim servisi yüklenemedi. Tekrar dene.');}
    }
    void prepare();
    return()=>{alive=false;};
  },[userId,leagueId,reload,prompt,multiLeague]);

  async function enable(){
    if(busy||!ready||!prepared.current)return;
    setBusy(true);setMessage('');
    // Native permission request is initiated directly by the user's click.
    let created=null;
    try{
      const p=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
      setPermission(p);
      if(p!=='granted'){
        setMessage('Bildirim izni verilmedi.');
        if(prompt)setPromptResult(p==='denied'?'Bildirim izni kapalı. Dilersen cihaz ayarlarından izin verip Hesabım bölümünden yeniden açabilirsin.':'Bildirim izni verilmedi. Hesabım bölümünden daha sonra tekrar deneyebilirsin.');
        return;
      }
      const {reg,key,own,v2}=prepared.current;
      let sub=await reg.pushManager.getSubscription();
      const sameAccount=sub&&(v2?(await deviceStatus(sub.endpoint,true)).owned:Boolean(own));
      if(sub&&!sameAccount){
        // A subscription bound to a different account must not be inherited.
        await sub.unsubscribe();sub=null;
      }
      if(!sub){sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});created=sub;}
      const json=sub.toJSON();
      const p256dh=json.keys?.p256dh?.replace(/=+$/,'');
      const authKey=json.keys?.auth?.replace(/=+$/,'');
      if(!p256dh||!authKey)throw new Error('Cihaz anahtarları alınamadı.');
      const row=checked(await supabase.from('epp_push_subscriptions').upsert({
        user_id:userId,league_id:leagueId,endpoint:sub.endpoint,p256dh,auth_key:authKey,enabled:true
      },{onConflict:v2?'user_id,league_id,endpoint':'endpoint'}).select('id,enabled').single());
      // The device is registered. First-time full-category consent is explicit in the prompt.
      // Never overwrite an account's existing choices.
      let preferenceWarning='';
      if(prompt&&initialPrefs){
        try{
          const existing=checked(await supabase.from('epp_notification_preferences').select('kind').eq('user_id',userId).eq('league_id',leagueId).limit(1));
          if(!existing?.length)checked(await supabase.from('epp_notification_preferences').upsert(notificationKinds.map(kind=>({user_id:userId,league_id:leagueId,kind,enabled:true})),{onConflict:'user_id,league_id,kind',ignoreDuplicates:true}));
          window.dispatchEvent(new CustomEvent('epp-notification-prefs-changed',{detail:{userId,leagueId}}));
        }catch{preferenceWarning=' Bildirim türlerini Hesabım bölümünden kontrol et.';}
      }
      setDismissed(userId,leagueId,false);
      changed(userId,leagueId,source.current,false);
      if(mounted.current){
        if(prepared.current)prepared.current.own=row;
        setActive(row.id);setPromptDismissed(false);
        setMessage('Bu cihazda telefon bildirimleri açık.'+preferenceWarning);
        if(prompt)setPromptResult('Bu cihazda telefon bildirimleri açıldı.'+preferenceWarning);
      }
    }catch(e){
      if(created)await created.unsubscribe().catch(()=>{});
      if(mounted.current)setMessage('Bildirimler açılamadı. '+(e?.message||'Tekrar dene.'));
    }finally{if(mounted.current)setBusy(false);}
  }
  async function disable(){
    if(busy)return;
    setBusy(true);setMessage('');
    try{
      await disableDevicePush(userId,leagueId,prepared.current?.v2===true);
      setDismissed(userId,leagueId,true);
      changed(userId,leagueId,source.current,true);
      setPromptDismissed(true);
      if(mounted.current){setActive(null);if(prepared.current)prepared.current.own=null;setMessage(multiLeague?'Bu ligdeki telefon bildirimleri kapatıldı. Diğer lig tercihlerin değişmedi.':'Bu cihazda bildirimler kapatıldı.');}
    }catch(e){
      if(mounted.current)setMessage('Bildirim durumu güncellenemedi. Tekrar dene.');
    }finally{if(mounted.current)setBusy(false);}
  }
  async function test(){
    if(busy||!active)return;
    setBusy(true);setMessage('');
    try{
      checked(await supabase.rpc('epp_push_request_test',{p_subscription_id:active}));
      if(mounted.current)setMessage('Test bildirimi sıraya alındı. Yaklaşık bir dakika içinde telefonuna ulaşması bekleniyor.');
    }catch(e){if(mounted.current)setMessage(e?.message||'Test bildirimi gönderilemedi.');}
    finally{if(mounted.current)setBusy(false);}
  }
  if(!userId)return null;
  if(prompt){
    const later=()=>{
      setDismissed(userId,leagueId,true);
      setPromptDismissed(true);
      setPromptResult('');
    };
    const finish=()=>setPromptResult('');
    if(promptResult)return <aside className="epp-push-onboarding" aria-label="Bildirim durumu" role="status">
      <div className="epp-push-onboarding-copy"><strong>🔔 Telefon bildirimleri</strong><p>{promptResult}</p></div>
      <div className="epp-push-onboarding-actions">
        <button type="button" onClick={()=>{finish();onOpenSettings?.();}}>Bildirim tercihleri</button>
        <button type="button" onClick={active?finish:later}>Tamam</button>
      </div>
    </aside>;
    if(dismissed||active||permission==='unsupported'||permission==='denied'||!ready)return null;
    return <aside className="epp-push-onboarding" aria-labelledby="epp-push-onboarding-title">
      <span className="epp-push-onboarding-icon" aria-hidden="true">🔔</span>
      <div className="epp-push-onboarding-copy">
        <strong id="epp-push-onboarding-title">Lig bildirimlerini etkinleştirmek ister misin?</strong>
        <p>{initialPrefs?'Anket, maç, değerlendirme ve yönetici duyurularından haberdar ol. Onaylarsan tüm bildirim türleri hesabında açılır; Hesabım’dan seçimini değiştirebilirsin.':'Bu cihazda telefon bildirimlerini aç. Hesabındaki mevcut bildirim tercihlerin değişmeyecek.'}</p>
        {message&&<p role="status">{message}</p>}
      </div>
      <div className="epp-push-onboarding-actions">
        <button type="button" className="primary" disabled={busy} onClick={enable}>{busy?'Etkinleştiriliyor…':initialPrefs?'Tüm bildirimleri aç':'Bildirimleri aç'}</button>
        <button type="button" disabled={busy} onClick={later}>Şimdi değil</button>
      </div>
    </aside>;
  }
  return <section className="panel epp-push-settings" aria-label="Telefon bildirimleri">
    <h3>Telefon bildirimleri</h3>
    {permission==='unsupported'?
      <p>{ios()?'Bildirim almak için '+brand.short_name+' uygulamasını Safari’den Ana Ekrana Ekle, ardından ana ekrandan aç. iOS 16.4 veya üzeri gerekir.':'Bu tarayıcı telefon bildirimlerini desteklemiyor.'}</p>:
      <>
        {active?<div className="epp-push-state"><span aria-hidden="true">🔔</span> Telefon bildirimleri açık</div>:
          <p>Lig gelişmeleri için telefon bildirimlerini aç. Türleri Hesabım bölümünden seçebilirsin.</p>}
        {permission==='denied'&&!active?<p>Bildirim izni kapalı. Cihazın veya tarayıcının site ayarlarından açabilirsin.</p>:null}
        <div className="epp-push-actions">
          {active?<><button type="button" disabled={busy} onClick={test}>Test bildirimi gönder</button><button type="button" disabled={busy} onClick={disable}>Bildirimleri kapat</button></>:
            permission!=='denied'&&<button type="button" className="primary" disabled={!ready||busy} onClick={enable}>🔔 Bildirimleri aç</button>}
          {!ready&&message&&<button type="button" onClick={()=>setReload(v=>v+1)}>Tekrar dene</button>}
        </div>
        {message&&<p className="epp-push-message" role="status">{message}</p>}
      </>}
  </section>;
}

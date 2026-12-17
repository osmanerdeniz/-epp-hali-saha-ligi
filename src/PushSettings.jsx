import React,{useEffect,useRef,useState} from 'react';
import { supabase } from './supabase';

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
}
export async function disableDevicePush(userId,leagueId) {
  if(!('serviceWorker' in navigator)||!('PushManager' in window))return;
  const reg=await navigator.serviceWorker.getRegistration('/');
  const subscription=await reg?.pushManager.getSubscription();
  if(!subscription)return;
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
export default function PushSettings({session,leagueId,compact=false}) {
  const userId=session?.user?.id;
  const [ready,setReady]=useState(false);
  const [busy,setBusy]=useState(false);
  const [active,setActive]=useState(null);
  const [permission,setPermission]=useState(supported()?Notification.permission:'unsupported');
  const [message,setMessage]=useState('');
  const [reload,setReload]=useState(0);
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
        const own=sub?checked(await supabase.from('epp_push_subscriptions').select('id,enabled').eq('endpoint',sub.endpoint).eq('league_id',leagueId).eq('user_id',userId).maybeSingle()):null;
        if(alive){
          prepared.current={reg,key:keyBytes(keyRow.public_key),own};
          setActive(own?.enabled&&Notification.permission==='granted'?own.id:null);
          setPermission(Notification.permission);
          setReady(true);
        }
      }catch(e){if(alive)setMessage('Bildirim servisi yüklenemedi. Tekrar dene.');}
    }
    void prepare();
    return()=>{alive=false;};
  },[userId,leagueId,reload]);

  async function enable(){
    if(busy||!ready||!prepared.current)return;
    setBusy(true);setMessage('');
    // Native permission request is initiated directly by the user's click.
    let created=null;
    try{
      const p=Notification.permission==='default'?await Notification.requestPermission():Notification.permission;
      setPermission(p);
      if(p!=='granted'){setMessage('Bildirim izni verilmedi.');return;}
      const {reg,key,own}=prepared.current;
      let sub=await reg.pushManager.getSubscription();
      if(sub&&!own){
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
      },{onConflict:'endpoint'}).select('id,enabled').single());
      if(mounted.current){prepared.current.own=row;setActive(row.id);setMessage('Bu cihazda telefon bildirimleri açık.');}
    }catch(e){
      if(created)await created.unsubscribe().catch(()=>{});
      if(mounted.current)setMessage('Bildirimler açılamadı. '+(e?.message||'Tekrar dene.'));
    }finally{if(mounted.current)setBusy(false);}
  }
  async function disable(){
    if(busy)return;
    setBusy(true);setMessage('');
    try{
      await disableDevicePush(userId,leagueId);
      if(mounted.current){setActive(null);if(prepared.current)prepared.current.own=null;setMessage('Bu cihazda bildirimler kapatıldı.');}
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
  return <section className={compact?'epp-push-settings epp-push-compact':'panel epp-push-settings'} aria-label="Telefon bildirimleri">
    {!compact&&<h3>Telefon bildirimleri</h3>}
    {permission==='unsupported'?
      <p>{ios()?'Bildirim almak için EPP’yi Safari’den Ana Ekrana Ekle, ardından ana ekrandan aç. iOS 16.4 veya üzeri gerekir.':'Bu tarayıcı telefon bildirimlerini desteklemiyor.'}</p>:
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

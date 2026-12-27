import {useBrand,DEFAULT_BRAND} from './Brand';
import {LEGACY_LEAGUE_ID} from './LeagueScope';
import React,{useEffect,useRef,useState} from 'react';

const SNOOZE='epp-install-reminder-v1', INSTALLED='epp-installed-v1';
const WEEK=7*24*60*60*1000;
let installEvent=null;
const read=k=>{try{return localStorage.getItem(k)}catch{return null}};
const write=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
const ua=navigator.userAgent||'';
const ios=/iPad|iPhone|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const mobile=ios||/Android/i.test(ua);
const embedded=/WhatsApp|Instagram|FBAN|FBAV|; wv\)/i.test(ua);
const authCallback=()=>new URLSearchParams(location.search).has('code')||/access_token=|type=recovery/i.test(location.hash);
const invite=()=>new URLSearchParams(location.search).has('invite');

window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;window.dispatchEvent(new Event('epp-install-available'))});
window.addEventListener('appinstalled',()=>{installEvent=null;write(INSTALLED,'1');window.dispatchEvent(new Event('epp-installed'))});

export function InstallLink(){
 const [hidden,setHidden]=useState(()=>!mobile||standalone()||read(INSTALLED)==='1');
 useEffect(()=>{const hide=()=>setHidden(true);window.addEventListener('epp-installed',hide);return()=>window.removeEventListener('epp-installed',hide)},[]);
 if(hidden)return null;
 return <section className="panel"><h3>Telefonuna ekle</h3><p>Ligimize ana ekrandan tek dokunuşla ulaş.</p><button type="button" className="primary" onClick={()=>window.dispatchEvent(new Event('epp-install-open'))}>Uygulamayı yükle</button></section>;
}

export default function InstallPrompt(){
  const {brand:leagueBrand}=useBrand();
  const brand=leagueBrand.league_id===LEGACY_LEAGUE_ID?leagueBrand:{...DEFAULT_BRAND,logoUrl:'/epp-logo.svg'};
 const [open,setOpen]=useState(false),[guide,setGuide]=useState(false),[busy,setBusy]=useState(false),[ready,setReady]=useState(Boolean(installEvent)),[notice,setNotice]=useState('');
 const dialog=useRef(null);
 const dismiss=()=>{write(SNOOZE,String(Date.now()+WEEK));setOpen(false)};
 useEffect(()=>{
  if(standalone()){write(INSTALLED,'1');return}
  if(!mobile||read(INSTALLED)==='1')return;
  const show=()=>{if(!standalone()&&read(INSTALLED)!=='1'){setGuide(false);setNotice('');setOpen(true)}};
  const available=()=>setReady(Boolean(installEvent));
  const installed=()=>{setOpen(false);setReady(false)};
  window.addEventListener('epp-install-open',show);
  window.addEventListener('epp-install-available',available);
  window.addEventListener('epp-installed',installed);
  const timer=!authCallback()&&Number(read(SNOOZE)||0)<=Date.now()?setTimeout(show,600):null;
  return()=>{clearTimeout(timer);window.removeEventListener('epp-install-open',show);window.removeEventListener('epp-install-available',available);window.removeEventListener('epp-installed',installed)}
 },[]);
 useEffect(()=>{const el=dialog.current;if(!el)return;if(open&&!el.open)el.showModal();else if(!open&&el.open)el.close()},[open]);
 async function install(){
  if(!installEvent){setGuide(true);return}
  const event=installEvent;installEvent=null;setReady(false);setBusy(true);
  try{await event.prompt();const choice=await event.userChoice;if(choice?.outcome==='accepted'){setOpen(false);write(SNOOZE,String(Date.now()+WEEK))}else dismiss()}
  catch{setGuide(true);setNotice('Otomatik yükleme açılamadı. Aşağıdaki adımları kullanabilirsin.')}
  finally{setBusy(false)}
 }
 async function copy(){
  try{await navigator.clipboard.writeText(location.href);setNotice('Bağlantı kopyalandı. Tarayıcıya yapıştırabilirsin.')}
  catch{setNotice('Bağlantıyı WhatsApp mesajından kopyalayıp tarayıcıya yapıştır.')}
 }
 return <dialog ref={dialog} className="epp-install-dialog" aria-labelledby="epp-install-title" onCancel={e=>{e.preventDefault();dismiss()}}>
  <style>{`
   .epp-install-dialog{width:min(420px,calc(100% - 32px));max-height:85dvh;overflow:auto;box-sizing:border-box;border:1px solid #609b87;border-radius:22px;padding:24px;background:#10291f;color:#fff;box-shadow:0 16px 70px #0009;text-align:center;font:inherit}
   .epp-install-dialog::backdrop{background:rgba(0,12,8,.76)}
   .epp-install-dialog img{width:88px;height:88px;object-fit:contain;border-radius:16px}
   .epp-install-dialog h2{font-size:1.35rem;margin:16px 0 10px}
   .epp-install-dialog p{line-height:1.45;margin:10px 0}
   .epp-install-dialog ul,.epp-install-dialog ol{text-align:left;padding-left:24px;line-height:1.6;margin:14px 0}
   .epp-install-dialog button{display:block;width:100%;margin-top:12px;min-height:44px}
   .epp-install-dialog .epp-install-primary{background:#19794e;border:1px solid #83c8a3;color:white;border-radius:12px;font-weight:700}
   .epp-install-dialog .epp-install-later{background:transparent;border:0;color:#d1e6db}
   .epp-install-dialog small{display:block;color:#c3d8cd;margin-top:12px}
   .epp-install-dialog .epp-install-note{font-size:.9rem;background:#244538;padding:10px;border-radius:10px}
  `}</style>
  <img src={brand.logoUrl} alt={brand.app_name+" arması"}/>
  <h2 id="epp-install-title">{guide?'Ana ekrana ekleme':'Ligin her an yanında!'}</h2>
  {!guide?<><p>{brand.app_name} uygulamasını telefonunun ana ekranına ekle.</p><ul><li>Haftalık maçlar ve katılım anketleri</li><li>Oyuncu puanları ve sıralamalar</li><li>Tek dokunuşla tam ekran erişim</li></ul>
   {invite()&&<p className="epp-install-note">Davet bağlantısındaki kayıt işlemini bu tarayıcıda tamamla. Sonra uygulamayı ana ekrandan açabilirsin.</p>}
   <button type="button" className="epp-install-primary" disabled={busy} onClick={install}>{busy?'Yükleme onayı bekleniyor…':'Uygulamayı telefonuma yükle'}</button>
   <small>Ücretsiz · Uygulama mağazası gerekmez</small></>:<>
   {embedded&&<p className="epp-install-note">Bağlantı bir mesajlaşma uygulamasında açılmış olabilir. Menüden tarayıcıda aç seçeneğini kullan veya bağlantıyı kopyala.</p>}
   {ios?<ol><li>Bağlantıyı Safari'de aç.</li><li><strong>Paylaş ↑</strong> düğmesine dokun.</li><li><strong>Ana Ekrana Ekle ⊞</strong> seçeneğini seç.</li><li>Varsa “Web Uygulaması Olarak Aç” seçeneğini etkinleştir ve <strong>Ekle</strong>'ye dokun.</li></ol>:<ol><li>Bağlantıyı Chrome'da aç.</li><li>Sağ üstteki <strong>⋮</strong> menüsüne dokun.</li><li><strong>Uygulamayı yükle</strong> veya <strong>Ana ekrana ekle</strong> seçeneğini seç.</li><li>Onayla.</li></ol>}
   {ready&&<button type="button" className="epp-install-primary" disabled={busy} onClick={install}>Yükleme onayını aç</button>}
   {!authCallback()&&<button type="button" onClick={copy}>Bağlantıyı kopyala</button>}
   {notice&&<p role="status">{notice}</p>}
  </>}
  <button type="button" className="epp-install-later" onClick={dismiss}>Şimdi değil, devam et</button>
 </dialog>;
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
// No authenticated data, HTML or API responses are stored by this worker.
const RECOVERY_HTML = `<!doctype html>
<html lang="tr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#10291f"><title>EPP · Bağlantı sorunu</title>
<style>html{color-scheme:dark}body{box-sizing:border-box;margin:0;min-height:100vh;background:#10291f;color:#fff;font:17px system-ui,-apple-system,sans-serif;padding:24px;display:grid;place-items:center}main{width:min(100%,420px)}h1{font-size:28px;margin:0 0 12px}p{line-height:1.5;color:#dbe9e1}button{font:inherit;font-weight:700;background:#d2edd2;color:#10291f;border:0;border-radius:10px;padding:14px 22px;width:100%;margin:12px 0;cursor:pointer}small{display:block;color:#b9d2c1;line-height:1.45}</style></head>
<body><main role="status"><h1>Bağlantı kurulamadı</h1><p>Lig uygulamasına şu anda ulaşılamıyor. İnternet bağlantın açık olsa bile geçici bir bağlantı sorunu yaşanabilir.</p><button id="retry" type="button">Tekrar dene</button><small>Bağlantı geri geldiğinde uygulama yeniden açılmayı deneyecek. İstersen Wi-Fi ve mobil veri arasında geçiş yapabilirsin.</small><noscript><p>Tekrar açmak için sayfayı yenile.</p></noscript></main>
<script>
(function(){
  let retrying=false;
  const retry=()=>{if(!retrying){retrying=true;location.reload();}};
  document.getElementById('retry').addEventListener('click',retry);
  window.addEventListener('online',retry,{once:true});
  if('serviceWorker' in navigator){
    navigator.serviceWorker.addEventListener('controllerchange',retry,{once:true});
    navigator.serviceWorker.getRegistration().then(r=>r&&r.update()).catch(()=>{});
  }
  // A temporary radio/network failure can occur even with the phone online.
  // Retry once after a short delay; guard against an endless reload loop.
  try{
    const key='epp-navigation-retry-at', now=Date.now();
    if(navigator.onLine!==false&&now-Number(sessionStorage.getItem(key)||0)>60000){
      sessionStorage.setItem(key,String(now));
      setTimeout(retry,4000);
    }
  }catch{}
})();
</script></body></html>`;
const transientStatus = new Set([502,503,504]);
async function fetchNavigation(request) {
  // Mobile networks can fail during the first request after resuming the app.
  for(let attempt=0;attempt<2;attempt++){
    const controller=new AbortController();
    const deadline=setTimeout(()=>controller.abort(),8000);
    try{
      const response=await fetch(request,{signal:controller.signal,...(attempt===1?{cache:'reload'}:{})});
      if(!transientStatus.has(response.status))return response;
    }catch{}
    finally{clearTimeout(deadline);}
    if(attempt===0)await new Promise(resolve=>setTimeout(resolve,500));
  }
  return new Response(RECOVERY_HTML,{status:503,headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}});
}
self.addEventListener('fetch', event => {
  if(event.request.mode!=='navigate'||event.request.method!=='GET'||new URL(event.request.url).origin!==self.location.origin)return;
  event.respondWith(fetchNavigation(event.request));
});
function notificationURL(value) {
  try {
    const url=new URL(value||'/?section=participation',self.location.origin);
    const section=url.searchParams.get('section');
    if(url.origin===self.location.origin&&['participation','matches','ratings','notifications'].includes(section))return '/?section='+section;
  } catch {}
  return '/?section=participation';
}
function notificationIcon(value){
  try{
    const url=new URL(value||'/epp-icon-192.png',self.location.origin);
    if(url.origin===self.location.origin&&url.pathname==='/epp-icon-192.png')return url.href;
    if(url.origin==='https://qdmtdthaviveqhffdbue.supabase.co'&&/^\/storage\/v1\/object\/public\/epp-brand-assets\/[0-9a-f-]{36}\/[0-9a-f-]{36}\/icon-192\.png$/.test(url.pathname))return url.href;
  }catch{}
  return '/epp-icon-192.png';
}
self.addEventListener('push', event => {
  let msg={};
  try {msg=event.data?.json()||{};} catch {}
  const title=typeof msg.title==='string'?msg.title:'EPP Halı Saha Ligi';
  const body=typeof msg.body==='string'?msg.body:'Yeni bir lig bildirimin var.';
  event.waitUntil(self.registration.showNotification(title,{
    body,icon:notificationIcon(msg.icon),badge:notificationIcon(msg.icon),
    tag:typeof msg.tag==='string'?msg.tag:'epp-push',
    data:{url:notificationURL(msg.url)}
  }));
});
self.addEventListener('notificationclick', event=>{
  event.notification.close();
  const url=new URL(notificationURL(event.notification.data?.url),self.location.origin).href;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client=windows.find(w=>new URL(w.url).origin===self.location.origin);
    if(client){
      try{const navigated=await client.navigate(url);if(navigated){await navigated.focus();return;}}catch{}
    }
    await self.clients.openWindow(url);
  })());
});

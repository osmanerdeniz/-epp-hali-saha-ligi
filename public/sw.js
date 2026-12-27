self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
// Let the browser handle navigation and all network requests directly.
// Do not register a fetch handler: iOS Safari can fail or stall a navigation
// intercepted by a service worker, even when the device is online.
// Keep this registration for web push only; no app, session or API data is cached.
function notificationURL(value) {
  try {
    const url=new URL(value||'/?section=participation',self.location.origin);
    const section=url.searchParams.get('section');
    const league=url.searchParams.get('league');
    if(url.origin===self.location.origin&&['participation','matches','ratings','notifications'].includes(section)){
      if(league===null)return '/?section='+section;
      if(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(league))return '/?league='+league+'&section='+section;
    }
  } catch {}
  return '/?section=participation';
}
function notificationIcon(value){
  try{
    const url=new URL(value||'/epp-icon-192.png',self.location.origin);
    if(url.origin===self.location.origin&&['/epp-icon-192.png','/league-default.png'].includes(url.pathname))return url.href;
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

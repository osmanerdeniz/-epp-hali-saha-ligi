self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
// No authenticated data or API responses are cached.
self.addEventListener('fetch', event => {
 if(event.request.mode!=='navigate'||new URL(event.request.url).origin!==self.location.origin)return;
 event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Lig yönetimi</title><body style="font:18px system-ui;background:#10291f;color:white;padding:24px"><h1>Lig yönetimi</h1><p>Bağlantı yok. İnternet bağlantını kontrol edip tekrar aç.</p></body></html>',{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}})));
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

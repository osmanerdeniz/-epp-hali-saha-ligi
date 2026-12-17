self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
// No authenticated data or API responses are cached.
self.addEventListener('fetch', event => {
 if(event.request.mode!=='navigate'||new URL(event.request.url).origin!==self.location.origin)return;
 event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>EPP</title><body style="font:18px system-ui;background:#10291f;color:white;padding:24px"><h1>EPP Halı Saha Ligi</h1><p>Bağlantı yok. İnternet bağlantını kontrol edip tekrar aç.</p></body></html>',{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}})));
});
function notificationURL(value) {
  try {
    const url=new URL(value||'/?section=participation',self.location.origin);
    const section=url.searchParams.get('section');
    if(url.origin===self.location.origin&&['participation','matches','ratings','notifications'].includes(section))return '/?section='+section;
  } catch {}
  return '/?section=participation';
}
self.addEventListener('push', event => {
  let msg={};
  try {msg=event.data?.json()||{};} catch {}
  const title=typeof msg.title==='string'?msg.title:'EPP Halı Saha Ligi';
  const body=typeof msg.body==='string'?msg.body:'Yeni bir lig bildirimin var.';
  event.waitUntil(self.registration.showNotification(title,{
    body,icon:'/epp-icon-192.png',badge:'/epp-icon-192.png',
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

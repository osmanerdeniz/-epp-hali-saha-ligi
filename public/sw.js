self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
// No authenticated data or API responses are cached.
self.addEventListener('fetch', event => {
 if(event.request.mode!=='navigate'||new URL(event.request.url).origin!==self.location.origin)return;
 event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>EPP</title><body style="font:18px system-ui;background:#10291f;color:white;padding:24px"><h1>EPP Halı Saha Ligi</h1><p>Bağlantı yok. İnternet bağlantını kontrol edip tekrar aç.</p></body></html>',{headers:{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'}})));
});
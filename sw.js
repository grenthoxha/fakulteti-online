/* Keep live schedules and account data on the network; never serve cached HTML. */
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || event.request.mode !== 'navigate') return;
  if (new URL(event.request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(event.request, { cache: 'no-cache' }).catch(() => new Response(`<!doctype html>
<html lang="sq"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Fakulteti Online</title><style>body{margin:0;background:#f6f7fb;color:#142238;font:16px/1.6 system-ui,sans-serif;min-height:100dvh;display:grid;place-items:center}main{max-width:360px;padding:28px}h1{font-size:24px;line-height:1.25}p{color:#64748b}button{border:0;border-radius:12px;background:#1557b0;color:white;font:600 16px system-ui;padding:14px 24px;cursor:pointer}</style>
<main><h1>Lidhu me internetin</h1><p>Orari dhe sallat e lira kërkojnë lidhje me internetin që të shfaqen të dhënat aktuale.</p><button onclick="location.reload()">Provo sërish</button></main></html>`, {
    status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  })));
});

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const data=event.notification.data||{};
  if(data.kind==='roomwatch'&&typeof data.id==='string'&&data.id.startsWith('reminder:roomwatch:')&&typeof data.scope==='string'){
    event.waitUntil((async()=>{
      const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true});
      const page=pages.find(p=>p.url.startsWith(self.registration.scope));
      if(page){await page.focus();page.postMessage({type:'fakulteti-roomwatch-open',id:data.id,scope:data.scope});}
      else{const url=new URL('./',self.registration.scope);url.searchParams.set('roomwatch',data.id);url.searchParams.set('roomwatchScope',data.scope);await self.clients.openWindow(url.href);}
    })());return;
  }
  if(data.kind==='account'&&typeof data.scope==='string'){
    event.waitUntil((async()=>{
      const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true});
      const page=pages.find(p=>p.url.startsWith(self.registration.scope));
      if(page){await page.focus();page.postMessage({type:'fakulteti-account-open',scope:data.scope});}
      else await self.clients.openWindow(new URL('./',self.registration.scope).href);
    })());
    return;
  }
  if(typeof data.id!=='string'||!data.id.startsWith('reminder:'))return;
  event.waitUntil((async()=>{
    const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const page=pages.find(p=>p.url.startsWith(self.registration.scope));
    if(page){await page.focus();page.postMessage({type:'fakulteti-reminder-open',id:data.id,scope:data.scope});}
    else{const url=new URL('./',self.registration.scope);url.searchParams.set('reminder',data.id);url.searchParams.set('reminderScope',data.scope||'');await self.clients.openWindow(url.href);}
  })());
});

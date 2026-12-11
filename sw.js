/* Keep live schedules and account data on the network; never serve cached HTML. */
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
importScripts('./sw-static.js');
const scope = new URL(self.registration.scope);
const cachePrefix = 'fakulteti-static:' + scope.pathname + ':';
const cacheName = cachePrefix + self.FakultetiStatic.version;
const publicAssets = new Set(self.FakultetiStatic.urls.map(url => new URL(url, scope).href));
self.addEventListener('activate', event => event.waitUntil((async () => {
  const names = await caches.keys();
  await Promise.all(names.filter(name => name.startsWith(cachePrefix) && name !== cacheName).map(name => caches.delete(name)));
  await self.clients.claim();
})()));
async function staticResponse(request) {
  let cache;
  try {
    cache = await caches.open(cacheName);
    const hit = await cache.match(request);
    if (hit) return hit;
  } catch { /* Cache storage can be disabled or full. */ }
  const response = await fetch(request);
  if (cache && response.ok && response.type === 'basic' && response.url === request.url &&
      !/no-store|private/i.test(response.headers.get('Cache-Control') || '')) {
    // A previous Pages URL can briefly resolve to newer bytes during a rollout.
    try {
      const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
      const revision = [...new Uint8Array(digest,0,8)].map(byte => byte.toString(16).padStart(2,'0')).join('');
      if (revision === new URL(request.url).searchParams.get('v')) await cache.put(request, response.clone());
    } catch { /* The public asset is still usable when storage is unavailable. */ }
  }
  return response;
}
self.addEventListener('fetch', event => {
  const r = event.request;
  if (r.method === 'GET' && r.mode !== 'navigate' && !r.headers.has('Authorization') &&
      !r.headers.has('Range') && publicAssets.has(r.url)) event.respondWith(staticResponse(r));
});
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || event.request.mode !== 'navigate') return;
  if (!event.request.url.startsWith(self.registration.scope)) return;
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

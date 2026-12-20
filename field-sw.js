/* Cache only the public static field-test shell; NEVER cache private field records or network submissions. */
const CACHE='tracc-field-shell-2026-12-20-v1';
const relative=['./field.html','./field.webmanifest','./assets/field.css','./assets/field-app.js','./assets/field-store.js','./assets/pom-pom-sector-map.jpg','./assets/illustrations/tracc-main-turtle.webp'];
const BASE=self.registration.scope;
const URLS=relative.map(path=>new URL(path,BASE).href);
const PATHS=new Set(URLS.map(href=>new URL(href).pathname));
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    await cache.addAll(URLS);
    await self.skipWaiting();
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const name of await caches.keys())if(name.startsWith('tracc-field-shell-')&&name!==CACHE)await caches.delete(name);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET')return;
  const url=new URL(request.url);
  if(url.origin!==self.location.origin || !PATHS.has(url.pathname))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE);
    const cached=await cache.match(request,{ignoreSearch:true});
    if(cached)return cached;
    return fetch(request);
  })());
});

const CACHE = 'shiguang-static-v1.0.0';
const FONT_CACHE = 'shiguang-fonts-v2';
const STATIC_FILES = ['/', '/index.html', '/appearance-boot.js', '/icons/buzhinote-logo.svg', '/docs.css', '/privacy.html', '/terms.html', '/guide.html', '/styles.css', '/app.js', '/bookshelf.js', '/core.js', '/db.js', '/backup.js', '/review.js', '/weread.js', '/reading.js', '/explore.js', '/insights.js', '/swipe.js', '/book-navigation.js', '/mobile-chrome.js', '/version.json', '/manifest.webmanifest', '/icons/buzhinote-192.png', '/icons/buzhinote-512.png'];
const FONT_FILES = ['/fonts/editorial-serif.woff2','/fonts/literary-wenkai.woff2','/fonts/reading-sans.woff2','/fonts/reading-serif.woff2','/fonts/reading-wenkai.woff2','/fonts/dm-sans.ttf','/fonts/dm-serif-text.ttf','/fonts/dm-serif-display.ttf'];
// Fonts can be requested before the first page is controlled. Prewarm the
// separate font cache once per installation, independently of shell caching.
// An interrupted font download must not make the cached reading shell unusable.
async function warmFonts(){
  try {
    const cache=await caches.open(FONT_CACHE);
    await Promise.allSettled(FONT_FILES.map(async path=>{
      if(!await cache.match(path)) await cache.add(path);
    }));
  } catch { /* Quota or cache access failure: use system fallback. */ }
}
self.addEventListener('install', event => {
  event.waitUntil(Promise.all([
    caches.open(CACHE).then(c => c.addAll(STATIC_FILES)),
    warmFonts()
  ]));
});
self.addEventListener('activate', event => {
  event.waitUntil(Promise.all([
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('shiguang-static-') && k !== CACHE).map(k => caches.delete(k)))),
    self.clients.claim()
  ]));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname === '/version.json' || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;
  // Use canonical same-origin keys so WebKit font requests match the
  // precached responses, regardless of fetch destination or request mode.
  if (url.pathname.startsWith('/fonts/') && /\.(woff2|ttf)$/.test(url.pathname)) {
    event.respondWith(caches.open(FONT_CACHE).then(async cache => {
      const key = url.search ? req : url.pathname;
      const cached = await cache.match(key);
      if (cached) return cached;
      const response = await fetch(req);
      if (response.ok && !response.redirected) await cache.put(key,response.clone()).catch(()=>{});
      return response;
    }).catch(() => Response.error()));
    return;
  }
  // A versioned app shell must stay internally consistent and work offline
  // without attempting a failed network fetch for each script/style/icon.
  // The uncached version endpoint and SW update mechanism handle upgrades.
  if (!url.search && STATIC_FILES.includes(url.pathname)) {
    event.respondWith(caches.open(CACHE).then(async cache=>{
      const cached=await cache.match(url.pathname);
      return cached || fetch(req);
    }).catch(()=>Response.error()));
    return;
  }
  event.respondWith(fetch(req).then(response => {
    if (response.ok && !response.redirected && !/\bno-store\b/i.test(response.headers.get('Cache-Control') || '')) { const copy = response.clone(); event.waitUntil(caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {})); }
    return response;
  }).catch(async () => (await caches.match(req)) || (req.mode === 'navigate' ? await caches.match('/index.html') : null) || Response.error()));
});

self.addEventListener('message', event => { if(event.data?.type==='SKIP_WAITING') self.skipWaiting(); });

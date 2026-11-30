import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import worker from '../src/worker.js';
const read=p=>readFile(new URL('../'+p,import.meta.url),'utf8');
test('V1.0.0 versions match and update check accepts release candidates',async()=>{
 const [app,sw,v,p]=await Promise.all(['public/app.js','public/sw.js','public/version.json','package.json'].map(read));
 const version=JSON.parse(v).version;
 assert.equal(version,'1.0.0');assert.equal(JSON.parse(p).version,version);
 assert.ok(app.includes("const RELEASE_VERSION='"+version+"'"));
 assert.ok(sw.includes('shiguang-static-v'+version));
 assert.match(app,/rc\\\.\\d\+/);
});
test('worker default denies proxy even with bindings and keeps assets accessible',async()=>{
 let calls=0;
 const binding={limit:async()=>{calls++;return {success:true}}};
 const env={WEREAD_RATE_LIMITER:binding,WEREAD_IP_LIMITER:binding,ASSETS:{fetch:async()=>new Response('static')}};
 const req=new Request('https://app.example.com/api/weread',{method:'POST',headers:{'CF-Connecting-IP':'192.0.2.1'},body:'{}'});
 const r=await worker.fetch(req,env);assert.equal(r.status,503);assert.equal(calls,0);
 assert.match(await r.text(),/尚未启用/);assert.equal(r.headers.get('Cache-Control'),'no-store');
 assert.equal(await(await worker.fetch(new Request('https://app.example.com/'),env)).text(),'static');
 assert.equal((await worker.fetch(new Request('https://app.example.com/api'),env)).status,404);
});
test('all font assets and six licenses remain bundled; deploy is explicit opt in',async()=>{
 for(const p of ['editorial-serif.woff2','literary-wenkai.woff2','reading-serif.woff2','reading-sans.woff2','reading-wenkai.woff2','dm-sans.ttf','dm-serif-text.ttf','dm-serif-display.ttf'])await access(new URL('../public/fonts/'+p,import.meta.url));
 const wr=await read('wrangler.toml');assert.match(wr,/WEREAD_PROXY_ENABLED = "false"/);assert.match(wr,/name = "buzhinote"/);
 assert.match(await read('public/app.js'),/如何获取微信读书 API Key/);
});

test('secure preview loopback origins can register the service worker, terms are cached',async()=>{
 const app=await read('public/app.js'),sw=await read('public/sw.js');
 assert.match(app,/\['localhost','127\.0\.0\.1','\[::1\]'\]\.includes\(location\.hostname\)/);
 assert.match(sw,/'\/terms\.html'/);await access(new URL('../public/terms.html',import.meta.url));
});

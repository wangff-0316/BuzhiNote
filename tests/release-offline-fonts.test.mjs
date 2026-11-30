import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
const sw=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
const root='https://app.example.com';
const paths=['editorial-serif.woff2','literary-wenkai.woff2','reading-sans.woff2','reading-serif.woff2','reading-wenkai.woff2','dm-sans.ttf','dm-serif-text.ttf','dm-serif-display.ttf'].map(x=>'/fonts/'+x);
function simulate(failFont=false){
 const handlers={},stores=new Map(),network=[];
 const key=k=>typeof k==='string'?new URL(k,root).href:k.url;
 const open=async name=>{
  if(!stores.has(name))stores.set(name,new Map());
  const store=stores.get(name);
  const add=async p=>{if(failFont&&p===paths[3])throw Error('interrupted font');store.set(key(p),new Response(p,{headers:{'Content-Type':p.includes('/fonts/')?'font/woff2':'text/plain'}}))};
  return {match:async p=>store.get(key(p))?.clone(),add,addAll:async arr=>Promise.all(arr.map(add)),put:async(p,r)=>{store.set(key(p),r)}};
 };
 runInNewContext(sw,{self:{location:{origin:root},clients:{claim:async()=>{}},addEventListener:(n,fn)=>handlers[n]=fn},caches:{open,keys:async()=>[...stores.keys()],delete:async k=>stores.delete(k),match:async p=>{for(const s of stores.values()){if(s.has(key(p)))return s.get(key(p)).clone()}},},URL,Response,fetch:async req=>{network.push(req.url);throw Error('offline')}});
 return {handlers,stores,network,async install(){let promise;handlers.install({waitUntil:p=>promise=p});await promise;},async request(p,mode='cors'){let result;handlers.fetch({request:{method:'GET',mode,url:root+p},respondWith:p=>result=p,waitUntil:()=>{}});return result?await result:undefined;}};
}
test('first install warms all eight local fonts; offline shell and fonts use canonical cached paths',async()=>{
 const s=simulate();await s.install();
 for(const p of paths){await access(new URL('../public'+p,import.meta.url));const r=await s.request(p);assert.equal(await r.text(),p);}
 for(const p of ['/','/app.js','/styles.css','/icons/buzhinote-logo.svg'])assert.equal(await(await s.request(p,p==='/'?'navigate':'cors')).text(),p);
 assert.equal(s.network.length,0);
 assert.equal(await s.request('/version.json?check=1'),undefined);
 assert.equal(await s.request('/api/weread'),undefined);
 assert.equal(await s.request('/api'),undefined);
});
test('interrupted optional font does not prevent shell installation or substitute HTML',async()=>{
 const s=simulate(true);await s.install();
 assert.equal(await(await s.request('/app.js')).text(),'/app.js');
 assert.equal((await s.request(paths[3])).type,'error');
 assert.equal(await(await s.request(paths[0])).text(),paths[0]);
});

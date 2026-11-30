import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {proxyWeRead} from '../src/worker.js';

const base='https://app.example.com/api/weread';
const request=(body,headers={})=>new Request(base,{method:'POST',headers:{'Content-Type':'application/json','X-WeRead-Key':'wrk-testonly123',...headers},body:JSON.stringify(body)});
const never=()=>{throw new Error('Unexpected upstream call')};

test('cross-origin proxy request is rejected before contacting upstream',async()=>{
 let called=false;const res=await proxyWeRead(request({api_name:'/shelf/sync'},{Origin:'https://other.example'}),()=>{called=true;return never()});
 assert.equal(res.status,403);assert.equal(called,false);
});
test('payload keeps only known endpoint fields and server version',async()=>{
 let payload;
 const response=await proxyWeRead(request({api_name:'/user/notebooks',count:100,lastSort:12,skill_version:'bogus',unknown:'discard',params:{secret:'discard'}},{Origin:'https://app.example.com'}),async(_url,opts)=>{payload=JSON.parse(opts.body);return new Response('{"books":[]}')});
 assert.equal(response.status,200);assert.deepEqual(payload,{api_name:'/user/notebooks',skill_version:'1.0.6',count:100,lastSort:12});assert.equal(response.headers.get('Cache-Control'),'no-store');
});
test('all existing client endpoint payloads retain their arguments',async()=>{
 for(const body of [{api_name:'/shelf/sync'},{api_name:'/book/bookmarklist',bookId:'example'},{api_name:'/review/list/mine',bookid:'example',count:100,synckey:0},{api_name:'/readdata/detail',mode:'monthly',baseTime:0}]){
  const res=await proxyWeRead(request(body),async(_url,opts)=>{assert.deepEqual(JSON.parse(opts.body),{...body,skill_version:'1.0.6'});return new Response('{}')});assert.equal(res.status,200);
 }
});
test('request byte limit also rejects multibyte bodies without Content-Length',async()=>{
 const res=await proxyWeRead(request({api_name:'/shelf/sync',extra:'划'.repeat(3000)}),never);assert.equal(res.status,413);
});
test('oversized upstream stream is cancelled before entire response is buffered',async()=>{
 let cancelled=false;
 const stream=new ReadableStream({pull(c){c.enqueue(new Uint8Array(1024*1024));},cancel(){cancelled=true;}});
 const res=await proxyWeRead(request({api_name:'/shelf/sync'}),async()=>new Response(stream));
 assert.equal(res.status,502);assert.equal(cancelled,true);
});
const script=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
function fakeSW(){
 const handlers={},removed=[];
 const cachedDoc=new Response('cached document');
 const cache={match:async()=>undefined,put:async()=>{}};
 runInNewContext(script,{self:{location:{origin:'https://app.example.com'},clients:{claim:async()=>{}},addEventListener:(name,fn)=>handlers[name]=fn},caches:{open:async()=>cache,keys:async()=>['shiguang-static-v6.0.0','shiguang-static-v1.0.0','shiguang-fonts-v2','other-app'],delete:async k=>{removed.push(k)},match:async k=>k==='/index.html'?cachedDoc:undefined},URL,Response,fetch:async()=>{throw Error('offline')}});
 return {handlers,removed};
}
test('activate only removes legacy static caches owned by this application',async()=>{
 const {handlers,removed}=fakeSW();let wait;handlers.activate({waitUntil:p=>wait=p});await wait;assert.deepEqual(removed,['shiguang-static-v6.0.0']);
});
test('offline fallback never substitutes HTML for missing script or image',async()=>{
 const {handlers}=fakeSW();
 const load=async(mode,path)=>{let result;handlers.fetch({request:{method:'GET',mode,url:'https://app.example.com'+path},respondWith:p=>result=p});return result;};
 assert.equal(await (await load('navigate','/missing')).text(),'cached document');
 assert.equal((await load('cors','/missing.js')).type,'error');
 assert.equal((await load('no-cors','/missing.png')).type,'error');
 assert.equal(await load('cors','/api/weread'),undefined);
});

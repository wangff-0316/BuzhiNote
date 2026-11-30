import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{proxyWeRead} from '../src/worker.js';
const url='https://app.example.com/api/weread';
const exampleKey='wrk-testonly123';
const request=(body={api_name:'/shelf/sync'},key=exampleKey)=>new Request(url,{method:'POST',headers:{'X-WeRead-Key':key,'Content-Type':'application/json'},body:JSON.stringify(body)});
const denyUpstream=()=>assert.fail('upstream must not be contacted');
test('rate limiter uses stable SHA-256 digest and valid requests reach upstream',async()=>{
 const seen=[];const limiter={limit:async ({key})=>{seen.push(key);return {success:true}}};
 const fetcher=async()=>new Response('{}');
 for(const key of [exampleKey,exampleKey,'wrk-testonly456']) assert.equal((await proxyWeRead(request(undefined,key),fetcher,limiter)).status,200);
 assert.match(seen[0],/^[0-9a-f]{64}$/);assert.equal(seen[0],seen[1]);assert.notEqual(seen[0],seen[2]);assert.notEqual(seen[0],exampleKey);
});
test('rate limit denial returns 429 and retry-after without upstream',async()=>{
 let calls=0;const r=await proxyWeRead(request(),()=>{calls++;return denyUpstream()}, {limit:async()=>({success:false})});
 assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'60');assert.equal(r.headers.get('Cache-Control'),'no-store');assert.equal(calls,0);
 assert.doesNotMatch(await r.text(),/wrk-/);
});
test('limiter exception and unexpected result fail closed',async()=>{
 for(const limit of [async()=>{throw Error('internal')},async()=>({})]){
  let calls=0;const r=await proxyWeRead(request(),()=>{calls++;return denyUpstream()},{limit});
  assert.equal(r.status,503);assert.equal(calls,0);
 }
});
test('invalid requests are rejected before limiter',async()=>{
 let count=0;const r=await proxyWeRead(request({api_name:'/not-allowed'}),denyUpstream,{limit:async()=>{count++;return {success:true}}});
 assert.equal(r.status,400);assert.equal(count,0);
});
test('deployed worker fails closed without binding, static pages still work',async()=>{
 const assets={fetch:async()=>new Response('static')};
 assert.equal((await worker.fetch(request(),{ASSETS:assets,WEREAD_PROXY_ENABLED:'true'})).status,503);
 assert.equal(await (await worker.fetch(new Request('https://app.example.com/'),{ASSETS:assets})).text(),'static');
});

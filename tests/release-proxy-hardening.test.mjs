import test from 'node:test';
import assert from 'node:assert/strict';
import worker,{proxyWeRead} from '../src/worker.js';
import {apiCall} from '../public/weread.js';
const url='https://app.example.com/api/weread';
const key='wrk-testonly123';
const req=(body,extra={})=>new Request(url,{method:'POST',headers:{'X-WeRead-Key':key,'Content-Type':'application/json',...extra},body:JSON.stringify(body)});
const deny=()=>assert.fail('unexpected upstream');
const allow={limit:async()=>({success:true})};
test('invalid known fields are rejected without calling upstream',async()=>{
 for(const body of [
  {api_name:'/user/notebooks',count:101},{api_name:'/user/notebooks',count:0},
  {api_name:'/user/notebooks',count:'10'},{api_name:'/user/notebooks',lastSort:{}},
  {api_name:'/book/bookmarklist'},{api_name:'/book/bookmarklist',bookId:'a b'},
  {api_name:'/review/list/mine',bookid:'book',synckey:-1},
  {api_name:'/review/list/mine',bookid:'book',count:1.5},
  {api_name:'/readdata/detail',mode:'weekly',baseTime:1}
 ]) assert.equal((await proxyWeRead(req(body),deny)).status,400);
});
test('valid cursor strings normalize to documented integer fields',async()=>{
 let seen;
 const res=await proxyWeRead(req({api_name:'/user/notebooks',count:100,lastSort:'1778312777'}),async(_url,opts)=>{seen=JSON.parse(opts.body);return new Response('{}')});
 assert.equal(res.status,200);assert.equal(seen.lastSort,1778312777);
});
test('overlong key rejected before upstream',async()=>{
 assert.equal((await proxyWeRead(req({api_name:'/shelf/sync'},{'X-WeRead-Key':'wrk-'+'a'.repeat(513)}),deny)).status,401);
});
test('entry limiter rejects before credential limiter and ignores spoofed forwarding chain',async()=>{
 let keyCalls=0;const seen=[];
 const env={WEREAD_PROXY_ENABLED:'true',WEREAD_RATE_LIMITER:{limit:async()=>{keyCalls++;return {success:true}}},WEREAD_IP_LIMITER:{limit:async({key})=>{seen.push(key);return {success:false}}}};
 for(const x of ['1.2.3.4','9.8.7.6']) {
  const r=await worker.fetch(req({api_name:'/shelf/sync'},{'CF-Connecting-IP':'192.0.2.1','X-Forwarded-For':x}),env);
  assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'60');
 }
 assert.equal(keyCalls,0);assert.equal(seen[0],seen[1]);assert.match(seen[0],/^[a-f0-9]{64}$/);
});
test('missing IP or second binding fails closed and IP limiter errors return 503',async()=>{
 const request=req({api_name:'/shelf/sync'},{'CF-Connecting-IP':'192.0.2.1'});
 assert.equal((await worker.fetch(request,{WEREAD_PROXY_ENABLED:'true',WEREAD_RATE_LIMITER:allow})).status,503);
 assert.equal((await worker.fetch(req({api_name:'/shelf/sync'}),{WEREAD_PROXY_ENABLED:'true',WEREAD_RATE_LIMITER:allow,WEREAD_IP_LIMITER:allow})).status,503);
 assert.equal((await worker.fetch(request,{WEREAD_PROXY_ENABLED:'true',WEREAD_RATE_LIMITER:allow,WEREAD_IP_LIMITER:{limit:async()=>{throw Error('internal')}}})).status,503);
});
test('upstream 429 returns sanitized retry header without upstream body',async()=>{
 for(const [header,expected] of [['15','15'],['bad','60'],['Wed, 21 Oct 2030 07:28:00 GMT','Wed, 21 Oct 2030 07:28:00 GMT']]){
  const r=await proxyWeRead(req({api_name:'/shelf/sync'}),async()=>new Response('private upstream body',{status:429,headers:{'Retry-After':header}}));
  assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),expected);assert.doesNotMatch(await r.text(),/private upstream body/);
 }
});
function client(responses){
 let clock=1000,calls=0;const waits=[],cooldown={until:0};
 const opts={cooldown,now:()=>clock,sleep:async ms=>{waits.push(ms);clock+=ms},onWait:()=>{},fetcher:async()=>{calls++;return responses.shift()||assert.fail('unexpected fetch')}};
 return {opts,waits,calls:()=>calls};
}
const limited=seconds=>new Response('{}',{status:429,headers:{'Retry-After':String(seconds)}});
test('client retries 429 after advertised interval and returns data',async()=>{
 const c=client([limited(2),new Response('{"books":[]}')]);
 assert.deepEqual(await apiCall(key,'/shelf/sync',{},c.opts),{books:[]});assert.deepEqual(c.waits,[2000]);assert.equal(c.calls(),2);
});
test('client bounds retries and shares cooldown with later tasks',async()=>{
 const c=client([limited(1),limited(1),limited(1),new Response('{}')]);
 await assert.rejects(apiCall(key,'/shelf/sync',{},c.opts),/手动重试/);
 assert.equal(c.calls(),3);assert.deepEqual(c.waits,[1000,1000]);
 await apiCall(key,'/shelf/sync',{},c.opts);
 assert.deepEqual(c.waits,[1000,1000,1000]);assert.equal(c.calls(),4);
});
test('long retry interval and authorization errors do not cause automatic retries',async()=>{
 const c=client([limited(121)]);
 await assert.rejects(apiCall(key,'/shelf/sync',{},c.opts),/手动重试/);
 await assert.rejects(apiCall(key,'/shelf/sync',{},c.opts),/手动重试/);
 assert.equal(c.calls(),1);assert.deepEqual(c.waits,[]);
 const auth=client([new Response('{"errmsg":"unauthorized"}',{status:401})]);
 await assert.rejects(apiCall(key,'/shelf/sync',{},auth.opts),/unauthorized/);assert.equal(auth.calls(),1);
});

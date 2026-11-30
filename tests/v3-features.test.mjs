import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceWithFeedback, normalizeTags, reflectionTimeline, buildMemoryStats} from '../public/review.js';
import {fakeIndexedDB} from './helpers/fake-idb.mjs';

const requestResult=req=>new Promise((res,rej)=>{req.onsuccess=()=>res(req.result);req.onerror=()=>rej(req.error);});
const txDone=tx=>new Promise((res,rej)=>{tx.oncomplete=res;tx.onabort=()=>rej(tx.error);tx.onerror=()=>rej(tx.error);});

test('three voluntary ratings change schedules; no rating keeps V2 timing',()=>{
  const before={id:'s1',reviewCount:3,stage:3,nextDueDay:'2026-11-21',status:'active'};
  assert.deepEqual([1,5,14],[
    advanceWithFeedback(before,'2026-11-21','forgot').intervalDays,
    advanceWithFeedback(before,'2026-11-21','fuzzy').intervalDays,
    advanceWithFeedback(before,'2026-11-21','remember').intervalDays
  ]);
  assert.equal(advanceWithFeedback(before,'2026-11-21','forgot').stage,1);
  assert.equal(advanceWithFeedback(before,'2026-11-21',null).intervalDays,14);
  assert.equal(advanceWithFeedback(before,'2026-11-21','remember').nextDueDay,'2026-12-05');
  assert.equal(advanceWithFeedback(before,'2026-11-21','forgot').reviewCount,4);
});

test('tags normalize/dedupe and legacy reflections remain in timeline',()=>{
  assert.deepEqual(normalizeTags(['阅读','成长','阅读','   ',5]),['阅读','成长','5']);
  assert.deepEqual(reflectionTimeline({reflection:'旧版文字'}).map(x=>x.text),['旧版文字']);
  assert.deepEqual(reflectionTimeline({reflection:'旧版文字', reflectionEntries:[{id:'legacy',text:'旧版文字',at:0},{id:'new',text:'新的理解',at:23}]}).map(x=>x.text),['新的理解','旧版文字']);
});

test('stats do not mistake self reports for verified recall and ignore unrelated entries',()=>{
  const logs=[{highlightId:'a',day:'2026-11-20',rating:'remember'},
    {highlightId:'a',day:'2026-11-21',rating:'forgot'},
    {highlightId:'b',day:'2026-11-21',rating:null}];
  const data=buildMemoryStats(logs,[{tags:['生活','成长']},{tags:['生活']}],'2026-11-21');
  assert.equal(data.reviewCount,3);assert.equal(data.uniqueCount,2);
  assert.equal(data.feedbackCount,2);assert.equal(data.remembered,1);
  assert.equal(data.forgot,1);assert.equal(data.topicCount,2);
});

test('V2 data upgrades in place to V3: feedback logs, undo, saved notes, backup merge',async()=>{
  globalThis.indexedDB=fakeIndexedDB();
  const r=indexedDB.open('shiguang-v1',2);
  r.onupgradeneeded=()=>{for(const name of ['books','highlights','daily','meta','reviewStates','reviewLogs'])r.result.createObjectStore(name,{keyPath:'id'});};
  const old=await requestResult(r);
  const tx=old.transaction(['books','highlights','daily','reviewStates'],'readwrite');
  tx.objectStore('books').put({id:'b',title:'某本书'});
  tx.objectStore('highlights').put({id:'n',bookId:'b',type:'highlight',text:'原文不可被改写',favorite:true,reflection:'旧版想法'});
  tx.objectStore('daily').put({id:'2026-11-21',version:2,ids:['n'],readIds:[],newIds:[],createdAt:0});
  tx.objectStore('reviewStates').put({id:'n',stage:3,reviewCount:3,nextDueDay:'2026-11-21'});
  await txDone(tx);old.close();
  const db=await import('../public/db.js');
  assert.equal((await db.getDB()).version,2,'V3 intentionally does not change IndexedDB schema version');
  const updated={...(await db.get('highlights','n')),tags:['哲学'],reflectionEntries:[{id:'old',text:'旧版想法',at:0},{id:'new',text:'再读的感受',at:123}]};
  await db.put('highlights',updated);
  await db.setMeta('feedbackEnabled',true);
  const completed=await db.completeReview('2026-11-21','n',99,'forgot');
  assert.equal(completed.reviewState.stage,1);
  assert.equal((await db.getAll('reviewLogs'))[0].rating,'forgot');
  assert.equal((await db.get('highlights','n')).favorite,true);
  assert.equal((await db.getMeta('feedbackEnabled')),true);
  const duplicate=await db.completeReview('2026-11-21','n',100,'remember');
  assert.equal(duplicate.already,true);
  assert.equal((await db.getAll('reviewLogs')).length,1);
  await db.undoReview('2026-11-21','n');
  assert.equal((await db.getAll('reviewLogs')).length,0);
  assert.equal((await db.get('reviewStates','n')).stage,3);
  await db.mergeBackup({app:'shiguang',version:2,books:[],highlights:[{id:'n',bookId:'b',text:'错的旧文本',favorite:false}],daily:[]});
  const after=await db.get('highlights','n');
  assert.equal(after.text,'原文不可被改写');assert.deepEqual(after.tags,['哲学']);
  assert.equal(after.reflectionEntries.length,2);
  const third={app:'shiguang',version:3,books:[],daily:[],highlights:[{
    id:'n',bookId:'b',text:'外部旧原文',tags:['其它'],reflectionEntries:[
      {id:'old',text:'旧版想法',at:0},{id:'third',text:'备份里的补充想法',at:456}
    ]
  }]};
  const restore=await db.mergeBackup(third);
  assert.equal(restore.restoredLocal,1);
  assert.deepEqual((await db.get('highlights','n')).tags,['哲学']);
  assert.equal((await db.get('highlights','n')).reflectionEntries.length,3);
  assert.equal((await db.get('highlights','n')).text,'原文不可被改写');
  const repeat=await db.mergeBackup(third);
  assert.equal(repeat.restoredLocal,0);
  delete globalThis.indexedDB;
});

test('re-sync keeps the local tags, all reflection history and updates original text',async()=>{
  const {mergeHighlightWithLocal}=await import('../public/weread.js');
  const previous={id:'n',text:'原本划线',favorite:true,favoritedAt:123,reflection:'旧版想法',
    reflectionEntries:[{id:'a',at:234,text:'新的感想'}],tags:['心理成长']};
  const incoming={id:'n',text:'从微信读书同步的新原文',type:'highlight',bookId:'b'};
  const merged=mergeHighlightWithLocal(incoming,previous);
  assert.equal(merged.text,incoming.text);
  assert.equal(merged.favorite,undefined);
  assert.equal(merged.reflection,'旧版想法');
  assert.deepEqual(merged.reflectionEntries,previous.reflectionEntries);
  assert.deepEqual(merged.tags,['心理成长']);
  assert.equal(mergeHighlightWithLocal(incoming,undefined),incoming);
});

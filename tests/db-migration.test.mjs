// 在 Node 内模拟 IndexedDB 的版本与异步事务，用 V1 样本验证 V2 无破坏迁移。
// 此测试不代替真实 Safari/Chrome 设备回归测试。
import test from 'node:test';
import assert from 'node:assert/strict';
import {planReviewDay} from '../public/review.js';
import {fakeIndexedDB} from './helpers/fake-idb.mjs';


const whenReq = request=>new Promise((resolve,reject)=>{
  request.onsuccess=()=>resolve(request.result);
  request.onerror=()=>reject(request.error);
});
const whenTx=tx=>new Promise((resolve,reject)=>{
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
});

test('V1 -> V2: keep old bookmarks/favorites/daily, schedule 3, mark exactly once, undo, and merge safely',async()=>{
  globalThis.indexedDB=fakeIndexedDB();
  const request=indexedDB.open('shiguang-v1',1);
  request.onupgradeneeded=()=>{
    for(const name of ['books','highlights','daily','meta'])request.result.createObjectStore(name,{keyPath:'id'});
  };
  const old=await whenReq(request);
  const sampleBooks=[{id:'b1',title:'V1的书',source:'weread'}];
  const highlights=Array.from({length:12},(_,i)=>({id:'note-'+i,bookId:'b1',text:`V1原文-${i}`,type:'highlight',favorite:i===0,reflection:i===0?'旧版随想':'',source:'weread'}));
  const oldDay={id:'2026-11-20',ids:highlights.slice(0,10).map(x=>x.id),readIds:['note-0'],createdAt:123};
  const oldTx=old.transaction(['books','highlights','daily'],'readwrite');
  for(const item of sampleBooks)oldTx.objectStore('books').put(item);
  for(const item of highlights)oldTx.objectStore('highlights').put(item);
  oldTx.objectStore('daily').put(oldDay);
  await whenTx(oldTx);old.close();

  const db=await import('../public/db.js');
  const instance=await db.getDB();
  assert.equal(instance.version,2);
  assert.deepEqual((await db.getMeta('v2MigrationAudit')).expected,{books:1,highlights:12,daily:1});
  assert.ok(instance.objectStoreNames.contains('reviewStates'));
  assert.ok(instance.objectStoreNames.contains('reviewLogs'));
  assert.deepEqual(await db.getAll('books'),sampleBooks);
  assert.deepEqual(await db.getAll('highlights'),highlights);
  assert.deepEqual(await db.get('daily',oldDay.id),oldDay);

  const plan=planReviewDay(await db.getAll('highlights'),await db.getAll('reviewStates'),'2026-11-21');
  const generated=await db.createReviewDay(plan);
  assert.equal(generated.ids.length,3);
  assert.equal((await db.getAll('reviewStates')).length,3);
  assert.deepEqual((await db.createReviewDay(plan)).ids,generated.ids);
  assert.equal((await db.getAll('reviewStates')).length,3);

  const first=generated.ids[0];
  const reviewed=await db.completeReview('2026-11-21',first,123456789);
  assert.equal(reviewed.reviewState.reviewCount,1);
  assert.equal(reviewed.reviewState.nextDueDay,'2026-11-22');
  assert.equal((await db.getAll('reviewLogs')).length,1);
  const second=await db.completeReview('2026-11-21',first,123456790);
  assert.equal(second.already,true);
  assert.equal((await db.getAll('reviewLogs')).length,1);
  assert.equal((await db.get('reviewStates',first)).reviewCount,1);

  const undone=await db.undoReview('2026-11-21',first);
  assert.equal(undone.reviewState.reviewCount,0);
  assert.equal((await db.getAll('reviewLogs')).length,0);
  assert.deepEqual((await db.get('daily','2026-11-21')).readIds,[]);

  const stale={app:'shiguang',version:1,books:[{id:'b1',title:'不应覆盖'}],
    highlights:[{id:'note-0',bookId:'b1',text:'过时原文',favorite:false,reflection:''},
      {id:'new-note',bookId:'b1',text:'新增来源内容',type:'highlight'}],daily:[oldDay]};
  const imported=await db.mergeBackup(stale,{mode:'balanced'});
  assert.equal(imported.books,0);assert.equal(imported.highlights,1);
  assert.equal((await db.get('books','b1')).title,'V1的书');
  assert.equal((await db.get('highlights','note-0')).favorite,true);
  assert.equal((await db.get('highlights','note-0')).reflection,'旧版随想');
  assert.equal((await db.get('highlights','new-note')).text,'新增来源内容');
  assert.deepEqual(await db.get('daily','2026-11-20'),oldDay);
  assert.equal((await db.getAll('reviewStates')).length,3);
  delete globalThis.indexedDB;
});

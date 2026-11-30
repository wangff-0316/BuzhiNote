import test from 'node:test';
import assert from 'node:assert/strict';
import {allHighlights,shuffledIds,textForSearch} from '../public/explore.js';
import {fakeIndexedDB} from './helpers/fake-idb.mjs';
import {mergeHighlightWithLocal} from '../public/weread.js';

const books=[{id:'b1',title:'人生的智慧',author:'叔本华'},{id:'b2',title:'当下的力量',author:'托利'}];
const highlights=[
  {id:'a',bookId:'b1',type:'highlight',text:'独处与幸福',createdAt:1,tags:['哲学'],priority:true},
  {id:'b',bookId:'b2',type:'highlight',text:'回到当下',createdAt:3,reflectionEntries:[{text:'关于意识的想法'}]},
  {id:'c',bookId:'b1',type:'highlight',text:'习惯需要练习',createdAt:2},
  {id:'t',bookId:'b1',type:'thought',text:'独立书评',createdAt:4}
];
test('all view includes all highlights, excludes standalone thoughts, sorts newest and oldest',()=>{
  assert.deepEqual(allHighlights(highlights,books).map(x=>x.id),['b','c','a']);
  assert.deepEqual(allHighlights(highlights,books,{sort:'old'}).map(x=>x.id),['a','c','b']);
  assert.equal(allHighlights(highlights,books,{onlyPriority:true}).length,1);
});
test('global search covers original, book, author, notes and tags',()=>{
  assert.deepEqual(allHighlights(highlights,books,{query:'叔本华'}).map(x=>x.id),['c','a']);
  assert.deepEqual(allHighlights(highlights,books,{query:'哲学'}).map(x=>x.id),['a']);
  assert.deepEqual(allHighlights(highlights,books,{query:'意识'}).map(x=>x.id),['b']);
  assert.match(textForSearch(highlights[0],books[0]),/人生的智慧/);
});
test('shuffle uses every highlight exactly once per round and excludes standalone thoughts',()=>{
  const ids=shuffledIds(highlights,()=>.2);
  assert.equal(ids.length,3);
  assert.deepEqual([...ids].sort(),['a','b','c']);
  assert.notEqual(ids.includes('t'),true);
});
test('sync still preserves priority and local reflections',()=>{
  const merged=mergeHighlightWithLocal({id:'a',text:'新原文'}, {id:'a',priority:true,favorite:true,reflectionEntries:[{text:'我的感想'}]});
  assert.equal(merged.priority,true);assert.equal(merged.favorite,undefined);assert.equal(merged.reflectionEntries.length,1);
});
test('priority shortens subsequent interval without modifying saved highlight data or other review states',async()=>{
  globalThis.indexedDB=fakeIndexedDB();
  const db=await import('../public/db.js');
  await db.put('highlights',{id:'a',bookId:'b1',text:'重点',type:'highlight',priority:true});
  await db.put('highlights',{id:'b',bookId:'b1',text:'普通',type:'highlight'});
  await db.put('daily',{id:'2026-11-21',version:2,ids:['a','b'],readIds:[],newIds:[],createdAt:1});
  await db.put('reviewStates',{id:'a',status:'active',reviewCount:3,stage:3,nextDueDay:'2026-11-21'});
  await db.put('reviewStates',{id:'b',status:'active',reviewCount:3,stage:3,nextDueDay:'2026-11-21'});
  const x=await db.completeReview('2026-11-21','a',12345,'remember');
  const y=await db.completeReview('2026-11-21','b',12345,'remember');
  assert.equal(x.reviewState.intervalDays,10);
  assert.equal(y.reviewState.intervalDays,14);
  assert.equal(x.reviewState.nextDueDay,'2026-12-01');
  assert.equal(y.reviewState.nextDueDay,'2026-12-05');
  const again=await db.completeReview('2026-11-21','a');
  assert.equal(again.already,true);
  assert.equal((await db.getAll('reviewLogs')).length,2);
  assert.equal((await db.get('highlights','a')).priority,true);
  delete globalThis.indexedDB;
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeIndexedDB} from './helpers/fake-idb.mjs';
import {planReviewDay,reviewOverview} from '../public/review.js';
import {chooseDaily} from '../public/core.js';

test('stop permanently excludes a highlight from classic and smart review; explicit restore resumes',async()=>{
  globalThis.indexedDB=fakeIndexedDB();
  const db=await import('../public/db.js');
  const day='2026-11-25';
  const item={id:'a',bookId:'b',text:'一段文字',type:'highlight',importance:'normal',favorite:true};
  await db.put('highlights',item);
  await db.put('reviewStates',{id:'a',status:'active',reviewCount:2,stage:2,nextDueDay:day,lastReadDay:'2026-11-22'});
  await db.put('daily',{id:day,version:2,ids:['a'],readIds:[],newIds:[]});
  const stopped=await db.setHighlightImportance('a','off',day);
  assert.equal(stopped.highlight.favorite,true);
  assert.equal(stopped.highlight.text,item.text);
  assert.equal(stopped.reviewState.status,'paused');
  assert.equal(stopped.reviewState.nextDueDay,'');
  assert.equal(stopped.reviewState.reviewCount,2);
  assert.equal(stopped.reviewState.lastReadDay,'2026-11-22');
  const skipped=await db.completeReview(day,'a',12345);
  assert.equal(skipped.skipped,true);
  assert.equal((await db.getAll('reviewLogs')).length,0);
  assert.deepEqual((await db.get('daily',day)).readIds,[]);
  for(const date of [day,'2026-11-26','2027-01-01']){
    assert.deepEqual(planReviewDay([stopped.highlight],[stopped.reviewState],date).daily.ids,[]);
    assert.equal(reviewOverview([stopped.reviewState],[stopped.highlight],date).totalScheduled,0);
  }
  assert.deepEqual(chooseDaily([stopped.highlight]),[]);
  assert.deepEqual(planReviewDay([stopped.highlight],[],day).daily.ids,[]);
  const resumed=await db.setHighlightImportance('a','normal','2026-11-26');
  assert.equal(resumed.reviewState.status,'active');
  assert.equal(resumed.reviewState.nextDueDay,'2026-11-26');
  assert.equal(resumed.reviewState.reviewCount,2);
  assert.deepEqual(planReviewDay([resumed.highlight],[resumed.reviewState],'2026-11-26').daily.ids,['a']);
  delete globalThis.indexedDB;
});

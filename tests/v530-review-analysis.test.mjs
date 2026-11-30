import test from 'node:test';
import assert from 'node:assert/strict';
import {highlightReviewDetail,bookReviewAnalysis} from '../public/insights.js';
const day='2026-11-28';
const lines=[{id:'a',bookId:'b',type:'highlight',text:'原文',importance:'core'},{id:'b',bookId:'b',type:'highlight',text:'原文',priority:true},{id:'c',bookId:'b',type:'highlight',text:'原文',importance:'off'},{id:'d',bookId:'b',type:'highlight',text:'新'},{id:'thought',bookId:'b',type:'thought',text:'想法'},{id:'other',bookId:'other',type:'highlight',text:'其他'}];
const states=[{id:'a',reviewCount:3,stage:2,lastReadDay:'2026-11-25',nextDueDay:'2026-11-28',intervalDays:3},{id:'b',reviewCount:0,stage:0,nextDueDay:'2026-11-30'},{id:'c',reviewCount:1,lastReadDay:'2026-11-20',nextDueDay:'2026-11-25',status:'paused'}];
const logs=[{highlightId:'a',day:'2026-11-25',stageAfter:2,nextDueDay:'2026-11-28'},{highlightId:'a',day:'2026-11-22',stageAfter:1},{highlightId:'other',day:'2026-11-26'},{highlightId:'deleted',day:'2026-11-28'}];
test('book coverage counts real distinct reviewed quotes and preserves historical counts',()=>{
 const r=bookReviewAnalysis('b',lines,states,logs,day);
 assert.equal(r.total,4);assert.equal(r.reviewed,2);assert.equal(r.count,4);assert.equal(r.coverage,50);
 assert.equal(r.grades.core,1);assert.equal(r.grades.high,1);assert.equal(r.grades.off,1);
 assert.equal(r.due,1);assert.equal(r.planned,2);assert.equal(r.importantReviewed,1);assert.equal(r.last,'2026-11-25');
 assert.equal(bookReviewAnalysis('missing',lines,states,logs,day).coverage,null);
 assert.equal(bookReviewAnalysis('b',lines,states,logs,day,{pausedBooks:['b']}).due,0);
});
test('details distinguish stopped, paused, disabled, unplanned and due; no fabricated first date',()=>{
 const d=highlightReviewDetail(lines[0],states[0],logs,day);
 assert.equal(d.status,'due');assert.equal(d.count,3);assert.equal(d.first,'2026-11-22');assert.equal(d.partialHistory,true);assert.equal(d.history.length,2);assert.equal(d.nextDueDay,day);
 assert.equal(highlightReviewDetail(lines[0],states[0],logs,day,{pausedBooks:['b']}).nextDueDay,'');
 assert.equal(highlightReviewDetail(lines[0],states[0],logs,day,{enabled:false}).status,'disabled');
 assert.equal(highlightReviewDetail(lines[2],states[2],logs,day).status,'stopped');
 assert.equal(highlightReviewDetail(lines[2],states[2],logs,day).first,'');
 assert.equal(highlightReviewDetail(lines[3],undefined,logs,day).status,'unplanned');
 assert.equal(highlightReviewDetail(lines[1],states[1],logs,day).status,'scheduled');
});

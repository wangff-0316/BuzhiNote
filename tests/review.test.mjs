import test from 'node:test';
import assert from 'node:assert/strict';
import {addLocalDays, daysBetween, REVIEW_INTERVALS, normalizeReviewSettings, planReviewDay, advanceReview, reviewOverview} from '../public/review.js';

const makeHighlights = (n, bookCount=4) => Array.from({length:n},(_,i)=>({id:`h${i}`,bookId:`b${i%bookCount}`,text:`第${i}条划线`,type:'highlight'}));

test('V2 default settings: 30 total, 3 new, optional scoring not required',()=>{
  assert.deepEqual(normalizeReviewSettings(),{enabled:true,maxDaily:30,newDaily:3,pausedBooks:[]});
});
test('configuration allows 1–100 total and 0–30 new while validating input',()=>{
  assert.equal(normalizeReviewSettings({maxDaily:500,newDaily:500}).maxDaily,100);
  assert.equal(normalizeReviewSettings({maxDaily:500,newDaily:500}).newDaily,30);
  assert.equal(normalizeReviewSettings({maxDaily:10,newDaily:99}).newDaily,10);
  assert.equal(normalizeReviewSettings({maxDaily:'abc',newDaily:null}).newDaily,3);
});
test('day changes are local-calendar-based and safe across year transition',()=>{
  assert.equal(addLocalDays('2026-12-31',1),'2027-01-01');
  assert.equal(addLocalDays('2026-02-28',1),'2026-03-01');
  assert.equal(addLocalDays('2028-02-28',1),'2028-02-29');
  assert.equal(daysBetween('2026-11-19','2026-11-23'),4);
  assert.throws(()=>addLocalDays('2026-02-30',1));
});
test('new user receives exactly 3 new highlights by default, with stable selection',()=>{
  const h=makeHighlights(100);
  const a=planReviewDay(h,[],'2026-11-21');
  const b=planReviewDay(h,[],'2026-11-21');
  assert.equal(a.daily.ids.length,3);
  assert.deepEqual(a.daily.ids,b.daily.ids);
  assert.equal(a.newStates.length,3);
  assert.equal(a.dueCount,0);
  assert.ok(a.newStates.every(x=>x.reviewCount===0&&x.nextDueDay==='2026-11-21'));
});
test('new queue never includes independent thoughts or blank highlights',()=>{
  const h=[{id:'thought',type:'thought',text:'想法'}, {id:'empty',type:'highlight',text:'   '}, {id:'good',type:'highlight',text:'可以读'}];
  assert.deepEqual(planReviewDay(h,[],'2026-11-21').daily.ids,['good']);
});
test('overdue first: 25 due + 3 new = 28 items',()=>{
  const h=makeHighlights(100);
  const states=h.slice(0,25).map(x=>({id:x.id,reviewCount:2,nextDueDay:'2026-11-20',stage:2,status:'active'}));
  const plan=planReviewDay(h,states,'2026-11-21');
  assert.equal(plan.daily.ids.length,28);
  assert.equal(plan.dueCount,25);
  assert.equal(plan.newCount,3);
  assert.equal(plan.deferredCount,0);
});
test('overloaded due queue is capped to 30, with zero new',()=>{
  const h=makeHighlights(80);
  const states=h.slice(0,55).map(x=>({id:x.id,reviewCount:1,nextDueDay:'2026-11-20'}));
  const plan=planReviewDay(h,states,'2026-11-21');
  assert.equal(plan.daily.ids.length,30);
  assert.equal(plan.newCount,0);
  assert.equal(plan.deferredCount,25);
  assert.ok(plan.daily.ids.every(id=>states.some(s=>s.id===id)));
});
test('earlier missed date gets higher priority',()=>{
  const h=makeHighlights(40);
  const states=h.map((x,i)=>({id:x.id,nextDueDay:i<2?'2026-10-10':'2026-11-20',reviewCount:1}));
  const plan=planReviewDay(h,states,'2026-11-21');
  assert.ok(plan.daily.ids.includes('h0'));
  assert.ok(plan.daily.ids.includes('h1'));
  assert.equal(plan.daily.ids.length,30);
});
test('not-yet-due are never forced in to fill 30',()=>{
  const h=makeHighlights(8);
  const states=h.slice(0,6).map(x=>({id:x.id,nextDueDay:'2026-12-01',reviewCount:1}));
  const plan=planReviewDay(h,states,'2026-11-21');
  assert.equal(plan.dueCount,0);
  assert.equal(plan.newCount,2);
});
test('unfinished newly assigned highlights carry into tomorrow as overdue',()=>{
  const h=makeHighlights(5);
  const first=planReviewDay(h,[],'2026-11-21');
  const next=planReviewDay(h,first.newStates,'2026-11-22');
  for(const id of first.daily.ids)assert.ok(next.daily.ids.includes(id));
  assert.equal(next.dueCount,3);
  assert.equal(next.newCount,2);
});
test('paused book excluded from old and new tasks',()=>{
  const h=makeHighlights(20,2);
  const states=h.slice(0,6).map(x=>({id:x.id,nextDueDay:'2026-11-20',reviewCount:1}));
  const plan=planReviewDay(h,states,'2026-11-21',{pausedBooks:['b0']});
  assert.ok(plan.daily.ids.length>0);
  assert.ok(plan.daily.ids.every(id=>h.find(x=>x.id===id).bookId==='b1'));
});
test('duplicate highlights are not reintroduced when review state exists',()=>{
  const h=makeHighlights(3);
  const states=[{id:'h0',nextDueDay:'2026-12-01',reviewCount:1}];
  const plan=planReviewDay(h,states,'2026-11-21');
  assert.ok(!plan.daily.ids.includes('h0'));
});
test('advancement follows the agreed escalating schedule with no score',()=>{
  let state={id:'h0',stage:0,reviewCount:0,assignedDay:'2026-11-21',nextDueDay:'2026-11-21'};
  let day='2026-11-21';
  for (const interval of REVIEW_INTERVALS) {
    state=advanceReview(state,day,12345);
    assert.equal(state.intervalDays,interval);
    assert.equal(state.nextDueDay,addLocalDays(day,interval));
    day=state.nextDueDay;
  }
  state=advanceReview(state,day,12345);
  assert.equal(state.intervalDays,240);
  assert.equal(state.stage,8);
});
test('late review is rescheduled from actual read date, not original due date',()=>{
  const state=advanceReview({id:'h1',reviewCount:2,stage:2,nextDueDay:'2026-11-10'},'2026-11-21');
  assert.equal(state.nextDueDay,'2026-11-28');
});
test('review overview uses actual states and excludes paused books',()=>{
  const h=makeHighlights(3,3);
  const states=[
    {id:'h0',reviewCount:1,nextDueDay:'2026-11-21'},
    {id:'h1',reviewCount:1,nextDueDay:'2026-11-22'},
    {id:'h2',reviewCount:0,nextDueDay:'2026-11-20'}
  ];
  const o=reviewOverview(states,h,'2026-11-21',['b2']);
  assert.equal(o.totalScheduled,2);
  assert.equal(o.reviewed,2);
  assert.equal(o.due,1);
  assert.equal(o.upcoming.find(x=>x.date==='2026-11-22').count,1);
});

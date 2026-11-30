import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fakeIndexedDB} from './helpers/fake-idb.mjs';
import {normalizeReviewSettings, importanceOf, explicitImportanceOf, intervalForImportance, planReviewDay, addLocalDays, reviewOverview} from '../public/review.js';
import {normalizeReadingSettings, resolveReadingTheme} from '../public/reading.js';
import {mergeHighlightWithLocal} from '../public/weread.js';
const file=(name)=>readFile(new URL('../public/'+name,import.meta.url),'utf8');
const h=(id,importance)=>({id,bookId:'book',text:'一段值得再读的文字',type:'highlight',importance});

test('V4.4 daily and newcomer limits accept user entered integers without exceeding boundaries',()=>{
  assert.deepEqual(normalizeReviewSettings({maxDaily:100,newDaily:30}),{enabled:true,maxDaily:100,newDaily:30,pausedBooks:[]});
  assert.deepEqual([normalizeReviewSettings({maxDaily:1,newDaily:30}).maxDaily,normalizeReviewSettings({maxDaily:1,newDaily:30}).newDaily],[1,1]);
  assert.deepEqual([normalizeReviewSettings({maxDaily:400,newDaily:200}).maxDaily,normalizeReviewSettings({maxDaily:400,newDaily:200}).newDaily],[100,30]);
  assert.equal(normalizeReviewSettings({maxDaily:'x',newDaily:undefined}).newDaily,3);
  assert.equal(normalizeReviewSettings({maxDaily:7,newDaily:0}).newDaily,0);
});

test('legacy stars inherit high, explicit normal overrides old priority, exclusion stays visible in library',()=>{
  assert.equal(importanceOf({priority:true}),'high');
  assert.equal(importanceOf({priority:true,importance:'normal'}),'normal');
  assert.equal(importanceOf({priority:false,importance:'off'}),'off');
  assert.equal(intervalForImportance(14,h('a','low')),28);
  assert.equal(intervalForImportance(14,h('a','normal')),14);
  assert.equal(intervalForImportance(14,h('a','high')),10);
  assert.equal(intervalForImportance(14,h('a','core')),7);
  assert.equal(intervalForImportance(14,{priority:true}),10);
  assert.equal(intervalForImportance(1,h('a','core')),1);
});

test('core and high have priority but old overdue ordinary tasks eventually win',()=>{
  const day='2026-11-22';
  const highlights=[h('core','core'),h('normal','normal'),h('old','normal'),h('low','low'),h('off','off')];
  const due=highlights.map(x=>({id:x.id,nextDueDay:x.id==='old'?'2026-11-10':day,reviewCount:3,stage:3}));
  const p=planReviewDay(highlights,due,day,{maxDaily:3,newDaily:0});
  assert.deepEqual(p.daily.ids.slice(0,2),['old','core']);
  assert.equal(p.daily.ids.includes('off'),false);
  assert.equal(p.deferredCount,1);
  const overview=reviewOverview(due,highlights,day);
  assert.equal(overview.totalScheduled,4);
});

test('unseen core and high are introduced first, off never enters daily queue',()=>{
  const pool=[h('low','low'),h('off','off'),h('normal','normal'),h('core','core'),h('high','high')];
  const p=planReviewDay(pool,[],'2026-11-22',{maxDaily:4,newDaily:2});
  assert.deepEqual(p.daily.ids,['core','high']);
  assert.equal(p.newStates.length,2);
});

test('100 due slots and 30 new maximum respect overdue-first planning',()=>{
  const a=Array.from({length:120},(_,i)=>h('due'+i,'normal'));
  const b=Array.from({length:60},(_,i)=>h('new'+i,'normal'));
  const old=a.map(x=>({id:x.id,reviewCount:2,nextDueDay:'2026-11-21'}));
  const p=planReviewDay([...a,...b],old,'2026-11-22',{maxDaily:100,newDaily:30});
  assert.equal(p.daily.ids.length,100);assert.equal(p.newCount,0);assert.equal(p.deferredCount,20);
});

test('importance and local reflections survive an official sync',()=>{
  const old={id:'x',priority:false,importance:'off',favorite:true,reflectionEntries:[{id:'note1',text:'旧的想法'}],tags:['哲学']};
  const merged=mergeHighlightWithLocal({id:'x',text:'同步后的原文',bookId:'b'},old);
  assert.equal(merged.importance,'off');
  assert.equal(merged.favorite,undefined);
  assert.deepEqual(merged.reflectionEntries,old.reflectionEntries);
  assert.deepEqual(merged.tags,['哲学']);
});

test('transactional completion records selected importance without changing DB version or old histories',async()=>{
  globalThis.indexedDB=fakeIndexedDB();
  const db=await import('../public/db.js');
  const day='2026-11-22';
  await db.put('highlights',h('c','core'));
  await db.put('highlights',{...h('legacy'),priority:true});
  await db.put('daily',{id:day,version:2,ids:['c','legacy'],readIds:[],newIds:[],createdAt:1});
  await db.put('reviewStates',{id:'c',stage:2,reviewCount:2,nextDueDay:day});
  await db.put('reviewStates',{id:'legacy',stage:2,reviewCount:2,nextDueDay:day});
  const c=await db.completeReview(day,'c',12345);
  const l=await db.completeReview(day,'legacy',12346);
  assert.equal(c.reviewState.intervalDays,4);
  assert.equal(c.reviewState.nextDueDay,addLocalDays(day,4));
  assert.equal(l.reviewState.intervalDays,5);
  const logs=await db.getAll('reviewLogs');
  assert.equal(logs.find(x=>x.highlightId==='c').importance,'core');
  assert.equal(logs.find(x=>x.highlightId==='legacy').importance,'high');
  assert.deepEqual((await db.get('daily',day)).readIds,['c','legacy']);
  const repeat=await db.completeReview(day,'c',99999);
  assert.equal(repeat.already,true);
  assert.equal((await db.getAll('reviewLogs')).length,2);
  delete globalThis.indexedDB;
});

test('system display mode respects OS; old dark preference remains dark',()=>{
  const d=normalizeReadingSettings();
  assert.equal(d.appearanceMode,'system');
  assert.equal(resolveReadingTheme(d,false),'paper');
  assert.equal(resolveReadingTheme(d,true),'dark');
  assert.equal(resolveReadingTheme(normalizeReadingSettings({appearanceMode:'light',theme:'glass'}),true),'glass');
  assert.equal(resolveReadingTheme(normalizeReadingSettings({appearanceMode:'dark',theme:'glass'}),false),'dark');
  assert.equal(resolveReadingTheme(normalizeReadingSettings({theme:'dark'}),false),'dark');
});

test('V4.4 visible UI contains custom count, importance choices and compact night design',async()=>{
 const [app,css,sw,v,db]=await Promise.all(['app.js','styles.css','sw.js','version.json','db.js'].map(file));
 assert.match(app,/每日展示上限（1–100 条）/);
 assert.match(app,/data-action="set-importance"/);
 assert.match(app,/停止回顾这段划线/);
 assert.match(app,/data-action="appearance-mode"/);
 assert.match(css,/\.importance-actions\{display:grid/);
 assert.match(css,/:root\[data-read-theme="dark"\] body\{background:#151b18/);
 assert.match(css,/\.reader-shell \.reader-sheet\{border:1\.5px/);
 assert.match(sw,/shiguang-static-v1\.0\.0/);
 assert.equal(JSON.parse(v).version,'1.0.0');
 assert.match(db,/const DB_NAME = 'shiguang-v1'/);
 assert.match(db,/const VERSION = 2/);
});

test('V4.7.0 keeps importance unselected until actively chosen, while scheduling defaults to normal',()=>{
  assert.equal(explicitImportanceOf({}), '');
  assert.equal(explicitImportanceOf({priority:false}), '');
  assert.equal(explicitImportanceOf({priority:true}), 'high');
  assert.equal(explicitImportanceOf({priority:true,importance:'normal'}), 'normal');
  assert.equal(explicitImportanceOf({importance:'off'}), 'off');
  assert.equal(importanceOf({}), 'normal');
});
test('V4.7.0 has no background auto-review and foreground importance selection advances',async()=>{
  const [app,css]=await Promise.all(['app.js','styles.css'].map(file));
  assert.match(app,/const current=explicitImportanceOf\(item\)/);
  assert.match(app,/未设置<\/option>/);
  assert.match(app,/reviewDayItems\(\)\[state\.current\]\?\.id===id/);
  assert.match(app,/await markRead\(\);\s*return;/);
  assert.doesNotMatch(app,/function setupAutoRead|IntersectionObserver|markRead\(\{auto:true/);
  assert.match(app,/home-tabs-layout \${state\.mobileMenu\?'menu-open':''}/);
  assert.match(css,/\.home-tabs-layout\.menu-open\{z-index:85/);
});

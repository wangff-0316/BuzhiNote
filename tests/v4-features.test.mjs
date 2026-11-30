import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeReadingSettings, estimatedReadingMs, needsEndOfText, canAutoCompleteReading} from '../public/reading.js';
import {fakeIndexedDB} from './helpers/fake-idb.mjs';

test('V4 reading appearance defaults and invalid values are safe',()=>{
  assert.deepEqual(normalizeReadingSettings(),{theme:'paper',appearanceMode:'system',font:'sans',themeFonts:{paper:'wenkai',glass:'source-sans',dark:'sans'},fontSize:22,lineHeight:1.85,density:'comfortable'});
  assert.deepEqual(normalizeReadingSettings({theme:'<svg>',font:'url(x)',fontSize:999,lineHeight:-1}),
    {theme:'paper',appearanceMode:'system',font:'sans',themeFonts:{paper:'wenkai',glass:'source-sans',dark:'sans'},fontSize:28,lineHeight:1.5,density:'comfortable'});
  assert.equal(normalizeReadingSettings({theme:'dark',font:'kai',fontSize:'20',lineHeight:'1.9'}).appearanceMode,'dark');
});

test('reading time scales with paragraph length and long notes must reach end',()=>{
  assert.ok(estimatedReadingMs('短句')>=3500);
  assert.ok(estimatedReadingMs('普通摘录'.repeat(30))>estimatedReadingMs('短句'));
  assert.ok(estimatedReadingMs('长句'.repeat(1000))<=40000);
  assert.equal(needsEndOfText('短句'),false);
  const long='很长的摘录'.repeat(40);
  assert.equal(needsEndOfText(long),true);
  const ready=estimatedReadingMs(long)+500;
  assert.equal(canAutoCompleteReading({elapsedMs:ready,visible:true,reachedEnd:false,text:long}),false);
  assert.equal(canAutoCompleteReading({elapsedMs:ready,visible:true,reachedEnd:true,text:long}),true);
  assert.equal(canAutoCompleteReading({elapsedMs:ready,visible:false,reachedEnd:true,text:long}),false);
});

test('V1 classic daily can be promoted atomically while retaining IDs and read progress',async()=>{
  globalThis.indexedDB=fakeIndexedDB();
  const db=await import('../public/db.js');
  await db.put('daily',{id:'2026-11-21',version:1,ids:['a','b','c'],readIds:['a'],createdAt:1234});
  await db.put('books',{id:'book',title:'测试书'});
  await db.put('highlights',{id:'a',bookId:'book',text:'已读',favorite:true});
  await db.put('highlights',{id:'b',bookId:'book',text:'未读',favorite:false});
  const p=await db.promoteClassicDay('2026-11-21');
  assert.equal(p.version,2);
  assert.deepEqual(p.ids,['a','b','c']);
  assert.deepEqual(p.readIds,['a']);
  assert.equal(p.createdAt,1234);
  assert.equal((await db.getAll('reviewLogs')).length,0);
  const states=await db.getAll('reviewStates');
  assert.equal(states.length,3);
  assert.equal(states.find(s=>s.id==='a').nextDueDay,'2026-11-22');
  assert.equal(states.find(s=>s.id==='b').nextDueDay,'2026-11-21');
  const again=await db.promoteClassicDay('2026-11-21');
  assert.deepEqual(again.ids,p.ids);
  assert.equal((await db.getAll('reviewStates')).length,3);
  assert.equal((await db.get('highlights','a')).favorite,true);
  const after=await db.completeReview('2026-11-21','b');
  assert.equal(after.reviewState.reviewCount,1);
  assert.deepEqual((await db.get('daily','2026-11-21')).readIds,['a','b']);
  delete globalThis.indexedDB;
});

test('PWA cache and manifest continue to use stable identity',async()=>{
  const [sw,manifest,version,html]=await Promise.all([
    readFile(new URL('../public/sw.js',import.meta.url),'utf8'),
    readFile(new URL('../public/manifest.webmanifest',import.meta.url),'utf8'),
    readFile(new URL('../public/version.json',import.meta.url),'utf8'),
    readFile(new URL('../public/index.html',import.meta.url),'utf8')
  ]);
  assert.match(sw,/shiguang-static-v1\.0\.0/);
  assert.match(sw,/SKIP_WAITING/);
  assert.equal(JSON.parse(manifest).id,'/');
  assert.equal(JSON.parse(version).version,'1.0.0');
  assert.match(html,/id="update-banner"/);
});

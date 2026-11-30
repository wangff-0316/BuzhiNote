import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeFreeReading,allHighlights,shuffledIds} from '../public/explore.js';
import {normalizeReadingSettings} from '../public/reading.js';
import {swipeDirection,rubberBand} from '../public/swipe.js';
import {getAll,getMeta,setMeta,put,mergeBackup} from '../public/db.js';
import {fakeIndexedDB} from './helpers/fake-idb.mjs';

const books=[{id:'a',title:'人生的智慧',author:'叔本华'},{id:'b',title:'当下的力量',author:'托利'}];
const highlights=[
 {id:'1',type:'highlight',bookId:'a',text:'孤独与内心',favorite:true,priority:true,tags:['哲学','独处'],createdAt:10},
 {id:'2',type:'highlight',bookId:'a',text:'快乐与幸福',favorite:false,priority:false,tags:['幸福'],createdAt:11},
 {id:'3',type:'highlight',bookId:'b',text:'观察意识',favorite:true,tags:['哲学'],createdAt:12},
 {id:'4',type:'thought',bookId:'b',text:'书评，不应出现',favorite:true,tags:['哲学']},
];

test('V4.2 combined book, priority and tag filters are deterministic',()=>{
 assert.deepEqual(allHighlights(highlights,books,{bookId:'a'}).map(x=>x.id),['2','1']);
 assert.deepEqual(allHighlights(highlights,books,{onlyPriority:true,tag:'哲学',bookId:'a'}).map(x=>x.id),['1']);
 assert.deepEqual(allHighlights(highlights,books,{tag:'不存在'}),[]);
 const shuffled=shuffledIds(allHighlights(highlights,books,{tag:'哲学'}),()=>0.25);
 assert.equal(shuffled.length,2);assert.deepEqual(shuffled.slice().sort(),['1','3']);
});

test('free-reading state normalizes persisted progress without changing review data',()=>{
 assert.deepEqual(normalizeFreeReading(),{bookId:'',tag:'',allImportance:'',randomImportance:'',onlyPriority:false,query:'',sort:'new',limit:30,allScrollY:0,randomIds:[],randomIndex:0});
 assert.deepEqual(normalizeFreeReading({bookId:'a',tag:'哲学',randomImportance:'',onlyPriority:true,query:'意识',sort:'old',limit:60,allScrollY:1200,randomIds:['1','3','1'],randomIndex:9}),
  {bookId:'a',tag:'哲学',allImportance:'',randomImportance:'',onlyPriority:true,query:'意识',sort:'old',limit:60,allScrollY:1200,randomIds:['1','3'],randomIndex:1});
 assert.equal(normalizeFreeReading({limit:-1,allScrollY:-500,randomIndex:9999}).limit,30);
 assert.equal(normalizeFreeReading({query:45,sort:'drop table'}).query,'');
});

test('page swipe follows horizontal intention and respects edges',()=>{
 assert.equal(swipeDirection(-90,5,350,390,true,true),1);
 assert.equal(swipeDirection(90,5,350,390,true,true),-1);
 assert.equal(swipeDirection(-40,4,60,390,true,true),1); // quick intentional flick
 assert.equal(swipeDirection(-25,60,100,390,true,true),0); // vertical scrolling
 assert.equal(swipeDirection(-20,4,500,390,true,true),0); // below gesture threshold
 assert.equal(swipeDirection(90,0,100,390,false,true),0); // start of list
 assert.equal(swipeDirection(-90,0,100,390,true,false),0); // end of list
 assert.ok(Math.abs(rubberBand(95,false)-17.1)<1e-8);
 assert.equal(rubberBand(-50,true),-50);
});

test('reading density is compatible with V4 preferences and input validation',()=>{
 assert.equal(normalizeReadingSettings({font:'kai',theme:'dark'}).density,'comfortable');
 assert.equal(normalizeReadingSettings({density:'compact'}).density,'compact');
 assert.equal(normalizeReadingSettings({density:'unexpected'}).density,'comfortable');
});

test('new preference records coexist with existing IndexedDB books, highlights, daily and review logs',async()=>{
 globalThis.indexedDB=fakeIndexedDB();
 await put('books',{id:'a',title:'原有书籍'});
 await put('highlights',{id:'1',bookId:'a',type:'highlight',text:'原有划线',favorite:true});
 await put('daily',{id:'2026-11-21',version:2,ids:['1'],readIds:[],newIds:[]});
 await put('reviewStates',{id:'1',stage:2,reviewCount:2,nextDueDay:'2026-12-01'});
 await put('reviewLogs',{id:'log',highlightId:'1',day:'2026-11-20',rating:'remember'});
 const s=normalizeFreeReading({bookId:'a',randomIds:['1'],randomIndex:0,allScrollY:400});
 await setMeta('freeReadingState',s);
 assert.equal((await getMeta('freeReadingState')).allScrollY,400);
 assert.equal((await getAll('reviewLogs')).length,1);
 assert.equal((await getAll('daily'))[0].readIds.length,0);
 assert.equal((await getAll('highlights'))[0].favorite,true);
 const data={books:[{id:'a',title:'其他书'}],highlights:[{id:'1',bookId:'a',type:'highlight',text:'其他内容'}],daily:[{id:'2026-11-21',ids:['1'],readIds:['1']}],reviewStates:[],reviewLogs:[]};
 await mergeBackup(data,{freeReadingState:normalizeFreeReading({bookId:'b'})});
 assert.equal((await getMeta('freeReadingState')).bookId,'a'); // non-destructive import
 assert.equal((await getAll('highlights'))[0].text,'原有划线');
 assert.equal((await getAll('reviewStates'))[0].reviewCount,2);
 delete globalThis.indexedDB;
});

test('V4.2 mobile header, swipe rail, density controls and user-data boundaries are wired',async()=>{
 const root=new URL('../public/',import.meta.url);
 const [app,css,html,sw,version,db]=await Promise.all([
  readFile(new URL('app.js',root),'utf8'),readFile(new URL('styles.css',root),'utf8'),
  readFile(new URL('index.html',root),'utf8'),readFile(new URL('sw.js',root),'utf8'),
  readFile(new URL('version.json',root),'utf8'),readFile(new URL('db.js',root),'utf8')
 ]);
 assert.match(app,/id="mobile-home-tools"/);
 assert.match(app,/id="mobile-more-menu"/);
 assert.match(html,/class="bottom-item"[\s\S]*?<svg/);
 assert.match(css,/touch-action:pan-y/);
 assert.match(css,/\.reader-swipe-track\{display:flex/);
 assert.match(app,/ev\.preventDefault\(\)/);
 assert.match(app,/swipeViewport\(valid\[state\.current-1\]/);
 assert.match(app,/swipeViewport\(highlightById\(state\.randomIds/);
 assert.match(app,/getMeta\('freeReadingState'\)/);
 assert.match(app,/setMeta\('freeReadingState'/);
 assert.match(app,/normalizeFreeReading\(p\.freeReading\)/);
 assert.match(app,/data-action="reading-density"/);
 assert.match(css,/data-read-density="compact"/);
 assert.match(db,/const DB_NAME = 'shiguang-v1'/);
 assert.match(db,/const VERSION = 2/);
 assert.match(sw,/shiguang-static-v1\.0\.0/);
 assert.match(sw,/\/swipe\.js/);
 assert.equal(JSON.parse(version).version,'1.0.0');
});

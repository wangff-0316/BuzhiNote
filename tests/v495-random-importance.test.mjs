import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {allHighlights,normalizeFreeReading,shuffledIds} from '../public/explore.js';
const items=[...['low','normal','high','core','off'].map(importance=>({id:importance,importance,type:'highlight',text:'文字',bookId:'a',favorite:true})),{id:'unset',type:'highlight',text:'文字',bookId:'a'},{id:'legacy',priority:true,type:'highlight',text:'文字',bookId:'b'},{id:'old-off',priority:true,importance:'off',type:'highlight',text:'文字',bookId:'b'}];
const ids=options=>allHighlights(items,[],options).map(x=>x.id).sort();
test('random grades combine with priority and book',()=>{
 assert.deepEqual(ids({onlyPriority:true}),['core','high','legacy']);
 assert.deepEqual(ids({importance:'high',onlyPriority:true}),['high','legacy']);
 assert.deepEqual(ids({importance:'core',onlyPriority:true}),['core']);
 assert.deepEqual(ids({importance:'off',onlyPriority:true}),[]);
 assert.deepEqual(ids({importance:'off',bookId:'a'}),['off']);
 assert.deepEqual(ids({importance:'unset'}),['unset']);
 assert.deepEqual(shuffledIds(allHighlights(items,[],{importance:'core'})),['core']);
});
test('saved random importance is independent and old tag-restricted queues are reset',()=>{
 const old=normalizeFreeReading({tag:'哲学',allImportance:'off',randomIds:['high'],randomIndex:0,onlyPriority:true});
 assert.equal(old.randomImportance,'');assert.deepEqual(old.randomIds,[]);
 const saved=normalizeFreeReading({...old,randomImportance:'core',randomIds:['core']});
 assert.equal(saved.allImportance,'off');assert.equal(saved.randomImportance,'core');assert.equal(saved.onlyPriority,true);
 assert.deepEqual(normalizeFreeReading(saved),saved);
 assert.equal(normalizeFreeReading({randomImportance:'invalid'}).randomImportance,'');
});
test('random and all show grade selector, retain only priority and recover from empty results',async()=>{
 const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
 const filters=app.slice(app.indexOf('function freeFilters()'),app.indexOf('function resetFreeFilter()'));
 assert.match(filters,/all\?state.allImportance:state.randomImportance/);
 assert.match(filters,/全部重要程度/);assert.match(filters,/仅重点/);assert.doesNotMatch(filters,/全部主题|free-tag/);
 const random=app.slice(app.indexOf('function renderExploreRandom()'),app.indexOf('function renderTodayComplete('));
 assert.match(random,/if\(!item\)[^\n]*\$\{freeFilters\(\)\}/);
 assert.match(app,/state.randomImportance=grade;state.randomIds=\[\];state.randomIndex=0/);
 assert.match(app,/importance:withQuery\?state.allImportance:state.randomImportance/);
});

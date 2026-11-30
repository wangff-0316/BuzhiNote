import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeReadData} from '../public/insights.js';
import {normalizeFreeReading,allHighlights} from '../public/explore.js';
import {mergeHighlightWithLocal} from '../public/weread.js';
test('annual and overall use only period trends, not daily calendar',()=>{
 const raw={totalReadTime:100,readTimes:{1793462400:60},dailyReadTimes:{1793462400:60}};
 for(const p of ['annually','overall']){
  const result=normalizeReadData(raw,p);assert.equal(result.trend.length,1);assert.deepEqual(result.daily,[]);
 }
 for(const p of ['weekly','monthly'])assert.equal(normalizeReadData(raw,p).daily.length,1);
});
test('obsolete favorite filter resets old queue without removing grades or other preferences',()=>{
 const r=normalizeFreeReading({onlyFavorite:true,onlyPriority:true,allImportance:'core',randomImportance:'high',randomIds:['old'],randomIndex:1,bookId:'b'});
 assert.equal(r.onlyFavorite,undefined);assert.deepEqual(r.randomIds,[]);assert.equal(r.randomIndex,0);
 assert.equal(r.onlyPriority,true);assert.equal(r.allImportance,'core');assert.equal(r.randomImportance,'high');assert.equal(r.bookId,'b');
 const items=[{id:'a',type:'highlight',text:'a',favorite:true},{id:'b',type:'highlight',text:'b',importance:'core'}];
 assert.equal(allHighlights(items,[],{onlyFavorite:true}).length,2);
 const merged=mergeHighlightWithLocal({id:'a',text:'new'},{favorite:true,favoritedAt:10,importance:'core',tags:['主题']});
 assert.equal(merged.favorite,undefined);assert.equal(merged.favoritedAt,undefined);assert.equal(merged.importance,'core');assert.deepEqual(merged.tags,['主题']);
});
test('no highlight favorite UI or active styles, retain book stars and priority',async()=>{
 const [app,css]=await Promise.all(['app.js','styles.css'].map(p=>readFile(new URL('../public/'+p,import.meta.url),'utf8')));
 assert.doesNotMatch(app,/freeFavorite|free-favorite|go-favorites|renderFavorites|data-action="favorite"|仅收藏|旧收藏/);
 assert.doesNotMatch(css,/\.round-action\.favorited/);
 assert.match(app,/toggle-book-favorite/);assert.match(app,/仅重点/);
 assert.match(app,/const heat=\['weekly','monthly'\].includes\(period\)/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {shouldHideMobileDock} from '../public/mobile-chrome.js';
test('immersive UI and state are removed while normal controls stay available',async()=>{
 const [app,css,chrome,sw,version]=await Promise.all(['app.js','styles.css','mobile-chrome.js','sw.js','version.json'].map(p=>readFile(new URL('../public/'+p,import.meta.url),'utf8')));
 for(const source of [app,css,chrome])assert.doesNotMatch(source,/immersive|沉浸/);
 assert.match(app,/toggle-reading-panel/);assert.match(app,/home-tabs-layout/);assert.match(app,/仅重点/);
 assert.match(app,/function setupSwipe/);assert.match(app,/function setupBookEdgeBack/);
 assert.equal(shouldHideMobileDock({editing:true}),true);
 assert.equal(shouldHideMobileDock({modal:true}),true);
 assert.equal(shouldHideMobileDock({scrollY:1000}),false);
 assert.equal(shouldHideMobileDock({immersive:true}),false);
 assert.match(sw,/shiguang-static-v1\.0\.0/);assert.equal(JSON.parse(version).version,'1.0.0');
});

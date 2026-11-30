import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const file=p=>readFile(new URL('../public/'+p,import.meta.url),'utf8');

test('reading mode toolbar is sticky across today, all highlights and random',async()=>{
 const [app,css]=await Promise.all(['app.js','styles.css'].map(file));
 for(const fn of ['function renderExploreAll()', 'function renderExploreRandom()', 'function renderTodayComplete(', 'function renderToday()']){
   const from=app.indexOf(fn);
   const until=app.indexOf('function ',from+9);
   assert.ok(from>=0&&until>from);
   assert.match(app.slice(from,until),/homeTabs\(\)/);
 }
 const patch=css.slice(css.lastIndexOf('/* V4.6.5'),css.indexOf('/* V4.6.6'));
 assert.match(patch,/\.reader-shell > \.home-tabs-layout\s*\{[\s\S]*?position:sticky;top:0;z-index:56/);
 assert.match(patch,/\.reader-shell > \.home-tabs-layout\.menu-open\{z-index:85\}/);
 assert.doesNotMatch(patch,/body\.immersive-reading/);
 assert.match(patch,/background:var\(--ios-top-surface,var\(--bg\)\)/);
});

test('bookshelf keeps search and sort in the same sticky component',async()=>{
 const [app,css,html]=await Promise.all(['app.js','styles.css','index.html'].map(file));
 const section=app.slice(app.indexOf('function renderBooks()'),app.indexOf('function itemCard('));
 const title=section.indexOf('LIBRARY · BOOKS');
 const sticky=section.indexOf('class="shelf-sticky-tools"');
 const grid=section.indexOf('class="book-grid"');
 assert.ok(title>=0&&sticky>title&&grid>sticky);
 const controls=section.slice(sticky,grid);
 for(const key of ['id="book-search"','data-action="go-settings"','id="shelf-sort"','id="shelf-favorites-only"'])
   assert.ok(controls.includes(key),'Missing sticky control: '+key);
 const patch=css.slice(css.lastIndexOf('/* V4.6.5'),css.indexOf('/* V4.6.6'));
 assert.match(patch,/\.shelf-sticky-tools\s*\{[\s\S]*?position:sticky;top:0;z-index:56/);
 assert.match(patch,/\.shelf-sticky-tools \.shelf-search-row\{margin:0 0 8px\}/);
 assert.match(patch,/\.shelf-sticky-tools \.shelf-tools\{margin:0\}/);
 assert.doesNotMatch(patch,/#ios-status-shield|position:fixed|backdrop-filter/);
 assert.doesNotMatch(html,/id="ios-status-shield"/);
});

test('existing native safe area, menu, dock and user data store are preserved',async()=>{
 const [app,css,sw,db,version]=await Promise.all(
   ['app.js','styles.css','sw.js','db.js','version.json'].map(file)
 );
 assert.match(app,/function appScrollRoot\(\)/);
 assert.match(app,/function onAppScroll\(callback\)/);
 assert.match(css,/inset:max\(env\(safe-area-inset-top,0px\),20px\) 0 0/);
 assert.match(css,/\.bottom-nav\{position:fixed;opacity:1;transform:none;pointer-events:auto\}/);
 assert.equal(JSON.parse(version).version,'1.0.0');
 assert.match(sw,/shiguang-static-v1\.0\.0/);
 assert.match(sw,/FONT_CACHE = 'shiguang-fonts-v2'/);
 assert.match(db,/const DB_NAME = 'shiguang-v1'/);
 assert.match(db,/const VERSION = 2/);
});

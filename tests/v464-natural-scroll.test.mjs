import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const file=p=>readFile(new URL('../public/'+p,import.meta.url),'utf8');

test('iPhone PWA scrolls below safe area with no overlay or opacity transitions',async()=>{
  const [html,app,css]=await Promise.all(['index.html','app.js','styles.css'].map(file));
  assert.doesNotMatch(html,/id="ios-status-shield"/);
  assert.doesNotMatch(app,/syncStatusShield|has-scrolled/);
  const patch=css.slice(css.lastIndexOf('/* V4.6.4'),css.lastIndexOf('/* V4.8.0'));
  const design=css.slice(css.lastIndexOf('/* V4.8.0'),css.lastIndexOf('/* V4.9.0'));
  const studio=css.slice(css.lastIndexOf('/* V4.9.0'));
  assert.doesNotMatch(studio,/#ios-status-shield|position:fixed|scroll-behavior:|overflow-y:|mask-image:/);
  assert.match(studio,/\.shelf-sticky-tools\{background:var\(--ios-top-surface\)!important;backdrop-filter:none!important/);
  // New paint rules explicitly disable blur; do not confuse that with the removed status overlay.
  assert.doesNotMatch(design,/backdrop-filter:(?!none)|mask-image:|#ios-status-shield|position:fixed|scroll-behavior:|overflow-y:/);
  assert.match(patch,/#ios-status-shield\{display:none!important\}/);
  assert.match(patch,/@media\(max-width:740px\) and \(display-mode:standalone\)/);
  assert.match(patch,/\.shell\s*\{[\s\S]*?position:fixed;[\s\S]*?inset:max\(env\(safe-area-inset-top,0px\),20px\) 0 0/);
  assert.match(patch,/\.main-column\s*\{[\s\S]*?overflow-y:auto;[\s\S]*?-webkit-overflow-scrolling:touch;[\s\S]*?scroll-behavior:auto/);
  assert.match(patch,/#content,body\.home-reading #content\s*\{[\s\S]*?padding-top:12px/);
  assert.doesNotMatch(patch,/backdrop-filter|mask-image|opacity:1/);
});

test('scroll behavior, modal and saved data remain protected across update',async()=>{
  const [app,css,db,sw,version,manifest]=await Promise.all(
    ['app.js','styles.css','db.js','sw.js','version.json','manifest.webmanifest'].map(file)
  );
  assert.match(app,/function appScrollRoot\(\)/);
  assert.match(app,/function onAppScroll\(callback\)/);
  assert.match(app,/function setModalScrollLocked\(open\)/);
  assert.match(css,/body\.modal-open \.main-column\s*\{[\s\S]*?overflow-y:hidden!important/);
  assert.match(css,/\.bottom-nav\{position:fixed;opacity:1;transform:none;pointer-events:auto\}/);
  assert.match(sw,/shiguang-static-v1\.0\.0/);
  assert.match(sw,/FONT_CACHE = 'shiguang-fonts-v2'/);
  assert.equal(JSON.parse(version).version,'1.0.0');
  assert.equal(JSON.parse(manifest).id,'/');
  assert.match(db,/const DB_NAME = 'shiguang-v1'/);
  assert.match(db,/const VERSION = 2/);
});

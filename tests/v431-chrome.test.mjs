import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {shouldHideMobileDock} from '../public/mobile-chrome.js';

const read=name=>readFile(new URL('../public/'+name,import.meta.url),'utf8');
test('bottom dock always remains visible during scrolling and hides only for editing',()=>{
  for(const y of [0,20,150,520,1200]){
    assert.equal(shouldHideMobileDock({scrollY:y}),false);
  }
  assert.equal(shouldHideMobileDock({editing:true}),true);
  assert.equal(shouldHideMobileDock({modal:true}),true);
  assert.equal(shouldHideMobileDock({immersive:true}),false);
  assert.equal(shouldHideMobileDock({editing:false,modal:false}),false);
});

test('mobile brand header is removed and reading controls move into the same row as modes',async()=>{
 const [css,app,html]=await Promise.all([read('styles.css'),read('app.js'),read('index.html')]);
 assert.doesNotMatch(html,/topbar-mobile-brand/);
 assert.doesNotMatch(html,/id="mobile-more-menu"/);
 assert.doesNotMatch(html,/id="ios-status-shield"/);
 assert.match(css,/\.topbar,body\.home-reading \.topbar\{display:none!important\}/);
 assert.match(app,/function homeTabs\(\)/);
 assert.match(app,/class="home-tabs-layout /);
 assert.match(app,/id="mobile-home-tools"/);
 assert.match(app,/id="mobile-more-menu"/);
 assert.match(css,/\.home-tabs-layout\{display:flex;position:relative/);
 assert.match(app,/state\.mobileMenu=!state\.mobileMenu;const menu=/);
});

test('status area never overlays scrolling text and dock remains interactive',async()=>{
 const [css,app,sw,version,db]=await Promise.all([
   read('styles.css'),read('app.js'),read('sw.js'),read('version.json'),read('db.js')
 ]);
 assert.match(css,/#ios-status-shield\{display:none!important\}/);
 assert.match(css,/inset:max\(env\(safe-area-inset-top,0px\),20px\) 0 0/);
 assert.match(css,/\.bottom-nav\{position:fixed;opacity:1;transform:none;pointer-events:auto\}/);
 assert.match(css,/padding-bottom:calc\(190px \+ env\(safe-area-inset-bottom\)\)/);
 assert.doesNotMatch(app,/window\.addEventListener\('scroll',\(\)=>syncMobileDock\(\)/);
 assert.match(app,/shouldHideMobileDock\(\{editing,modal:!!state\.modal\}\)/);
 assert.match(sw,/\/mobile-chrome\.js/);
 assert.match(db,/const DB_NAME = 'shiguang-v1'/);
 assert.match(db,/const VERSION = 2/);
 assert.equal(JSON.parse(version).version,'1.0.0');
});

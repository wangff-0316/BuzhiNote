import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('iOS inputs use at least 16px and do not disable user zoom', async()=>{
  const [css,html]=await Promise.all([
    readFile(new URL('../public/styles.css',import.meta.url),'utf8'),
    readFile(new URL('../public/index.html',import.meta.url),'utf8')
  ]);
  assert.match(css,/\.field,\.textarea,\.filter-select,\.searchbar input[^{}]*\{font-size:16px\}/);
  assert.match(css,/\.modal-card \.field,\.modal-card \.textarea\{font-size:16px\}/);
  assert.doesNotMatch(html,/user-scalable=no|maximum-scale=1/i);
});

test('note modal locks underlying scroll and resizes with visual viewport keyboard',async()=>{
 const [app,css]=await Promise.all([
  readFile(new URL('../public/app.js',import.meta.url),'utf8'),
  readFile(new URL('../public/styles.css',import.meta.url),'utf8')
 ]);
 assert.match(app,/function setModalScrollLocked\(open\)/);
 assert.match(app,/lockedModalScrollY=Math\.max/);
 assert.match(app,/window\.visualViewport\?\.addEventListener\('resize',positionModalWithinViewport/);
 assert.match(app,/window\.visualViewport\?\.addEventListener\('scroll',positionModalWithinViewport/);
 assert.match(app,/if\(!state\.modal\)\{root\.innerHTML='';setModalScrollLocked\(false\)/);
 assert.doesNotMatch(app,/\$\('#reflection-input'\)\?\.focus\(\)/);
 assert.match(css,/body\.modal-open\{position:fixed/);
 assert.match(css,/\.modal-card\{width:100%;max-height:100%;overflow-y:auto/);
 assert.match(css,/\.note-editor \.modal-actions\{[^}]*position:static/);
 assert.match(css,/\.modal-card\.note-editor\{[^}]*display:flex;flex-direction:column/);
});

test('mobile settings scroll safe area and PWA cache version are correct',async()=>{
 const [css,sw,version]=await Promise.all([
  readFile(new URL('../public/styles.css',import.meta.url),'utf8'),
  readFile(new URL('../public/sw.js',import.meta.url),'utf8'),
  readFile(new URL('../public/version.json',import.meta.url),'utf8')
 ]);
 assert.match(css,/\.topbar,body\.home-reading \.topbar\{display:none!important\}/);
 assert.match(css,/#content,body\.home-reading #content\{padding-bottom:calc\(130px \+ env\(safe-area-inset-bottom\)\)\}/);
 assert.match(sw,/shiguang-static-v1\.0\.0/);
 assert.equal(JSON.parse(version).version,'1.0.0');
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const root = new URL('../public/', import.meta.url);
const read = filename => readFile(new URL(filename,root),'utf8');

test('V4.2.2 note editor uses separate scrollable content and non-overlapping footer',async()=>{
  const [app,css] = await Promise.all([read('app.js'),read('styles.css')]);
  const modalStart = app.indexOf('function renderModal()');
  const modalEnd = app.indexOf('async function markRead(', modalStart);
  const source = app.slice(modalStart,modalEnd);
  assert.match(source,/class="modal-card note-editor"/);
  assert.match(source,/<header class="modal-head"/);
  assert.match(source,/<div class="modal-body">/);
  assert.match(source,/<\/div>\s*<footer class="modal-actions">/);
  assert.match(source,/<footer class="modal-actions">[\s\S]*data-action="close-modal"[\s\S]*data-action="save-reflection"/);
  assert.match(css,/\.modal-card\.note-editor\{[^}]*display:flex;flex-direction:column/);
  assert.match(css,/\.note-editor \.modal-body\{[^}]*min-height:0;overflow-y:auto/);
  assert.match(css,/\.note-editor \.modal-actions\{[^}]*position:static/);
  assert.match(css,/\.modal-card\.note-editor \.modal-actions\{position:static/);
});

test('source and older reflections are expandable but initially collapsed',async()=>{
  const app = await read('app.js');
  assert.match(app,/<details class="note-source"><summary>/);
  assert.match(app,/<details class="note-history"><summary>/);
  assert.doesNotMatch(app,/<details class="note-source" open/);
  assert.match(app,/modal\.querySelectorAll\('\.note-source\[open\],\.note-history\[open\]'\)/);
});

test('keyboard viewport scroll changes stay in editor and data store is untouched',async()=>{
  const [app,db,version,sw]=await Promise.all([read('app.js'),read('db.js'),read('version.json'),read('sw.js')]);
  assert.match(app,/window\.visualViewport\?\.addEventListener\('resize',positionModalWithinViewport/);
  assert.match(app,/scrollArea\.scrollTop\+=field\.bottom-area\.bottom\+24/);
  assert.match(app,/lockedModalScrollY/);
  assert.match(app,/await put\('highlights',item\)/);
  assert.match(db,/const DB_NAME = 'shiguang-v1'/);
  assert.match(db,/const VERSION = 2/);
  assert.equal(JSON.parse(version).version,'1.0.0');
  assert.match(sw,/shiguang-static-v1\.0\.0/);
});

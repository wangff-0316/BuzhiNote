import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('review modal is compact, preserves key dates and does not change note editing',async()=>{
 const [app,css]=await Promise.all(['app.js','styles.css'].map(p=>readFile(new URL('../public/'+p,import.meta.url),'utf8')));
 const detail=app.slice(app.indexOf('function reviewDetailModal('),app.indexOf('function renderModal()'));
 const note=app.slice(app.indexOf('function renderModal()'),app.indexOf('async function markRead('));
 assert.match(detail,/review-detail-book/);assert.match(detail,/review-detail-excerpt/);
 assert.doesNotMatch(detail,/展开查看完整划线|modal-actions/);
 assert.equal((detail.match(/data-action="close-modal"/g)||[]).length,1);
 assert.ok(detail.indexOf("row('下次到期日'")<detail.indexOf("row('最近回顾'"));
 assert.match(detail,/d\.history\.map/);assert.match(detail,/d\.partialHistory/);
 assert.match(note,/展开查看完整划线/);assert.match(note,/save-reflection/);
 assert.match(css,/\.modal-card\.note-editor\.review-detail-modal\{height:auto;max-height:/);
});

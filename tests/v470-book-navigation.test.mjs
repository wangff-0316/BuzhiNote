import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {shouldReturnToShelfFromEdge} from '../public/book-navigation.js';
const read=path=>readFile(new URL('../public/'+path,import.meta.url),'utf8');

test('only deliberate rightward swipes starting at the left screen edge return to shelf',()=>{
 const gesture={startX:15,startY:360,endX:153,endY:373,elapsed:350,viewportWidth:390};
 assert.equal(shouldReturnToShelfFromEdge(gesture),true);
 assert.equal(shouldReturnToShelfFromEdge({...gesture,startX:83}),false);
 assert.equal(shouldReturnToShelfFromEdge({...gesture,endX:53}),false);
 assert.equal(shouldReturnToShelfFromEdge({...gesture,endX:130,endY:460}),false);
 assert.equal(shouldReturnToShelfFromEdge({...gesture,endX:-150}),false);
 assert.equal(shouldReturnToShelfFromEdge({...gesture,elapsed:2000}),false);
 assert.equal(shouldReturnToShelfFromEdge({...gesture,elapsed:-1}),false);
 assert.equal(shouldReturnToShelfFromEdge({...gesture,startX:NaN}),false);
 assert.equal(shouldReturnToShelfFromEdge({}),false);
});

test('book navigation retains book identity, viewport position and visible highlight anchor',async()=>{
 const [app,html]=await Promise.all(['app.js','index.html'].map(read));
 assert.match(app,/bookShelfScrollY:0,bookDetailScrollY:0,bookDetailAnchor:null/);
 assert.match(app,/function captureBookPosition\(\)/);
 assert.match(app,/function restoreBookPosition\(\)/);
 assert.match(app,/data-highlight-id="\$\{h\(x\.id\)\}"/);
 assert.match(app,/function navigate\(tab\)[\s\S]*?if\(state\.tab==='books'\)captureBookPosition\(\)/);
 assert.match(app,/if\(tab==='books'\)restoreBookPosition\(\)/);
 assert.match(app,/function backToBookShelf\(\)[\s\S]*?restoreBookPosition\(\)/);
 assert.match(app,/function openBookDetail\(id\)[\s\S]*?state\.bookShelfScrollY=/);
 assert.match(app,/case 'open-book':openBookDetail\(id\)/);
 assert.match(app,/case 'back-books':backToBookShelf\(\)/);
 assert.match(app,/function setupBookEdgeBack\(\)/);
 assert.match(app,/shouldReturnToShelfFromEdge\(/);
 assert.match(app,/setupSwipe\(\);setupBookEdgeBack\(\)/);
 assert.match(html,/data-action="back-books"|data-action="book-scroll-top"/);
});

test('floating return-to-top control is accessible, scroll aware and clear of iPhone dock',async()=>{
 const [app,html,css,sw,version,db]=await Promise.all(
  ['app.js','index.html','styles.css','sw.js','version.json','db.js'].map(read)
 );
 assert.match(html,/id="book-scroll-top"/);
 assert.match(html,/aria-label="返回本书划线顶部"/);
 assert.match(html,/data-action="book-scroll-top"/);
 assert.match(app,/function syncBookScrollTop\(\)/);
 assert.match(app,/currentScrollTop\(\)>260/);
 assert.match(app,/function scrollBookToTop\(\)/);
 assert.match(app,/prefers-reduced-motion: reduce/);
 assert.match(app,/onAppScroll\(syncBookScrollTop\)/);
 assert.match(css,/\.book-scroll-top\[hidden\]\{display:none!important\}/);
 assert.match(css,/bottom:calc\(122px \+ env\(safe-area-inset-bottom\)\)/);
 assert.match(css,/body\.modal-open \.book-scroll-top\{display:none!important\}/);
 assert.match(sw,/shiguang-static-v1\.0\.0/);
 assert.match(sw,/\'\/book-navigation\.js\'/);
 assert.equal(JSON.parse(version).version,'1.0.0');
 assert.match(db,/const DB_NAME = 'shiguang-v1'/);
 assert.match(db,/const VERSION = 2/);
});

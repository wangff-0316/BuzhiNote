import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const asset=name=>readFile(new URL('../public/'+name,import.meta.url),'utf8');

test('V4.3.4 book covers keep full image without cropping at mobile width',async()=>{
 const [css,app]=await Promise.all([asset('styles.css'),asset('app.js')]);
 const patch=css.slice(css.lastIndexOf('/* V4.3.4'));
 assert.match(patch,/\.book-grid \.book-cover\s*\{[^}]*height:auto;[^}]*aspect-ratio:3 \/ 4;/);
 assert.match(patch,/\.book-cover img\s*\{[^}]*object-fit:contain;[^}]*object-position:center;/);
 assert.match(patch,/\.detail-cover \.book-cover\s*\{height:100%;aspect-ratio:auto\}/);
 assert.match(app,/function cover\(book,idx=0\)/);
 assert.match(app,/loading="lazy" referrerpolicy="no-referrer"/);
});

test('V4.3.4 glass overlays do not wash out quote and book text',async()=>{
 const css=await asset('styles.css');
 const patch=css.slice(css.lastIndexOf('/* V4.3.4'));
 assert.match(patch,/\.quote-card::after,\s*\.reader-sheet::after,\s*\.book-card::after\s*\{\s*content:none !important;/);
 assert.match(patch,/\.reader-shell \.quote-text\s*\{opacity:1;color:var\(--ink\)\}/);
});

test('V4.3.4 keeps database and worker unchanged',async()=>{
 const [version,sw,db,worker]=await Promise.all([asset('version.json'),asset('sw.js'),asset('db.js'),readFile(new URL('../src/worker.js',import.meta.url),'utf8')]);
 assert.equal(JSON.parse(version).version,'1.0.0');
 assert.match(sw,/shiguang-static-v1\.0\.0/);
 assert.match(db,/const DB_NAME = 'shiguang-v1'/);
 assert.match(db,/const VERSION = 2/);
 assert.match(worker,/https:\/\/i\.weread\.qq\.com\/api\/agent\/gateway/);
});

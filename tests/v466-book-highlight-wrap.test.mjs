import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const file=p=>readFile(new URL('../public/'+p,import.meta.url),'utf8');

test('book detail cards cannot enlarge the CSS grid beyond the mobile viewport',async()=>{
 const [css,app]=await Promise.all(['styles.css','app.js'].map(file));
 const patch=css.slice(css.lastIndexOf('/* V4.6.6'));
 assert.match(patch,/#highlight-list\s*\{[\s\S]*?grid-template-columns:minmax\(0,1fr\)/);
 assert.match(patch,/#highlight-list > \[data-search\]\s*\{[\s\S]*?min-width:0;[\s\S]*?max-width:100%;[\s\S]*?width:100%/);
 assert.match(patch,/#highlight-list \.highlight-item\s*\{[\s\S]*?min-width:0;[\s\S]*?max-width:100%;[\s\S]*?width:100%/);
 assert.match(patch,/#highlight-list \.highlight-top\s*\{[\s\S]*?flex-wrap:wrap/);
 assert.match(patch,/#highlight-list \.quote-actions\s*\{[\s\S]*?flex-wrap:wrap/);
 const bookDetail=app.slice(app.indexOf('function renderBookDetail()'),app.indexOf('function renderFavorites()'));
 assert.match(bookDetail,/id="highlight-list"/);
 assert.match(bookDetail,/itemCard\(x,\{noBook:true\}\)/);
});

test('full highlight text and reflection are wrapped, not clipped, ellipsized, or shortened',async()=>{
 const [css,app]=await Promise.all(['styles.css','app.js'].map(file));
 const patch=css.slice(css.lastIndexOf('/* V4.6.6'));
 assert.match(patch,/#highlight-list \.highlight-text,[\s\S]*?#highlight-list \.reflection\s*\{[\s\S]*?white-space:pre-wrap;[\s\S]*?overflow-wrap:anywhere;[\s\S]*?word-break:break-word/);
 assert.doesNotMatch(patch,/text-overflow:ellipsis|white-space:nowrap|line-clamp/);
 const itemCard=app.slice(app.indexOf('function itemCard('),app.indexOf('function renderBookDetail()'));
 assert.match(itemCard,/<div class="highlight-text">\$\{h\(item\.text\)\}<\/div>/);
 assert.doesNotMatch(itemCard,/short\(item\.text|slice\(0/);
});

test('long book titles cannot stretch the detail view; mobile actions can take two lines',async()=>{
 const css=await file('styles.css');
 const patch=css.slice(css.lastIndexOf('/* V4.6.6'));
 assert.match(patch,/\.book-detail-top > div:not\(\.detail-cover\)\s*\{[\s\S]*?min-width:0;[\s\S]*?flex:1 1 0/);
 assert.match(patch,/\.book-detail-top \.detail-title\s*\{[\s\S]*?max-width:100%;[\s\S]*?overflow-wrap:anywhere/);
 assert.match(patch,/@media\(max-width:740px\)\s*\{[\s\S]*?#highlight-list \.round-action\{flex:0 0 38px\}/);
 assert.match(patch,/#highlight-list \.importance-select\{max-width:98px;min-width:0\}/);
});

test('the release changes only presentation, not storage, backup or PWA identity',async()=>{
 const [app,db,sw,version,manifest]=await Promise.all(
   ['app.js','db.js','sw.js','version.json','manifest.webmanifest'].map(file)
 );
 assert.match(app,/const RELEASE_VERSION='1\.0\.0'/);
 assert.match(db,/const DB_NAME = 'shiguang-v1'/);
 assert.match(db,/const VERSION = 2/);
 assert.match(sw,/shiguang-static-v1\.0\.0/);
 assert.match(sw,/FONT_CACHE = 'shiguang-fonts-v2'/);
 assert.equal(JSON.parse(version).version,'1.0.0');
 assert.equal(JSON.parse(manifest).id,'/');
});

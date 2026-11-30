import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const file=path=>readFile(new URL('../public/'+path,import.meta.url),'utf8');

test('today completion uses centered punctuation-free editorial copy with natural line groups',async()=>{
 const [app,css]=await Promise.all(['app.js','styles.css'].map(file));
 const section=app.split('function renderTodayComplete(day,count){')[1]?.split('function renderToday() {')[0];
 assert.ok(section,'Missing today completion renderer');
 assert.match(section,/class="review-complete review-complete-finished"/);
 assert.match(section,/<h2>今天的文字，已经重逢<\/h2>/);
 assert.match(section,/<span class="literary-signoff">愿每一次重读，都有新的发现<\/span>/);
 assert.doesNotMatch(section,/今天的文字，已经重逢。|愿每一次重读，都有新的发现。/);
 assert.match(section,/class="review-complete-count">完成 <strong class="spectrum-count">\$\{count\}<\/strong> 条计划回顾/);
 assert.match(section,/class="review-complete-note">自由阅读不会增加复习次数/);
 assert.match(section,/data-action="home-mode" data-mode="random"/);
 assert.match(section,/data-action="home-mode" data-mode="all"/);
 assert.match(section,/data-action="review-revisit"/);
 const patch=css.slice(css.lastIndexOf('/* V4.6.1'));
 assert.match(patch,/\.review-complete-finished h2\s*\{[\s\S]*?text-align:center/);
 assert.match(patch,/\.review-complete-finished \.literary-signoff\s*\{[\s\S]*?text-align:center/);
 assert.match(patch,/\.review-complete-finished \.review-complete-copy\s*\{[\s\S]*?text-align:center/);
 assert.match(patch,/\.review-complete-finished \.button-row\s*\{[\s\S]*?justify-content:center/);
 assert.match(patch,/@media\(max-width:740px\)/);
});

test('no-due view is not rewritten; PWA cache revs without changing the database schema',async()=>{
 const [app,sw,version,db]=await Promise.all(['app.js','sw.js','version.json','db.js'].map(file));
 assert.match(app,/<div class="review-complete"><h2>今天没有到期的划线<\/h2>/);
 assert.match(app,/const RELEASE_VERSION='1\.0\.0'/);
 assert.match(sw,/shiguang-static-v1\.0\.0/);
 assert.match(sw,/const FONT_CACHE = 'shiguang-fonts-v2'/);
 assert.equal(JSON.parse(version).version,'1.0.0');
 assert.match(db,/const DB_NAME = 'shiguang-v1'/);
 assert.match(db,/const VERSION = 2/);
});

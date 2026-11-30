import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {READING_DEFAULTS,READING_FONTS,normalizeReadingSettings} from '../public/reading.js';
const file=path=>readFile(new URL('../public/'+path,import.meta.url),'utf8');
test('legacy serif and kai settings use system font and retain reading layout',()=>{
 assert.equal(READING_DEFAULTS.font,'sans');
 assert.deepEqual(READING_FONTS,['sans','source-sans','source-serif','wenkai']);
 for(const legacy of ['serif','kai','noto-serif','malicious-url']){
   const n=normalizeReadingSettings({font:legacy,fontSize:25,lineHeight:1.95,theme:'sage',appearanceMode:'dark',density:'compact'});
   assert.equal(n.font,'sans');assert.equal(n.fontSize,25);assert.equal(n.lineHeight,1.95);
   assert.equal(n.theme,'paper');assert.equal(n.appearanceMode,'dark');assert.equal(n.density,'compact');
 }
});
test('external font loads, old choices and explicit serif/kai CSS fonts are gone',async()=>{
 const [html,app,css]=await Promise.all(['index.html','app.js','styles.css'].map(file));
 assert.doesNotMatch(html,/noto-serif-sc|lxgw-wenkai-webfont|cdn\.jsdelivr\.net/);
 assert.doesNotMatch(app,/\['serif','宋体'\]|\['kai','楷体'\]/);
 assert.match(app,/data-action="reading-font"/);
 assert.match(app,/阅读字体/);
 assert.match(css,/--reading-font:var\(--reading-sans\)/);
 assert.match(css,/--font-editorial:"BuzhiNote Editorial"/);
 assert.doesNotMatch(css,/Songti SC|Noto Serif|--reading-serif|--reading-kai|data-read-font="kai"/);
});
test('updated cache and unchanged DB and PWA identity',async()=>{
 const [sw,version,db,manifest]=await Promise.all(['sw.js','version.json','db.js','manifest.webmanifest'].map(file));
 assert.match(sw,/shiguang-static-v1\.0\.0/);
 assert.equal(JSON.parse(version).version,'1.0.0');
 assert.match(db,/const DB_NAME = 'shiguang-v1'/);
 assert.match(db,/const VERSION = 2/);
 assert.equal(JSON.parse(manifest).id,'/');
});

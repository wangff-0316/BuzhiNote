import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,stat} from 'node:fs/promises';
import {READING_FONTS,normalizeReadingSettings} from '../public/reading.js';
const fromPublic=path=>readFile(new URL('../public/'+path,import.meta.url),'utf8');
test('the new reading font options preserve old preferences and allow four user choices',()=>{
 assert.deepEqual(READING_FONTS,['sans','source-sans','source-serif','wenkai']);
 for(const font of READING_FONTS){
   const r=normalizeReadingSettings({font,fontSize:26,lineHeight:1.9,density:'compact'});
   assert.equal(r.font,font); assert.equal(r.fontSize,26);
   assert.equal(r.lineHeight,1.9); assert.equal(r.density,'compact');
 }
 assert.equal(normalizeReadingSettings({font:'serif'}).font,'sans');
 assert.equal(normalizeReadingSettings({font:'kai'}).font,'sans');
});
test('typographic roles stay separate; font selection has a live CSS-based preview',async()=>{
 const [css,app,html]=await Promise.all(['styles.css','app.js','index.html'].map(fromPublic));
 for(const family of ['BuzhiNote Editorial','BuzhiNote Literary','BuzhiNote Reading Sans','BuzhiNote Reading Serif','BuzhiNote Reading Kai'])assert.ok(css.includes(family));
 for(const font of READING_FONTS)assert.ok(app.includes("['"+font+"'"));
 assert.match(app,/reader-font-preview/);assert.match(app,/LIVE PREVIEW/);
 assert.match(app,/case 'reading-font':if\(READING_FONTS.includes/);
 assert.match(app,/setMeta\('readingAppearance',state.reading\)/);
 assert.match(css,/\.brand strong,\.page-title,\.reader-headline h1/);
 assert.match(css,/\.sidebar-quote,\.literary-signoff/);
 assert.match(css,/\.reader-font-option\.chosen/);
 assert.doesNotMatch(html,/@fontsource\/noto-serif|lxgw-wenkai-webfont|cdn\.jsdelivr\.net/);
});
test('font cache is separate from PWA cache and does not respond with HTML to font requests',async()=>{
 const sw=await fromPublic('sw.js');
 assert.match(sw,/const FONT_CACHE = 'shiguang-fonts-v2'/);
 assert.match(sw,/k\.startsWith\('shiguang-static-'\) && k !== CACHE/);
 assert.match(sw,/url\.pathname\.startsWith\('\/fonts\/'\)/);
 assert.match(sw,/Response\.error\(\)/);
 for(const font of ['editorial-serif','literary-wenkai','reading-sans','reading-serif','reading-wenkai'])
   assert.match(sw,new RegExp(font+'\\.woff2')); // Warm before first offline visit.
 assert.match(sw,/Promise\.allSettled\(FONT_FILES\.map/);
});
test('bundled fonts are genuine WOFF2 and licenses are kept next to the fonts',async()=>{
 for(const file of ['editorial-serif','literary-wenkai','reading-sans','reading-serif','reading-wenkai']){
   const target=new URL('../public/fonts/'+file+'.woff2',import.meta.url);
   const [bytes,info]=await Promise.all([readFile(target),stat(target)]);
   assert.equal(bytes.subarray(0,4).toString('ascii'),'wOF2');
   assert.ok(info.size>10_000&&info.size<24_000_000);
 }
 for(const file of ['LICENSE-Source-Han-Serif.txt','LICENSE-Source-Han-Sans.txt','LICENSE-LXGW-WenKai-Lite.txt']){
   const license=await fromPublic('fonts/'+file);
   assert.match(license,/SIL OPEN FONT LICENSE/);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {READING_THEMES,THEME_FONT_DEFAULTS,normalizeReadingSettings,resolveReadingTheme,resolveReadingFont} from '../public/reading.js';
const read=p=>readFile(new URL('../public/'+p,import.meta.url),'utf8');
test('exactly three themes, legacy migration, and independent typography',()=>{
 assert.deepEqual(READING_THEMES,['paper','glass','dark']);
 for(const theme of ['white','sage','invalid'])assert.equal(normalizeReadingSettings({theme}).theme,'paper');
 assert.equal(normalizeReadingSettings({theme:'glass'}).theme,'glass');
 const r=normalizeReadingSettings();
 assert.deepEqual(r.themeFonts,THEME_FONT_DEFAULTS);
 assert.equal(resolveReadingFont(r,false),'wenkai');
 assert.equal(resolveReadingFont(r,true),'sans');
 assert.equal(resolveReadingFont(normalizeReadingSettings({...r,theme:'glass'}),false),'source-sans');
 const custom=normalizeReadingSettings({...r,theme:'glass',themeFonts:{...r.themeFonts,glass:'sans',dark:'source-serif'}});
 assert.equal(resolveReadingFont(custom,false),'sans');assert.equal(resolveReadingFont(custom,true),'source-serif');
 assert.equal(resolveReadingFont(normalizeReadingSettings({...custom,theme:'paper'}),false),'wenkai');
 assert.equal(resolveReadingTheme(normalizeReadingSettings({theme:'dark'}),false),'dark');
 assert.equal(resolveReadingFont(normalizeReadingSettings({theme:'paper',font:'source-serif'}),false),'source-serif');
 assert.equal(normalizeReadingSettings({themeFonts:{paper:'url(x)'}}).themeFonts.paper,'wenkai');
 assert.deepEqual(normalizeReadingSettings(custom),custom);
});
test('local fonts have matching licenses and are warmed for offline use',async()=>{
 const [css,app,sw]=await Promise.all(['styles.css','app.js','sw.js'].map(read));
 for(const [file,license] of [['dm-serif-display','DM-Serif-Display'],['dm-serif-text','DM-Serif-Text'],['dm-sans','DM-Sans']]){
  const bytes=await readFile(new URL('../public/fonts/'+file+'.ttf',import.meta.url));
  assert.equal(bytes.readUInt32BE(0),0x00010000);
  assert.match(await read('fonts/LICENSE-'+license+'.txt'),/SIL OPEN FONT LICENSE/);
  assert.ok(css.includes('/fonts/'+file+'.ttf'));
  assert.ok(sw.includes('/fonts/'+file+'.ttf'));
 }
 assert.match(sw,/woff2\|ttf/);
 assert.match(app,/themeFonts=next.font/);
 assert.match(app,/玻璃拟态/);
 assert.match(app,/恢复当前主题推荐字体/);
 assert.doesNotMatch(app,/\['white','纯白'\]|\['sage','雾绿'\]|\['glass','琉璃'\]/);
 const studio=css.slice(css.lastIndexOf('/* V4.9.0'));
 assert.match(studio,/--glass-reading:rgba\(250,252,254,.94\)/);
 assert.match(studio,/--ios-top-surface:#EAF0F6/);
 assert.doesNotMatch(studio,/position:fixed|scroll-behavior:|overflow-y:|#ios-status-shield/);
});

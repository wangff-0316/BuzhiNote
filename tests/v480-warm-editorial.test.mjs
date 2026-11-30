import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeReadingSettings,READING_FONTS} from '../public/reading.js';
const read=name=>readFile(new URL('../public/'+name,import.meta.url),'utf8');
test('warm editorial palettes match the PWA chrome and retain reading preferences',async()=>{
 const [css,app,boot,manifest,version]=await Promise.all(['styles.css','app.js','appearance-boot.js','manifest.webmanifest','version.json'].map(read));
 const patch=css.slice(css.lastIndexOf('/* V4.8.0'),css.lastIndexOf('/* V4.9.0'));
 assert.match(patch,/--bg:#F2EFE7;--paper:#FAF9F5/);assert.match(patch,/--accent:#AE563D/);
 assert.match(patch,/--bg:#22211E;--paper:#2C2B27/);assert.match(patch,/--accent:#E2A188/);
 for(const src of [app,boot]){assert.ok(src.includes("paper:'#F2EFE7'"));assert.ok(src.includes("dark:'#000000'"));}
 assert.equal(JSON.parse(manifest).id,'/');assert.equal(JSON.parse(manifest).theme_color,'#F2EFE7');assert.equal(JSON.parse(version).version,'1.0.0');
 assert.doesNotMatch(patch,/overflow-y:|scroll-behavior:|position:fixed|z-index:|touch-action:/);
 assert.match(patch,/prefers-reduced-motion/);assert.match(patch,/BuzhiNote Reading Sans/);
 for(const font of READING_FONTS)assert.equal(normalizeReadingSettings({font,fontSize:25,lineHeight:1.9}).font,font);
});

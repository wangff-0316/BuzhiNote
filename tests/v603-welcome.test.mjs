import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../public/'+p,import.meta.url),'utf8');
test('editorial welcome uses local font assets and accessible nonblocking motion',async()=>{
 const [app,css,html]=await Promise.all(['app.js','styles.css','index.html'].map(read));
 assert.match(app,/let welcomeShown=false/);
 assert.match(app,/const animate=!welcomeShown;\s*welcomeShown=true/);
 assert.match(app,/if\(!totalHighlights\(\)\)return welcome\(\)/);
 assert.match(app,/aria-labelledby="welcome-title"/);
 assert.match(css,/\.welcome-wordmark\{font-family:"DM Serif Display"/);
 assert.match(css,/\.welcome-editorial h2\{font-family:"BuzhiNote Editorial"/);
 assert.match(css,/src:url\("\/fonts\/editorial-serif\.woff2"\)/);
 assert.match(css,/src:url\("\/fonts\/dm-serif-display\.ttf"\)/);
 assert.match(css,/@keyframes welcome-underline-draw/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.welcome-enter/);
 assert.doesNotMatch(css,/\.welcome-enter \.welcome-actions\{/);
 assert.doesNotMatch(html,/fonts\.googleapis\.com/);
 for(const p of ['fonts/editorial-serif.woff2','fonts/dm-serif-display.ttf']){
  const bytes=await readFile(new URL('../public/'+p,import.meta.url));assert.ok(bytes.length>10000);
 }
});

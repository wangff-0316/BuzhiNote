import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const file=path=>readFile(new URL('../public/'+path,import.meta.url),'utf8');

test('iPhone top shell blends with status area without covering safe-area icons',async()=>{
 const [css,html,app]=await Promise.all(['styles.css','index.html','app.js'].map(file));
 const patch=css.slice(css.lastIndexOf('/* V4.5.1'));
 assert.ok(patch.includes('--ios-top-surface:var(--bg)'));
 assert.ok(patch.includes('html{background-color:var(--ios-top-surface)}'));
 assert.ok(patch.includes('background:linear-gradient(180deg,var(--ios-top-surface)'));
 assert.match(patch,/#ios-status-shield\s*\{[\s\S]*?background:linear-gradient/);
 assert.match(patch,/padding-top:max\(10px,calc\(env\(safe-area-inset-top,0px\) - 16px\)\)/);
 assert.match(patch,/\.home-tabs-layout::before/);
 assert.match(css,/\.home-tabs-layout\.menu-open\{z-index:85;overflow:visible\}/);
 assert.match(css,/#ios-status-shield\{opacity:0;transition:none\}/);
 assert.match(css,/body\.has-scrolled #ios-status-shield\{opacity:1\}/);
 assert.match(html,/apple-mobile-web-app-status-bar-style" content="default"/);
 assert.doesNotMatch(html,/black-translucent/);
 assert.match(html,/viewport-fit=cover/);
 assert.doesNotMatch(app,/onAppScroll\(syncStatusShield\)/);
 assert.match(css,/#ios-status-shield\{display:none!important\}/);
});

test('theme color tracks reading theme, preserving standalone app identity',async()=>{
 const [app,html,manifest,sw,version]=await Promise.all(['app.js','index.html','manifest.webmanifest','sw.js','version.json'].map(file));
 assert.match(app,/const topColors=\{paper:'#F2EFE7',glass:'#EAF0F6',dark:'#000000'\}/);
 assert.match(app,/querySelector\('meta\[name="theme-color"\]'\)\?\.setAttribute\('content'/);
 assert.match(html,/name="theme-color" content="#F2EFE7"/);
 assert.equal(JSON.parse(manifest).id,'/');
 assert.equal(JSON.parse(manifest).theme_color,'#F2EFE7');
 assert.match(sw,/shiguang-static-v1\.0\.0/);
 assert.equal(JSON.parse(version).version,'1.0.0');
});

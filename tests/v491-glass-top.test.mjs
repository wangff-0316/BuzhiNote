import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=name=>readFile(new URL('../public/'+name,import.meta.url),'utf8');
test('glass top uses one opaque canvas and a continuous gradient below controls',async()=>{
 const [css,app,boot,sw,version]=await Promise.all(['styles.css','app.js','appearance-boot.js','sw.js','version.json'].map(read));
 const patch=css.slice(css.lastIndexOf('/* V4.9.1'),css.lastIndexOf('/* V4.9.2'));
 assert.match(patch,/--glass-chrome:var\(--ios-top-surface\)/);
 assert.match(patch,/linear-gradient\(to bottom,var\(--glass-chrome\) 0px,var\(--glass-chrome\) 132px,transparent 280px\)/);
 assert.match(patch,/\.home-tabs-layout::before\{content:none!important;display:none!important\}/);
 assert.match(patch,/\.shelf-sticky-tools\{\s*background:var\(--glass-chrome\)!important/);
 assert.match(patch,/\.home-tabs-layout \.home-modes\{\s*background:var\(--glass-toolbar\)!important/);
 assert.match(patch,/\.home-tabs-layout \.mobile-tool\{\s*background:var\(--glass-toolbar\)!important/);
 assert.doesNotMatch(patch,/position:|z-index:|overflow-y:|#ios-status-shield|backdrop-filter:|mask-image:/);
 for(const source of [app,boot])assert.ok(source.includes("glass:'#EAF0F6'"));
 assert.match(sw,/shiguang-static-v1\.0\.0/);assert.equal(JSON.parse(version).version,'1.0.0');
});

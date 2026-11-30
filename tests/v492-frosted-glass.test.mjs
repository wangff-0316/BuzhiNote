import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=name=>readFile(new URL('../public/'+name,import.meta.url),'utf8');
test('glass material is more translucent, with isolated blur and preserved top surface',async()=>{
 const [css,sw,version]=await Promise.all(['styles.css','sw.js','version.json'].map(read));
 const patch=css.slice(css.lastIndexOf('/* V4.9.2'),css.lastIndexOf('/* V5.0.0'));
 assert.match(patch,/--glass-panel:rgba\(255,255,255,\.36\)/);
 assert.match(patch,/--glass-reading:rgba\(250,252,254,\.62\)/);
 assert.match(patch,/--glass-dock:rgba\(246,250,254,\.48\)/);
 assert.match(patch,/--glass-frost:blur\(30px\)/);
 assert.match(patch,/linear-gradient\(to bottom,var\(--glass-chrome\) 0px,var\(--glass-chrome\) 132px,transparent 280px\)/);
 assert.match(patch,/prefers-reduced-transparency:reduce/);
 assert.doesNotMatch(patch,/\bopacity:|position:fixed|z-index:|overflow-y:|#ios-status-shield|shelf-sticky-tools|\.reader-shell > \.home-tabs-layout/);
 assert.match(sw,/shiguang-static-v1\.0\.0/);assert.equal(JSON.parse(version).version,'1.0.0');
});

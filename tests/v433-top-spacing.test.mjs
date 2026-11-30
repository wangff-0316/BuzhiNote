import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../public/'+p,import.meta.url),'utf8');
test('mobile safe-area viewport replaces the previous scroll shield',async()=>{
 const [css,app]=await Promise.all([read('styles.css'),read('app.js')]);
 const override=css.slice(css.lastIndexOf('/* V4.6.4'));
 assert.ok(override.includes('inset:max(env(safe-area-inset-top,0px),20px) 0 0'));
 assert.ok(override.includes('#ios-status-shield{display:none!important}'));
 assert.doesNotMatch(app,/syncStatusShield|has-scrolled/);
 assert.ok(app.includes('function currentScrollTop()'));
});
test('mobile nav, version, DB and sync behavior are preserved',async()=>{
 const [css,sw,version,db,app]=await Promise.all([read('styles.css'),read('sw.js'),read('version.json'),read('db.js'),read('app.js')]);
 assert.equal(JSON.parse(version).version,'1.0.0');
 assert.ok(sw.includes('shiguang-static-v1.0.0'));
 assert.ok(css.includes('.bottom-nav{position:fixed;opacity:1;transform:none;pointer-events:auto}'));
 assert.ok(db.includes("const DB_NAME = 'shiguang-v1'"));
 assert.ok(db.includes('const VERSION = 2'));
 assert.ok(app.includes("const RELEASE_VERSION='1.0.0'"));
});

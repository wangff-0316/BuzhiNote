import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../public/'+p,import.meta.url),'utf8');
test('brand changes visible names, but preserves stable storage and backup identity',async()=>{
 const [app,html,manifest,sw,db,backup,version,boot,guide,privacy]=await Promise.all(['app.js','index.html','manifest.webmanifest','sw.js','db.js','backup.js','version.json','appearance-boot.js','guide.html','privacy.html'].map(read));
 const m=JSON.parse(manifest);
 assert.equal(m.name,'不止划线 · BuzhiNote');assert.equal(m.short_name,'不止划线');
 assert.equal(m.id,'/');assert.equal(m.scope,'/');assert.equal(m.start_url,'/');
 assert.match(html,/<title>不止划线 · BuzhiNote<\/title>/);
 assert.match(app,/来自不止划线 · 阅读摘录/);assert.match(app,/如何获取微信读书 API Key/);
 assert.match(app,/shiguang-weread-key/);assert.match(db,/DB_NAME = 'shiguang-v1'/);
 assert.match(backup,/app:'shiguang'/);assert.match(boot,/shiguang-appearance-boot/);
 assert.match(sw,/shiguang-fonts-v2/);assert.equal(JSON.parse(version).version,'1.0.0');
 assert.match(guide,/不止划线/);assert.match(privacy,/未加密/);
 for(const icon of m.icons){
  const png=await readFile(new URL('../public'+icon.src,import.meta.url));
  const size=Number(icon.sizes.split('x')[0]);assert.equal(png.readUInt32BE(16),size);assert.equal(png.readUInt32BE(20),size);assert.match(sw,new RegExp(icon.src));
 }
});

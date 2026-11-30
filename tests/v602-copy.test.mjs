import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const read=p=>readFile(new URL('../public/'+p,import.meta.url),'utf8');
test('first-release interface removes former branding and obsolete development notices without changing storage',async()=>{
 const [app,html,privacy,guide,db,backup,core]=await Promise.all(['app.js','index.html','privacy.html','guide.html','db.js','backup.js','core.js'].map(read));
 for(const source of [app,html,privacy,guide]) assert.doesNotMatch(source,/原拾光|V1 升级数量核对|V1 \/ V2 旧随想|第一版历史已原样保留|不再固定每天 10 条|历史记忆反馈记录仍保留/);
 assert.doesNotMatch(html,/BuzhiNote \/ v\d/);
 assert.doesNotMatch(app,/<h2>记忆反馈与主题<\/h2>|有反馈的复习/);
 assert.match(app,/启用智能间隔回顾/);
 assert.match(app,/shiguang-weread-key/);
 assert.match(db,/DB_NAME = 'shiguang-v1'/);
 assert.match(backup,/app:'shiguang'/);
 assert.match(core,/UID:shiguang-daily@personal/);
 assert.match(privacy,/公开服务的接口授权尚待确认/);
});

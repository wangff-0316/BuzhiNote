import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('privacy notice discloses backend key processing, independent key deletion and unencrypted backup',async()=>{
 const page=await readFile(new URL('../public/privacy.html',import.meta.url),'utf8');
 for(const phrase of ['后端能够处理密钥','清空本机阅读数据不会清除 API Key','备份未加密','托管平台可能产生访问和诊断日志','公开服务的接口授权尚待确认'])assert.ok(page.includes(phrase),phrase);
});
test('candidate font generator avoids reserved Source family names in modified outputs',async()=>{
 const script=await readFile(new URL('../scripts/build_editorial_fonts.py',import.meta.url),'utf8');
 assert.doesNotMatch(script,/"Shiguang Source (?:Serif|Sans)"/);
 assert.match(script,/"BuzhiNote Reading Serif"/);
 assert.match(script,/"BuzhiNote Reading Sans"/);
});

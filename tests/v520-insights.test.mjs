import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeReadData,duration,localInsights,periodStart} from '../public/insights.js';
import {proxyWeRead} from '../src/worker.js';
test('official statistics use seconds and authoritative totals, omit absent data',()=>{
 const r=normalizeReadData({totalReadTime:7201,readDays:2,dayAverageReadTime:120,readTimes:{1793462400:60},readStat:[{stat:'读过',counts:'3本'}],readLongest:[{book:{title:'书'},readTime:3600}]},'monthly');
 assert.equal(duration(r.total),'2 小时 0 分钟');
 assert.equal(r.trend[0].seconds,60);
 assert.equal(r.days,2);assert.equal(r.summary[0].value,'3本');
 assert.equal(r.longest[0].seconds,3600);
 const partial=normalizeReadData({readDays:0},'overall');
 assert.equal(partial.total,null);assert.equal(duration(partial.total),'—');
 assert.deepEqual(partial.daily,[]);assert.throws(()=>normalizeReadData({},'monthly'));
});
test('local review period and all-time ideas remain distinct',()=>{
 const now=new Date(2026,10,28,12);
 const highlights=[{id:'a',type:'highlight',text:'文字',importance:'core',favorite:true,tags:['成长'],reflectionEntries:[{id:'n',text:'随想',at:1}]},{id:'b',type:'highlight',text:'文字',priority:true,tags:['成长']},{id:'c',type:'highlight',text:'文字',importance:'off'},{id:'d',type:'thought',text:'想法'}];
 const r=localInsights(highlights,[{id:'book'}],[{day:'2026-11-25',highlightId:'a'},{day:'2026-10-25',highlightId:'b'}],'monthly',now);
 assert.equal(r.total,3);assert.equal(r.grades.core,1);assert.equal(r.grades.high,1);assert.equal(r.grades.off,1);assert.equal(r.reviewCount,1);assert.equal(r.reviewed,1);assert.equal(r.notes.length,1);assert.deepEqual(r.topics,[['成长',2]]);assert.equal(r.legacy,undefined);assert.equal(periodStart('weekly',now),'2026-11-23');
});
test('read-only current-period gateway is explicitly allowed; other modes rejected',async()=>{
 const req=(mode,baseTime)=>new Request('https://app.example.com/api/weread',{method:'POST',headers:{'X-WeRead-Key':'wrk-testonly123'},body:JSON.stringify({api_name:'/readdata/detail',mode,baseTime})});
 const res=await proxyWeRead(req('monthly',0),async(url,opts)=>{assert.equal(JSON.parse(opts.body).mode,'monthly');assert.equal(JSON.parse(opts.body).skill_version,'1.0.6');return new Response('{"totalReadTime":60}',{status:200});});
 assert.equal(res.status,200);assert.equal(res.headers.get('Cache-Control'),'no-store');
 assert.equal((await proxyWeRead(req('bad',0),()=>{throw Error('blocked')})).status,400);
 assert.equal((await proxyWeRead(req('monthly',1),()=>{throw Error('blocked')})).status,400);
});
test('navigation and shared wrapping, and offline asset',async()=>{
 const read=p=>readFile(new URL('../public/'+p,import.meta.url),'utf8');
 const [html,app,css,sw]=await Promise.all(['index.html','app.js','styles.css','sw.js'].map(read));
 assert.equal((html.match(/data-tab="insights"/g)||[]).length,2);assert.doesNotMatch(html,/data-tab="favorites"/);
 assert.doesNotMatch(app,/旧收藏|仅收藏/);assert.match(app,/阅读统计暂时无法获取/);
 const patch=css.slice(css.lastIndexOf('/* V5.2.0'));
 assert.match(patch,/\.highlight-list\{grid-template-columns:minmax\(0,1fr\)/);
 assert.match(patch,/\.highlight-list \.highlight-text,[\s\S]*?white-space:pre-wrap;overflow-wrap:anywhere/);
 assert.match(sw,/'\/insights\.js'/);assert.match(sw,/shiguang-static-v1\.0\.0/);
});

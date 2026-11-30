import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeIndexedDB} from './helpers/fake-idb.mjs';

test('V4 app renders redesigned reading page, preserves review and settings',async()=>{
  const elements=new Map();const handlers={};
  for(const selector of ['#content','#toast','#modal-root','#header-sync','#connection-status','#update-banner']) {
    elements.set(selector,{
      innerHTML:'',textContent:'',classList:{add(){},remove(){},toggle(){}},
      setAttribute(){},removeAttribute(){},addEventListener(){},disabled:false,
      value:'',dataset:{},isConnected:true
    });
  }
  const content=elements.get('#content');
  const storage=()=>{
    const data=new Map();
    return {getItem:key=>data.get(key)||null,setItem:(key,val)=>data.set(key,String(val)),removeItem:key=>data.delete(key)};
  };
  globalThis.indexedDB=fakeIndexedDB();
  globalThis.localStorage=storage();globalThis.sessionStorage=storage();
  globalThis.IntersectionObserver=class {constructor(cb){this.cb=cb;}observe(){this.cb([{isIntersecting:true,intersectionRatio:1}]);}disconnect(){}};
  globalThis.document={
    documentElement:{dataset:{},style:{setProperty(){}}},
    body:{style:{},classList:{add(){},remove(){},toggle(){}}},
    hidden:false,activeElement:{tagName:'BODY'},
    querySelector:sel=>{if(sel==='.quote-card'){const id=content.innerHTML.match(/<article class="quote-card" data-highlight-id="([^"]+)"/);return id?{dataset:{highlightId:id[1]},isConnected:true,querySelector(){return null;}}:null;}return elements.get(sel)||null;},
    querySelectorAll:()=>[],
    addEventListener:(name,cb)=>{handlers[name]=cb;}
  };
  globalThis.window={scrollY:0,addEventListener(){},scrollTo(...args){this.scrollY=typeof args[0]==='number'?args[1]:args[0]?.top||0;},IntersectionObserver:globalThis.IntersectionObserver};
  globalThis.location={origin:'http://localhost:4173',protocol:'http:',hostname:'localhost'};
  await import('../public/app.js');
  for(let i=0;i<20&&!content.innerHTML.includes('让读过的文字');i++)await new Promise(r=>setTimeout(r,10));
  assert.match(content.innerHTML,/让读过的文字/);
  assert.match(content.innerHTML,/BuzhiNote/);
  assert.match(content.innerHTML,/如何获取微信读书 API Key/);
  assert.match(content.innerHTML,/welcome-enter/);
  assert.match(content.innerHTML,/welcome-underline/);
  assert.ok(content.innerHTML.indexOf('data-action="add-demo"') < content.innerHTML.indexOf('class="welcome-features"'));

  const click=(action,more={})=>handlers.click({target:{closest:()=>({dataset:{action,...more}})}});
  await click('add-demo');
  assert.match(content.innerHTML,/新摘录 3 条/);
  assert.match(content.innerHTML,/摘录 01/);
  assert.match(content.innerHTML,/全部划线/);
  assert.match(content.innerHTML,/随机漫游/);
  const db=await import('../public/db.js');
  // Existing and newly saved topic tags belong to the current quote, not its neighbours.
  const currentQuote=()=>content.innerHTML.split('data-slide="current"')[1]?.split('data-slide="next"')[0]||'';
  const currentId=(await db.getAll('daily'))[0].ids[0];
  assert.doesNotMatch(currentQuote(),/class="quote-topic-tags"/);
  await click('open-note',{id:currentId});
  elements.set('#tags-input',{value:'人生哲学、行动、<测试>、行动'});
  await click('save-reflection',{id:currentId});
  assert.deepEqual((await db.get('highlights',currentId)).tags,['人生哲学','行动','<测试>']);
  assert.match(currentQuote(),/class="quote-topic-tags"/);
  assert.match(currentQuote(),/# 人生哲学/);assert.match(currentQuote(),/# 行动/);
  assert.match(currentQuote(),/# &lt;测试&gt;/);
  assert.equal((currentQuote().match(/# 行动/g)||[]).length,1);
  await click('go-card',{index:'1'});
  assert.doesNotMatch(currentQuote(),/class="quote-topic-tags"/);
  await click('go-card',{index:'0'});
  assert.match(currentQuote(),/# 人生哲学/);
  await click('open-note',{id:currentId});
  elements.set('#tags-input',{value:''});
  await click('save-reflection',{id:currentId});
  assert.doesNotMatch(currentQuote(),/class="quote-topic-tags"/);
  assert.equal((await db.getAll('reviewLogs')).length,0);
  elements.delete('#tags-input');


  await click('go-books');
  assert.match(content.innerHTML,/class="shelf-sticky-tools"/);
  assert.match(content.innerHTML,/id="shelf-sort"/);
  assert.match(content.innerHTML,/book-favorite-toggle/);
  // A long bookshelf and book detail should independently remember their locations.
  window.scrollY=420;
  await click('open-book',{id:'demo-1'});
  assert.match(content.innerHTML,/BOOK · HIGHLIGHTS/);
  assert.match(content.innerHTML,/本书回顾分析/);
  assert.match(content.innerHTML,/回顾覆盖率/);
  assert.match(content.innerHTML,/book-review-grade/);
  await click('open-review-detail',{id:'demo-h-0'});
  assert.match(elements.get('#modal-root').innerHTML,/划线回顾详情/);
  assert.match(elements.get('#modal-root').innerHTML,/累计计划回顾/);
  assert.match(elements.get('#modal-root').innerHTML,/review-detail-excerpt/);
  assert.doesNotMatch(elements.get('#modal-root').innerHTML,/展开查看完整划线|modal-actions/);
  assert.equal((elements.get('#modal-root').innerHTML.match(/data-action="close-modal"/g)||[]).length,1);
  await click('close-modal');
  assert.equal((await db.getAll('reviewLogs')).length,0);
  assert.match(content.innerHTML,/data-highlight-id=/);
  assert.equal(window.scrollY,0);
  window.scrollY=1600;
  await click('go-today');
  assert.equal(window.scrollY,0);
  await click('go-books');
  assert.match(content.innerHTML,/BOOK · HIGHLIGHTS/);
  assert.equal(window.scrollY,1600);
  await click('book-scroll-top');
  assert.equal(window.scrollY,0);
  window.scrollY=680;
  await click('back-books');
  assert.match(content.innerHTML,/id="shelf-sort"/);
  assert.equal(window.scrollY,420);
  await click('toggle-book-favorite',{id:'demo-1'});
  assert.equal((await db.get('books','demo-1')).favorite,true);
  await handlers.change({target:{id:'shelf-sort',value:'count'}});
  assert.equal((await db.getMeta('shelfSettings')).sort,'count');
  await handlers.change({target:{id:'shelf-favorites-only',checked:true}});
  assert.match(content.innerHTML,/思考的练习/);
  assert.doesNotMatch(content.innerHTML,/日常的哲学/);
  await handlers.change({target:{id:'shelf-favorites-only',checked:false}});
  await click('go-today');
  assert.match(content.innerHTML,/class="home-tabs-layout /);
  await click('home-mode',{mode:'all'});
  assert.match(content.innerHTML,/class="home-tabs-layout /);
  assert.match(content.innerHTML,/找到 12 条划线/);
  assert.match(content.innerHTML,/id="free-importance"/);
  assert.doesNotMatch(content.innerHTML,/id="free-tag"|id="home-priority"/);
  await handlers.change({target:{id:'free-importance',value:'off'}});
  assert.match(content.innerHTML,/找到 0 条划线/);
  await handlers.change({target:{id:'free-importance',value:''}});
  assert.match(content.innerHTML,/找到 12 条划线/);
  await click('home-mode',{mode:'random'});
  assert.match(content.innerHTML,/class="home-tabs-layout /);
  assert.match(content.innerHTML,/不计入今日复习/);
  assert.match(content.innerHTML,/id="free-importance"/);
  assert.match(content.innerHTML,/id="home-priority"/);
  assert.doesNotMatch(content.innerHTML,/id="free-tag"/);
  await click('random-next');
  assert.equal((await db.getAll('reviewLogs')).length,0);
  await click('home-mode',{mode:'today'});
  assert.equal((await db.getAll('highlights')).length,12);
  assert.equal((await db.getAll('daily')).length,1);
  // V4 不再把短暂停留误判为已读，保持手动完成与撤销可用。
  await new Promise(r=>setTimeout(r,2700));
  assert.equal((await db.getAll('reviewLogs')).length,0);
  await click('mark-read');
  assert.equal((await db.getAll('reviewLogs')).length,1);
  await click('go-card',{index:'0'});
  await click('undo-read');
  assert.equal((await db.getAll('reviewLogs')).length,0);
  await click('mark-read');
  assert.equal((await db.getAll('reviewLogs')).length,1);
  assert.equal((await db.getAll('reviewStates')).filter(x=>x.reviewCount===1).length,1);
  await click('go-history');
  assert.match(content.innerHTML,/回顾足迹/);
  await click('go-settings');
  assert.match(content.innerHTML,/每日展示上限/);
  assert.match(content.innerHTML,/书籍、划线和回顾记录保存在当前设备/);
  assert.match(content.innerHTML,/每日展示上限（1–100 条）/);
  await handlers.change({target:{id:'review-max',value:'42'}});
  assert.equal(await db.getMeta('reviewMax'),42);
  await click('go-today');
  await click('go-card',{index:'1'});
  assert.match(content.innerHTML,/这段文字有多重要/);
  const day=await db.getAll('daily');
  window.scrollY=1500;
  await click('set-importance',{id:day[0].ids[1],value:'core'});
  assert.equal(window.scrollY,0,'choosing importance returns to page top');
  assert.equal((await db.get('highlights',day[0].ids[1])).importance,'core');
  // Importance now saves and completes this quote without another tap.
  assert.equal((await db.getAll('reviewLogs')).filter(l=>l.importance==='core').length,1);
  const skippedId=day[0].ids[2];
  await click('go-card',{index:'2'});
  window.scrollY=2000;
  const beforeStop=(await db.getAll('reviewLogs')).length;
  await click('set-importance',{id:skippedId,value:'off'});
  assert.equal(window.scrollY,0);
  assert.equal((await db.get('highlights',skippedId)).importance,'off');
  assert.equal((await db.get('reviewStates',skippedId)).nextDueDay,'');
  assert.equal((await db.get('reviewStates',skippedId)).status,'paused');
  assert.equal((await db.getAll('reviewLogs')).length,beforeStop);
  assert.doesNotMatch(content.innerHTML,new RegExp('data-highlight-id="'+skippedId+'"'));
  assert.match(content.innerHTML,/今天的文字，已经重逢/);
  await click('go-today');
  assert.doesNotMatch(content.innerHTML,new RegExp('data-highlight-id="'+skippedId+'"'));
  await click('home-mode',{mode:'all'});
  await handlers.change({target:{id:'free-importance',value:'off'}});
  assert.match(content.innerHTML,/找到 1 条划线/);
  assert.equal((await db.get('highlights',skippedId)).importance,'off');
  await click('home-mode',{mode:'random'});
  assert.match(content.innerHTML,/id="free-importance"/);
  await handlers.change({target:{id:'free-importance',value:'off'}});
  assert.match(content.innerHTML,new RegExp('data-highlight-id="'+skippedId+'"'));
  await handlers.change({target:{id:'home-priority',checked:true}});
  assert.match(content.innerHTML,/暂无符合条件的划线/);
  assert.match(content.innerHTML,/id="free-importance"/);
  assert.match(content.innerHTML,/id="home-priority"/);
  await handlers.change({target:{id:'home-priority',checked:false}});
  assert.match(content.innerHTML,new RegExp('data-highlight-id="'+skippedId+'"'));
  assert.equal((await db.getMeta('freeReadingState')).randomImportance,'off');
  await click('home-mode',{mode:'all'});
  assert.match(content.innerHTML,/找到 1 条划线/);
  assert.equal((await db.getMeta('freeReadingState')).allImportance,'off');
  await click('go-insights');
  assert.match(content.innerHTML,/我的沉淀/);
  assert.match(content.innerHTML,/连接微信读书后即可查看阅读统计/);
  assert.doesNotMatch(content.innerHTML,/旧收藏|仅收藏|data-action="favorite"/);
  await click('insight-section',{value:'core'});
  assert.match(content.innerHTML,/IDEAS · COLLECTION/);
  await click('insight-section',{value:'notes'});
  assert.match(content.innerHTML,/过去的自己/);
  await click('go-topics');
  assert.match(content.innerHTML,/主题漫游/);
  assert.match(content.innerHTML,/从第一条主题标签开始/);


  // Exit is available in demo mode, can be cancelled, and never clears real data.
  assert.match(content.innerHTML,/data-action="exit-demo"/);
  globalThis.confirm=()=>false;
  await click('exit-demo');
  assert.equal((await db.getAll('highlights')).length,12);
  globalThis.confirm=()=>true;
  await click('exit-demo');
  assert.match(content.innerHTML,/welcome-editorial/);
  assert.doesNotMatch(content.innerHTML,/data-action="exit-demo"/);
  assert.equal((await db.getAll('highlights')).length,0);
  assert.equal((await db.getAll('reviewLogs')).length,0);
  assert.equal(await db.getMeta('reviewMax'),42);
  await click('add-demo');
  assert.equal((await db.getAll('highlights')).length,12);
  await db.put('books',{id:'fictional-real-book',title:'虚构真实数据测试',source:'weread'});
  await db.put('highlights',{id:'fictional-real-h',bookId:'fictional-real-book',type:'highlight',text:'用于验证数据隔离的虚构测试',source:'weread',importance:'core'});
  await click('exit-demo');
  assert.equal((await db.getAll('highlights')).length,1);
  assert.equal((await db.get('highlights','fictional-real-h')).importance,'core');
  assert.ok(await db.get('books','fictional-real-book'));
  assert.doesNotMatch(content.innerHTML,/data-action="exit-demo"/);
  assert.doesNotMatch(content.innerHTML,/welcome-editorial/);
  delete globalThis.confirm;

  for(const key of ['indexedDB','localStorage','sessionStorage','document','window','location','IntersectionObserver'])delete globalThis[key];
});

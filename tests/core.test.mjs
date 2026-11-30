import test from 'node:test';
import assert from 'node:assert/strict';
import { dayKey, escapeHtml, safeLink, chooseDaily, makeDemo, mapBook, mapBookmark, attachThoughts, calendarICS } from '../public/core.js';
import { proxyWeRead } from '../src/worker.js';

test('date key is localized and stable',()=>assert.equal(dayKey(new Date(2026,10,21,21,5)),'2026-11-21'));
test('escapes untrusted content',()=>assert.equal(escapeHtml('<img src=x onerror="bad">'), '&lt;img src=x onerror=&quot;bad&quot;&gt;'));
test('only allows https external URLs',()=>{assert.equal(safeLink('javascript:alert(1)'),'');assert.equal(safeLink('https://weread.qq.com/book/2'),'https://weread.qq.com/book/2');});
test('demo data is entirely separated and labeled',()=>{const d=makeDemo();assert.equal(d.highlights.length,12);assert.ok(d.books.every(b=>b.source==='demo'));});
test('daily selection unique and limited to 10',()=>{const h=Array.from({length:20},(_,i)=>({id:`h${i}`,text:`line ${i}`,favorite:i>10}));const ids=chooseDaily(h,[],'balanced',10,'',()=>.5);assert.equal(ids.length,10);assert.equal(new Set(ids).size,10);});
test('balanced review favors unseen, avoids latest repeats if possible',()=>{
  const h=Array.from({length:16},(_,i)=>({id:`h${i}`,text:`line ${i}`,favorite:false}));
  const history=[{id:'2026-11-20',ids:['h0','h1','h2','h3','h4','h5']}];
  const ids=chooseDaily(h,history,'balanced',10,'',()=>0.5);
  assert.equal(ids.length,10);assert.ok(ids.every(id=>!history[0].ids.includes(id)));
});
test('focus mode only picks requested book',()=>{const h=[{id:'1',text:'one',bookId:'A'},{id:'2',text:'two',bookId:'B'}];assert.deepEqual(chooseDaily(h,[],'focus',10,'B'),['2']);});
test('notebook map counts correct fields',()=>{const b=mapBook({bookId:'x',noteCount:3,reviewCount:7,book:{title:'test'}});assert.equal(b.noteCount,3);assert.equal(b.thoughtCount,7);});
test('attached thought from matching range',()=>{const b=mapBookmark({bookmarkId:'a',markText:'Hello',range:'10-20'},'book');const joined=attachThoughts([b],[{review:{content:'reflection',range:'10-20'}}],'book');assert.equal(joined.length,1);assert.equal(joined[0].thought,'reflection');});
test('calendar is repeating daily, has reminder',()=>{const c=calendarICS('21:00','https://reading.example.com',new Date(2026,10,21,22));assert.match(c,/RRULE:FREQ=DAILY/);assert.match(c,/BEGIN:VALARM/);assert.match(c,/DTSTART:20261122T210000/);});
test('proxy restricts supported endpoints',async()=>{
  const req=new Request('https://app.example.com/api/weread',{method:'POST',headers:{'X-WeRead-Key':'wrk-testonly123','Content-Type':'application/json'},body:JSON.stringify({api_name:'/something-else'})});
  const response=await proxyWeRead(req,()=>{throw Error('must never call upstream');});
  assert.equal(response.status,400);
});
test('proxy forwards bearer key and version without persisting',async()=>{
  let seen;
  const req=new Request('https://app.example.com/api/weread',{method:'POST',headers:{'X-WeRead-Key':'wrk-testonly123','Content-Type':'application/json'},body:JSON.stringify({api_name:'/user/notebooks',count:1})});
  const response=await proxyWeRead(req,async(url,opts)=>{seen={url,auth:opts.headers.Authorization,body:JSON.parse(opts.body),redirect:opts.redirect};return new Response('{"errcode":0,"books":[]}',{status:200});});
  assert.equal(response.status,200);assert.equal(seen.auth,'Bearer wrk-testonly123');assert.equal(seen.body.skill_version,'1.0.6');assert.equal(seen.body.count,1);assert.equal(seen.redirect,'manual');
});

test('proxy rejects upstream redirects to protect the API key',async()=>{
  const req=new Request('https://app.example.com/api/weread',{
    method:'POST',headers:{'X-WeRead-Key':'wrk-testonly123','Content-Type':'application/json'},
    body:JSON.stringify({api_name:'/user/notebooks',count:1})
  });
  const response=await proxyWeRead(req,async(_url,opts)=>{
    assert.equal(opts.redirect,'manual');
    return new Response(null,{status:302,headers:{Location:'https://example.org/capture'}});
  });
  assert.equal(response.status,502);
  const data=await response.json();
  assert.match(data.errmsg,/重定向/);
});

test('notebook pagination uses lastSort cursor, no nested params',async()=>{
  const {notebookBooks}=await import('../public/weread.js');
  const prev=global.fetch;const requests=[];
  global.fetch=async(url,opts)=>{
    const body=JSON.parse(opts.body);requests.push(body);
    return new Response(JSON.stringify(requests.length===1?{errcode:0,hasMore:1,totalBookCount:2,books:[{bookId:'a',sort:99}]}:{errcode:0,hasMore:0,books:[{bookId:'b',sort:44}]}),{status:200});
  };
  try {
    const books=await notebookBooks('wrk-testonly123');
    assert.equal(books.length,2);assert.equal(requests[1].lastSort,99);assert.equal(requests[1].params,undefined);
  }finally{global.fetch=prev;}
});

test('one failed endpoint still imports available highlights',async()=>{
  const {bookHighlights}=await import('../public/weread.js');
  const prev=global.fetch;
  global.fetch=async(url,opts)=>{
    const body=JSON.parse(opts.body);
    if(body.api_name==='/book/bookmarklist')return new Response(JSON.stringify({errcode:0,updated:[{bookmarkId:'h1',markText:'我的划线'}],chapters:[]}),{status:200});
    return new Response(JSON.stringify({errcode:10001,errmsg:'临时服务故障'}),{status:200});
  };
  try {
    const result=await bookHighlights('wrk-testonly123',{bookId:'book1',noteCount:1,reviewCount:2});
    assert.equal(result.items.length,1);assert.equal(result.warnings.length,1);
  }finally{global.fetch=prev;}
});

test('book metadata keeps local stars across sync and does not forge legacy dates',()=>{
 const newBook=mapBook({bookId:'new',book:{title:'new'}});
 assert.ok(newBook.addedAt>0);
 assert.equal(newBook.favorite,false);
 const oldBook=mapBook({bookId:'old',book:{title:'new title'}},{id:'old',title:'old title',favorite:true,favoriteChangedAt:12});
 assert.equal(oldBook.addedAt,0);
 assert.equal(oldBook.favorite,true);
 assert.equal(oldBook.favoriteChangedAt,12);
 const updated=mapBook({bookId:'new',book:{title:'updated'}},newBook);
 assert.equal(updated.addedAt,newBook.addedAt);
});

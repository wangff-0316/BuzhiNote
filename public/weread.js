import { mapBook, mapBookmark, attachThoughts } from './core.js';

// A tab-wide cooldown prevents parallel book tasks from immediately retrying together.
// No credential is stored in the cooldown state.
const sharedCooldown = {until:0};
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
const MAX_WAIT_MS = 120000;
function retryDelay(raw, now) {
  if (raw && /^\d+$/.test(raw)) return Math.max(1000, Number(raw)*1000);
  const date = Date.parse(raw || '');
  return Number.isFinite(date) ? Math.max(1000,date-now) : 60000;
}
export async function apiCall(key, api_name, args = {}, options = {}) {
  const {fetcher=fetch, sleep=wait, now=Date.now, cooldown=sharedCooldown, onWait=ms=>{
    if(typeof window!=='undefined' && typeof window.dispatchEvent==='function' && typeof CustomEvent==='function')
      window.dispatchEvent(new CustomEvent('buzhinote:sync-wait',{detail:{seconds:Math.ceil(ms/1000)}}));
  }} = options;
  for(let attempt=0;attempt<=2;attempt++){
    let remaining = cooldown.until - now();
    while(remaining>0){
      if(remaining>MAX_WAIT_MS) throw new Error('同步暂受限，请稍后手动重试');
      onWait(remaining);
      await sleep(remaining);
      remaining = cooldown.until - now();
    }
    const res = await fetcher('/api/weread', {
      method:'POST',
      headers:{'Content-Type':'application/json','X-WeRead-Key':key},
      body:JSON.stringify({api_name,...args,skill_version:'1.0.6'}),
      cache:'no-store'
    });
    if(res.status===429){
      const delay=retryDelay(res.headers.get('Retry-After'),now());
      cooldown.until=Math.max(cooldown.until,now()+delay);
      if(attempt<2 && delay<=MAX_WAIT_MS) {
        await res.body?.cancel().catch(()=>{});
        continue;
      }
      await res.body?.cancel().catch(()=>{});
      throw new Error('同步请求过于频繁，请稍后手动重试；已保存的内容仍保留');
    }
    let data;
    try { data=await res.json(); } catch { throw new Error(`微信读书返回了无法解析的结果（HTTP ${res.status}）`); }
    if(!res.ok || (data.errcode !== undefined && Number(data.errcode)!==0)) {
      const reason = data.errmsg || data.message || data.errstr || `HTTP ${res.status}`;
      throw new Error(`${api_name}：${reason}`);
    }
    return data;
  }
}

export async function notebookBooks(key,onPage=()=>{}) {
  const books=[]; let lastSort; const cursors=new Set();
  for(let page=0;page<500;page++) {
    const args={count:100}; if(lastSort!==undefined) args.lastSort=lastSort;
    const data=await apiCall(key,'/user/notebooks',args);
    if(!Array.isArray(data.books)) throw new Error('笔记本数据格式不符合预期');
    books.push(...data.books);
    onPage(books.length,Number(data.totalBookCount||0));
    if(!data.hasMore || data.books.length===0) break;
    const cursor=data.books.at(-1)?.sort;
    if(cursor===undefined || cursors.has(String(cursor))) throw new Error('笔记本分页游标异常，已停止以避免无限循环');
    cursors.add(String(cursor)); lastSort=cursor;
    if(page===499) throw new Error('笔记本页数超过上限，未能完整同步');
  }
  return books;
}
export async function bookHighlights(key,raw) {
  const id=String(raw.bookId || raw.book?.bookId || '');
  if(!id) return {items:[],warnings:[]};
  const [markResult,reviewResult]=await Promise.allSettled([
    Number(raw.noteCount||0)>0 ? apiCall(key,'/book/bookmarklist',{bookId:id}) : Promise.resolve({updated:[],chapters:[]}),
    Number(raw.reviewCount||0)>0 ? getReviews(key,id) : Promise.resolve([])
  ]);
  const warnings=[];
  if(markResult.status==='rejected')warnings.push('划线获取失败：'+markResult.reason.message);
  if(reviewResult.status==='rejected')warnings.push('想法获取失败：'+reviewResult.reason.message);
  if(markResult.status==='rejected' && reviewResult.status==='rejected')throw new Error(warnings.join('；'));
  const marks=markResult.status==='fulfilled'?markResult.value:{updated:[],chapters:[]};
  const reviews=reviewResult.status==='fulfilled'?reviewResult.value:[];
  if(!Array.isArray(marks.updated))throw new Error('划线数据格式异常');
  const chapters=Object.fromEntries((marks.chapters || []).map(c=>[String(c.chapterUid),String(c.title||'')]));
  return {items:attachThoughts(marks.updated.map(item=>mapBookmark(item,id,chapters)).filter(h=>h.text),reviews,id),warnings};
}
async function getReviews(key,bookId) {
  const reviews=[];let synckey=0;const cursors=new Set();
  for(let page=0;page<100;page++) {
    const data=await apiCall(key,'/review/list/mine',{bookid:bookId,count:100,synckey});
    if(!Array.isArray(data.reviews)) throw new Error('个人想法数据格式异常');
    reviews.push(...data.reviews);
    if(!data.hasMore || !data.reviews.length) break;
    const next=Number(data.synckey);
    if(!Number.isFinite(next) || cursors.has(next) || next===synckey) throw new Error('想法分页游标异常');
    cursors.add(next); synckey=next;
    if(page===99) throw new Error('想法分页超过上限');
  }
  return reviews;
}
export function mergeRemote(localBooks, localHighlights, shelf, notebooks) {
  const byBook=new Map(localBooks.map(b=>[b.id,b]));
  for(const b of shelf.books || []) {
    if(!b.bookId) continue;
    byBook.set(String(b.bookId),{...mapBook(b,byBook.get(String(b.bookId))||{})});
  }
  for(const nb of notebooks) {
    const id=String(nb.bookId || nb.book?.bookId || '');
    if(!id) continue;
    byBook.set(id,{...mapBook(nb,byBook.get(id)||{})});
  }
  return [...byBook.values()];
}

// 本地用户数据与微信读书原文隔离：远程同步更新原文时，不覆盖重要程度、标签和私人随想。
export function mergeHighlightWithLocal(incoming, previous) {
  if (!previous) return incoming;
  return {
    ...incoming,
    priority: !!previous.priority,
    importance: previous.importance,
    reflection: previous.reflection || '',
    reflectionEntries: Array.isArray(previous.reflectionEntries) ? previous.reflectionEntries : [],
    tags: Array.isArray(previous.tags) ? [...previous.tags] : [],
    source: 'weread'
  };
}

export function readStatistics(key,mode='monthly') {
 if(!['weekly','monthly','annually','overall'].includes(mode))throw Error('无效的统计周期');
 return apiCall(key,'/readdata/detail',{mode,baseTime:0});
}

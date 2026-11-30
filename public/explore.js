import {IMPORTANCE_LEVELS, explicitImportanceOf} from './review.js';

export const IMPORTANCE_FILTERS=Object.freeze(['unset',...IMPORTANCE_LEVELS]);
export const normalizeImportanceFilter=value=>IMPORTANCE_FILTERS.includes(value)?value:'';

export const FREE_READING_DEFAULTS=Object.freeze({bookId:'',tag:'',allImportance:'',randomImportance:'',onlyPriority:false,query:'',sort:'new',limit:30,allScrollY:0,randomIds:[],randomIndex:0});
export function normalizeFreeReading(value={}) {
  const o=value && typeof value==='object'&&!Array.isArray(value)?value:{};
  const str=(v,max=160)=>typeof v==='string'?v.slice(0,max):'';
  const limit=Math.max(30,Math.min(10000,Math.floor(Number(o.limit)||30)));
  const legacyTagQueue=(!!o.tag&&!Object.prototype.hasOwnProperty.call(o,'randomImportance'))||o.onlyFavorite===true;
  const ids=!legacyTagQueue&&Array.isArray(o.randomIds)?[...new Set(o.randomIds.filter(x=>typeof x==='string'&&x.length<300))].slice(0,20000):[];
  return {bookId:str(o.bookId),tag:str(o.tag),allImportance:normalizeImportanceFilter(o.allImportance),randomImportance:normalizeImportanceFilter(o.randomImportance),
    onlyPriority:o.onlyPriority===true,query:str(o.query,300),sort:['new','old','book'].includes(o.sort)?o.sort:'new',
    limit,allScrollY:Math.max(0,Math.min(10000000,Math.floor(Number(o.allScrollY)||0))),randomIds:ids,
    randomIndex:Math.max(0,Math.min(ids.length?ids.length-1:0,Math.floor(Number(o.randomIndex)||0)))};
}

// V4.1 自由阅读：只计算浏览顺序，不修改间隔重复状态或日志。
export function textForSearch(item, book={}) {
  return [item.text,item.thought,item.reflection, ...(item.tags||[]),...(item.reflectionEntries||[]).map(x=>x.text),book.title,book.author,item.chapter]
    .filter(Boolean).join(' ').toLocaleLowerCase();
}
export function allHighlights(highlights,books=[],{query='',sort='new',onlyPriority=false,bookId='',tag='',importance=''}={}) {
  const bookById=new Map(books.map(b=>[b.id,b]));
  const needle=String(query).trim().toLocaleLowerCase();
  const grade=normalizeImportanceFilter(importance);
  return highlights.filter(h=>h?.type==='highlight'&&h.text?.trim()&&(!grade||(explicitImportanceOf(h)||'unset')===grade)&&(!onlyPriority||['high','core'].includes(explicitImportanceOf(h)))&&(!bookId||h.bookId===bookId)&&(!tag||(Array.isArray(h.tags)&&h.tags.includes(tag)))&&
    (!needle||textForSearch(h,bookById.get(h.bookId)).includes(needle))).sort((a,b)=>{
      if(sort==='old')return (a.createdAt||0)-(b.createdAt||0)||a.id.localeCompare(b.id);
      if(sort==='book')return String(bookById.get(a.bookId)?.title||'').localeCompare(String(bookById.get(b.bookId)?.title||''),'zh-CN') || a.id.localeCompare(b.id);
      return (b.createdAt||0)-(a.createdAt||0)||a.id.localeCompare(b.id);
    });
}
export function shuffledIds(highlights, random=Math.random) {
  const ids=highlights.filter(h=>h?.type==='highlight'&&h.text?.trim()).map(h=>h.id);
  for(let i=ids.length-1;i>0;i--){
    const j=Math.floor(Math.max(0,Math.min(.999999999,random()))*(i+1));
    [ids[i],ids[j]]=[ids[j],ids[i]];
  }
  return ids;
}
export function priorityInterval(interval,priority) {
  return priority?Math.max(1,Math.ceil(interval*.7)):interval;
}

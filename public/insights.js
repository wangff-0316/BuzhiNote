import {dayKey,asTimestamp} from './core.js';
import {explicitImportanceOf,normalizeTags,reflectionTimeline} from './review.js';
export const INSIGHT_PERIODS=Object.freeze({weekly:'本周',monthly:'本月',annually:'今年',overall:'全部'});
export const validPeriod=p=>Object.hasOwn(INSIGHT_PERIODS,p)?p:'monthly';
const numeric=v=>v!==null&&v!==undefined&&v!==''&&Number.isFinite(Number(v))&&Number(v)>=0?Number(v):null;
const dateCN=ts=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(ts));
function buckets(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return [];
 return Object.entries(raw).map(([k,v])=>({ts:asTimestamp(k),seconds:numeric(v)})).filter(x=>x.ts>0&&x.ts<8640000000000000&&x.seconds!==null).sort((a,b)=>a.ts-b.ts).map(x=>({day:dateCN(x.ts),seconds:x.seconds}));
}
export function normalizeReadData(raw,period){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('阅读统计格式异常');
 const total=numeric(raw.totalReadTime),days=numeric(raw.readDays),average=numeric(raw.dayAverageReadTime);
 const trend=buckets(raw.readTimes),daily=['weekly','monthly'].includes(period)?trend:[];
 const summary=Array.isArray(raw.readStat)?raw.readStat.filter(x=>['读过','读完','阅读','笔记'].includes(x?.stat)&&['string','number'].includes(typeof x.counts)).map(x=>({label:x.stat,value:String(x.counts).slice(0,80)})):[];
 const longest=Array.isArray(raw.readLongest)?raw.readLongest.slice(0,10).map(x=>({title:String(x?.book?.title||x?.albumInfo?.title||x?.albumInfo?.name||'未命名内容'),seconds:numeric(x?.readTime)})).filter(x=>x.seconds!==null):[];
 const categories=Array.isArray(raw.preferCategory)?raw.preferCategory.filter(x=>x?.categoryTitle&&numeric(x.readingTime)>0).slice(0,8).map(x=>({name:String(x.categoryTitle),seconds:numeric(x.readingTime)})):[];
 if(total===null&&days===null&&average===null&&!trend.length&&!summary.length&&!longest.length&&!daily.length)throw Error('微信读书未返回可用阅读统计');
 return {total,days,average,trend,daily,summary,longest,categories};
}
export function duration(seconds){
 if(seconds===null||seconds===undefined)return '—';
 const mins=Math.floor(seconds/60);
 return mins===0&&seconds>0?'不足 1 分钟':mins>=60?Math.floor(mins/60)+' 小时 '+mins%60+' 分钟':mins+' 分钟';
}
export function periodStart(period,now=new Date()){
 const d=new Date(now.getFullYear(),now.getMonth(),now.getDate(),12);
 if(period==='weekly')d.setDate(d.getDate()-(d.getDay()+6)%7);
 else if(period==='monthly')d.setDate(1);
 else if(period==='annually')d.setMonth(0,1);
 else return '';
 return dayKey(d);
}
export function localInsights(highlights,books,logs,period,now=new Date()){
 const start=periodStart(period,now),end=dayKey(now);
 const lines=highlights.filter(x=>x.type==='highlight'&&x.text?.trim());
 const ids=new Set(lines.map(x=>x.id));
 const grades={unset:0,low:0,normal:0,high:0,core:0,off:0},topics=new Map(),notes=[];
 for(const item of lines){
  grades[explicitImportanceOf(item)||'unset']++;
  for(const tag of normalizeTags(item.tags))topics.set(tag,(topics.get(tag)||0)+1);
  for(const entry of reflectionTimeline(item))notes.push({item,entry});
 }
 notes.sort((a,b)=>(asTimestamp(b.entry.at)||0)-(asTimestamp(a.entry.at)||0));
 const recorded=logs.filter(x=>typeof x?.day==='string'&&x.day>=start&&x.day<=end);
 const reviewed=new Set(recorded.map(x=>x.highlightId).filter(id=>ids.has(id)));
 return {total:lines.length,books:books.length,grades,topics:[...topics].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'zh-CN')),notes,reviewCount:recorded.length,reviewed:reviewed.size,reviewDays:new Set(recorded.map(x=>x.day)).size};
}


// V5.3: read-only review analytics. Logs are observed events, not memory scores.
export function highlightReviewDetail(item,reviewState,logs,day,settings={}){
 const history=logs.filter(x=>x.highlightId===item.id&&typeof x.day==='string').sort((a,b)=>b.day.localeCompare(a.day)||(Number(b.completedAt)||0)-(Number(a.completedAt)||0));
 const count=Math.max(history.length,Math.max(0,Math.floor(Number(reviewState?.reviewCount)||0)));
 const grade=explicitImportanceOf(item)||'unset';
 const stopped=grade==='off';
 const paused=settings.pausedBooks?.includes(item.bookId)||reviewState?.status==='paused';
 const due=typeof reviewState?.nextDueDay==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(reviewState.nextDueDay)?reviewState.nextDueDay:'';
 const last=[reviewState?.lastReadDay,history[0]?.day].filter(x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)).sort().at(-1)||'';
 const status=stopped?'stopped':paused?'paused':settings.enabled===false?'disabled':!due?'unplanned':due<=day?'due':'scheduled';
 return {count,grade,status,last,first:history.at(-1)?.day||'',history,nextDueDay:['due','scheduled'].includes(status)?due:'',stage:Math.max(0,Math.floor(Number(reviewState?.stage)||0)),interval:Math.max(0,Math.floor(Number(reviewState?.intervalDays)||0)),partialHistory:count>history.length};
}
export function bookReviewAnalysis(bookId,highlights,reviewStates,logs,day,settings={}){
 const items=highlights.filter(x=>x.bookId===bookId&&x.type==='highlight'&&x.text?.trim());
 const ids=new Set(items.map(x=>x.id)),states=new Map(reviewStates.filter(x=>ids.has(x.id)).map(x=>[x.id,x]));
 const byId=new Map();
 for(const log of logs){if(ids.has(log.highlightId)){if(!byId.has(log.highlightId))byId.set(log.highlightId,[]);byId.get(log.highlightId).push(log);}}
 const grades={unset:0,low:0,normal:0,high:0,core:0,off:0};
 let reviewed=0,count=0,due=0,last='',importantReviewed=0,planned=0;
 for(const item of items){
  const d=highlightReviewDetail(item,states.get(item.id),byId.get(item.id)||[],day,settings);
  grades[d.grade]++;if(d.count>0){reviewed++;if(['core','high'].includes(d.grade))importantReviewed++;}
  count+=d.count;if(d.status==='due')due++;if(['due','scheduled'].includes(d.status))planned++;
  if(d.last>last)last=d.last;
 }
 return {total:items.length,grades,reviewed,count,due,last,planned,importantReviewed,coverage:items.length?Math.round(reviewed/items.length*100):null};
}

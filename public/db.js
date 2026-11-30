import {advanceWithFeedback, REVIEW_RATINGS, normalizeTags, addLocalDays, importanceOf, intervalForImportance, rescheduleImportance, IMPORTANCE_LEVELS} from './review.js';

// 重要：沿用 V1 的数据库名称；升级只新增 Object Store，不删除或改写原表。
const DB_NAME = 'shiguang-v1';
const VERSION = 2;
const STORES = ['books', 'highlights', 'daily', 'meta', 'reviewStates', 'reviewLogs'];
let dbPromise;
export function getDB() {
  if (!('indexedDB' in globalThis)) return Promise.reject(new Error('当前浏览器不支持本地数据保存'));
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = event => {
      const db = req.result;
      for (const store of STORES) if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, {keyPath: 'id'});
      if (event.oldVersion === 1) {
        // 在同一升级事务中留存 V1 记录数量，不修改任何已有书籍、划线或每日清单。
        const expected = {books:0,highlights:0,daily:0};
        let pending = 3;
        for (const name of Object.keys(expected)) {
          const count = req.transaction.objectStore(name).count();
          count.onsuccess = () => {
            expected[name] = count.result;
            if (--pending === 0) req.transaction.objectStore('meta').put({
              id:'v2MigrationAudit',value:{status:'pending',expected,createdAt:Date.now()}
            });
          };
        }
      }
    };
    req.onsuccess = () => {req.result.onversionchange = () => req.result.close();resolve(req.result);};
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('数据库升级被其他打开的不止划线页面阻止，请关闭其他标签页后重试'));
  }).catch(err => {dbPromise = undefined;throw err;});
  return dbPromise;
}
async function transaction(store, mode, action) {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = action(tx.objectStore(store));
    let output;
    if (req) {req.onsuccess = () => {output = req.result;};req.onerror = () => reject(req.error);}
    tx.oncomplete = () => resolve(output);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('写入本地数据库失败'));
  });
}
export const getAll = store => transaction(store, 'readonly', s => s.getAll());
// A single readonly transaction prevents cross-store backup inconsistencies.
export async function exportSnapshot() {
  const db=await getDB();
  const names=['books','highlights','daily','reviewStates','reviewLogs'];
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(names,'readonly'), snapshot={};
    for(const name of names) {
      const req=tx.objectStore(name).getAll();
      req.onsuccess=()=>{snapshot[name]=req.result;};
    }
    tx.oncomplete=()=>resolve(snapshot);
    tx.onerror=()=>reject(tx.error||new Error('读取备份快照失败'));
    tx.onabort=()=>reject(tx.error||new Error('备份快照事务被取消'));
  });
}
export const get = (store, id) => transaction(store, 'readonly', s => s.get(id));
export const put = (store, item) => transaction(store, 'readwrite', s => s.put(item));
export const remove = (store, id) => transaction(store, 'readwrite', s => s.delete(id));
export async function putMany(store, items) {
  if (!items.length) return;
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    for (const item of items) tx.objectStore(store).put(item);
    tx.oncomplete = () => resolve();tx.onerror = () => reject(tx.error);tx.onabort = () => reject(tx.error);
  });
}
export async function clearAll() {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite');
    for (const store of STORES) tx.objectStore(store).clear();
    tx.oncomplete = () => resolve();tx.onerror = () => reject(tx.error);tx.onabort = () => reject(tx.error);
  });
}
export const getMeta = async id => (await get('meta', id))?.value;
export const setMeta = (id, value) => put('meta', {id, value});

// 生成日期清单及其首次学习状态，必须在同一个事务里提交，跨标签页不会生成两份。
export async function createReviewDay(plan) {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['daily', 'reviewStates'], 'readwrite');
    const daily = tx.objectStore('daily'), states = tx.objectStore('reviewStates');
    const check = daily.get(plan.daily.id);
    let finalDay;
    check.onsuccess = () => {
      finalDay = check.result || plan.daily;
      if (check.result) return;
      daily.add(plan.daily);
      for (const s of plan.newStates) {
        const req = states.get(s.id);
        req.onsuccess = () => {if (!req.result) states.add(s);};
      }
    };
    tx.oncomplete = () => resolve(finalDay);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// 允许把当天 V1 经典清单升级为 V2 智能回顾：保留原有顺序与 readIds，
// 不重抽、不重置；已读经典划线不伪造智能回顾日志，明天起作为到期内容安排。
// 事务同时更新每日清单和首次学习状态；同日重复操作幂等。
export async function promoteClassicDay(dayId) {
  const db=await getDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['daily','reviewStates'],'readwrite');
    const days=tx.objectStore('daily'),states=tx.objectStore('reviewStates');
    let updated;
    const request=days.get(dayId);
    request.onsuccess=()=>{
      const day=request.result;
      if(!day||day.version!==1){updated=day||null;return;}
      const ids=[...new Set(day.ids||[])];
      const readIds=[...new Set((day.readIds||[]).filter(id=>ids.includes(id)))];
      updated={...day,version:2,ids,readIds,newIds:[],promotedFromClassic:true,promotedAt:Date.now()};
      days.put(updated);
      for(const id of ids){
        const lookup=states.get(id);
        lookup.onsuccess=()=>{
          if(lookup.result)return;
          // 已读项来自经典模式，只保留已读状态；不把它当作通过评分的复习。
          const read=readIds.includes(id);
          states.add({id,status:'active',reviewCount:0,stage:0,assignedDay:dayId,
            lastReadDay:read?dayId:'',nextDueDay:read?addLocalDays(dayId,1):dayId,
            intervalDays:read?1:0,classicRead:read});
        };
      }
    };
    tx.oncomplete=()=>resolve(updated);
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error||new Error('清单切换失败，原有回顾进度已保留'));
  });
}

// Save importance and its scheduling state together; stopping is not a completed review.
export async function setHighlightImportance(id,level,day,{onlyIfOff=false}={}){
  if(!IMPORTANCE_LEVELS.includes(level))throw new Error('无效的重要程度');
  const db=await getDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['highlights','reviewStates'],'readwrite');
    const highlights=tx.objectStore('highlights'),states=tx.objectStore('reviewStates');
    let result=null;
    const req=highlights.get(id);
    req.onsuccess=()=>{
      const item=req.result;
      if(!item||item.type!=='highlight'||(onlyIfOff&&importanceOf(item)!=='off'))return;
      const before=importanceOf(item);
      const highlight={...item,importance:level,priority:level==='high'||level==='core'};
      highlights.put(highlight);
      const lookup=states.get(id);
      lookup.onsuccess=()=>{
        const previous=lookup.result;
        let reviewState=previous;
        if(previous&&level==='off'){
          reviewState={...previous,status:'paused',nextDueDay:''};
          states.put(reviewState);
        }else if(previous&&before==='off'){
          reviewState={...previous,status:'active',nextDueDay:day};
          states.put(reviewState);
        }else if(previous&&before!==level){
          reviewState=rescheduleImportance(previous,item,highlight,day);
          if(reviewState!==previous)states.put(reviewState);
        }
        result={highlight,reviewState};
      };
    };
    tx.oncomplete=()=>resolve(result);
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error||new Error('重要程度保存失败'));
  });
}

// 标记 V2 当日的单条划线；daily / 复习状态 / 日志原子更新，重复调用只计算一次。
export async function completeReview(dayId, highlightId, completedAt = Date.now(), rating = null) {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['daily', 'reviewStates', 'reviewLogs', 'highlights'], 'readwrite');
    const days = tx.objectStore('daily'), states = tx.objectStore('reviewStates'), logs = tx.objectStore('reviewLogs');
    const req = days.get(dayId);
    let result;
    req.onsuccess = () => {
      const d = req.result;
      if (!d || d.version !== 2 || !d.ids.includes(highlightId)) {tx.abort();return;}
      if (d.readIds.includes(highlightId)) {result = {day:d, already:true};return;}
      const stateReq = states.get(highlightId);
      stateReq.onsuccess = () => {
        const previous = stateReq.result || {id:highlightId, stage:0, reviewCount:0, assignedDay:dayId, nextDueDay:dayId};
        const effectiveRating = REVIEW_RATINGS.includes(rating) ? rating : null;
        const highlightReq=tx.objectStore('highlights').get(highlightId);
        highlightReq.onsuccess=()=>{
          const importance=importanceOf(highlightReq.result);
          if(importance==='off'){
            const stopped=stateReq.result?{...stateReq.result,status:'paused',nextDueDay:''}:null;
            if(stopped)states.put(stopped);
            result={day:d,reviewState:stopped,highlight:highlightReq.result,skipped:true,already:false};
            return;
          }
          const next=advanceWithFeedback(previous, dayId, effectiveRating, completedAt);
          next.intervalDays=intervalForImportance(next.intervalDays,highlightReq.result);
          next.nextDueDay=addLocalDays(dayId,next.intervalDays);
          d.readIds = [...d.readIds, highlightId];
          days.put(d);
          states.put(next);
          logs.put({id:`${dayId}::${encodeURIComponent(highlightId)}`, highlightId, day:dayId,
            completedAt, rating:effectiveRating, beforeState:previous, stageBefore:previous.stage || 0, stageAfter:next.stage, nextDueDay:next.nextDueDay, priority:importance==='high'||importance==='core',importance});
          result = {day:d, reviewState:next, already:false};
        };
      };
    };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('找不到当日回顾任务'));
  });
}

// 自动浏览误判时，允许撤销当天这条记录，同时完整恢复复习阶段。
export async function undoReview(dayId, highlightId) {
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['daily','reviewStates','reviewLogs'],'readwrite');
    const days=tx.objectStore('daily'), states=tx.objectStore('reviewStates'), logs=tx.objectStore('reviewLogs');
    const request=days.get(dayId);
    let result;
    request.onsuccess=()=>{
      const day=request.result;
      if(!day||day.version!==2||!day.ids.includes(highlightId)) {tx.abort();return;}
      if(!day.readIds.includes(highlightId)) {result={day,already:true};return;}
      const logId=`${dayId}::${encodeURIComponent(highlightId)}`;
      const logReq=logs.get(logId);
      logReq.onsuccess=()=>{
        const log=logReq.result;
        // 老版本日志没有快照时不做部分回退，避免破坏阶段数据。
        if(!log?.beforeState){tx.abort();return;}
        day.readIds=day.readIds.filter(id=>id!==highlightId);
        days.put(day);states.put(log.beforeState);logs.delete(logId);
        result={day,reviewState:log.beforeState,already:false};
      };
    };
    tx.oncomplete=()=>resolve(result);
    tx.onerror=()=>reject(tx.error);
    tx.onabort=()=>reject(tx.error||new Error('无法撤销：复习快照不存在'));
  });
}

// 导入旧版或新版备份时只补充当前不存在的 ID；现有书籍收藏、随想、复习进度绝不被旧备份覆盖。
export async function mergeBackup(data, prefs = {}) {
  const db = await getDB();
  const sections = {books:data.books, highlights:data.highlights, daily:data.daily,
    reviewStates:data.reviewStates || [], reviewLogs:data.reviewLogs || []};
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORES, 'readwrite');
    const inserted = {books:0, highlights:0, daily:0, reviewStates:0, reviewLogs:0, restoredLocal:0, restoredBooks:0};
    for (const [name, items] of Object.entries(sections)) {
      const store = tx.objectStore(name);
      for (const item of items) {
        const req = store.get(item.id);
        req.onsuccess = () => {
          if (req.result === undefined) {store.add(item);inserted[name]++;return;}
          if(name==='books'){
            // Explicit local book unstars must not be overwritten by an old backup.
            const current=req.result,merged={...current};let changed=false;
            if(!Number(current.favoriteChangedAt)&&item.favorite===true&&current.favorite!==true){
              merged.favorite=true;merged.favoriteChangedAt=Number(item.favoriteChangedAt)||0;changed=true;
            }
            if(!(Number(current.addedAt)>0)&&Number(item.addedAt)>0){
              merged.addedAt=Number(item.addedAt);changed=true;
            }
            if(changed){store.put(merged);inserted.restoredBooks++;}
            return;
          }
          if(name!=='highlights')return;
          // 只补回现有划线缺失的本地扩展字段；保留原文、重要程度和复习记录。
          // 这允许用户先同步微信读书、再导入 V3 备份恢复标签与多次感想。
          const current=req.result, merged={...current};let changed=false;
          if(!Array.isArray(current.tags)||!current.tags.length){
            const tags=normalizeTags(item.tags);
            if(tags.length){merged.tags=tags;changed=true;}
          }
          const oldEntries=Array.isArray(current.reflectionEntries)?current.reflectionEntries:[];
          const inEntries=Array.isArray(item.reflectionEntries)?item.reflectionEntries:[];
          if(inEntries.length){
            const seen=new Set(oldEntries.map(x=>x?.id));
            const unseen=inEntries.filter(x=>x&&typeof x.id==='string'&&!seen.has(x.id)&&typeof x.text==='string');
            if(unseen.length){merged.reflectionEntries=[...oldEntries,...unseen];changed=true;}
          }
          if(!current.priority&&item.priority===true&&!current.importance){merged.priority=true;changed=true;}
          if(!IMPORTANCE_LEVELS.includes(current.importance)&&IMPORTANCE_LEVELS.includes(item.importance)){merged.importance=item.importance;merged.priority=item.importance==='high'||item.importance==='core';changed=true;}
          if(!current.reflection&&typeof item.reflection==='string'&&item.reflection){
            merged.reflection=item.reflection;changed=true;
          }
          if(changed){store.put(merged);inserted.restoredLocal++;}
        };
      }
    }
    const meta = tx.objectStore('meta');
    for (const [id,value] of Object.entries(prefs)) {
      if (value === undefined) continue;
      const req = meta.get(id);
      req.onsuccess = () => {if (req.result === undefined) meta.add({id,value});};
    }
    tx.oncomplete = () => resolve(inserted);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// 示例数据清理也清理关联的 V2 状态和日志，但不触碰微信读书资料。
export async function removeDemoRecords(highlightIds, bookIds) {
  const ids = new Set(highlightIds);
  const db = await getDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['books','highlights','daily','reviewStates','reviewLogs'], 'readwrite');
    for (const id of ids) {tx.objectStore('highlights').delete(id);tx.objectStore('reviewStates').delete(id);}
    for (const id of bookIds) tx.objectStore('books').delete(id);
    const days = tx.objectStore('daily');
    const allDays = days.getAll();
    allDays.onsuccess = () => {
      for (const daily of allDays.result) {
        if (!daily.ids?.some(id => ids.has(id))) continue;
        const revised = {...daily, ids:daily.ids.filter(id => !ids.has(id)),
          readIds:(daily.readIds || []).filter(id => !ids.has(id)),
          newIds:(daily.newIds || []).filter(id => !ids.has(id))};
        if (!revised.ids.length) days.delete(daily.id);
        else days.put(revised);
      }
    };
    const logs = tx.objectStore('reviewLogs');
    const allLogs = logs.getAll();
    allLogs.onsuccess = () => {for (const l of allLogs.result) if (ids.has(l.highlightId)) logs.delete(l.id);};
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

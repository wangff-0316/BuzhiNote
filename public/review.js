// 拾光 V2：无强制打分的间隔重复。所有日期使用设备本地 YYYY-MM-DD。
// 没有记忆反馈时无法估计真实记忆保持率；这是一套透明的间隔调度规则，而非 FSRS。
export const REVIEW_INTERVALS = Object.freeze([1, 3, 7, 14, 30, 60, 120, 240]);
export const REVIEW_DEFAULTS = Object.freeze({ enabled: true, maxDaily: 30, newDaily: 3 });
export const IMPORTANCE_LEVELS = Object.freeze(['low','normal','high','core','off']);
export const IMPORTANCE_LABELS = Object.freeze({low:'低优先',normal:'普通',high:'重点',core:'核心',off:'停止回顾'});
// Untouched items have no selected UI grade even though the schedule treats them as normal.
export function explicitImportanceOf(item) {
  if (IMPORTANCE_LEVELS.includes(item?.importance)) return item.importance;
  return item?.priority === true ? 'high' : '';
}
// Explicit importance wins over the legacy star. Old highlighted quotes inherit high.
export function importanceOf(highlight) {
  if (IMPORTANCE_LEVELS.includes(highlight?.importance)) return highlight.importance;
  return highlight?.priority === true ? 'high' : 'normal';
}
export function intervalForImportance(days, highlight) {
  const importance=importanceOf(highlight);
  const mult={low:2,normal:1,high:.7,core:.5,off:1}[importance];
  return Math.max(1,Math.ceil(Math.max(1,days)*mult));
}
// V5.1: keep content value independent of the number of actual reading events.
export function reviewStage(state) {
  const raw=Number(state?.stage ?? state?.reviewCount ?? 0);
  return Number.isFinite(raw)?Math.max(0,Math.min(REVIEW_INTERVALS.length,Math.floor(raw))):0;
}
function validDay(day) {
  try {return typeof day==='string'&&addLocalDays(day,0)===day;} catch {return false;}
}
export function rescheduleImportance(previous,before,after,day) {
  if(!previous||previous.status==='paused'||!validDay(previous.lastReadDay)||!validDay(previous.nextDueDay)||!validDay(day)||previous.lastReadDay>day)return previous;
  const oldGrade=importanceOf(before),newGrade=importanceOf(after);
  if(oldGrade===newGrade||newGrade==='off'||oldGrade==='off')return previous;
  const oldInterval=Number(previous.intervalDays)||daysBetween(previous.lastReadDay,previous.nextDueDay);
  if(!Number.isFinite(oldInterval)||oldInterval<1)return previous;
  const stageBase=REVIEW_INTERVALS[Math.max(0,reviewStage(previous)-1)];
  const candidate=previous.lastRating==='fuzzy'?Math.max(1,Math.ceil(stageBase*.6)):stageBase;
  // Legacy states lack the unweighted interval; preserve their actual schedule where possible.
  const factor={low:2,normal:1,high:.7,core:.5}[oldGrade];
  const savedBase=Number(previous.baseIntervalDays);
  const base=Number.isFinite(savedBase)&&savedBase>0?Math.ceil(savedBase):
    intervalForImportance(candidate,before)===oldInterval?candidate:Math.max(1,Math.round(oldInterval/factor));
  const intervalDays=intervalForImportance(base,after);
  const proposed=addLocalDays(previous.lastReadDay,intervalDays);
  // Never hide an already due item by lowering importance. Do not rewrite today's list.
  const nextDueDay=previous.nextDueDay<=day?previous.nextDueDay:(proposed<day?day:proposed);
  return {...previous,baseIntervalDays:base,intervalDays,nextDueDay};
}
export function isInReview(highlight) { return importanceOf(highlight)!=='off'; }


export function addLocalDays(day, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(day))) throw new Error('日期格式不正确');
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d, 12, 0, 0);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) throw new Error('日期无效');
  date.setDate(date.getDate() + Number(days));
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function daysBetween(first, last) {
  const toUtc = value => {
    const [y, m, d] = value.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((toUtc(last) - toUtc(first)) / 86400000);
}

export function normalizeReviewSettings(options = {}) {
  const bounded = (value, fallback, min, max) => {
    if (value === null || value === undefined || value === '') return fallback;
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, Math.floor(n))) : fallback;
  };
  const maxDaily = bounded(options.maxDaily, REVIEW_DEFAULTS.maxDaily, 1, 100);
  return {
    enabled: options.enabled !== false,
    maxDaily,
    newDaily: Math.min(maxDaily, bounded(options.newDaily, REVIEW_DEFAULTS.newDaily, 0, 30)),
    pausedBooks: [...new Set(Array.isArray(options.pausedBooks) ? options.pausedBooks.filter(x => typeof x === 'string') : [])]
  };
}

function stableHash(value) {
  let hash = 2166136261;
  for (const char of String(value)) { hash ^= char.codePointAt(0); hash = Math.imul(hash, 16777619); }
  return hash >>> 0;
}

// 选择阶段之后才按书籍交错展示；不会为了书籍多样性牺牲逾期任务优先级。
export function spreadBooks(items) {
  const queues = new Map();
  const order = [];
  for (const item of items) {
    const key = item.bookId || '';
    if (!queues.has(key)) { queues.set(key, []); order.push(key); }
    queues.get(key).push(item);
  }
  const result = [];
  while (result.length < items.length) {
    for (const book of order) {
      const next = queues.get(book).shift();
      if (next) result.push(next);
    }
  }
  return result;
}

// 返回新的一天的不可变任务清单，以及需要在同一个事务中建立的首次学习状态。
export function planReviewDay(highlights, existingStates, day, options = {}) {
  const settings = normalizeReviewSettings(options);
  const paused = new Set(settings.pausedBooks);
  const pool = highlights.filter(h => h && typeof h.id === 'string' && h.id && h.type !== 'thought' &&
    typeof h.text === 'string' && h.text.trim() && !paused.has(h.bookId) && isInReview(h));
  const byId = new Map(existingStates.map(s => [s.id, s]));
  const due = pool.filter(h => {
    const state = byId.get(h.id);
    return state && state.status !== 'paused' && state.nextDueDay && state.nextDueDay <= day;
  });
  // Age remains unbounded; relative lateness adds only a small urgency bonus.
  const bonus={low:-3,normal:0,high:3,core:6,off:-999};
  const urgency=(h,s)=>{
    const late=Math.max(0,daysBetween(s.nextDueDay,day));
    const interval=Number(s.intervalDays);
    const relative=Number.isFinite(interval)&&interval>0?Math.min(3,3*late/interval):0;
    return late+relative+bonus[importanceOf(h)];
  };
  due.sort((a, b) => {
    const x=byId.get(a.id), y=byId.get(b.id);
    const scoreA=urgency(a,x);
    const scoreB=urgency(b,y);
    return scoreB-scoreA || x.nextDueDay.localeCompare(y.nextDueDay) || a.id.localeCompare(b.id);
  });
  const selectedDue = due.slice(0, settings.maxDaily);
  // Admit newcomers only if tomorrow can plausibly absorb their earliest follow-up.
  // This is a capacity heuristic, not an estimate of memory retention.
  const tomorrow=addLocalDays(day,1);
  const tomorrowDue=pool.filter(h=>{
    const s=byId.get(h.id);
    return s&&s.status!=='paused'&&s.nextDueDay===tomorrow;
  }).length;
  const tomorrowReturning=selectedDue.filter(h=>intervalForImportance(advanceReview(byId.get(h.id),day,0).intervalDays,h)===1).length;
  const tomorrowHeadroom=Math.max(0,settings.maxDaily-tomorrowDue-tomorrowReturning-Math.max(0,due.length-selectedDue.length));
  const newSlots = Math.min(settings.newDaily, settings.maxDaily - selectedDue.length,tomorrowHeadroom);
  const unseen = pool.filter(h => !byId.has(h.id));
  unseen.sort((a, b) => ({core:0,high:1,normal:2,low:3}[importanceOf(a)] - {core:0,high:1,normal:2,low:3}[importanceOf(b)]) || stableHash(`${day}/${a.id}`) - stableHash(`${day}/${b.id}`) || a.id.localeCompare(b.id));
  // Choose by importance before interleaving books, so a low-priority book cannot displace core content.
  const newcomers = unseen.slice(0,newSlots);
  const selected = spreadBooks([...selectedDue, ...newcomers]);
  return {
    daily: {
      id: day, version: 2, ids: selected.map(h => h.id), readIds: [],
      newIds: newcomers.map(h => h.id), createdAt: Date.now()
    },
    newStates: newcomers.map(h => ({
      id: h.id, status: 'active', reviewCount: 0, stage: 0,
      assignedDay: day, lastReadDay: '', nextDueDay: day, intervalDays: 0
    })),
    dueCount: selectedDue.length,
    newCount: newcomers.length,
    deferredCount: Math.max(0, due.length - selectedDue.length)
  };
}

export function advanceReview(previous, day, completedAt = Date.now()) {
  const reviewed = Math.max(0, Number(previous?.reviewCount || 0));
  const nextCount = reviewed + 1;
  const beforeStage=reviewStage(previous);
  const scheduled=Number(previous?.intervalDays);
  const late=validDay(previous?.nextDueDay)&&validDay(day)?Math.max(0,daysBetween(previous.nextDueDay,day)):0;
  // A long lapse is not evidence of recall. Hold the stage for one review rather than automatically expanding it.
  const hold=beforeStage>0&&Number.isFinite(scheduled)&&scheduled>0&&late>=Math.max(7,scheduled);
  const stage = Math.min(REVIEW_INTERVALS.length,Math.max(1,beforeStage+(hold?0:1)));
  const intervalDays = REVIEW_INTERVALS[Math.min(stage - 1, REVIEW_INTERVALS.length - 1)];
  return {
    ...previous,
    status: 'active',
    reviewCount: nextCount,
    stage,
    intervalDays,
    baseIntervalDays:intervalDays,
    lastRating:null,
    lastReadDay: day,
    lastReadAt: completedAt,
    nextDueDay: addLocalDays(day, intervalDays)
  };
}

export function reviewOverview(states, highlights, day, pausedBooks = []) {
  const valid = new Set(highlights.filter(h => h.type !== 'thought' && h.text?.trim() && !pausedBooks.includes(h.bookId) && isInReview(h)).map(h => h.id));
  const all = states.filter(s => valid.has(s.id) && s.status !== 'paused');
  const due = all.filter(s => s.nextDueDay && s.nextDueDay <= day && s.status !== 'paused').length;
  const upcoming = Array.from({length: 7}, (_, offset) => {
    const date = addLocalDays(day, offset);
    return {date, count: all.filter(s => s.nextDueDay === date && s.status !== 'paused').length};
  });
  return {totalScheduled: all.length, due, reviewed: all.filter(s => s.reviewCount > 0).length, upcoming};
}

// V3: 可选的轻量记忆反馈；不声称是 FSRS。无反馈时沿用 V2 固定间隔。
// 反馈不改变书摘原文，也不要求生成问题/答案；只改变下次到期日。
export const REVIEW_RATINGS = Object.freeze(['forgot', 'fuzzy', 'remember']);
export function advanceWithFeedback(previous, day, rating, completedAt = Date.now()) {
  if (!REVIEW_RATINGS.includes(rating)) return advanceReview(previous, day, completedAt);
  const beforeStage = Math.max(0, Math.min(REVIEW_INTERVALS.length, Number(previous?.stage || 0)));
  const reviewCount = Math.max(0, Number(previous?.reviewCount || 0)) + 1;
  let stage, intervalDays;
  if (rating === 'forgot') {
    stage = 1;
    intervalDays = 1;
  } else if (rating === 'fuzzy') {
    // 不增加阶段，并比同阶段常规间隔更早回顾。
    stage = Math.max(1, beforeStage);
    intervalDays = Math.max(1, Math.ceil(REVIEW_INTERVALS[stage - 1] * 0.6));
  } else {
    stage = Math.min(REVIEW_INTERVALS.length, beforeStage + 1);
    intervalDays = REVIEW_INTERVALS[stage - 1];
  }
  return {...previous, status:'active', stage, reviewCount, intervalDays,baseIntervalDays:intervalDays,
    lastRating:rating, lastReadDay:day, lastReadAt:completedAt, nextDueDay:addLocalDays(day, intervalDays)};
}

// 主题阅读属于自由阅读：不推进复习进度，防止浏览标签时误改智能调度。
export function normalizeTags(tags) {
  if (!Array.isArray(tags)) return [];
  return [...new Set(tags.map(s=>String(s).trim().slice(0,24)).filter(Boolean))].slice(0,12);
}

export function reflectionTimeline(item) {
  const entries = Array.isArray(item?.reflectionEntries) ? item.reflectionEntries.filter(x=>x && typeof x.text==='string' && x.text.trim()) : [];
  const legacy = String(item?.reflection || '').trim();
  return entries.length ? [...entries].sort((a,b)=>(b.at||0)-(a.at||0)) : legacy ? [{id:'legacy',text:legacy,at:0,legacy:true}] : [];
}

export function buildMemoryStats(logs, highlights, day) {
  const all = logs.filter(l=>l?.day && l.day<=day);
  const feedback = all.filter(l=>REVIEW_RATINGS.includes(l.rating));
  const count = rating => feedback.filter(l=>l.rating===rating).length;
  const unique = new Set(all.map(l=>l.highlightId));
  const tagSet = new Set(highlights.flatMap(h=>normalizeTags(h.tags)));
  return {reviewCount:all.length, uniqueCount:unique.size, feedbackCount:feedback.length,
    remembered:count('remember'), fuzzy:count('fuzzy'), forgot:count('forgot'), topicCount:tagSet.size};
}

// 重点划线未来回顾间隔缩短至约 70%，不影响已生成的今天的任务。
export const priorityInterval = (days, priority) => priority ? Math.max(1,Math.ceil(days*.7)) : days;

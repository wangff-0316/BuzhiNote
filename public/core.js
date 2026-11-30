export function dayKey(date = new Date()) {
  const z = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${z(date.getMonth()+1)}-${z(date.getDate())}`;
}
export function escapeHtml(value = '') {
  return String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[char]));
}
export function safeLink(value = '') {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' ? url.href : '';
  } catch { return ''; }
}
export function asTimestamp(v) {
  const n = Number(v || 0); return Number.isFinite(n) && n > 0 ? (n < 1e12 ? n * 1000 : n) : 0;
}
export function formatDate(v) {
  const ts = asTimestamp(v);
  return ts ? new Intl.DateTimeFormat('zh-CN', { year:'numeric', month:'long', day:'numeric' }).format(new Date(ts)) : '';
}
export function shuffle(list, random = Math.random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function chooseDaily(highlights, history = [], mode = 'balanced', count = 10, focusBook = '', random = Math.random) {
  const pool = highlights.filter(h => h.text?.trim() && h.type !== 'thought' && h.importance !== 'off' && (mode !== 'focus' || !focusBook || h.bookId === focusBook));
  if (!pool.length) return [];
  const used = new Set(); const result = [];
  const historySet = new Set(history.flatMap(x => x.ids || []));
  const take = (items, n) => {
    for (const h of shuffle(items, random)) {
      if (result.length >= count || n <= 0) break;
      if (!used.has(h.id)) { used.add(h.id); result.push(h.id); n--; }
    }
  };
  const recent = new Set(history.slice(-3).flatMap(x => x.ids || []));
  if (mode === 'random') { take(pool, count); return result; }
  if (mode === 'focus') { take(pool.filter(h => !recent.has(h.id)), count); take(pool, count); return result; }
  const unseen = pool.filter(h => !historySet.has(h.id));
  const oldSeen = pool.filter(h => historySet.has(h.id) && !recent.has(h.id));
  take(unseen, 5); take(oldSeen, 3);
  take(pool.filter(h => !recent.has(h.id)), count);
  take(pool, count);
  return result;
}
export function mapBook(raw, fallback = {}) {
  const book = raw?.book || raw || {};
  const bookId = String(raw?.bookId || book.bookId || fallback.id || '');
  return {
    id: bookId, title: String(book.title || fallback.title || '未命名书籍'),
    author: String(book.author || fallback.author || ''),
    cover: safeLink(book.cover || fallback.cover || ''),
    category: String(book.category || fallback.category || ''),
    readerLink: safeLink(book.readerLink || book.deepLink || fallback.readerLink || ''),
    noteCount: Number(raw?.noteCount ?? fallback.noteCount ?? 0),
    thoughtCount: Number(raw?.reviewCount ?? fallback.thoughtCount ?? 0),
    lastRead: Number(book.readUpdateTime || raw?.sort || fallback.lastRead || 0),
    // First Shiguang sync, not the date it entered the WeRead shelf.
    addedAt: Number(fallback.addedAt)>0?Number(fallback.addedAt):(fallback.id?0:Date.now()),
    favorite: fallback.favorite === true,
    favoriteChangedAt: Number(fallback.favoriteChangedAt)||0,
    source: fallback.source || 'weread'
  };
}
export function mapBookmark(raw, bookId, chapterNames = {}) {
  const text = String(raw?.markText || '').trim();
  const id = String(raw?.bookmarkId || `${bookId}:${raw?.chapterUid || 0}:${raw?.range || text}`);
  return { id, bookId, text, type: 'highlight', chapter: chapterNames[String(raw?.chapterUid)] || '', range: String(raw?.range || ''), createdAt: Number(raw?.createTime || 0), reflection: '', source:'weread' };
}
export function attachThoughts(bookmarks, rawReviews, bookId) {
  const results = [...bookmarks];
  for (const entry of rawReviews) {
    const r = entry?.review || entry || {};
    const content = String(r.content || '').trim();
    if (!content) continue;
    const found = results.find(item => item.type === 'highlight' && item.range && r.range && item.range === String(r.range));
    if (found) { found.thought = [found.thought, content].filter(Boolean).join('\n\n'); continue; }
    results.push({ id: `thought:${r.reviewId || `${bookId}:${r.createTime || content}`}`, bookId,
      text: String(r.abstract || '').trim() || content, thought: String(r.abstract || '').trim() ? content : '',
      type: 'thought', chapter: String(r.chapterName || ''), range: String(r.range || ''),
      createdAt: Number(r.createTime || 0), reflection:'', source:'weread' });
  }
  return results;
}
export function makeDemo() {
  const books = [
    {id:'demo-1',title:'思考的练习',author:'示例书籍 · 非真实导入',cover:'',category:'生活',source:'demo'},
    {id:'demo-2',title:'日常的哲学',author:'示例书籍 · 非真实导入',cover:'',category:'随笔',source:'demo'},
    {id:'demo-3',title:'时间的边角',author:'示例书籍 · 非真实导入',cover:'',category:'散文',source:'demo'}
  ];
  const lines = [
    '阅读不是为了记住所有句子，而是为了在某个时刻，重新看见自己。',
    '当我们把注意力交还给此刻，很多焦虑便失去了生长的空间。',
    '重要的不是一天完成多少事，而是有没有认真度过其中的一小段时光。',
    '一次安静的思考，可能比一整天匆忙的奔跑走得更远。',
    '你不必立刻找到答案，有时提问本身就是一种前进。',
    '真正值得留下的东西，往往不需要不断证明它的价值。',
    '把喜欢的一段文字重读一遍，也是在重新认识当时的自己。',
    '思考未必改变世界，却能慢慢改变我们看待世界的方式。',
    '每个看似平凡的日子里，都藏着值得认真对待的细节。',
    '有些文字读起来很轻，却会在心里停留很久。',
    '当比较停止时，我们才更容易听见自己的声音。',
    '对生活保持一点好奇，比急着拥有一个结论更有意思。'
  ];
  return {books,highlights:lines.map((text,i)=>({id:`demo-h-${i}`,bookId:books[i%3].id,text,chapter:'第一章 · 试读',createdAt:0,type:'highlight',reflection:'',source:'demo'}))};
}
export function calendarICS(time, url, now = new Date()) {
  const [hour, minute] = String(time || '21:00').split(':').map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute) || hour<0 || hour>23 || minute<0 || minute>59) throw new Error('提醒时间不正确');
  const first = new Date(now.getFullYear(),now.getMonth(),now.getDate(),hour,minute);
  if (first <= now) first.setDate(first.getDate()+1);
  const stamp = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('') + 'T' + [d.getHours(),d.getMinutes(),d.getSeconds()].map(x=>String(x).padStart(2,'0')).join('');
  const end = new Date(first.getTime()+10*60*1000);
  const safeUrlValue = safeLink(url);
  return ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//BuzhiNote//Daily Review//ZH','CALSCALE:GREGORIAN','BEGIN:VEVENT',
    'UID:shiguang-daily@personal',`DTSTAMP:${new Date().toISOString().replace(/[-:]/g,'').replace(/\.\d{3}/,'')}`,
    `DTSTART:${stamp(first)}`,`DTEND:${stamp(end)}`,'RRULE:FREQ=DAILY',
    'SUMMARY:不止划线 · 今日智能回顾','DESCRIPTION:打开不止划线，按照间隔重复计划重读划线',
    ...(safeUrlValue ? [`URL:${safeUrlValue}`] : []),
    'BEGIN:VALARM','TRIGGER:PT0M','ACTION:DISPLAY','DESCRIPTION:不止划线 · 今天的划线回顾已准备好','END:VALARM','END:VEVENT','END:VCALENDAR',''].join('\r\n');
}

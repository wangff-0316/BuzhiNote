import { dayKey, escapeHtml as h, safeLink, formatDate, chooseDaily, makeDemo, calendarICS } from './core.js';
import { getAll, get, put, putMany, clearAll, getMeta, setMeta, createReviewDay, completeReview, undoReview, mergeBackup, removeDemoRecords, promoteClassicDay, exportSnapshot, setHighlightImportance } from './db.js';
import { normalizeReviewSettings, planReviewDay, reviewOverview, normalizeTags, reflectionTimeline, buildMemoryStats, importanceOf, explicitImportanceOf, isInReview, IMPORTANCE_LEVELS, IMPORTANCE_LABELS } from './review.js';
import { apiCall, notebookBooks, bookHighlights, mergeRemote, mergeHighlightWithLocal, readStatistics } from './weread.js';
import {normalizeReadingSettings, resolveReadingTheme, resolveReadingFont, THEME_FONT_DEFAULTS, READING_THEMES, READING_FONTS, APPEARANCE_MODES} from './reading.js';
import {allHighlights, shuffledIds, normalizeFreeReading, IMPORTANCE_FILTERS, normalizeImportanceFilter} from './explore.js';
import {swipeDirection,rubberBand} from './swipe.js';
import {shouldReturnToShelfFromEdge} from './book-navigation.js';
import {BACKUP_MAX_BYTES,createVerifiedBackup,inspectBackupFile,inspectLocalSnapshot} from './backup.js';
import {shouldHideMobileDock} from './mobile-chrome.js';
import {normalizeShelfPreferences,sortShelfBooks} from './bookshelf.js';

import {INSIGHT_PERIODS,validPeriod,normalizeReadData,duration,localInsights,highlightReviewDetail,bookReviewAnalysis} from './insights.js';

const $ = sel => document.querySelector(sel);
const storageKey = 'shiguang-weread-key';
const storageRemember = 'shiguang-remember-key';
const state = {
  tab:'today', selectedBook:null, selectedTag:'', books:[], highlights:[], days:[], reviewStates:[], reviewLogs:[], current:0, shownDay:'', feedbackEnabled:false,
  key: localStorage.getItem(storageKey) || sessionStorage.getItem(storageKey) || '',
  remember: localStorage.getItem(storageRemember) === 'true',
  mode:'balanced',focusBook:'',showThoughts:true,sort:'new',shelf:normalizeShelfPreferences(),bookQuery:'',review:normalizeReviewSettings(), migrationAudit:null,
  sync:{busy:false,total:0,done:0,errors:[],message:''}, modal:null,
  reading:normalizeReadingSettings(), readingPanel:false, updateAvailable:null, updateDismissed:false,
  homeMode:'today', randomIds:[], randomIndex:0, exploreQuery:'', exploreSort:'new', exploreLimit:30, explorePriority:false, reviewFinish:false, reviewRevisit:false, backupExportRequestedAt:0, dataSafetyReport:null, freeBook:'',freeTag:'',allImportance:'',randomImportance:'',allScrollY:0,mobileMenu:false,
  bookShelfScrollY:0,bookDetailScrollY:0,bookDetailAnchor:null,bookReviewGrade:'',
  insightPeriod:'monthly',insightSection:'',insightLimit:30,insightCache:new Map(),insightPending:new Map(),insightErrors:new Map()
};
let toastTimer, swRegistration, updating = false;
let swipeGesture=null, swipeAnimating=false, swipeGeneration=0, freeSaveQueue=Promise.resolve(), allScrollTimer=null, freeSearchTimer=null, swipeResizeObserver=null;
let bookEdgeGesture=null,bookRestoreGeneration=0;

// 页面滚动不再控制导航显示；仅在输入或弹窗时让出空间。
function syncMobileDock() {
  const dock=$('.bottom-nav');
  if(!dock)return;
  const mobile=window.matchMedia?.('(max-width: 740px)').matches ?? window.innerWidth<=740;
  const editing=!!document.activeElement?.closest?.('input,textarea,select,[contenteditable="true"]');
  const hidden=mobile && shouldHideMobileDock({editing,modal:!!state.modal});
  dock.classList.toggle('is-auto-hidden',hidden);
  dock.setAttribute('aria-hidden',String(hidden));
  dock.inert=hidden;
}


// An installed iPhone PWA must scroll a child, not the root document:
// modern iOS samples root-scroll pixels behind the native status bar.
function appScrollRoot(){
  const standalone=window.matchMedia?.('(display-mode: standalone)')?.matches===true || window.navigator?.standalone===true;
  const compact=window.matchMedia?.('(max-width: 740px)')?.matches ?? (Number(window.innerWidth||1024)<=740);
  return standalone&&compact ? ($('.main-column')||window) : window;
}
function currentScrollTop(){
  const root=appScrollRoot();
  return root===window ? Math.max(0,Number(window.scrollY)||0) : Math.max(0,Number(root.scrollTop)||0);
}
function scrollAppTo(...args){return appScrollRoot().scrollTo?.(...args);}
function onAppScroll(callback){
  window.addEventListener('scroll',callback,{passive:true});
  $('.main-column')?.addEventListener?.('scroll',callback,{passive:true});
}

const today = () => dayKey(new Date());
const totalHighlights = () => state.highlights.filter(x=>x.type==='highlight').length;
const bookById = id => state.books.find(x=>x.id===id) || {title:'未知书籍',author:'',id};
const actualDaily = () => state.days.find(x=>x.id===today());
// Keep the historical daily list intact, but never show stopped items as tasks.
const reviewDayItems = (day=actualDaily()) => (day?.ids||[]).map(highlightById).filter(x=>x&&isInReview(x));
const dateText = () => new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'long'}).format(new Date());
const highlightById = id => state.highlights.find(x=>x.id===id);
const short = (v,n=110) => String(v||'').length > n ? String(v||'').slice(0,n)+'…' : String(v||'');
const plural = n => Number(n||0).toLocaleString('zh-CN');

function toast(text) {
  const el=$('#toast'); el.textContent=text; el.classList.add('visible');
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('visible'),3700);
}
function setKey(key, remember) {
  if(state.key!==key.trim()){state.insightCache.clear();state.insightPending.clear();state.insightErrors.clear();}
  state.key=key.trim();state.remember=!!remember;
  localStorage.setItem(storageRemember,String(state.remember));
  if(state.remember) {localStorage.setItem(storageKey,state.key);sessionStorage.removeItem(storageKey);}
  else {sessionStorage.setItem(storageKey,state.key);localStorage.removeItem(storageKey);}
}
const RELEASE_VERSION='1.0.0';
function applyReadingAppearance() {
  // 白名单参数，不能让偏好 JSON 注入 CSS 或 HTML。
  const r=normalizeReadingSettings(state.reading);
  state.reading=r;
  document.documentElement.dataset.readTheme=resolveReadingTheme(r,window.matchMedia?.('(prefers-color-scheme: dark)')?.matches===true);
  document.documentElement.style.colorScheme=document.documentElement.dataset.readTheme==='dark'?'dark':'light';
  // iOS may paint the standalone status band outside the CSS viewport. Make the
  // status band agree with the actual reading theme instead of one stale green.
  const topColors={paper:'#F2EFE7',glass:'#EAF0F6',dark:'#000000'};
  const isDark=document.documentElement.dataset.readTheme==='dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',topColors[document.documentElement.dataset.readTheme]||topColors.paper);
  // iOS standalone may ignore theme-color alone: choose explicit native bar
  // appearance as well, without introducing translucent/safe-area geometry.
  document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')?.setAttribute('content',isDark?'black':'default');
  // Mirror only non-sensitive appearance for the next early page bootstrap;
  // IndexedDB remains the authoritative settings source.
  try{
    localStorage.setItem('shiguang-appearance-boot',JSON.stringify({appearanceMode:r.appearanceMode,theme:r.theme}));
  }catch{/* Restricted localStorage must not interrupt reading. */}
  document.documentElement.dataset.appearanceMode=r.appearanceMode;
  document.documentElement.dataset.readFont=resolveReadingFont(r,isDark);
  document.documentElement.dataset.readDensity=r.density;
  document.documentElement.style.setProperty('--reader-font-size',r.fontSize+'px');
  document.documentElement.style.setProperty('--reader-line-height',String(r.lineHeight));
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(measureSwipe);
}
async function saveReading(next) {
  const current=state.reading;
  const activeTheme=resolveReadingTheme(current,window.matchMedia?.('(prefers-color-scheme: dark)')?.matches===true);
  const themeChange=next.theme==='dark'?{theme:current.theme,appearanceMode:'dark'}:next.theme?{theme:next.theme,appearanceMode:'light'}:{};
  const themeFonts=next.font?{...current.themeFonts,[activeTheme]:next.font}:current.themeFonts;
  state.reading=normalizeReadingSettings({...current,...next,...themeChange,themeFonts});
  applyReadingAppearance();
  await setMeta('readingAppearance',state.reading);
  render();
  const activeFont=resolveReadingFont(state.reading,window.matchMedia?.('(prefers-color-scheme: dark)')?.matches===true);
  if((next.font||next.theme||next.appearanceMode) && activeFont!=='sans' && document.fonts?.load){
    const families={'source-sans':'BuzhiNote Reading Sans','source-serif':'BuzhiNote Reading Serif',wenkai:'BuzhiNote Reading Kai'};
    document.fonts.load('400 22px "'+families[activeFont]+'"','人生是一场与自己的漫长相遇。')
      .then(()=>{if(typeof requestAnimationFrame==='function')requestAnimationFrame(measureSwipe);})
      .catch(()=>toast('字体加载失败，暂时使用系统字体；联网后可再次选择'));
  }
}
function readingAppearanceControls(compact=false) {
  const r=state.reading;
  const activeTheme=resolveReadingTheme(r,window.matchMedia?.('(prefers-color-scheme: dark)')?.matches===true);
  const activeFont=resolveReadingFont(r,activeTheme==='dark');
  return `<div class="reading-controls ${compact?'reading-controls-compact':''}" aria-label="阅读外观">
    <div class="reader-control-label">主题风格</div><div class="theme-gallery" role="group" aria-label="选择主题">${[
      ['paper','陶土暖纸','暖米色 · 人文'],['glass','玻璃拟态','冰蓝 · 通透'],['dark','黑曜光谱','纯黑 · 彩色玻璃']].map(([id,label,desc])=>
      `<button type="button" class="reader-theme-choice theme-${id} ${activeTheme===id?'chosen':''}" data-action="reading-theme" data-value="${id}" aria-pressed="${activeTheme===id}"><span class="theme-sample" aria-hidden="true"><i></i><b></b><em></em></span><span class="theme-name">${label}</span><small>${desc}</small></button>`).join('')}</div>
    <button type="button" class="reader-choice theme-system ${r.appearanceMode==='system'?'chosen':''}" data-action="appearance-mode" data-value="${r.appearanceMode==='system'?(activeTheme==='dark'?'dark':'light'):'system'}" aria-pressed="${r.appearanceMode==='system'}">跟随系统深浅模式 <span aria-hidden="true">${r.appearanceMode==='system'?'已开启':'已关闭'}</span></button>
    <p class="reader-font-hint">跟随系统时，浅色使用上次选定的日间主题，深色使用黑曜光谱。</p>
    <div class="reader-control-label">阅读字体</div>
    <div class="reader-font-options" role="group" aria-label="切换阅读正文字体">${[
      ['sans','系统苹方','清晰 · 原生'],
      ['source-sans','思源黑体','现代 · 理性'],
      ['source-serif','思源宋体','典雅 · 文学'],
      ['wenkai','霞鹜文楷','温润 · 手写']
    ].map(([id,label,desc])=>`<button type="button" class="reader-font-option ${activeFont===id?'chosen':''}" data-action="reading-font" data-value="${id}" aria-pressed="${activeFont===id}"><span class="reader-font-option-name">${label}</span><span class="reader-font-option-desc">${desc}</span></button>`).join('')}</div>
    <div class="reader-font-preview" lang="zh-CN"><span class="font-preview-eyebrow">LIVE PREVIEW · 实时预览</span><p>人生是一场与自己的漫长相遇。那些曾经读过的文字，也许会在某个时刻重新照亮我们。</p><span class="font-preview-byline">—— 不止划线 · 阅读片刻</span></div>
    <button type="button" class="reader-choice" data-action="reading-font" data-value="${THEME_FONT_DEFAULTS[activeTheme]}">恢复当前主题推荐字体</button>
    <p class="reader-font-hint">每个主题分别记忆阅读字体。首次联网安装将缓存内嵌字体（约 23 MB）；未下载完成或加载失败时回退系统字体。字号和行距保持独立。</p>
    <div class="reader-control-label">阅读密度</div><div class="reader-choice-row">${[['comfortable','舒适'],['compact','紧凑']].map(([id,label])=>`<button class="reader-choice ${r.density===id?'chosen':''}" data-action="reading-density" data-value="${id}" aria-pressed="${r.density===id}">${label}</button>`).join('')}</div>
    <label class="reader-range-label" for="reading-font-size">正文字号 <output id="reading-size-output">${r.fontSize}px</output></label>
    <input id="reading-font-size" type="range" min="18" max="28" step="1" value="${r.fontSize}">
    <label class="reader-range-label" for="reading-line-height">行距 <output id="reading-line-output">${r.lineHeight.toFixed(2)}</output></label>
    <input id="reading-line-height" type="range" min="1.5" max="2.1" step="0.05" value="${r.lineHeight}">
    <p class="small-note">这些设置只保存在当前设备，可在备份中一并保存。</p>
  </div>`;
}
function renderUpdateBanner() {
  const el=$('#update-banner');if(!el)return;
  const version=state.updateAvailable?.version;
  if(!version || state.updateDismissed){el.innerHTML='';el.hidden=true;return;}
  el.hidden=false;
  el.innerHTML=`<div class="update-message" role="status"><div><strong>不止划线有新版本</strong><span>完成当前阅读后可以安全更新。</span></div><button data-action="update-now" class="btn primary small">立即更新</button><button data-action="update-later" class="btn small">稍后</button></div>`;
}
function hasUnsavedDraft() {
  return !!($('#reflection-input')?.value?.trim() ||
    ($('#tags-input')?.value && $('#tags-input').value!== (state.modal?normalizeTags(highlightById(state.modal.id)?.tags).join('、'):'')) ||
    ($('#key-input')?.value && $('#key-input').value!==state.key));
}
function handleNewWorker(registration) {
  if(registration.waiting && navigator.serviceWorker.controller){
    state.updateAvailable=state.updateAvailable||{version:'最新版'};
    renderUpdateBanner();
  }
}
async function checkForUpdate() {
  if(!('serviceWorker' in navigator) || document.hidden) return;
  try {
    const response=await fetch('/version.json?check='+Date.now(),{cache:'no-store'});
    if(response.ok){
      const data=await response.json();
      if(typeof data.version==='string'&&data.version!==RELEASE_VERSION&&/^\d+\.\d+\.\d+(?:-rc\.\d+)?$/.test(data.version)){
        state.updateAvailable={version:data.version};state.updateDismissed=false;
        renderUpdateBanner();
      }
    }
    if(swRegistration){await swRegistration.update();handleNewWorker(swRegistration);}
  }catch{/* 离线时继续用已缓存的版本 */}
}
async function applyAvailableUpdate() {
  if(hasUnsavedDraft()){toast('请先保存当前输入的内容，再更新');return;}
  if(updating)return;updating=true;
  if(swRegistration?.waiting){
    navigator.serviceWorker.addEventListener('controllerchange',()=>location.reload(),{once:true});
    swRegistration.waiting.postMessage({type:'SKIP_WAITING'});
    return;
  }
  location.reload();
}
async function loadState() {
  const [books,highlights,days,states,logs,mode,focus,showThoughts,sort,reviewEnabled,reviewMax,reviewNew,pausedBooks,audit,readingAppearance,freeReading,backupAt,shelfSettings] = await Promise.all([
    getAll('books'),getAll('highlights'),getAll('daily'),getAll('reviewStates'),getAll('reviewLogs'),
    getMeta('mode'),getMeta('focus'),getMeta('showThoughts'),getMeta('sort'),
    getMeta('reviewEnabled'),getMeta('reviewMax'),getMeta('reviewNew'),getMeta('pausedBooks'),getMeta('v2MigrationAudit'),getMeta('readingAppearance'),getMeta('freeReadingState'),getMeta('backupExportRequestedAt'),getMeta('shelfSettings')
  ]);
  state.books=books.sort((a,b)=>(b.lastRead||0)-(a.lastRead||0));
  state.highlights=highlights;
  state.days=days.sort((a,b)=>a.id.localeCompare(b.id));
  state.reviewStates=states;
  // Repair stale schedules written by older versions without modifying read logs.
  const stopped=new Set(highlights.filter(x=>x.importance==='off').map(x=>x.id));
  const stale=states.filter(x=>stopped.has(x.id)&&(x.status!=='paused'||x.nextDueDay));
  if(stale.length){
    await Promise.all(stale.map(x=>setHighlightImportance(x.id,'off',today(),{onlyIfOff:true})));
    state.reviewStates=await getAll('reviewStates');
  }
  state.reviewLogs=logs;
  state.mode=mode||'balanced';state.focusBook=focus||'';
  state.showThoughts=showThoughts!==false;state.sort=sort||'new';
  state.review=normalizeReviewSettings({enabled:reviewEnabled,maxDaily:reviewMax,newDaily:reviewNew,pausedBooks});
  state.migrationAudit=audit||null;
  state.backupExportRequestedAt=Number(backupAt)||0;
  state.shelf=normalizeShelfPreferences(shelfSettings);
  // V4.4 uses optional importance, not self-rated memory. Keep legacy logs intact.
  state.feedbackEnabled=false;
  state.reading=normalizeReadingSettings(readingAppearance);
  const free=normalizeFreeReading(freeReading);
  state.freeBook=free.bookId;state.freeTag=free.tag;state.allImportance=free.allImportance;state.randomImportance=free.randomImportance;
  state.explorePriority=free.onlyPriority;state.exploreQuery=free.query;state.exploreSort=free.sort;
  state.exploreLimit=free.limit;state.allScrollY=free.allScrollY;
  state.randomIds=free.randomIds;state.randomIndex=free.randomIndex;
  applyReadingAppearance();
  if(audit?.status==='pending'){
    const actual={books:books.length,highlights:highlights.length,daily:days.length};
    if(Object.entries(audit.expected||{}).some(([k,n])=>actual[k]<n))
      throw new Error('本地数据完整性检查未通过，已暂停生成新回顾任务。请保留现有数据并检查备份。');
    const verified={...audit,status:'verified',verifiedAt:Date.now()};
    await setMeta('v2MigrationAudit',verified);
    state.migrationAudit=verified;
  }
  await ensureDaily();
  state.shownDay=today();
}
async function ensureDaily() {
  if(!state.highlights.some(x=>x.type==='highlight'))return;
  const id=today();
  // 已存在的 V1 当日清单原样保留；不改写当日已读数据，V2 从下一次新清单开始。
  if(state.days.some(d=>d.id===id))return;
  let record;
  if(state.review.enabled){
    const plan=planReviewDay(state.highlights,state.reviewStates,id,state.review);
    record=await createReviewDay(plan);
    // 再读取一次事务结果，防止多个标签页重复建立学习状态。
    state.reviewStates=await getAll('reviewStates');
  }else{
    const ids=chooseDaily(state.highlights,state.days,state.mode,10,state.focusBook);
    record={id,ids,readIds:[],createdAt:Date.now(),version:1};
    await put('daily',record);
  }
  const index=state.days.findIndex(d=>d.id===record.id);
  if(index>=0)state.days[index]=record;else state.days.push(record);
  state.current=0;
}
function syncNav() {
  document.querySelectorAll('[data-tab]').forEach(b=>{
    const active=b.dataset.tab===state.tab||(b.dataset.tab==='insights'&&['topics','history'].includes(state.tab));
    b.classList.toggle('active',active);
    if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');
  });
  $('#connection-status').textContent=state.sync.busy?'正在同步…':state.key?'已配置密钥 · 本机保存':'本地模式';
  $('#header-sync').disabled=state.sync.busy;
}
function bookScrollViewportTop(){
  const root=appScrollRoot();
  return root===window?0:(root.getBoundingClientRect?.().top||0);
}
function captureBookPosition(){
  if(state.tab!=='books'||state.modal)return;
  const y=Math.max(0,Math.round(currentScrollTop()));
  if(!state.selectedBook){state.bookShelfScrollY=y;return;}
  state.bookDetailScrollY=y;
  const viewportTop=bookScrollViewportTop();
  const cards=[...document.querySelectorAll('#highlight-list > [data-highlight-id]')];
  const first=cards.find(el=>el.getBoundingClientRect?.().bottom>viewportTop+12);
  if(first){
    const rect=first.getBoundingClientRect();
    state.bookDetailAnchor={id:first.dataset.highlightId,offset:Math.round(viewportTop-rect.top)};
  }else{
    state.bookDetailAnchor=null;
  }
}
function syncBookScrollTop(){
  const button=$('#book-scroll-top');
  if(button)button.hidden=!(state.tab==='books'&&!!state.selectedBook&&!state.modal&&currentScrollTop()>260);
}
function restoreBookPosition(){
  const expectedBook=state.selectedBook,version=++bookRestoreGeneration;
  const savedY=expectedBook?state.bookDetailScrollY:state.bookShelfScrollY;
  const anchor=expectedBook?state.bookDetailAnchor:null;
  const apply=()=>{
    if(version!==bookRestoreGeneration||state.tab!=='books'||state.selectedBook!==expectedBook)return;
    scrollAppTo({top:savedY,behavior:'auto'});
    if(anchor){
      const target=[...document.querySelectorAll('#highlight-list > [data-highlight-id]')].find(el=>el.dataset.highlightId===anchor.id);
      if(target?.getBoundingClientRect){
        const offset=target.getBoundingClientRect().top-bookScrollViewportTop();
        scrollAppTo({top:Math.max(0,currentScrollTop()+offset+anchor.offset),behavior:'auto'});
      }
    }
    syncBookScrollTop();
  };
  apply();
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>requestAnimationFrame(apply));
}
function backToBookShelf(){
  if(state.tab!=='books'||!state.selectedBook)return;
  ++bookRestoreGeneration;
  state.selectedBook=null;
  state.bookDetailScrollY=0;
  state.bookDetailAnchor=null;
  render();
  restoreBookPosition();
}
function openBookDetail(id){
  if(!state.books.some(book=>book.id===id))return;
  if(state.tab==='books'&&!state.selectedBook)state.bookShelfScrollY=Math.max(0,Math.round(currentScrollTop()));
  ++bookRestoreGeneration;
  state.tab='books';state.selectedBook=id;state.bookReviewGrade='';state.bookDetailScrollY=0;state.bookDetailAnchor=null;
  render();
  scrollAppTo({top:0,behavior:'auto'});
  syncBookScrollTop();
}
function scrollBookToTop(){
  if(state.tab!=='books'||!state.selectedBook)return;
  state.bookDetailScrollY=0;state.bookDetailAnchor=null;
  ++bookRestoreGeneration;
  const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches===true;
  scrollAppTo({top:0,behavior:reduce?'auto':'smooth'});
  syncBookScrollTop();
}
function navigate(tab) {
  if(tab===state.tab&&tab==='books'&&state.selectedBook){backToBookShelf();return;}
  if(state.tab==='books')captureBookPosition();
  ++bookRestoreGeneration;
  state.tab=tab;state.current=0;state.mobileMenu=false;
  if(tab==='today'){state.reviewRevisit=false;state.homeMode='today';}
  render();
  if(tab==='insights'&&!state.insightSection)void loadReadingStats();
  if(tab==='books')restoreBookPosition();
  else scrollAppTo({top:0,behavior:'auto'});
  syncBookScrollTop();
}
function render() {
  swipeGeneration++;swipeAnimating=false;swipeGesture=null;
  swipeResizeObserver?.disconnect();swipeResizeObserver=null;
  syncNav();
  document.body.classList.toggle('home-reading',state.tab==='today');
  document.body.classList.toggle('book-detail-open',state.tab==='books'&&!!state.selectedBook);
  syncMobileDock();
  let html='';
  if(state.tab==='today')html=renderToday();
  if(state.tab==='books')html=state.selectedBook?renderBookDetail():renderBooks();
  if(state.tab==='insights')html=renderInsights();
  if(state.tab==='settings')html=renderSettings();
  if(state.tab==='history')html=renderHistory();
  if(state.tab==='topics')html=renderTopics();
  $('#content').innerHTML=demoExitBar()+html;
  syncBookScrollTop();
  if(state.tab==='books'&&!state.selectedBook)filterList('book-search','book-grid','book-search-empty');
  const mobileMore=$('[data-action="mobile-more"]');if(mobileMore)mobileMore.setAttribute('aria-expanded',String(state.mobileMenu));
  renderModal();
  renderUpdateBanner();
  
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>{
    measureSwipe();
    const active=$('.reader-slide.is-current');
    if(active&&'ResizeObserver' in window){
      swipeResizeObserver=new ResizeObserver(measureSwipe);
      swipeResizeObserver.observe(active);
    }
  });
}
function header(eyebrow,title,subtitle='',right='') {
  return `<div class="page-head"><div><div class="overline">${h(eyebrow)}</div><h1 class="page-title">${h(title)}</h1>${subtitle?`<div class="subtle">${h(subtitle)}</div>`:''}</div>${right}</div>`;
}
function hasDemoRecords(){
  return state.highlights.some(x=>x.source==='demo')||state.books.some(b=>b.source==='demo'&&!state.highlights.some(x=>x.bookId===b.id&&x.source!=='demo'));
}
function demoExitBar(){
  if(!hasDemoRecords())return '';
  const hasReal=state.highlights.some(x=>x.source!=='demo');
  return `<div class="demo-exit-bar"><span>示例体验</span><button type="button" class="demo-exit-button" data-action="exit-demo">${hasReal?'退出示例':'返回欢迎页'} <span aria-hidden="true">↗</span></button></div>`;
}
let welcomeShown=false;
function welcome() {
 const animate=!welcomeShown;
 welcomeShown=true;
 return `<section class="welcome brand-welcome welcome-editorial${animate?' welcome-enter':''}" aria-labelledby="welcome-title">
  <div class="welcome-hero">
    <img class="welcome-symbol brand-icon" src="/icons/buzhinote-logo.svg" alt="" width="64" height="64">
    <div class="welcome-wordmark" lang="en">BuzhiNote</div>
    <h1 id="welcome-title">不止划线</h1>
    <h2>划线不是<br><span class="welcome-underline">阅读的终点</span></h2>
    <p class="welcome-tagline">让读过的文字，再次遇见你</p>
    <p class="welcome-english" lang="en">More than just highlights.</p>
  </div>
  <div class="welcome-actions button-row">
    <button class="btn primary" data-action="go-settings">连接微信读书 <span aria-hidden="true">↗</span></button>
    <button class="btn welcome-demo" data-action="add-demo">体验示例 <span aria-hidden="true">→</span></button>
    <p class="welcome-action-note">无需注册，也可直接体验</p>
  </div>
  <div class="welcome-features">
   <div><span class="welcome-feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 5h16v14H4zM8 9h8M8 13h6M8 16h8"/></svg></span><div><strong>阅读划线</strong><p>同步微信读书的个人摘录与想法。</p></div></div>
   <div><span class="welcome-feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 1 0-3 7M20 5v6h-6M12 8v5l3 2"/></svg></span><div><strong>智能回顾</strong><p>让重要的文字，在合适的时间再次出现。</p></div></div>
   <div><span class="welcome-feature-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="m12 3 8 3v6c0 4-3.5 7-8 9-4.5-2-8-5-8-9V6zM9 12l2 2 4-4"/></svg></span><div><strong>本地保存</strong><p>回顾、标签与随想保存在本地，可导出备份。</p></div></div>
  </div>
  <details class="welcome-guide"><summary>如何获取微信读书 API Key？</summary><ol><li>打开微信读书 App → 我 → 设置 → 微信读书 Skill，或访问<a href="https://weread.qq.com/r/weread-skills" target="_blank" rel="noopener noreferrer">官方入口</a>。</li><li>复制自己的 Key，进入设置填写并检测连接。</li><li>连接成功后点击「同步全部划线」。也可不连接，使用虚构示例体验。</li></ol></details>
  <div class="welcome-links"><a href="/privacy.html" target="_blank" rel="noopener noreferrer">隐私说明</a><a href="/terms.html" target="_blank" rel="noopener noreferrer">使用条款</a><a href="/guide.html" target="_blank" rel="noopener noreferrer">使用指南</a></div>
  <p class="hint welcome-data-note">同步需经后端访问微信读书。本地数据与设备、浏览器及网址绑定，请定期备份。</p>
 </section>`;
}
function freeStateSnapshot(){
  return normalizeFreeReading({bookId:state.freeBook,tag:state.freeTag,allImportance:state.allImportance,randomImportance:state.randomImportance,
    onlyPriority:state.explorePriority,query:state.exploreQuery,sort:state.exploreSort,
    limit:state.exploreLimit,allScrollY:state.allScrollY,randomIds:state.randomIds,randomIndex:state.randomIndex});
}
function persistFreeState(){
  const value=freeStateSnapshot();
  freeSaveQueue=freeSaveQueue.catch(()=>{}).then(()=>setMeta('freeReadingState',value));
  return freeSaveQueue.catch(err=>toast('保存自由阅读位置失败：'+err.message));
}
function freePool({withQuery=false}={}){
  return allHighlights(state.highlights,state.books,{bookId:state.freeBook,
    importance:withQuery?state.allImportance:state.randomImportance,onlyPriority:!withQuery&&state.explorePriority,
    query:withQuery?state.exploreQuery:'',sort:withQuery?state.exploreSort:'new'});
}
function freeFilters(){
  const all=state.homeMode==='all';
  const bookIds=new Set(state.highlights.filter(x=>x.type==='highlight').map(x=>x.bookId));
  const books=state.books.filter(x=>bookIds.has(x.id)).sort((x,y)=>x.title.localeCompare(y.title,'zh-CN'));
  const importance=all?state.allImportance:state.randomImportance;
  return `<div class="free-filters"><label class="filter-wrap"><span class="sr-only">筛选书籍</span><select id="free-book" class="filter-select"><option value="">全部书籍</option>${books.map(b=>`<option value="${h(b.id)}" ${state.freeBook===b.id?'selected':''}>${h(short(b.title,25))}</option>`).join('')}</select></label>
    <label class="filter-wrap"><span class="sr-only">筛选重要程度</span><select id="free-importance" class="filter-select" aria-label="筛选重要程度"><option value="">全部重要程度</option>${IMPORTANCE_FILTERS.map(level=>`<option value="${level}" ${importance===level?'selected':''}>${level==='unset'?'未设置':IMPORTANCE_LABELS[level]}</option>`).join('')}</select></label>
    ${all?'':`<label class="free-check"><input id="home-priority" type="checkbox" ${state.explorePriority?'checked':''}>仅重点</label>`}</div>`;
}
function resetFreeFilter(){
  state.randomIds=[];state.randomIndex=0;state.exploreLimit=30;state.allScrollY=0;
  persistFreeState();render();scrollAppTo({top:0,behavior:'auto'});
}
function restoreAllScroll(){
  if(state.homeMode!=='all')return;
  const frame=typeof requestAnimationFrame==='function'?requestAnimationFrame:(fn=>setTimeout(fn,0));
  frame(()=>frame(()=>{
    if(state.tab==='today'&&state.homeMode==='all')scrollAppTo({top:state.allScrollY,behavior:'auto'});
  }));
}
function homeTabs() {
  return `<div class="home-tabs-layout ${state.mobileMenu?'menu-open':''}"><nav class="home-modes" aria-label="阅读模式">${[
    ['today','今日回顾'],['all','全部划线'],['random','随机漫游']
  ].map(([id,label])=>`<button class="home-mode ${state.homeMode===id?'active':''}" data-action="home-mode" data-mode="${id}" aria-current="${state.homeMode===id?'page':'false'}">${label}</button>`).join('')}</nav>
  <div id="mobile-home-tools" class="mobile-home-tools">
    <button type="button" data-action="toggle-reading-panel" class="mobile-tool" aria-label="字体与阅读外观" title="字体与阅读外观">Aa</button>
    <button type="button" data-action="mobile-more" class="mobile-tool" aria-label="更多操作" aria-expanded="${state.mobileMenu}" title="更多操作"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></svg></button>
  </div>
  <div id="mobile-more-menu" class="mobile-more-menu" ${state.mobileMenu?'':'hidden'}><button data-action="mobile-sync">同步微信读书</button><button data-action="go-history">回顾历史</button><button data-action="go-settings">设置与同步</button></div></div>`;
}
function homeTop(title) {
  return `<div class="reader-headline compact-head compact-actions"><h1 class="sr-only">${title}</h1>
    <div class="reader-headline-actions"><button class="reader-icon-button" data-action="toggle-reading-panel" aria-expanded="${state.readingPanel}" aria-label="字体与阅读外观" title="字体与阅读外观">Aa</button></div></div>
    ${state.readingPanel?`<div class="reader-settings-panel">${readingAppearanceControls(true)}</div>`:''}`;
}
function importanceSelector(item){
  if(item.type==='thought')return '';
  const current=explicitImportanceOf(item);
  return `<label class="importance-select-wrap"><span class="sr-only">重要程度</span><select class="importance-select" data-importance-id="${h(item.id)}" aria-label="划线重要程度"><option value="" disabled ${current?'':'selected'}>未设置</option>${IMPORTANCE_LEVELS.map(level=>`<option value="${level}" ${current===level?'selected':''}>${IMPORTANCE_LABELS[level]}</option>`).join('')}</select></label>`;
}
function importanceBar(item){
  const current=explicitImportanceOf(item);
  const help=state.homeMode==='today'?'选择后完成本条并进入下一条':'选择后保存，可随时修改';
  return `<div class="importance-block"><div class="importance-heading"><span>这段文字有多重要？</span><small>${help}</small></div>
    <div class="importance-actions">${IMPORTANCE_LEVELS.filter(v=>v!=='off').map(level=>`<button class="importance-choice ${current===level?'selected':''}" data-action="set-importance" data-id="${h(item.id)}" data-value="${level}" aria-pressed="${current===level}">${IMPORTANCE_LABELS[level]}</button>`).join('')}</div>
    <button class="importance-skip" data-action="set-importance" data-id="${h(item.id)}" data-value="${current==='off'?'normal':'off'}">${current==='off'?'恢复正常回顾':'停止回顾这段划线'}</button>
  </div>`;
}
function reviewDetailButton(item){
 return item.type==='highlight'?`<button class="link-btn review-detail-link" data-action="open-review-detail" data-id="${h(item.id)}" title="回顾详情">回顾详情 ↗</button>`:'';
}
function quoteToolbar(item) {
  return `<div class="quote-actions">
    ${importanceSelector(item)}
    <button class="round-action" data-action="open-note" data-id="${h(item.id)}" title="标签与随想" aria-label="标签与随想">✎</button>
    <button class="round-action" data-action="share-quote" data-id="${h(item.id)}" title="分享图片" aria-label="分享图片">↗</button></div>`;
}
function quoteTopicTags(item){
  const tags=normalizeTags(item.tags);
  if(!tags.length)return '';
  return `<div class="quote-topic-tags" role="group" aria-label="主题标签">${tags.map(tag=>`<span class="quote-topic-tag"># ${h(tag)}</span>`).join('')}</div>`;
}
function quoteSlide(item,role='current',label='间隔回顾',read=false){
  if(!item)return `<div class="reader-slide reader-slide-empty" data-slide="${role}" aria-hidden="true"></div>`;
  const book=bookById(item.bookId);
  const current=role==='current';
  return `<div class="reader-slide ${current?'is-current':''}" data-slide="${role}" ${current?'':'aria-hidden="true" inert'}>
    <div class="reader-sheet"><article class="quote-card ${state.homeMode==='random'?'free-quote':''}" data-highlight-id="${h(item.id)}">
      <div class="quote-overline"><span>${current?'摘录':''} ${current?label:''}</span><span>${current?(read?'✓ 已回顾':state.homeMode==='today'?'间隔回顾':'自由阅读'):''}</span></div>
      <div class="quote-content"><p class="quote-text">${h(item.text)}</p>${quoteTopicTags(item)}</div>
      <div class="quote-meta"><div class="quote-source"><div class="book-name">《${h(book.title)}》</div><div class="book-author">${h(item.chapter||book.author||'我的划线')}</div>${current?reviewDetailButton(item):''}</div>${current?quoteToolbar(item):''}</div>
    </article></div></div>`;
}
function swipeViewport(prev,current,next,label='',read=false){
  return `<div class="reader-swipe-viewport" aria-label="左右滑动切换划线"><div class="reader-swipe-track">
    ${quoteSlide(prev,'prev')}${quoteSlide(current,'current',label,read)}${quoteSlide(next,'next')}
  </div></div>`;
}
async function chooseHomeMode(mode) {
  if(!['today','all','random'].includes(mode))return;
  if(state.homeMode==='all')state.allScrollY=Math.max(0,Math.round(currentScrollTop()));
  state.homeMode=mode;state.readingPanel=false;state.mobileMenu=false;
  if(mode==='random'&&!state.randomIds.length)state.randomIds=shuffledIds(freePool());
  state.reviewRevisit=false;render();
  if(mode==='all')restoreAllScroll();else scrollAppTo({top:0,behavior:'auto'});
  await persistFreeState();
}
function exploreAllResults(){
  const filtered=freePool({withQuery:true});
  return `<div class="all-count">找到 ${plural(filtered.length)} 条划线 · 自由阅读不会改变复习计划</div>
    <div class="highlight-list home-all-list">${filtered.slice(0,state.exploreLimit).map(x=>itemCard(x)).join('')||'<div class="empty">暂无符合条件的划线</div>'}</div>
    ${filtered.length>state.exploreLimit?`<button class="btn explore-more" data-action="explore-more">继续显示 ${Math.min(30,filtered.length-state.exploreLimit)} 条</button>`:''}`;
}
function renderExploreAll(){
  return `<div class="reader-shell free-reading-shell">${homeTop('全部划线')}${homeTabs()}
    ${freeFilters()}
    <div class="explore-toolbar"><label class="searchbar explore-search"><span>⌕</span><input id="home-search" type="search" autocomplete="off" value="${h(state.exploreQuery)}" placeholder="搜索原文、书名、标签和随想…" aria-label="搜索全部划线"></label>
      <select id="home-sort" class="filter-select" aria-label="全部划线排序"><option value="new" ${state.exploreSort==='new'?'selected':''}>最新划线</option><option value="old" ${state.exploreSort==='old'?'selected':''}>最早划线</option><option value="book" ${state.exploreSort==='book'?'selected':''}>按书名</option></select></div>
    <section id="home-all-results">${exploreAllResults()}</section></div>`;
}
function renderExploreRandom(){
  const allowed=new Set(freePool().map(x=>x.id));
  const previousIds=state.randomIds;
  const target=previousIds[state.randomIndex];
  state.randomIds=previousIds.filter(id=>allowed.has(id));
  if(target&&allowed.has(target))state.randomIndex=state.randomIds.indexOf(target);
  else state.randomIndex=previousIds.slice(0,state.randomIndex).filter(id=>allowed.has(id)).length;
  if(!state.randomIds.length){state.randomIds=shuffledIds(freePool());persistFreeState();}
  state.randomIndex=Math.min(Math.max(state.randomIndex,0),Math.max(0,state.randomIds.length-1));
  const item=highlightById(state.randomIds[state.randomIndex]);const book=item?bookById(item.bookId):null;
  if(!item)return `<div class="reader-shell free-reading-shell">${homeTop('随机漫游')}${homeTabs()}${freeFilters()}<div class="empty">暂无符合条件的划线，请调整筛选条件。</div></div>`;
  return `<div class="reader-shell free-reading-shell">${homeTop('随机漫游')}${homeTabs()}
    ${freeFilters()}
    <p class="free-reading-caption">随机打乱符合条件的划线，每轮不重复 · 不计入今日复习</p>
    ${swipeViewport(highlightById(state.randomIds[state.randomIndex-1]),item,highlightById(state.randomIds[state.randomIndex+1]),`${state.randomIndex+1} / ${state.randomIds.length}`)}
    ${importanceBar(item)}
    <div class="reader-navigation"><button class="reader-nav-arrow" data-action="random-prev" ${state.randomIndex===0?'disabled':''} aria-label="上一条">‹</button><span class="random-page">${state.randomIndex+1} / ${state.randomIds.length}</span><button class="reader-nav-arrow" data-action="random-next" aria-label="随机下一条">›</button></div>
    <div class="reader-operations"><button class="btn primary" data-action="random-next">再看一条 →</button><button class="btn" data-action="random-shuffle">重新随机排序</button></div></div>`;
}
function renderTodayComplete(day,count){
  return `<div class="reader-shell">${homeTop('今日回顾')}${homeTabs()}
    <div class="review-complete review-complete-finished">
      <div class="review-complete-icon">✓</div>
      <h2>今天的文字，已经重逢</h2>
      <span class="literary-signoff">愿每一次重读，都有新的发现</span>
      <p class="review-complete-copy">
        <span class="review-complete-count">完成 <strong class="spectrum-count">${count}</strong> 条计划回顾</span>
        <span>想继续阅读，可去全部划线或随机漫游</span>
        <span class="review-complete-note">自由阅读不会增加复习次数</span>
      </p>
    <div class="button-row"><button class="btn primary" data-action="home-mode" data-mode="random">随机读几条</button><button class="btn" data-action="home-mode" data-mode="all">浏览全部划线</button><button class="btn ghost" data-action="review-revisit">回看今日</button></div></div></div>`;
}
function renderToday() {
  if(state.homeMode==='all')return renderExploreAll();
  if(state.homeMode==='random')return renderExploreRandom();
  if(!totalHighlights())return welcome();
  const day=actualDaily();
  const valid=reviewDayItems(day);
  const smart=day?.version===2;
  const historyBtn='<button class="link-btn" data-action="go-history">回顾足迹 ↗</button>';
  const topicBtn='<button class="link-btn" data-action="go-topics">主题漫游 ↗</button>';
  if(!valid.length){
    return `<div class="reader-shell">${homeTop('今日回顾')}${homeTabs()}
      <div class="review-complete"><h2>今天没有到期的划线</h2><p>可以随意翻看全部划线，或随机遇见一本读过的书。</p>
      <div class="button-row"><button class="btn primary" data-action="home-mode" data-mode="random">随机读几条</button><button class="btn" data-action="home-mode" data-mode="all">全部划线</button></div></div></div>`;
  }
  if(valid.every(x=>(day.readIds||[]).includes(x.id))&&!state.reviewRevisit)return renderTodayComplete(day,valid.length);
  state.current=Math.max(0,Math.min(state.current,valid.length-1));
  const item=valid[state.current], book=bookById(item.bookId);
  const readIds=new Set(day.readIds||[]);
  const done=valid.filter(x=>readIds.has(x.id)).length;
  const isRead=readIds.has(item.id);
  const pending=valid.length-done;
  const pct=valid.length?Math.round(done/valid.length*100):0;
  const stateForItem=state.reviewStates.find(x=>x.id===item.id);
  const feedback=state.reviewLogs.find(l=>l.id===`${day.id}::${encodeURIComponent(item.id)}`)?.rating;
  const classicButton=!smart && state.review.enabled?`<div class="legacy-switch"><span>当前为自由抽取清单，可切换为智能回顾并保留已读进度。</span><button class="btn small" data-action="promote-classic">将今日清单转为智能回顾</button></div>`:'';
  const pageOptions=valid.map((x,i)=>`<option value="${i}" ${i===state.current?'selected':''}>第 ${i+1} / ${valid.length} 条${readIds.has(x.id)?' · 已读':''}</option>`).join('');
  return `<div class="reader-shell">
    
    ${homeTop('今日回顾')}${homeTabs()}
    <details class="reader-progress-minimal"><summary><div class="reader-progress-track" role="progressbar" aria-valuemin="0" aria-valuemax="${valid.length}" aria-valuenow="${done}" aria-label="今日阅读进度"><span style="width:${pct}%"></span></div><span>${done} / ${valid.length}</span></summary>
      <p>今日 ${valid.length} 条 · 已回顾 ${done} 条 · 待完成 ${pending} 条 · 新摘录 ${smart?valid.filter(x=>(day.newIds||[]).includes(x.id)).length:0} 条</p></details>
    ${classicButton}
    ${swipeViewport(valid[state.current-1],item,valid[state.current+1],String(state.current+1).padStart(2,'0'),isRead)}
    ${smart && ((stateForItem?.reviewCount||0)>0 || reflectionTimeline(item).length) ? `<div class="reunion-note"><span>时光重逢 ${stateForItem?.lastReadDay?' · 上次回顾 '+h(stateForItem.lastReadDay):''}</span>${reflectionTimeline(item).length?`<p>过去的想法：${h(short(reflectionTimeline(item)[0].text,150))}</p>`:'<p>过去读过的文字，今天再读一次。</p>'}<button class="link-btn" data-action="open-note" data-id="${h(item.id)}">写下此刻的想法 ↗</button></div>` : ''}
    ${importanceBar(item)}
    <div class="reader-bottom-controls"><div class="reader-navigation"><button class="reader-nav-arrow" data-action="prev-card" ${state.current===0?'disabled':''} aria-label="上一条">‹</button><label class="reader-page-select"><span class="sr-only">跳转到指定摘录</span><select id="card-jump" aria-label="跳转到指定摘录">${pageOptions}</select></label><button class="reader-nav-arrow" data-action="next-card" ${state.current===valid.length-1?'disabled':''} aria-label="下一条">›</button></div>
    <div class="reader-operations"><button class="btn primary" data-action="mark-read">${isRead?'下一条 →':'读完这一条 ✓'}</button>${smart&&isRead?`<button class="btn small" data-action="undo-read">撤销已读</button>`:''}</div></div>
    <div class="reader-extras"><div class="reader-extra-links">${historyBtn}${topicBtn}<button class="link-btn" data-action="go-settings">设置提醒 ↗</button></div></div>
    </div>`;
}
function cover(book,idx=0) {
  const url=safeLink(book.cover);
  return `<div class="book-cover color-${idx%4}"><div class="fake-cover">${h(short(book.title,9))}<span></span></div>${url?`<img src="${h(url)}" alt="${h(book.title)}封面" loading="lazy" referrerpolicy="no-referrer">`:``}</div>`;
}
function bookCount(id) { return state.highlights.filter(x=>x.bookId===id&&x.type==='highlight').length; }
function renderBooks(){
  const total=state.books.length, favorites=state.books.filter(x=>x.favorite===true).length;
  const sorted=sortShelfBooks(state.books,state.highlights,state.shelf);
  const sort=state.shelf.sort, visibleCount=state.shelf.favoritesOnly?favorites:total;
  return `${header('LIBRARY · BOOKS','我的书架',`已收录 ${plural(total)} 本书，其中 ${plural(state.books.filter(x=>bookCount(x.id)>0).length)} 本有划线 · ${favorites} 本已收藏。`)}
  <div class="shelf-sticky-tools" aria-label="书架搜索与排序">
  <div class="toolbar shelf-search-row"><label class="searchbar"><span>⌕</span><input id="book-search" aria-label="搜索书籍" type="search" autocomplete="off" value="${h(state.bookQuery)}" placeholder="搜索书名、作者…"></label><button class="btn small" data-action="go-settings">↻ 同步书架</button></div>
  ${total?`<div class="shelf-tools">
    <label class="shelf-sort-label"><span>排序</span><select id="shelf-sort" class="filter-select" aria-label="书架排序方式">
      <option value="recent" ${sort==='recent'?'selected':''}>最近阅读</option>
      <option value="count" ${sort==='count'?'selected':''}>划线数量最多</option>
      <option value="added-new" ${sort==='added-new'?'selected':''}>最近添加</option>
      <option value="added-old" ${sort==='added-old'?'selected':''}>最早添加</option>
      <option value="title" ${sort==='title'?'selected':''}>按书名</option>
    </select></label>
    <label class="shelf-favorites-filter"><input id="shelf-favorites-only" type="checkbox" ${state.shelf.favoritesOnly?'checked':''}><span>☆ 只看收藏</span></label>
    <span class="shelf-count">${visibleCount} 本</span>
  </div>
`:''}
  </div>
  ${total?`
  ${sort.startsWith('added-')?'<p class="shelf-date-hint">按首次同步日期排序，未记录日期的书籍排在最后。</p>':''}
  <div class="book-grid" id="book-grid">${sorted.map((book,i)=>`<article class="book-card" data-search="${h([book.title,book.author].join(' ').toLowerCase())}">
    <button class="book-card-open" type="button" data-action="open-book" data-id="${h(book.id)}" aria-label="查看《${h(book.title)}》的划线">
      ${cover(book,i)}<h3>${h(book.title)}</h3><p>${h(book.author||'作者未知')}</p><div class="book-count">${bookCount(book.id)} 条划线</div>
    </button>
    <button class="book-favorite-toggle ${book.favorite?'is-favorite':''}" type="button" data-action="toggle-book-favorite" data-id="${h(book.id)}" aria-pressed="${book.favorite===true}" title="${book.favorite?'取消书籍收藏':'收藏这本书'}" aria-label="${book.favorite?'取消收藏《':'收藏《'}${h(book.title)}》">${book.favorite?'★':'☆'}</button>
  </article>`).join('')}</div>
  <div class="empty" id="book-search-empty" hidden><p>${state.shelf.favoritesOnly&&!favorites&&!state.bookQuery?'还没有收藏的书，点击封面右上角的星标即可收藏。':'没有找到符合条件的书籍'}</p></div>`:
  `<div class="empty"><h3>书架还没有内容</h3><p>连接微信读书后，书架和划线会保存到当前设备。</p><button class="btn primary" data-action="go-settings">开始同步</button></div>`}`;
}
function itemCard(item,opts={}) {
  const book=bookById(item.bookId);
  const sub=[opts.noBook?'':book.title,item.chapter,formatDate(item.createdAt)].filter(Boolean).join(' · ');
  return `<article class="highlight-item"><div class="highlight-top"><span class="highlight-label">${item.type==='thought'?'我的想法':'阅读摘录'} ${item.source==='demo'?'· 示例':''}</span><div class="quote-actions">${importanceSelector(item)}<button class="round-action" data-action="open-note" data-id="${h(item.id)}" title="标签与随想" aria-label="记录想法">✎</button><button class="round-action" data-action="share-quote" data-id="${h(item.id)}" title="分享图片" aria-label="分享图片">↗</button></div></div><div class="highlight-text">${h(item.text)}</div>
  ${item.thought?`<div class="reflection thought"><strong>微信读书想法</strong>\n${h(item.thought)}</div>`:''}
  ${reflectionTimeline(item).length?`<div class="reflection"><strong>我的随想 · ${reflectionTimeline(item).length} 次记录</strong>\n${h(short(reflectionTimeline(item)[0].text,240))}</div>`:''}
  ${normalizeTags(item.tags).length?`<div class="item-tags">${normalizeTags(item.tags).map(tag=>`<button class="tag mini" data-action="open-topic" data-tag="${h(tag)}"># ${h(tag)}</button>`).join('')}</div>`:''}
  <div class="highlight-footer"><span class="name">${h(sub||'我的阅读')}</span>${reviewDetailButton(item)}${!opts.noBook?`<button class="link-btn" data-action="open-book" data-id="${h(item.bookId)}">查看书籍</button>`:''}</div></article>`;
}
function renderBookReviewAnalysis(bookId){
 const s=bookReviewAnalysis(bookId,state.highlights,state.reviewStates,state.reviewLogs,today(),state.review);
 const metric=(label,value)=>`<div class="insight-metric"><span>${h(label)}</span><strong>${h(value)}</strong></div>`;
 const important=s.grades.high+s.grades.core;
 return `<details class="settings-card book-review-analysis"><summary><span>本书回顾分析</span><small>${s.reviewed} / ${s.total} 条已回顾 · 展开详情</small></summary>
 <div class="book-review-body"><div class="insight-grid">${metric('原始划线',s.total)}${metric('累计计划回顾',s.count)}${metric('重点划线',s.grades.high)}${metric('核心划线',s.grades.core)}${metric('当前到期',s.due)}${metric('已安排回顾',s.planned)}</div>
 <div class="book-review-coverage"><div class="insight-heading"><strong>回顾覆盖率</strong><strong>${s.coverage===null?'—':s.coverage+'%'}</strong></div><div class="book-review-track"><i style="width:${s.coverage??0}%"></i></div><p class="hint">${s.reviewed} / ${s.total} 条至少完成过一次计划回顾 · 重点及核心已回顾 ${s.importantReviewed} / ${important} 条</p></div>
 <p class="hint">最近回顾：${h(s.last||'暂无')} · 停止回顾 ${s.grades.off} 条。覆盖率不代表记忆掌握率；仅统计计划回顾。</p>
 <div class="button-row"><button class="btn small primary" data-action="book-random" data-id="${h(bookId)}" ${s.total?'':'disabled'}>随机重读本书</button><button class="btn small" data-action="book-review-core" ${s.grades.core?'':'disabled'}>查看核心划线</button></div>
 </div></details>`;
}
function renderBookDetail() {
  const b=bookById(state.selectedBook), url=safeLink(b.readerLink);
  const records=state.highlights.filter(x=>x.bookId===b.id && (state.showThoughts || x.type==='highlight')&&(!state.bookReviewGrade||(x.type==='highlight'&&(explicitImportanceOf(x)||'unset')===state.bookReviewGrade)));
  if(state.sort==='old')records.sort((a,b)=>(a.createdAt||0)-(b.createdAt||0));
  else if(state.sort==='chapter')records.sort((a,b)=>String(a.chapter||'').localeCompare(String(b.chapter||''),'zh-CN'));
  else records.sort((a,b)=>(b.createdAt||0)-(a.createdAt||0));
  return `<button class="link-btn" data-action="back-books">← 返回书架</button>
  <div class="book-detail-top"><div class="detail-cover">${cover(b)}</div><div><div class="overline">BOOK · HIGHLIGHTS</div><h1 class="detail-title">${h(b.title)}</h1><div class="detail-info">${h(b.author||'作者未知')} · ${bookCount(b.id)} 条划线</div>
  <p class="book-added-meta">首次同步到不止划线：${Number(b.addedAt)>0?new Date(b.addedAt).toLocaleDateString('zh-CN'):'未记录'}</p>
  ${url?`<p><a class="btn small" href="${h(url)}" target="_blank" rel="noopener noreferrer">在微信读书打开 ↗</a></p>`:''}
  <button class="btn small ${b.favorite?'book-favorite-detail-active':''}" data-action="toggle-book-favorite" data-id="${h(b.id)}" aria-pressed="${b.favorite===true}">${b.favorite?'★ 已收藏这本书':'☆ 收藏这本书'}</button>
  <button class="btn small" data-action="toggle-pause-book" data-id="${h(b.id)}">${state.review.pausedBooks.includes(b.id)?'恢复参与智能回顾':'暂停这本书的智能回顾'}</button><p class="hint">暂停设置从下一次生成的每日清单开始生效。</p></div></div>
  ${renderBookReviewAnalysis(b.id)}
  <div class="toolbar"><label class="searchbar"><span>⌕</span><input id="highlight-search" type="search" aria-label="搜索本书划线" placeholder="搜索划线文字…"></label><select id="highlight-sort" class="filter-select" aria-label="排序方式"><option value="new" ${state.sort==='new'?'selected':''}>最新标记</option><option value="old" ${state.sort==='old'?'selected':''}>最早标记</option><option value="chapter" ${state.sort==='chapter'?'selected':''}>按章节</option></select></div>
  <div class="toolbar"><select id="chapter-filter" class="filter-select" aria-label="筛选章节"><option value="">全部章节</option>${[...new Set(records.map(x=>x.chapter).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'zh-CN')).map(ch=>`<option value="${h(ch)}">${h(short(ch,28))}</option>`).join('')}</select><select id="book-review-grade" class="filter-select" aria-label="筛选本书重要程度"><option value="">全部重要程度</option>${IMPORTANCE_FILTERS.map(g=>`<option value="${g}" ${g===state.bookReviewGrade?'selected':''}>${g==='unset'?'未设置':IMPORTANCE_LABELS[g]}</option>`).join('')}</select><button class="btn small" data-action="go-topics">主题阅读 ↗</button></div>
  <div class="checkbox-row"><input id="show-thoughts" type="checkbox" ${state.showThoughts?'checked':''}><label for="show-thoughts">同时显示微信读书中的独立想法</label></div>
  ${records.length?`<div class="highlight-list" id="highlight-list">${records.map(x=>`<div data-highlight-id="${h(x.id)}" data-search="${h([x.text,x.thought,x.reflection, ...normalizeTags(x.tags), ...reflectionTimeline(x).map(y=>y.text)].join(' ').toLowerCase())}" data-chapter="${h(x.chapter||'')}">${itemCard(x,{noBook:true})}</div>`).join('')}</div><div class="empty" id="highlight-search-empty" hidden>未找到匹配的文字</div>`:
  `<div class="empty"><h3>${state.bookReviewGrade?'暂无符合该重要程度的划线':'这本书还没有同步到划线'}</h3>${state.bookReviewGrade?'<button class="btn" data-action="book-review-reset">查看全部</button>':'<p>如果书架里显示有划线，可以重新同步。</p><button class="btn" data-action="go-settings">前往同步</button>'}</div>`}`;
}
async function loadReadingStats(force=false){
 const key=state.key,period=state.insightPeriod;
 if(!key||state.insightPending.has(period))return;
 const cached=state.insightCache.get(period);
 if(!force&&cached&&Date.now()-cached.at<300000)return;
 const token={};state.insightPending.set(period,token);state.insightErrors.delete(period);
 if(state.tab==='insights'&&state.insightPeriod===period&&!state.insightSection)render();
 try{
  const data=normalizeReadData(await readStatistics(key,period),period);
  if(state.key===key&&state.insightPending.get(period)===token)state.insightCache.set(period,{data,at:Date.now()});
 }catch(err){
  if(state.key===key&&state.insightPending.get(period)===token)state.insightErrors.set(period,'阅读统计暂时无法获取，请检查网络或密钥后重试。');
 }finally{
  if(state.insightPending.get(period)===token){
   state.insightPending.delete(period);
   if(state.tab==='insights'&&state.insightPeriod===period&&!state.insightSection&&!state.modal)render();
  }
 }
}
function renderInsights(){
 const period=state.insightPeriod,stats=localInsights(state.highlights,state.books,state.reviewLogs,period);
 const section=state.insightSection;
 const back='<button class="link-btn" data-action="insight-section" data-value="">← 返回沉淀</button>';
 if(section==='notes'){
  return back+header('REFLECTIONS · TIMELINE','过去的自己','按时间回看自己写下的随想。')+
   (stats.notes.length?'<div class="highlight-list insight-list">'+stats.notes.slice(0,state.insightLimit).map(({item,entry})=>`<article class="highlight-item"><div class="highlight-label">${h(formatDate(entry.at)||'未记录时间')} · ${h(bookById(item.bookId).title)}</div><div class="insight-note-text">${h(entry.text)}</div><details><summary>查看原划线</summary><div class="highlight-text">${h(item.text)}</div></details><button class="link-btn" data-action="open-note" data-id="${h(item.id)}">查看或添加随想 ↗</button></article>`).join('')+'</div>':'<div class="empty">尚无个人随想，可在划线的编辑入口添加。</div>')+
   (stats.notes.length>state.insightLimit?'<button class="btn explore-more" data-action="insight-more">加载更多</button>':'');
 }
 if(IMPORTANCE_FILTERS.includes(section)){
  const lines=allHighlights(state.highlights,state.books,{importance:section});
  return back+header('IDEAS · COLLECTION',section==='unset'?'未设置':IMPORTANCE_LABELS[section],`共 ${lines.length} 条划线 · 自由阅读不改变回顾计划`)+
   (lines.length?'<div class="highlight-list insight-list">'+lines.slice(0,state.insightLimit).map(x=>itemCard(x)).join('')+'</div>':'<div class="empty">暂无此等级的划线</div>')+
   (lines.length>state.insightLimit?'<button class="btn explore-more" data-action="insight-more">加载更多</button>':'');
 }
 const cached=state.insightCache.get(period),data=cached?.data,busy=state.insightPending.has(period),error=state.insightErrors.get(period);
 const metric=(label,value,detail='')=>`<div class="insight-metric"><span>${h(label)}</span><strong>${h(value)}</strong>${detail?`<small>${h(detail)}</small>`:''}</div>`;
 const max=Math.max(1,...(data?.trend||[]).map(x=>x.seconds));
 const maxDay=Math.max(1,...(data?.daily||[]).map(x=>x.seconds));
 const trend=data?.trend?.length?`<div class="insight-trend" aria-label="阅读时长趋势">${data.trend.map(x=>`<div title="${h(x.day+' · '+duration(x.seconds))}"><i style="--bar:${Math.round(x.seconds/max*100)}%"></i><small>${h(period==='overall'?x.day.slice(0,4):period==='annually'?x.day.slice(5,7):x.day.slice(8))}</small></div>`).join('')}</div>`:'<p class="hint">本周期未返回趋势明细。</p>';
 const heat=['weekly','monthly'].includes(period)&&data?.daily?.length?`<section class="settings-card insight-panel"><h2>阅读日历</h2><p class="hint">仅展示微信读书返回的日级数据 · 颜色越深表示阅读时长越长</p><div class="insight-heat">${data.daily.map(x=>`<div class="insight-day" style="--heat:${(x.seconds===0?0:.18+.82*x.seconds/maxDay).toFixed(3)}" title="${h(x.day+' · '+duration(x.seconds))}" aria-label="${h(x.day+' · '+duration(x.seconds))}"><span>${h(x.day.slice(5))}</span></div>`).join('')}</div></section>`:'';
 const gradeCards=['core','high','normal','low','unset','off'].map(g=>`<button class="insight-grade grade-${g}" data-action="insight-section" data-value="${g}"><span>${g==='unset'?'未设置':IMPORTANCE_LABELS[g]}</span><strong>${stats.grades[g]}</strong><small>查看划线 ↗</small></button>`).join('');
 return header('INSIGHTS · READING','我的沉淀','阅读留下的时间、思想与感悟。')+
  `<div class="insight-period" role="group" aria-label="统计周期">${Object.entries(INSIGHT_PERIODS).map(([v,label])=>`<button class="reader-choice ${v===period?'chosen':''}" data-action="insight-period" data-value="${v}" aria-pressed="${v===period}">${label}</button>`).join('')}</div>
  <section class="settings-card insight-panel insight-hero"><div class="insight-heading"><h2>${INSIGHT_PERIODS[period]}阅读 · 微信读书</h2><button class="btn small" data-action="insight-refresh" ${busy||!state.key?'disabled':''}>${busy?'获取中…':'刷新'}</button></div>
  ${!state.key?'<p class="hint">连接微信读书后即可查看阅读统计。</p><button class="btn" data-action="go-settings">前往连接</button>':data?`<div class="insight-total">${h(duration(data.total))}</div><p class="hint">阅读 / 收听总时长 · ${h(new Date(cached.at).toLocaleString('zh-CN'))} 更新</p>${trend}<div class="insight-grid">${metric('有效阅读天数',data.days??'—')}${metric('自然日均时长',duration(data.average))}${data.summary.filter(x=>x.label==='读过'||x.label==='读完').map(x=>metric(x.label,x.value)).join('')}</div>`:busy?'<p class="hint" role="status">正在读取微信读书统计…</p>':'<p class="hint">暂无本周期阅读统计。</p>'}
  ${error?`<p class="hint" role="status">${h(error)}${data?' 当前展示上次获取的数据。':''}</p>`:''}</section>
  ${heat}
  <section class="settings-card insight-panel"><div class="insight-heading"><h2>${INSIGHT_PERIODS[period]}回顾 · 不止划线</h2><button class="link-btn" data-action="go-history">回顾足迹 ↗</button></div><div class="insight-grid">${metric('计划回顾次数',stats.reviewCount)}${metric('回顾过的现存划线',stats.reviewed)}${metric('有回顾记录的天数',stats.reviewDays)}</div><p class="hint">仅统计计划回顾日志，不含自由阅读，不代表记忆保持率。</p></section>
  <section class="settings-card insight-panel"><h2>思想库 · 全部</h2><div class="insight-grid">${metric('收录书籍',stats.books)}${metric('原始划线',stats.total)}</div><div class="insight-grid insight-grades">${gradeCards}</div><p class="hint">重要程度是内容价值，不是记忆掌握程度。</p></section>
  <section class="settings-card insight-panel"><div class="insight-heading"><h2>我的思想主题</h2><button class="link-btn" data-action="go-topics">全部主题 ↗</button></div><div class="insight-topics">${stats.topics.slice(0,8).map(([tag,n])=>`<button class="tag" data-action="open-topic" data-tag="${h(tag)}"># ${h(tag)} · ${n}</button>`).join('')||'<p class="hint">还没有主题标签。</p>'}</div></section>
  <section class="settings-card insight-panel"><div class="insight-heading"><h2>过去的自己</h2><button class="link-btn" data-action="insight-section" data-value="notes">全部随想 ↗</button></div><p class="hint">${stats.notes.length} 条个人随想 · 全部时间</p>${stats.notes.slice(0,2).map(({item,entry})=>`<div class="insight-note-preview"><small>${h(formatDate(entry.at)||'未记录时间')} · ${h(bookById(item.bookId).title)}</small><p>${h(short(entry.text,120))}</p></div>`).join('')}</section>
  ${data?.longest?.length?`<section class="settings-card insight-panel"><h2>读得最多的书 / 有声内容</h2>${data.longest.map(x=>`<div class="insight-rank"><span>${h(x.title)}</span><strong>${h(duration(x.seconds))}</strong></div>`).join('')}</section>`:''}
  ${data?.categories?.length?`<section class="settings-card insight-panel"><h2>阅读偏好</h2>${data.categories.map(x=>`<div class="insight-rank"><span>${h(x.name)}</span><strong>${h(duration(x.seconds))}</strong></div>`).join('')}</section>`:''}
  `;
}
function renderTopics() {
  const counts=new Map();
  for(const item of state.highlights)for(const tag of normalizeTags(item.tags))counts.set(tag,(counts.get(tag)||0)+1);
  const tags=[...counts.entries()].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'zh-CN'));
  const selected=state.selectedTag;
  const filtered=state.highlights.filter(item=>item.type==='highlight' && (selected?normalizeTags(item.tags).includes(selected):normalizeTags(item.tags).length));
  return `<button class="link-btn" data-action="go-insights">← 返回沉淀</button>${header('TOPICS · REVISIT','主题漫游','从自己为划线添加的主题出发，自由重读。这里的阅读不会推进间隔复习阶段。')}
    <div class="tags"><button class="tag ${selected?'':'selected'}" data-action="pick-topic" data-tag="">全部主题 (${state.highlights.filter(x=>normalizeTags(x.tags).length>0).length})</button>${tags.map(([tag,n])=>`<button class="tag ${selected===tag?'selected':''}" data-action="pick-topic" data-tag="${h(tag)}"># ${h(tag)} · ${n}</button>`).join('')}</div>
    ${tags.length?`<div class="toolbar"><label class="searchbar"><span>⌕</span><input id="topic-search" type="search" placeholder="搜索主题下的划线…" aria-label="搜索主题划线"></label></div><div class="highlight-list" id="topic-list">${filtered.map(x=>`<div data-search="${h([x.text,x.thought,...normalizeTags(x.tags),...reflectionTimeline(x).map(r=>r.text)].join(' ').toLowerCase())}">${itemCard(x)}</div>`).join('')}</div><div class="empty" id="topic-search-empty" hidden>没有匹配的划线</div>`:
    `<div class="empty"><h3>从第一条主题标签开始</h3><p>在今日回顾或书籍划线中点击“✎”，为想长期记住的内容添加标签。你不需要制作记忆卡片。</p><button class="btn primary" data-action="go-books">进入书架</button></div>`}`;
}

function filterBookHighlights() {
  const query=($('#highlight-search')?.value||'').trim().toLowerCase();
  const chapter=$('#chapter-filter')?.value||'';
  const cards=document.querySelectorAll('#highlight-list > [data-search]');let visible=0;
  cards.forEach(node=>{const ok=(node.dataset.search||'').includes(query) && (!chapter||node.dataset.chapter===chapter);node.hidden=!ok;if(ok)visible++;});
  const empty=$('#highlight-search-empty');if(empty)empty.hidden=visible>0;
}

async function shareQuote(id) {
  const item=highlightById(id);if(!item)return;
  const book=bookById(item.bookId);
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1440;
  const ctx=canvas.getContext('2d');if(!ctx){toast('此浏览器不支持生成图片');return;}
  ctx.fillStyle='#f7f5ef';ctx.fillRect(0,0,1080,1440);
  ctx.fillStyle='#597564';ctx.fillRect(78,115,54,6);
  ctx.fillStyle='#5f7568';ctx.font='28px sans-serif';ctx.fillText('BUZHINOTE · REVISIT',78,180);
  ctx.fillStyle='#263b30';ctx.font='normal 52px system-ui';
  const maxWidth=900, maxLines=18;
  const lines=[];let line='';
  // 用逐字宽度测量兼容中英文，无需额外字体/外部资源。
  for(const ch of Array.from(item.text||'')){
    if(ch==='\n'){lines.push(line);line='';continue;}
    if(ctx.measureText(line+ch).width>maxWidth&&line){lines.push(line);line=ch;}else line+=ch;
  }
  if(line)lines.push(line);
  let fontSize=52;
  while(lines.length>maxLines && fontSize>31){
    fontSize-=3;ctx.font=`normal ${fontSize}px system-ui`;
    lines.length=0;line='';for(const ch of Array.from(item.text||'')){
      if(ch==='\n'){lines.push(line);line='';continue;}
      if(ctx.measureText(line+ch).width>maxWidth&&line){lines.push(line);line=ch;}else line+=ch;
    }if(line)lines.push(line);
  }
  const visible=lines.slice(0,maxLines);
  if(lines.length>maxLines)visible[visible.length-1]+='…';
  const lineHeight=Math.min(83,Math.floor(840/Math.max(1,visible.length)));
  const yStart=Math.max(260,730-(visible.length*lineHeight)/2);
  visible.forEach((line,i)=>ctx.fillText(line,78,yStart+i*lineHeight));
  ctx.strokeStyle='#d5d8cd';ctx.beginPath();ctx.moveTo(78,1230);ctx.lineTo(1002,1230);ctx.stroke();
  ctx.font='32px sans-serif';ctx.fillStyle='#4c6358';ctx.fillText(`《${book.title.slice(0,22)}》`,78,1292);
  ctx.font='26px sans-serif';ctx.fillStyle='#8b938a';ctx.fillText('来自不止划线 · 阅读摘录',78,1350);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob){toast('图片生成失败');return;}
  const filename=`不止划线-${(book.title||'书摘').slice(0,12)}.png`;
  const file=typeof File!=='undefined'?new File([blob],filename,{type:'image/png'}):null;
  try{
    if(file && navigator.canShare?.({files:[file]}) && navigator.share){await navigator.share({files:[file],title:book.title});return;}
  }catch(error){if(error?.name==='AbortError')return;}
  const url=URL.createObjectURL(blob),link=document.createElement('a');link.href=url;link.download=filename;
  document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
  toast('已生成分享图片，可在相册或文件中使用');
}

function renderHistory() {
  const logs=[...state.reviewLogs].sort((a,b)=>(b.completedAt||0)-(a.completedAt||0));
  const days=[...state.days].sort((a,b)=>b.id.localeCompare(a.id));
  const overview=reviewOverview(state.reviewStates,state.highlights,today(),state.review.pausedBooks);
  const formatShort = date => date ? date.slice(5).replace('-', '月')+'日' : '';
  const stats=buildMemoryStats(state.reviewLogs,state.highlights,today());
  const maxForecast=Math.max(1,...overview.upcoming.map(x=>x.count));
  return `<button class="link-btn" data-action="go-today">← 返回今日回顾</button>
    ${header('MEMORY · HISTORY','回顾足迹','记录每一次重读，了解自己的回顾节奏。')}
    <div class="stats-row"><div class="stat-card"><div class="stat-label">已进入复习计划</div><div class="stat-value">${plural(overview.totalScheduled)}</div></div><div class="stat-card"><div class="stat-label">至少复习过一次</div><div class="stat-value">${plural(overview.reviewed)}</div></div><div class="stat-card"><div class="stat-label">当前到期</div><div class="stat-value">${plural(overview.due)}</div></div></div>
    <section class="settings-card"><h2>累计回顾与主题</h2><div class="stats-row compact"><div class="stat-card"><div class="stat-label">累计回顾</div><div class="stat-value">${stats.reviewCount}</div></div><div class="stat-card"><div class="stat-label">主题标签</div><div class="stat-value">${stats.topicCount}</div></div></div><p class="hint">回顾次数不代表记忆掌握率。</p></section>
    <section class="settings-card"><h2>未来 7 天的预计到期量</h2><div class="forecast-list">${overview.upcoming.map(x=>`<div class="forecast-row"><span>${h(formatShort(x.date))}</span><div class="forecast-bar"><i style="width:${Math.round(x.count/maxForecast*100)}%"></i></div><strong>${x.count} 条</strong></div>`).join('')}</div><p class="hint">预计数仅含已经安排过的划线；新的划线和积压任务可能使实际数量变化。</p></section>
    <section class="settings-card"><h2>最近的每日记录</h2><div class="history-list">${days.slice(0,45).map(d=>`<div class="history-row"><div><strong>${h(d.id)}</strong><span>每日回顾</span></div><div>${(d.readIds||[]).length} / ${(d.ids||[]).length} 条</div></div>`).join('')||'<p class="hint">还没有回顾记录</p>'}</div></section>
    <section class="settings-card"><h2>最近复习的划线</h2><div class="history-list">${logs.slice(0,15).map(log=>{const item=highlightById(log.highlightId);return `<div class="history-entry"><span>${h(log.day)} · 第 ${log.stageAfter} 阶段 ${log.rating?(' · '+({forgot:'忘记了',fuzzy:'模糊',remember:'记住了'})[log.rating]):''}</span><p>${h(short(item?.text||'原划线已不存在',100))}</p><small>下次计划：${h(log.nextDueDay||'')}</small></div>`;}).join('')||'<p class="hint">完成计划回顾后，记录将在这里显示。</p>'}</div></section>`;
}
function renderSettings() {
  const latest=state.sync.message;
  const pct=state.sync.total?Math.round(state.sync.done/state.sync.total*100):0;
  const backupAt=state.backupExportRequestedAt;
  const backupDue=!backupAt || Date.now()-backupAt>=7*86400000;
  const backupLabel=backupAt?'上次发起备份导出：'+new Date(backupAt).toLocaleString('zh-CN'):'尚无备份导出记录';
  const dataReport=state.dataSafetyReport;
  return `${header('PREFERENCES · SETTINGS','设置与同步','不止划线 · BuzhiNote')}
  <div class="settings-stack"><section class="settings-card"><h2>01 · 连接微信读书</h2><p>连接微信读书，同步你的个人划线与想法。API Key 经本站后端转发给微信读书，请勿与他人分享。</p>
    <label class="field-label" for="key-input">微信读书 API Key</label>
    <div class="inline-field"><input id="key-input" class="field" type="password" placeholder="wrk-xxxxxxxx" autocomplete="off" spellcheck="false" value="${h(state.key)}"><button class="btn" data-action="toggle-key">显示</button></div>
    <label class="checkbox-row"><input type="checkbox" id="remember-key" ${state.remember?'checked':''}>在本设备长期保存密钥（可在设置中清除）</label>
    <div class="button-row"><button class="btn primary" data-action="save-key">保存并检测连接</button><button class="btn" data-action="start-sync" ${state.sync.busy?'disabled':''}>${state.sync.busy?'同步中…':'同步全部划线'}</button><button class="btn ghost" data-action="clear-key">清除密钥</button></div>
    <p class="hint"><a href="/privacy.html" target="_blank" rel="noopener noreferrer">隐私说明</a> · <a href="/terms.html" target="_blank" rel="noopener noreferrer">使用条款</a> · <a href="/guide.html" target="_blank" rel="noopener noreferrer">使用指南</a></p><p class="hint">获取密钥：微信读书 App → 我 → 设置 → 微信读书 Skill，或使用 <a href="https://weread.qq.com/r/weread-skills" target="_blank" rel="noopener noreferrer" style="text-decoration:underline">官方入口</a>。密钥按记住选项保存在本机浏览器（未加密），连接及同步时会发送到本站后端并转发给微信读书。请勿在共享设备长期保存；清空阅读数据后需另行清除 Key。</p>
    ${state.sync.busy?`<div class="sync-progress"><div style="width:${pct}%"></div></div>`:''}
    ${latest?`<div class="${state.sync.errors.length?'warning':'success'}" id="sync-message">${h(latest)}${state.sync.errors.length?`<br>失败或部分成功 ${state.sync.errors.length} 本：${h(state.sync.errors.slice(0,3).map(x=>x.book).join('、'))}${state.sync.errors.length>3?'等':''}`:''}</div>`:''}
  </section>
  <section class="settings-card"><h2>02 · 智能回顾</h2><p>优先回顾到期划线，再引入新内容。完成回顾后自动安排下一次重读。</p>
    <label class="checkbox-row"><input id="review-enabled" type="checkbox" ${state.review.enabled?'checked':''}>启用智能间隔回顾（关闭后自由抽取）</label>
    <p class="hint">按重要程度安排回顾频率：核心和重点更频繁出现，低优先较少出现，也可停止回顾。</p>
    <div class="settings-controls"><label class="field-label" for="review-max">每日展示上限（1–100 条）</label>
    <input id="review-max" class="field" type="number" inputmode="numeric" min="1" max="100" step="1" value="${state.review.maxDaily}">
    <label class="field-label" for="review-new">每天最多引入新划线（0–30 条）</label>
    <input id="review-new" class="field" type="number" inputmode="numeric" min="0" max="30" step="1" value="${state.review.newDaily}"></div>
    <p class="hint">默认每日最多 30 条，其中新划线最多 3 条。到期任务优先，预计次日任务较多时自动减少新引入数量。长期逾期的划线先巩固原阶段，再逐步延长间隔；重要程度调整会重新计算已有未来到期日。每日清单不因设置变化而重抽。</p>
    <p class="hint">已暂停 ${state.review.pausedBooks.length} 本书。可在对应书籍详情页暂停或恢复；当天生成的清单保持不变。</p>
    <button class="btn small" data-action="go-history">查看复习历史与未来计划 ↗</button>
    ${!state.review.enabled?`<div class="separator"></div><h3>自由抽取方式</h3><div class="tags"><button class="tag ${state.mode==='balanced'?'selected':''}" data-action="set-mode" data-mode="balanced">均衡重逢</button><button class="tag ${state.mode==='random'?'selected':''}" data-action="set-mode" data-mode="random">完全随机</button><button class="tag ${state.mode==='focus'?'selected':''}" data-action="set-mode" data-mode="focus">专注一本书</button></div>${state.mode==='focus'?`<label class="field-label" for="focus-book">专注书籍</label><select class="field" id="focus-book"><option value="">全部书籍</option>${state.books.filter(b=>bookCount(b.id)>0).map(b=>`<option value="${h(b.id)}" ${state.focusBook===b.id?'selected':''}>${h(b.title)}</option>`).join('')}</select>`:''}`:''}
    <p class="hint">调度设置从下一次生成清单时生效。</p>
  </section>
  <section class="settings-card"><h2>03 · 阅读外观</h2><p>陶土暖纸、玻璃拟态与黑曜光谱。每种主题独立记忆字体，支持跟随系统。</p>${readingAppearanceControls()}</section>
  <section class="settings-card"><h2>04 · 每日提醒</h2><p>通过手机系统日历设置每日固定时间的回顾提醒。</p>
    <label class="field-label" for="reminder-time">每天提醒时间</label><div class="inline-field"><input id="reminder-time" type="time" class="field" value="21:00"><button class="btn primary" data-action="download-calendar">获取每日提醒日历文件</button></div>
    <p class="hint">导入日历后请允许通知，避免重复导入。</p>
    <div class="separator"></div><h2>添加到手机桌面</h2><ol class="install-steps"><li>用 iPhone 的 Safari 打开不止划线。</li><li>点击分享按钮，选择「添加到主屏幕」。</li><li>继续使用同一个网址，才会读取已有本地数据。</li></ol>
    <button class="btn small" data-action="copy-link">复制当前网址</button>
  </section>
  <section class="settings-card"><h2>05 · 数据与备份</h2><p>书籍、划线和回顾记录保存在当前设备。建议定期备份，清理站点数据或更换设备、浏览器和网址前请先导出。</p>
    <div class="mini-stat"><span>书籍</span><strong>${plural(state.books.length)}</strong></div><div class="mini-stat"><span>划线</span><strong>${plural(totalHighlights())}</strong></div><div class="mini-stat"><span>复习日志</span><strong>${plural(state.reviewLogs.length)}</strong></div>
    <div class="${backupDue?'warning':'success'}"><strong>${h(backupLabel)}</strong><p>${backupDue?'建议导出备份并在「文件」App 核实保存位置。':'此日期仅表示发起导出，不代表备份已经保存成功；请在「文件」App 中核实。'}</p></div>
    ${dataReport?`<div class="${dataReport.warnings.length?'warning':'success'}">本机结构检查：${h(dataReport.warnings.length?dataReport.warnings.join('；'):'未发现明显引用异常（仍需单独备份）')}</div>`:''}
    <div class="button-row" style="margin-top:12px"><button class="btn" data-action="check-data-safety">检查本机数据</button></div>
    <div class="button-row" style="margin-top:20px"><button class="btn primary" data-action="export-json">导出全部备份（JSON）</button><button class="btn" data-action="export-md">导出 Markdown</button><button class="btn" data-action="import-json">导入 JSON</button><button class="btn" data-action="remove-demo">移除示例数据</button><button class="btn danger" data-action="erase-data">清空本机数据</button></div>
    <input id="json-upload" type="file" accept=".json,application/json" hidden>
    <p class="hint">JSON 备份支持完整性检查，导入时合并数据，不覆盖现有复习进度。备份不含 API Key，请确认文件已保存。</p>
  </section></div>`;
}

/* iOS 键盘与弹窗：锁住背景，只滚动弹窗，并跟随 VisualViewport 可见高度。 */
let lockedModalScrollY=null;
function positionModalWithinViewport(){
  const modal=$('.modal-shade');
  if(!modal)return;
  const viewport=window.visualViewport;
  const top=Math.max(0,Math.round(viewport?.offsetTop||0));
  const height=Math.max(1,Math.round(viewport?.height||window.innerHeight||1));
  modal.style.top=top+'px';
  modal.style.height=height+'px';
  // 输入法打开时，只在弹窗自身的滚动区域内调整输入框位置。
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(keepNoteFieldVisible);
}
function keepNoteFieldVisible(){
  const input=document.activeElement;
  const scrollArea=$('.note-editor .modal-body');
  if(!scrollArea||!input||!scrollArea.contains(input))return;
  const area=scrollArea.getBoundingClientRect();
  const field=input.getBoundingClientRect();
  if(field.bottom>area.bottom-16)scrollArea.scrollTop+=field.bottom-area.bottom+24;
  else if(field.top<area.top+12)scrollArea.scrollTop-=area.top+12-field.top;
}
function setModalScrollLocked(open){
  if(open){
    if(lockedModalScrollY===null){
      lockedModalScrollY=Math.max(0,Math.round(currentScrollTop()||0));
      document.body.classList.add('modal-open');
      if(appScrollRoot()===window)document.body.style.top='-'+lockedModalScrollY+'px';
    }
    positionModalWithinViewport();
    return;
  }
  if(lockedModalScrollY===null)return;
  const restore=lockedModalScrollY;
  lockedModalScrollY=null;
  document.body.classList.remove('modal-open');
  document.body.style.top='';
  const htmlStyle=document.documentElement.style;
  const previous=htmlStyle.scrollBehavior;
  htmlStyle.scrollBehavior='auto';
  scrollAppTo(0,restore);
  htmlStyle.scrollBehavior=previous;
}

function reviewDetailModal(item){
 const d=highlightReviewDetail(item,state.reviewStates.find(x=>x.id===item.id),state.reviewLogs,today(),state.review);
 const labels={stopped:'已停止回顾',paused:'已暂停回顾',disabled:'间隔重复已关闭',unplanned:'尚未进入计划',due:'已到期，等待安排',scheduled:'已安排'};
 const row=(label,value)=>`<div class="insight-rank"><span>${h(label)}</span><strong>${h(value)}</strong></div>`;
 return `<div class="modal-shade" data-action="close-modal-backdrop"><section class="modal-card note-editor review-detail-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
 <header class="modal-head"><h2 id="modal-title">划线回顾详情</h2><button class="note-close" data-action="close-modal" aria-label="关闭详情">×</button></header>
 <div class="modal-body"><p class="note-source-summary"><strong class="review-detail-book">${h(bookById(item.bookId).title)}</strong><span class="review-detail-excerpt">${h(short(item.text.replace(/\s+/g," ").trim(),36))}</span></p>
 <div class="insight-grid"><div class="insight-metric"><span>累计计划回顾</span><strong>${d.count}</strong></div><div class="insight-metric"><span>当前阶段</span><strong>${d.stage||'—'}</strong></div></div>
 ${row('重要程度',d.grade==='unset'?'未设置':IMPORTANCE_LABELS[d.grade])}${row('下次到期日',d.nextDueDay||'—')}${row('调度状态',labels[d.status])}${row('当前计划间隔',d.interval?d.interval+' 天':'—')}${row('最近回顾',d.last||'—')}${row('最早可查回顾',d.first||'—')}
 <p class="hint">到期不等于一定在当天推送，实际受每日上限和任务排序影响。${d.partialHistory?'部分旧记录没有逐次日志。':''}不统计自由阅读，不推测记忆保持率。</p>
 <h3>回顾记录</h3>${d.history.length?`<div class="timeline">${d.history.map(log=>`<div class="timeline-entry"><small>${h(log.day)}</small><p>第 ${h(log.stageAfter??'—')} 阶段 · 当时计划下次 ${h(log.nextDueDay||'—')}</p></div>`).join('')}</div>`:'<p class="hint">暂无逐次回顾日志</p>'}</div>
 </section></div>`;
}
function renderModal() {
  const root=$('#modal-root');
  if(!state.modal){root.innerHTML='';setModalScrollLocked(false);return;}
  const item=highlightById(state.modal.id);
  if(!item){state.modal=null;root.innerHTML='';setModalScrollLocked(false);return;}
  if(state.modal.kind==='review'){setModalScrollLocked(true);root.innerHTML=reviewDetailModal(item);positionModalWithinViewport();syncMobileDock();return;}
  const entries=reflectionTimeline(item);
  setModalScrollLocked(true);
  root.innerHTML=`<div class="modal-shade" data-action="close-modal-backdrop">
    <section class="modal-card note-editor" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <header class="modal-head"><h2 id="modal-title">标签与时光随想</h2>
        <button type="button" class="note-close" data-action="close-modal" aria-label="关闭编辑">×</button></header>
      <div class="modal-body">
        <p class="note-source-summary">「${h(short(item.text,55))}」</p>
        <details class="note-source"><summary>展开查看完整划线</summary><p>「${h(item.text)}」</p></details>
        <label class="field-label" for="tags-input">主题标签（用逗号分隔，最多 12 个）</label>
        <input class="field" id="tags-input" maxlength="300" value="${h(normalizeTags(item.tags).join('、'))}" placeholder="例如：人生哲学、关系、行动">
        <label class="field-label" for="reflection-input">写下今天的新想法</label>
        <textarea class="textarea" id="reflection-input" maxlength="10000" placeholder="再次读到这句话时，我想到……"></textarea>
        ${item.thought||entries.length?`<details class="note-history"><summary>回看以前的想法（${entries.length+(item.thought?1:0)}）</summary>
          ${item.thought?`<div class="reflection thought">微信读书原有想法：${h(item.thought)}</div>`:''}
          ${entries.length?`<div class="timeline">${entries.slice(0,30).map(x=>`<div class="timeline-entry"><small>${x.legacy?'未记录时间':formatDate(x.at)||'已记录'}</small><p>${h(x.text)}</p></div>`).join('')}</div>`:''}
        </details>`:''}
      </div>
      <footer class="modal-actions"><button type="button" class="btn" data-action="close-modal">取消</button><button type="button" class="btn primary" data-action="save-reflection" data-id="${h(item.id)}">保存标签与新随想</button></footer>
    </section>
  </div>`;
  // 不抢占焦点或自动打开键盘；先建立完整布局再测量可视区域。
  positionModalWithinViewport();
}
async function markRead({rating=null}={}) {
  const day=actualDaily();if(!day)return;
  if(day.id!==today()){await checkNewDay();return;}
  const valid=reviewDayItems(day);
  const item=valid[state.current];if(!item)return;
  const wasRead=(day.readIds||[]).includes(item.id);
  if(!wasRead){
    if(day.version===2){
      const result=await completeReview(day.id,item.id,Date.now(),rating);
      // 本地事务成功后才更新 UI；其他设备或标签页的重复写入不重复计数。
      const index=state.days.findIndex(x=>x.id===day.id);
      if(index>=0)state.days[index]=result.day;
      if(result.skipped&&result.highlight)state.highlights=state.highlights.map(h=>h.id===item.id?result.highlight:h);
      if(result.reviewState){
        const stateIndex=state.reviewStates.findIndex(x=>x.id===item.id);
        if(stateIndex>=0)state.reviewStates[stateIndex]=result.reviewState;
        else state.reviewStates.push(result.reviewState);
        if(!result.skipped&&!result.already)state.reviewLogs.push({id:`${day.id}::${encodeURIComponent(item.id)}`,highlightId:item.id,day:day.id,
          completedAt:result.reviewState.lastReadAt,stageAfter:result.reviewState.stage,nextDueDay:result.reviewState.nextDueDay,rating});
      }
    }else{
      day.readIds=[...(day.readIds||[]),item.id];await put('daily',day);
    }
  }
  // Read the transaction's updated day; the old day object has stale readIds.
  const updatedDay=actualDaily();
  const remaining=reviewDayItems(updatedDay);
  const pendingIndices=remaining.map((x,i)=>({id:x.id,i})).filter(x=>!updatedDay.readIds.includes(x.id));
  if(!pendingIndices.length)state.reviewRevisit=false;
  else{
    const next=pendingIndices.find(x=>x.i>state.current || (remaining[state.current]?.id!==item.id&&x.i===state.current))||pendingIndices[0];
    state.current=next.i;
  }
  if(!wasRead && day.version===2){
    const due=state.reviewStates.find(x=>x.id===item.id)?.nextDueDay;
    if(due)toast('已记录，下次计划回顾：'+due);
  }
  render();
  scrollAppTo({top:0,behavior:'auto'});
}
function scrollToReadingCard() {
  const el=$('.reader-swipe-viewport')||$('.reader-sheet');
  if(!el)return;
  const top=el.getBoundingClientRect().top;
  if(top<55||top>window.innerHeight*.52){scrollAppTo({top:Math.max(0,currentScrollTop()+top-90),behavior:'smooth'});}
}
async function promoteTodayClassic() {
  const day=actualDaily();if(!day||day.version!==1||!state.review.enabled)return;
  const result=await promoteClassicDay(day.id);
  if(!result)return;
  const ix=state.days.findIndex(x=>x.id===day.id);if(ix>=0)state.days[ix]=result;
  state.reviewStates=await getAll('reviewStates');
  render();toast('已转为智能回顾，原清单和已读进度均已保留');
}
async function undoMarkRead() {
  const day=actualDaily();if(day?.version!==2)return;
  const item=reviewDayItems(day)[state.current];if(!item)return;
  const result=await undoReview(day.id,item.id);
  if(result.reviewState){
    state.days[state.days.findIndex(d=>d.id===day.id)]=result.day;
    const ix=state.reviewStates.findIndex(x=>x.id===item.id);
    if(ix>=0)state.reviewStates[ix]=result.reviewState;
    state.reviewLogs=state.reviewLogs.filter(x=>x.id!==`${day.id}::${encodeURIComponent(item.id)}`);
    
  }
  render();toast('已撤销这一条的回顾记录；本次需手动标记');
}
async function toggleBookFavorite(id){
  const book=state.books.find(x=>x.id===id);if(!book)return;
  const updated={...book,favorite:!book.favorite,favoriteChangedAt:Date.now()};
  await put('books',updated);
  state.books=state.books.map(x=>x.id===id?updated:x);
  render();toast(updated.favorite?'已收藏《'+short(updated.title,30)+'》':'已取消书籍收藏');
}
async function setImportance(id,level){
  const item=highlightById(id);
  if(!item||item.type!=='highlight'||!IMPORTANCE_LEVELS.includes(level))return;
  const inToday=state.tab==='today'&&state.homeMode==='today'&&reviewDayItems()[state.current]?.id===id;
  const oldIndex=state.current,oldScroll=currentScrollTop();
  const result=await setHighlightImportance(id,level,today());
  if(!result)return;
  state.highlights=state.highlights.map(h=>h.id===id?result.highlight:h);
  if(result.reviewState){
    const index=state.reviewStates.findIndex(x=>x.id===id);
    if(index>=0)state.reviewStates[index]=result.reviewState;
    else state.reviewStates.push(result.reviewState);
  }
  if(inToday&&state.tab==='today'&&state.homeMode==='today'){
    if(level==='off'){
      // Skip without creating a review log or a next due date.
      const day=actualDaily(),items=reviewDayItems(day);
      const pending=items.map((x,i)=>({id:x.id,i})).filter(x=>!(day?.readIds||[]).includes(x.id));
      state.current=(pending.find(x=>x.i>=oldIndex)||pending[0])?.i??0;
      state.reviewRevisit=false;
      render();scrollAppTo({top:0,behavior:'auto'});
      toast('已停止回顾，以后不再安排；原划线和历史保留');
      return;
    }
    await markRead();
    return;
  }
  // Free random reading advances, but must never create review logs.
  if(state.tab==='today'&&state.homeMode==='random'&&state.randomIds[state.randomIndex]===id){
    if(state.randomIndex<state.randomIds.length-1)state.randomIndex++;
    else{state.randomIds=shuffledIds(freePool());state.randomIndex=0;}
    persistFreeState();render();scrollAppTo({top:0,behavior:'auto'});
    if(level==='off')toast('已停止未来的每日回顾，原划线和历史记录保留');
    return;
  }
  render();
  scrollAppTo(0,oldScroll);
  toast(level==='off'?'已停止未来的每日回顾，原划线和历史记录保留':'已设为'+IMPORTANCE_LABELS[level]+'，从后续复习开始调整频率');
}
async function demo() {
  if(state.highlights.some(x=>x.source==='demo')) {toast('示例内容已存在');return;}
  const payload=makeDemo();await putMany('books',payload.books);await putMany('highlights',payload.highlights);
  await loadState();state.current=0;state.tab='today';render();toast('已导入示例数据。所有示例均为虚构内容。');
}
let removingDemo=false;
async function removeDemo(returnHome=false) {
  if(removingDemo)return;
  if(state.sync.busy){toast('请先完成微信读书同步，再退出示例');return;}
  if(returnHome&&!confirm('退出示例将移除虚构书籍、划线及其回顾记录；真实阅读数据、设置和 API Key 不受影响。确定退出？'))return;
  removingDemo=true;
  try {
    const [highlights,allBooks]=await Promise.all([getAll('highlights'),getAll('books')]);
    const ids=highlights.filter(x=>x.source==='demo').map(x=>x.id);
    const realBookIds=new Set(highlights.filter(x=>x.source!=='demo').map(x=>x.bookId));
    const books=allBooks.filter(x=>x.source==='demo'&&!realBookIds.has(x.id)).map(x=>x.id);
    if(!ids.length&&!books.length){toast('没有需要移除的示例数据');return;}
    await removeDemoRecords(ids,books);
    await loadState();
    if(books.includes(state.selectedBook)){state.selectedBook=null;state.bookDetailScrollY=0;state.bookDetailAnchor=null;}
    if(returnHome){
      state.modal=null;
      welcomeShown=false;
      navigate('today');
      toast(totalHighlights()?'已退出示例，真实阅读数据保持不变':'已返回欢迎页，可再次体验或连接微信读书');
    }else{render();toast('已移除示例数据及其复习状态；真实划线保持不变');}
  }catch(err){toast('退出示例失败：'+err.message);}
  finally{removingDemo=false;}
}
async function saveKeyAndTest() {
  const key=$('#key-input')?.value.trim()||'';
  const remember=$('#remember-key')?.checked||false;
  if(!/^wrk-[\w-]{6,}$/.test(key)){toast('API Key 应以 wrk- 开头，请检查输入');return;}
  setKey(key,remember);toast('密钥已在本设备保存，正在测试连接…');
  try {await apiCall(state.key,'/user/notebooks',{count:1});toast('微信读书连接成功，可以开始同步');}
  catch(err){toast('连接失败：'+short(err.message,115));}
  render();
}
async function startSync() {
  if(state.sync.busy)return;
  if(!state.key){navigate('settings');toast('请先填写并保存 API Key');return;}
  state.sync={busy:true,total:0,done:0,errors:[],message:'正在连接微信读书…'};render();
  try {
    let shelf={books:[]}; let shelfWarning='';
    try {shelf=await apiCall(state.key,'/shelf/sync');}
    catch(err){shelfWarning='书架接口失败，已尝试仅同步有笔记的书籍。';}
    state.sync.message='正在读取笔记本目录…';render();
    const notebooks=await notebookBooks(state.key,(done,total)=>{state.sync.message=`正在读取笔记本：${done}${total?' / '+total:''} 本`;updateProgress();});
    const merged=mergeRemote(state.books,state.highlights,shelf,notebooks);
    await putMany('books',merged);state.books=merged.sort((a,b)=>(b.lastRead||0)-(a.lastRead||0));
    const targets=notebooks.filter(b=>(Number(b.noteCount||0)>0||Number(b.reviewCount||0)>0));
    state.sync.total=targets.length;state.sync.done=0;
    state.sync.message=`找到 ${notebooks.length} 本有笔记的书，准备读取 ${targets.length} 本书的划线与想法…`;
    render();
    const old=new Map(state.highlights.map(item=>[item.id,item]));
    let queueIndex=0;
    const worker=async()=>{
      while(queueIndex<targets.length){
        const index=queueIndex++;const book=targets[index];
        try {
          const {items:incoming,warnings}=await bookHighlights(state.key,book);
          if(warnings.length){
            // A partial response may omit existing remote thoughts; preserve the entire previous book until a complete retry.
            state.sync.errors.push({book:book.book?.title||book.title||book.bookId,reason:warnings.join('；')+'；本书原有划线已保留，请重试同步。'});
          }else{
            const mergedHighlights=incoming.map(item=>mergeHighlightWithLocal(item,old.get(item.id)));
            await putMany('highlights',mergedHighlights);
            for(const item of mergedHighlights)old.set(item.id,item);
          }
        } catch(err){state.sync.errors.push({book:book.book?.title||book.title||book.bookId,reason:err.message});}
        state.sync.done++;state.sync.message=`正在同步第 ${state.sync.done} / ${state.sync.total} 本书…`;
        updateProgress();
      }
    };
    await Promise.all(Array.from({length:Math.min(3,targets.length)},()=>worker()));
    if(!state.sync.errors.length&&!shelfWarning)await setMeta('lastSync',new Date().toISOString());
    await loadState();
    const n=state.sync.errors.length;
    state.sync.message=`同步结束：共检查 ${targets.length} 本有笔记的书，${targets.length-n} 本完整成功，${n} 本失败或部分成功。${shelfWarning} 已保存的内容可离线查看。`;
    state.sync.busy=false;render();toast(n||shelfWarning?'同步部分完成，请查看设置并重试。':'同步成功，已更新你的阅读空间');
  }catch(err){
    state.sync.message='同步中断：'+err.message+'。之前已保存的内容仍保留。';
    state.sync.busy=false;render();toast('同步中断：'+short(err.message,90));
  }
}
if(typeof window!=='undefined' && typeof window.addEventListener==='function')window.addEventListener('buzhinote:sync-wait',event=>{
  if(!state.sync.busy)return;
  state.sync.message=`同步请求暂时受限，预计等待 ${event.detail.seconds} 秒后自动重试…`;
  updateProgress();
});
function updateProgress() {
  const status=$('#connection-status');if(status)status.textContent=state.sync.message;
  const el=$('.sync-progress>div');if(el)el.style.width=(state.sync.total?Math.round(state.sync.done/state.sync.total*100):0)+'%';
  const message=$('#sync-message');if(message)message.textContent=state.sync.message;
}
function download(content,name,type) {
  const blob=new Blob([content],{type});const url=URL.createObjectURL(blob);const link=document.createElement('a');
  link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
}
async function exportJSON(){
  try{
    const snapshot=await exportSnapshot();
    const preferences={mode:state.mode,focusBook:state.focusBook,showThoughts:state.showThoughts,
      reviewEnabled:state.review.enabled,reviewMax:state.review.maxDaily,reviewNew:state.review.newDaily,
      pausedBooks:state.review.pausedBooks,feedbackEnabled:state.feedbackEnabled,
      readingAppearance:state.reading,freeReading:freeStateSnapshot(),shelfSettings:state.shelf};
    const data=await createVerifiedBackup(snapshot,preferences);
    download(JSON.stringify(data,null,2),`BuzhiNote-完整备份-${today()}.json`,'application/json;charset=utf-8');
    // The browser cannot confirm the file's save destination or whether it was actually saved.
    state.backupExportRequestedAt=Date.now();
    await setMeta('backupExportRequestedAt',state.backupExportRequestedAt);
    if(state.tab==='settings')render();
    toast('已发起备份，请在「文件」App 中确认保存；含 SHA-256 校验，不含 API Key');
  }catch(err){toast('备份未完成：'+err.message);}
}
async function checkDataSafety(){
  try{
    state.dataSafetyReport=inspectLocalSnapshot(await exportSnapshot());
    render();
    toast(state.dataSafetyReport.warnings.length?'发现引用异常，未修改任何数据':'结构检查通过；仍请定期导出备份');
  }catch(err){toast('检查失败：'+err.message);}
}
function exportMarkdown() {
  const chunks=['# 不止划线 · 我的阅读摘录',`导出日期：${today()}`,''];
  for(const book of state.books){
    const items=state.highlights.filter(x=>x.bookId===book.id);
    if(!items.length)continue;
    chunks.push(`## ${book.title}`,book.author?`作者：${book.author}`:'','');
    for(const item of items){
      chunks.push(`> ${item.text.replace(/\n/g,'\n> ')}`);
      if(item.thought)chunks.push(`\n微信读书想法：${item.thought}`);
      if(normalizeTags(item.tags).length)chunks.push(`\n标签：${normalizeTags(item.tags).join('、')}`);
      for(const entry of reflectionTimeline(item).reverse()) chunks.push(`\n我的随想${entry.at?'（'+formatDate(entry.at)+'）':''}：${entry.text}`);
      chunks.push('');
    }
  }
  download(chunks.join('\n'),`不止划线-摘录-${today()}.md`,'text/markdown;charset=utf-8');toast('已导出 Markdown 摘录');
}
async function importJSON(file){
  if(!file)return;
  if(file.size>BACKUP_MAX_BYTES){toast('备份文件超过 50MB');return;}
  try{
    const data=JSON.parse(await file.text());
    const info=await inspectBackupFile(data); // No writes before validation.
    const c=info.counts, status=info.verified?'SHA-256 校验通过':'文件未附完整性校验值，已检查结构';
    if(!confirm(`${status}。\\n书籍 ${c.books} 本，划线 ${c.highlights} 条，复习日志 ${c.reviewLogs} 条。\\n确定合并导入？原有数据和复习进度不会被覆盖。`))return;
    const p=data.preferences||{};
    const inserted=await mergeBackup(data,{
      mode:p.mode,focus:p.focusBook,showThoughts:p.showThoughts,
      reviewEnabled:p.reviewEnabled,reviewMax:p.reviewMax,reviewNew:p.reviewNew,
      pausedBooks:p.pausedBooks,feedbackEnabled:p.feedbackEnabled,
      readingAppearance:p.readingAppearance,freeReadingState:normalizeFreeReading(p.freeReading),shelfSettings:normalizeShelfPreferences(p.shelfSettings)
    });
    await loadState();render();
    toast(`新增 ${inserted.books} 本书、${inserted.highlights} 条摘录，恢复 ${inserted.restoredLocal||0} 条随想/标签；未覆盖现有复习进度`);
  }catch(err){toast('导入失败：'+err.message);}
}
async function changeMode(mode) {if(!['balanced','random','focus'].includes(mode))return;state.mode=mode;await setMeta('mode',mode);render();toast('已保存，从下一次每日回顾生效');}
async function saveReflection(id) {
  const item=highlightById(id);if(!item)return;
  item.tags=normalizeTags(($('#tags-input')?.value||'').split(/[、,，;；\n]+/));
  const note=$('#reflection-input')?.value.trim()||'';
  if(note){
    // 旧版 reflection 作为历史的第一条保留；新想法追加，绝不覆盖。
    if(!Array.isArray(item.reflectionEntries))item.reflectionEntries=[];
    if(item.reflection && !item.reflectionEntries.length)item.reflectionEntries.push({id:'legacy-'+item.id,at:0,text:item.reflection});
    item.reflectionEntries.push({id:crypto.randomUUID?.()||('note-'+Date.now()),at:Date.now(),text:note});
  }
  await put('highlights',item);state.modal=null;render();toast(note?'新随想与标签已保存':'主题标签已保存');
}
async function downloadCalendar() {
  const time=$('#reminder-time')?.value||'21:00';
  const origin=location.origin;
  if(!origin.startsWith('https://')&&!['localhost','127.0.0.1','[::1]'].includes(location.hostname)){toast('建议在已部署的 HTTPS 网站上设置提醒');return;}
  const file=calendarICS(time,origin.startsWith('https://')?origin+'/':'');
  download(file,'不止划线-每日回顾.ics','text/calendar;charset=utf-8');toast('日历事件已生成；导入系统日历并允许日历通知后生效');
}
const filterList = (inputId,containerId,emptyId) => {
  const query=$('#'+inputId)?.value.trim().toLowerCase()||'';
  const cards=document.querySelectorAll('#'+containerId+' > [data-search]');let visible=0;
  cards.forEach(c=>{const show=(c.dataset.search||'').includes(query);c.hidden=!show;if(show)visible++;});
  const empty=$('#'+emptyId);if(empty)empty.hidden=visible>0;
};
function measureSwipe(){
  const v=$('.reader-swipe-viewport');if(!v)return;
  const t=v.querySelector('.reader-swipe-track'),cur=v.querySelector('.reader-slide.is-current');
  if(!t||!cur)return;
  const w=v.clientWidth;if(!w)return;
  if(!swipeAnimating){t.style.transition='none';t.style.transform=`translate3d(${-w}px,0,0)`;}
  v.style.height=Math.ceil(cur.offsetHeight)+'px';
}
function canSwipe(direction){
  if(state.tab!=='today'||!direction)return false;
  if(state.homeMode==='today'){
    const n=reviewDayItems().length;
    return direction===1?state.current<n-1:state.current>0;
  }
  if(state.homeMode==='random')return direction===1?state.randomIndex<state.randomIds.length-1:state.randomIndex>0;
  return false;
}
function setSwipePosition(track,left,animate=false){
  if(!track)return;
  track.style.transition=animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'transform 260ms cubic-bezier(.22,.78,.19,1)':'none';
  track.style.transform=`translate3d(${left}px,0,0)`;
}
function completeSwipe(direction){
  if(state.homeMode==='today'){
    state.current=Math.max(0,Math.min((reviewDayItems().length||1)-1,state.current+direction));
    
  } else if(state.homeMode==='random'){
    state.randomIndex=Math.max(0,Math.min(state.randomIds.length-1,state.randomIndex+direction));
    persistFreeState();
  }
  render();scrollToReadingCard();
}
function animateSwipe(direction){
  if(!canSwipe(direction)||swipeAnimating)return false;
  const viewport=$('.reader-swipe-viewport'),track=viewport?.querySelector('.reader-swipe-track');
  if(!viewport||!track){completeSwipe(direction);return true;}
  swipeAnimating=true;const gen=swipeGeneration,w=viewport.clientWidth;
  let finished=false;
  const finish=()=>{
    if(finished)return;finished=true;
    if(gen!==swipeGeneration)return;
    completeSwipe(direction);
  };
  track.addEventListener('transitionend',event=>{if(event.target===track&&event.propertyName==='transform')finish();},{once:true});
  setSwipePosition(track,-w*(1+direction),true);
  setTimeout(finish,310);
  return true;
}
function setupSwipe() {
  const root=$('#content');
  root.addEventListener('touchstart',ev=>{
    if(swipeAnimating||state.tab!=='today'||!['today','random'].includes(state.homeMode)||ev.touches.length!==1)return;
    if(ev.target.closest('button,select,input,textarea,a'))return;
    const viewport=ev.target.closest('.reader-swipe-viewport');if(!viewport)return;
    const touch=ev.touches[0];
    if(touch.clientX<18||touch.clientX>window.innerWidth-18)return; // Leave iOS edge navigation gestures to the OS.
    swipeGesture={startX:touch.clientX,startY:touch.clientY,x:touch.clientX,y:touch.clientY,start:performance.now(),dragging:false,viewport,track:viewport.querySelector('.reader-swipe-track')};
  },{passive:true});
  root.addEventListener('touchmove',ev=>{
    const g=swipeGesture;if(!g||ev.touches.length!==1)return;
    const touch=ev.touches[0],dx=touch.clientX-g.startX,dy=touch.clientY-g.startY;
    g.x=touch.clientX;g.y=touch.clientY;
    if(!g.dragging){
      if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)*1.1){swipeGesture=null;return;}
      if(Math.abs(dx)>9&&Math.abs(dx)>Math.abs(dy)*1.2)g.dragging=true;
    }
    if(!g.dragging)return;
    ev.preventDefault();
    const direction=dx<0?1:-1,w=g.viewport.clientWidth;
    const adjusted=rubberBand(dx,canSwipe(direction));
    setSwipePosition(g.track,-w+adjusted,false);
  },{passive:false});
  root.addEventListener('touchend',ev=>{
    const g=swipeGesture;swipeGesture=null;if(!g?.dragging)return;
    const t=ev.changedTouches[0];if(!t)return;
    const dx=t.clientX-g.startX,dy=t.clientY-g.startY,elapsed=Math.max(1,performance.now()-g.start);
    const direction=swipeDirection(dx,dy,elapsed,g.viewport.clientWidth,canSwipe(-1),canSwipe(1));
    if(direction){animateSwipe(direction);}else setSwipePosition(g.track,-g.viewport.clientWidth,true);
  },{passive:true});
  root.addEventListener('touchcancel',()=>{
    const g=swipeGesture;swipeGesture=null;if(g?.dragging)setSwipePosition(g.track,-g.viewport.clientWidth,true);
  },{passive:true});
}
function setupBookEdgeBack(){
  const root=$('#content');
  if(!root)return;
  root.addEventListener('touchstart',ev=>{
    bookEdgeGesture=null;
    if(state.tab!=='books'||!state.selectedBook||state.modal||ev.touches.length!==1)return;
    if(ev.target.closest?.('input,textarea,select,[contenteditable="true"],.modal-shade'))return;
    const touch=ev.touches[0];
    if(touch.clientX<0||touch.clientX>36)return;
    bookEdgeGesture={startX:touch.clientX,startY:touch.clientY,start:performance.now(),dragging:false};
  },{passive:true});
  root.addEventListener('touchmove',ev=>{
    const g=bookEdgeGesture;if(!g||ev.touches.length!==1)return;
    const t=ev.touches[0],dx=t.clientX-g.startX,dy=t.clientY-g.startY;
    if(Math.abs(dy)>14&&Math.abs(dy)>Math.abs(dx)){bookEdgeGesture=null;return;}
    if(dx>12&&dx>Math.abs(dy)*1.5){g.dragging=true;ev.preventDefault();}
  },{passive:false});
  root.addEventListener('touchend',ev=>{
    const g=bookEdgeGesture;bookEdgeGesture=null;
    if(!g?.dragging||state.tab!=='books'||!state.selectedBook)return;
    const t=ev.changedTouches?.[0];if(!t)return;
    if(shouldReturnToShelfFromEdge({
      startX:g.startX,startY:g.startY,endX:t.clientX,endY:t.clientY,
      elapsed:performance.now()-g.start,viewportWidth:window.innerWidth
    }))backToBookShelf();
  },{passive:true});
  root.addEventListener('touchcancel',()=>{bookEdgeGesture=null;},{passive:true});
}

document.addEventListener('click',async e=>{
  if(state.mobileMenu&&!e.target.closest('#mobile-more-menu,[data-action="mobile-more"]')){
    state.mobileMenu=false;const menu=$('#mobile-more-menu');if(menu)menu.hidden=true;document.querySelector('.home-tabs-layout')?.classList.remove('menu-open');const more=$('[data-action="mobile-more"]');if(more)more.setAttribute('aria-expanded','false');
  }
  const btn=e.target.closest('[data-action],[data-tab]');if(!btn)return;
  if(btn.dataset.tab){if(btn.dataset.tab==='insights')state.insightSection='';navigate(btn.dataset.tab);return;}
  const action=btn.dataset.action,id=btn.dataset.id;
  if(action==='close-modal-backdrop'){if(e.target===btn){state.modal=null;renderModal();}return;}
  switch(action){
    case 'mobile-more':state.mobileMenu=!state.mobileMenu;const menu=$('#mobile-more-menu');if(menu)menu.hidden=!state.mobileMenu;btn.closest('.home-tabs-layout')?.classList.toggle('menu-open',state.mobileMenu);btn.setAttribute('aria-expanded',String(state.mobileMenu));break;
    case 'mobile-sync':state.mobileMenu=false;if(state.key)await startSync();else navigate('settings');break;
    case 'reading-density':if(['comfortable','compact'].includes(btn.dataset.value))await saveReading({density:btn.dataset.value});break;
    case 'reading-font':if(READING_FONTS.includes(btn.dataset.value))await saveReading({font:btn.dataset.value});break;
    case 'go-settings':navigate('settings');break;
    case 'toggle-reading-panel':state.readingPanel=!state.readingPanel;render();break;
    case 'reading-theme':if(READING_THEMES.includes(btn.dataset.value))await saveReading({theme:btn.dataset.value});break;
    case 'appearance-mode':if(APPEARANCE_MODES.includes(btn.dataset.value))await saveReading({appearanceMode:btn.dataset.value});break;
    
    case 'promote-classic':await promoteTodayClassic();break;
    case 'update-now':await applyAvailableUpdate();break;
    case 'update-later':state.updateDismissed=true;renderUpdateBanner();break;
    case 'home-mode':await chooseHomeMode(btn.dataset.mode);break;
    case 'review-revisit':state.reviewRevisit=true;render();break;
    case 'random-next':if(state.randomIndex<state.randomIds.length-1){animateSwipe(1);}else{state.randomIds=shuffledIds(freePool());state.randomIndex=0;persistFreeState();render();}break;
    case 'random-prev':animateSwipe(-1);break;
    case 'random-shuffle':state.randomIds=shuffledIds(freePool());state.randomIndex=0;persistFreeState();render();break;
    case 'explore-more':state.exploreLimit+=30;$('#home-all-results').innerHTML=exploreAllResults();persistFreeState();break;
    case 'go-today':navigate('today');break;
    case 'go-books':navigate('books');break;
    case 'go-insights':state.insightSection='';navigate('insights');break;
    case 'insight-period':state.insightPeriod=validPeriod(btn.dataset.value);render();await loadReadingStats();break;
    case 'insight-refresh':await loadReadingStats(true);break;
    case 'insight-section':state.insightSection=btn.dataset.value||'';state.insightLimit=30;navigate('insights');break;
    case 'insight-more':state.insightLimit+=30;render();break;
    case 'go-history':navigate('history');break;
    case 'go-topics':navigate('topics');break;
    case 'open-topic':state.selectedTag=btn.dataset.tag||'';navigate('topics');break;
    case 'pick-topic':state.selectedTag=btn.dataset.tag||'';render();break;
    case 'share-quote':await shareQuote(id);break;
    case 'set-importance':await setImportance(id,btn.dataset.value);break;
    case 'back-books':backToBookShelf();break;
    case 'book-scroll-top':scrollBookToTop();break;
    case 'open-book':openBookDetail(id);break;
    case 'toggle-book-favorite':await toggleBookFavorite(id);break;
    case 'add-demo':await demo();break;
    case 'prev-card':animateSwipe(-1);break;
    case 'next-card':animateSwipe(1);break;
    case 'go-card':state.current=Number(btn.dataset.index)||0;render();scrollToReadingCard();break;
    case 'mark-read':await markRead();break;
    case 'undo-read':await undoMarkRead();break;
    case 'toggle-pause-book':{const paused=new Set(state.review.pausedBooks);if(paused.has(id))paused.delete(id);else paused.add(id);state.review.pausedBooks=[...paused];await setMeta('pausedBooks',state.review.pausedBooks);render();toast('已保存，将从下一次生成每日清单时生效');break;}
    case 'toggle-priority':await setImportance(id,importanceOf(highlightById(id))==='high'?'normal':'high');break;
    case 'open-review-detail':if(highlightById(id)?.type==='highlight'){state.modal={id,kind:'review'};renderModal();}break;
    case 'book-random':if(state.books.some(x=>x.id===id)){navigate('today');state.freeBook=id;state.randomImportance='';state.explorePriority=false;state.randomIds=[];state.randomIndex=0;await chooseHomeMode('random');}break;
    case 'book-review-core':state.bookReviewGrade='core';render();break;
    case 'book-review-reset':state.bookReviewGrade='';render();break;
    case 'open-note':state.modal={id};renderModal();break;
    case 'close-modal':state.modal=null;renderModal();break;
    case 'save-reflection':await saveReflection(id);break;
    case 'toggle-key':{const input=$('#key-input');input.type=input.type==='password'?'text':'password';btn.textContent=input.type==='password'?'显示':'隐藏';break;}
    case 'save-key':await saveKeyAndTest();break;
    case 'start-sync':await startSync();break;
    case 'clear-key':setKey('',false);render();toast('已清除本机保存的 API Key');break;
    case 'set-mode':await changeMode(btn.dataset.mode);break;
    case 'download-calendar':await downloadCalendar();break;
    case 'copy-link':await navigator.clipboard.writeText(location.origin+'/');toast('已复制网址');break;
    case 'export-json':await exportJSON();break;
    case 'check-data-safety':await checkDataSafety();break;
    case 'export-md':exportMarkdown();break;
    case 'import-json':$('#json-upload')?.click();break;
    case 'exit-demo':await removeDemo(true);break;
    case 'remove-demo':await removeDemo();break;
    case 'erase-data':if(confirm('确认清空当前设备的所有书籍、划线和回顾记录？请先导出备份。')){await clearAll();await loadState();render();toast('本机阅读数据已清空（API Key 未清除）');}break;
  }
});
document.addEventListener('input',e=>{
  if(e.target.id==='reading-font-size'){state.reading=normalizeReadingSettings({...state.reading,fontSize:e.target.value});applyReadingAppearance();const o=$('#reading-size-output');if(o)o.textContent=state.reading.fontSize+'px';}
  if(e.target.id==='reading-line-height'){state.reading=normalizeReadingSettings({...state.reading,lineHeight:e.target.value});applyReadingAppearance();const o=$('#reading-line-output');if(o)o.textContent=state.reading.lineHeight.toFixed(2);}
  if(e.target.id==='home-search'){state.exploreQuery=e.target.value;state.exploreLimit=30;state.allScrollY=0;$('#home-all-results').innerHTML=exploreAllResults();clearTimeout(freeSearchTimer);freeSearchTimer=setTimeout(()=>persistFreeState(),320);}
  if(e.target.id==='book-search'){state.bookQuery=e.target.value;filterList('book-search','book-grid','book-search-empty');}
  if(e.target.id==='highlight-search')filterBookHighlights();
  if(e.target.id==='topic-search')filterList('topic-search','topic-list','topic-search-empty');
});
document.addEventListener('change',async e=>{
  if(e.target.id==='shelf-sort'){
    state.shelf=normalizeShelfPreferences({...state.shelf,sort:e.target.value});
    await setMeta('shelfSettings',state.shelf);render();return;
  }
  if(e.target.id==='shelf-favorites-only'){
    state.shelf=normalizeShelfPreferences({...state.shelf,favoritesOnly:e.target.checked});
    await setMeta('shelfSettings',state.shelf);render();return;
  }
  if(e.target.id==='home-sort'){state.exploreSort=e.target.value;resetFreeFilter();}
  if(e.target.id==='home-priority'){state.explorePriority=e.target.checked;state.randomIds=[];state.randomIndex=0;render();scrollAppTo({top:0,behavior:'auto'});await persistFreeState();}
  if(e.target.id==='free-book'){state.freeBook=e.target.value;resetFreeFilter();}
  if(e.target.id==='free-importance'){
    const grade=normalizeImportanceFilter(e.target.value);
    if(state.homeMode==='all'){
      state.allImportance=grade;state.exploreLimit=30;state.allScrollY=0;
    }else if(state.homeMode==='random'){
      state.randomImportance=grade;state.randomIds=[];state.randomIndex=0;
    }
    render();scrollAppTo({top:0,behavior:'auto'});await persistFreeState();
  }
  if(e.target.id==='card-jump'){state.current=Math.max(0,Number(e.target.value)||0);render();scrollToReadingCard();}
  if(e.target.id==='reading-font-size'||e.target.id==='reading-line-height'){state.reading=normalizeReadingSettings({...state.reading,[e.target.id==='reading-font-size'?'fontSize':'lineHeight']:e.target.value});applyReadingAppearance();await setMeta('readingAppearance',state.reading);}
  if(e.target.id==='json-upload'){await importJSON(e.target.files?.[0]);e.target.value='';}
  if(e.target.dataset?.importanceId){await setImportance(e.target.dataset.importanceId,e.target.value);return;}
  if(e.target.id==='highlight-sort'){state.sort=e.target.value;await setMeta('sort',state.sort);render();}
  if(e.target.id==='chapter-filter')filterBookHighlights();
  if(e.target.id==='book-review-grade'){state.bookReviewGrade=normalizeImportanceFilter(e.target.value);render();}
  if(e.target.id==='show-thoughts'){state.showThoughts=e.target.checked;await setMeta('showThoughts',state.showThoughts);render();}
  if(e.target.id==='focus-book'){state.focusBook=e.target.value;await setMeta('focus',state.focusBook);toast('已保存专注书籍，明日生效');}
  if(e.target.id==='review-enabled'){state.review.enabled=e.target.checked;await setMeta('reviewEnabled',state.review.enabled);render();toast('已保存，将从下一次生成每日清单时生效');}
  if(e.target.id==='review-max'||e.target.id==='review-new'){
    const val=e.target.value.trim();
    if(!/^\d+$/.test(val)){toast('请输入整数');render();return;}
    const current=state.review;
    const next=normalizeReviewSettings({...current,[e.target.id==='review-max'?'maxDaily':'newDaily']:Number(val)});
    state.review=next;
    await Promise.all([setMeta('reviewMax',next.maxDaily),setMeta('reviewNew',next.newDaily)]);
    render();toast('已保存，从下一次每日清单开始生效');
  }
});
$('#header-sync').addEventListener('click',()=>state.key?startSync():navigate('settings'));
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&state.modal){state.modal=null;renderModal();}
  if(state.tab==='today'&&!state.modal&&!['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)){
    if(['today','random'].includes(state.homeMode)){
      if(e.key==='ArrowRight')animateSwipe(1);
      if(e.key==='ArrowLeft')animateSwipe(-1);
    }
  }
});
async function checkNewDay(){if(state.highlights.length&&(!actualDaily()||state.shownDay!==today())){await ensureDaily();state.shownDay=today();state.current=0;state.reviewRevisit=false;render();}}
window.addEventListener('focus',()=>{checkNewDay();checkForUpdate();});
const updateCheckInterval=setInterval(()=>{if(!document.hidden)checkForUpdate();},20*60*1000);
updateCheckInterval.unref?.();
// Scrolling never completes a quote. Only explicit actions can do that.
// 顶部初始不叠加状态栏遮罩；滚动离开顶部后保护系统状态区域。
const systemColors=window.matchMedia?.('(prefers-color-scheme: dark)');
systemColors?.addEventListener?.('change',()=>{if(state.reading.appearanceMode==='system'){applyReadingAppearance();if(state.readingPanel||state.tab==='settings')render();}});
window.addEventListener('resize',()=>syncMobileDock(),{passive:true});
document.addEventListener('focusin',()=>syncMobileDock(),{passive:true});
document.addEventListener('focusout',()=>requestAnimationFrame(()=>syncMobileDock()),{passive:true});
window.addEventListener('resize',measureSwipe,{passive:true});
window.visualViewport?.addEventListener('resize',positionModalWithinViewport,{passive:true});
window.visualViewport?.addEventListener('scroll',positionModalWithinViewport,{passive:true});
document.addEventListener('focusin',event=>{
  if(event.target?.id!=='reflection-input')return;
  const modal=event.target.closest?.('.note-editor');
  if(!modal)return;
  modal.querySelectorAll('.note-source[open],.note-history[open]').forEach(details=>{details.open=false;});
  if(typeof requestAnimationFrame==='function')requestAnimationFrame(keepNoteFieldVisible);
});
window.addEventListener('pagehide',()=>{if(state.homeMode==='all')persistFreeState();});
if(document.fonts?.ready)document.fonts.ready.then(measureSwipe).catch(()=>{});
onAppScroll(syncBookScrollTop);
onAppScroll(()=>{
  if(state.tab!=='today'||state.homeMode!=='all'||state.modal)return;
  state.allScrollY=Math.max(0,Math.round(currentScrollTop()));
  clearTimeout(allScrollTimer);allScrollTimer=setTimeout(()=>persistFreeState(),450);
});

document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkNewDay().catch(()=>{});else{if(state.homeMode==='all')persistFreeState();}});
document.addEventListener('error',event=>{if(event.target instanceof HTMLImageElement&&event.target.closest('.book-cover'))event.target.remove();},true);
(async()=>{
  try{await loadState();render();setupSwipe();setupBookEdgeBack();}
  catch(err){$('#content').innerHTML=`<div class="empty"><h3>无法读取本地存储</h3><p>${h(err.message)}</p><p>请在普通浏览器窗口打开，不要使用禁止本地存储的隐私模式。</p></div>`;}
  if('serviceWorker' in navigator && (location.protocol==='https:'||['localhost','127.0.0.1','[::1]'].includes(location.hostname))) {
    navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).then(reg=>{
      swRegistration=reg;
      handleNewWorker(reg);
      reg.addEventListener('updatefound',()=>{const w=reg.installing;w?.addEventListener('statechange',()=>{if(w.state==='installed')handleNewWorker(reg);});});
      checkForUpdate();
    }).catch(()=>{});
  }
})();

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const read=path=>readFile(new URL('../public/'+path,import.meta.url),'utf8');

function scrollHarness(app,{mobile=true,standalone=true}={}){
  const start=app.indexOf('function appScrollRoot(){');
  const end=app.indexOf('const today = ()',start);
  assert.ok(start>0&&end>start,'Could not isolate app scroll helpers');
  const listeners={window:[],column:[]}, calls=[];
  const column={
    scrollTop:160,
    scrollTo(...args){calls.push(['column',...args]);this.scrollTop=typeof args[0]==='number'?args[1]:args[0].top;},
    addEventListener(type,fn){listeners.column.push({type,fn});}
  };
  const win={
    navigator:{standalone},
    innerWidth:mobile?390:1200,
    scrollY:43,
    matchMedia(query){
      if(query==='(display-mode: standalone)')return {matches:standalone};
      if(query==='(max-width: 740px)')return {matches:mobile};
      return {matches:false};
    },
    scrollTo(...args){calls.push(['window',...args]);this.scrollY=typeof args[0]==='number'?args[1]:args[0].top;},
    addEventListener(type,fn){listeners.window.push({type,fn});}
  };
  const context={window:win,$:selector=>selector==='.main-column'?column:null};
  const api=runInNewContext(app.slice(start,end)+'\n({appScrollRoot,currentScrollTop,scrollAppTo,onAppScroll})',context);
  return {api,column,win,calls,listeners};
}

test('standalone iPhone scrolls only its inner column, retaining reading position and events',async()=>{
  const app=await read('app.js');
  const h=scrollHarness(app);
  assert.equal(h.api.appScrollRoot(),h.column);
  assert.equal(h.api.currentScrollTop(),160);
  h.api.scrollAppTo({top:298,behavior:'auto'});
  assert.equal(h.column.scrollTop,298);
  assert.deepEqual(h.calls.map(c=>c[0]),['column']);
  let observed=0;
  h.api.onAppScroll(()=>observed++);
  assert.equal(h.listeners.column[0].type,'scroll');
  assert.equal(h.listeners.window[0].type,'scroll');
  h.listeners.column[0].fn();
  assert.equal(observed,1);
  assert.equal(h.api.currentScrollTop(),298);
});

test('ordinary Safari and desktop keep native window scrolling',async()=>{
  const app=await read('app.js');
  for(const config of [{mobile:true,standalone:false},{mobile:false,standalone:true}]){
    const h=scrollHarness(app,config);
    assert.equal(h.api.appScrollRoot(),h.win);
    assert.equal(h.api.currentScrollTop(),43);
    h.api.scrollAppTo(0,84);
    assert.equal(h.win.scrollY,84);
    assert.equal(h.calls[0][0],'window');
  }
});

test('all page scroll paths and modal locks use the shared scroll abstraction',async()=>{
  const app=await read('app.js');
  assert.doesNotMatch(app,/window\.scrollTo\(/);
  assert.match(app,/function restoreAllScroll\(\)/);
  assert.doesNotMatch(app,/syncStatusShield/);
  assert.match(app,/window\.addEventListener\('scroll',callback/);
  assert.match(app,/\$\('\.main-column'\)\?\.addEventListener\?\.\('scroll',callback/);
  assert.match(app,/if\(appScrollRoot\(\)===window\)document\.body\.style\.top/);
  assert.match(app,/function currentScrollTop\(\)/);
  assert.match(app,/state\.allScrollY=Math\.max\(0,Math\.round\(currentScrollTop\(\)\)\)/);
  assert.match(app,/scrollAppTo\(\{top:state\.allScrollY/);
});

test('iPhone installed shell locks root pixels and leaves dock fixed outside its scroller',async()=>{
  const [css,html,db,sw,version]=await Promise.all(
    ['styles.css','index.html','db.js','sw.js','version.json'].map(read)
  );
  const patch=css.slice(css.lastIndexOf('/* V4.6.3'));
 // The V4.6.3 root-locking CSS remains in place; V4.7.0 only changes the
 // scroll viewport's upper boundary and removes the visual shield.
  assert.match(patch,/@media\s*\(max-width:740px\) and \(display-mode:standalone\)/);
  assert.match(patch,/html,body\s*\{[\s\S]*?overflow:hidden/);
  assert.match(patch,/\.shell\s*\{[\s\S]*?height:100lvh/);
  assert.match(patch,/\.main-column\s*\{[\s\S]*?overflow-y:auto/);
  assert.match(patch,/scroll-padding-bottom:calc\(150px \+ env\(safe-area-inset-bottom\)\)/);
  assert.match(patch,/#content,body\.home-reading #content\s*\{[\s\S]*?padding-bottom:calc\(215px/);
  assert.match(css,/#ios-status-shield\{display:none!important\}/);
  assert.match(patch,/body\.modal-open \.main-column\s*\{[\s\S]*?overflow-y:hidden!important/);
  assert.match(html,/<nav class="bottom-nav"/);
  assert.ok(html.indexOf('<nav class="bottom-nav"')>html.indexOf('</div>\n  </div>\n  <nav'), 'Dock remains outside the content shell');
  assert.equal(JSON.parse(version).version,'1.0.0');
  assert.match(sw,/shiguang-static-v1\.0\.0/);
  assert.match(sw,/FONT_CACHE = 'shiguang-fonts-v2'/);
  assert.match(db,/const DB_NAME = 'shiguang-v1'/);
  assert.match(db,/const VERSION = 2/);
});

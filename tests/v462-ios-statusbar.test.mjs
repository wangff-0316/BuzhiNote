import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const file=path=>readFile(new URL('../public/'+path,import.meta.url),'utf8');
function simulateBoot(script,prefs,systemDark){
  const content={};
  const elements={
    'meta[name="theme-color"]':{setAttribute(key,value){content.themeColor=value;}},
    'meta[name="apple-mobile-web-app-status-bar-style"]':{setAttribute(key,value){content.appleStatus=value;}},
  };
  const doc={
    documentElement:{dataset:{},style:{}},
    querySelector(key){return elements[key]||null;}
  };
  const context={
    localStorage:{getItem(key){assert.equal(key,'shiguang-appearance-boot');return prefs===null?null:JSON.stringify(prefs);}},
    window:{matchMedia(query){assert.equal(query,'(prefers-color-scheme: dark)');return {matches:systemDark};}},
    document:doc
  };
  runInNewContext(script,context);
  return {...content,theme:doc.documentElement.dataset.readTheme,colorScheme:doc.documentElement.style.colorScheme};
}

test('early PWA boot chooses native dark status bar for forced night appearance',async()=>{
  const html=await file('index.html');
  const script=await file('appearance-boot.js');
  assert.ok(script,'Missing pre-CSS chrome bootstrap');
  assert.match(html,/<script src="\/appearance-boot\.js"><\/script>/);
  assert.ok(html.indexOf('<script src="/appearance-boot.js">')<html.indexOf('<link rel="stylesheet"'), 'Bootstrap must run before styles');
  const dark=simulateBoot(script,{appearanceMode:'dark',theme:'paper'},false);
  assert.equal(dark.appleStatus,'black');
  assert.equal(dark.themeColor,'#000000');
  assert.equal(dark.theme,'dark');
  assert.equal(dark.colorScheme,'dark');

  const light=simulateBoot(script,{appearanceMode:'light',theme:'sage'},true);
  assert.equal(light.appleStatus,'default');
  assert.equal(light.themeColor,'#F2EFE7');
  assert.equal(light.theme,'paper');
  assert.equal(light.colorScheme,'light');

  const follows=simulateBoot(script,{appearanceMode:'system',theme:'paper'},true);
  assert.equal(follows.appleStatus,'black');
  assert.equal(simulateBoot(script,null,false).appleStatus,'default');
});

test('runtime appearance changes update status chrome and preserve local data storage',async()=>{
  const [app,css,sw,version,db,html]=await Promise.all([
    file('app.js'),file('styles.css'),file('sw.js'),
    file('version.json'),file('db.js'),file('index.html')
  ]);
  assert.match(app,/const isDark=document\.documentElement\.dataset\.readTheme==='dark'/);
  assert.match(app,/apple-mobile-web-app-status-bar-style/);
  assert.match(app,/isDark\?'black':'default'/);
  assert.match(app,/localStorage\.setItem\('shiguang-appearance-boot'/);
  assert.match(app,/JSON\.stringify\(\{appearanceMode:r\.appearanceMode,theme:r\.theme\}\)/);
  assert.match(css,/#ios-status-shield\{display:none!important\}/);
  assert.match(css,/background-color:#151b18/);
  assert.match(html,/apple-mobile-web-app-status-bar-style" content="default"/);
  assert.doesNotMatch(html,/black-translucent/);
  assert.match(sw,/shiguang-static-v1\.0\.0/);
  assert.match(sw,/FONT_CACHE = 'shiguang-fonts-v2'/);
  assert.equal(JSON.parse(version).version,'1.0.0');
  assert.match(db,/const DB_NAME = 'shiguang-v1'/);
  assert.match(db,/const VERSION = 2/);
});

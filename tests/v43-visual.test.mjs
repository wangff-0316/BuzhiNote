import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {normalizeReadingSettings} from '../public/reading.js';

const asset=name=>readFile(new URL(`../public/${name}`,import.meta.url),'utf8');

test('legacy glass preference remains compatible with the redesigned glassmorphism theme',async()=>{
  const [app,css,reading]=await Promise.all([asset('app.js'),asset('styles.css'),asset('reading.js')]);
  assert.equal(normalizeReadingSettings().theme,'paper');
  assert.equal(normalizeReadingSettings({theme:'glass'}).theme,'glass');
  assert.match(reading,/['"]glass['"]/);
  assert.match(app,/\['glass','玻璃拟态','冰蓝 · 通透'\]/);
  assert.match(css,/:root\[data-read-theme="glass"\]/);
  assert.match(css,/:root\[data-read-theme="dark"\] \.quote-card/);
});

test('app identity and IndexedDB data remain unchanged while icon URLs are updated',async()=>{
  const [manifest,html,sw,db,version]=await Promise.all([
    asset('manifest.webmanifest'),asset('index.html'),asset('sw.js'),asset('db.js'),asset('version.json')
  ]);
  const p=JSON.parse(manifest);
  assert.equal(p.id,'/');
  assert.equal(p.start_url,'/');
  assert.equal(p.scope,'/');
  assert.equal(p.icons.length,2);
  assert.ok(p.icons.every(icon=>icon.src.includes('buzhinote-')));
  assert.match(html,/apple-touch-icon" href="\/icons\/buzhinote-192\.png"/);
  assert.match(sw,/buzhinote-192\.png/);
  assert.match(sw,/buzhinote-512\.png/);
  assert.match(db,/const DB_NAME = 'shiguang-v1'/);
  assert.match(db,/const VERSION = 2/);
  assert.equal(JSON.parse(version).version,'1.0.0');
  for(const icon of p.icons){
    const bytes=await readFile(new URL(`../public${icon.src}`,import.meta.url));
    assert.equal(bytes.readUInt32BE(0),0x89504e47);
  }
});

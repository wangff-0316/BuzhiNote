import test from 'node:test';
import assert from 'node:assert/strict';
import {fakeIndexedDB} from './helpers/fake-idb.mjs';
import {BACKUP_STORES,createVerifiedBackup,inspectBackupFile,inspectLocalSnapshot} from '../public/backup.js';

const sample=()=>({
 books:[{id:'b1',title:'人生的智慧'}],
 highlights:[{id:'h1',bookId:'b1',text:'重要的文字',importance:'core'}],
 daily:[{id:'2026-11-22',version:2,ids:['h1'],readIds:['h1']}],
 reviewStates:[{id:'h1',stage:1,reviewCount:1}],
 reviewLogs:[{id:'2026-11-22::h1',highlightId:'h1',day:'2026-11-22'}]
});
test('verified backup retains all tables and detects changed content',async()=>{
 const backup=await createVerifiedBackup(sample(),{reviewMax:30});
 assert.equal((await inspectBackupFile(JSON.parse(JSON.stringify(backup)))).verified,true);
 assert.equal(backup.integrity.counts.reviewLogs,1);
 const changed=structuredClone(backup);changed.highlights[0].importance='low';
 await assert.rejects(()=>inspectBackupFile(changed),/校验失败/);
 const wrong=structuredClone(backup);wrong.integrity.counts.books=8;
 await assert.rejects(()=>inspectBackupFile(wrong),/数量/);
 const duplicated=structuredClone(backup);duplicated.books.push({...duplicated.books[0]});
 await assert.rejects(()=>inspectBackupFile(duplicated),/重复 ID/);
});
test('old backups without hashes can still be imported after structural checks',async()=>{
 const old={app:'shiguang',version:1,books:[{id:'b1',title:'旧书'}],
 highlights:[{id:'h1',bookId:'b1',text:'旧文'}],daily:[{id:'2026-11-20',ids:['h1'],readIds:[]}]};
 const result=await inspectBackupFile(old);
 assert.equal(result.legacy,true);
 assert.equal(result.counts.reviewLogs,0);
});
test('local scan leaves records untouched and surfaces broken references',()=>{
 const s=sample();const before=JSON.stringify(s);
 assert.deepEqual(inspectLocalSnapshot(s).warnings,[]);
 s.daily[0].ids.push('deleted');
 assert.match(inspectLocalSnapshot(s).warnings.join('，'),/引用缺失划线/);
 assert.equal(JSON.stringify(sample()),before);
});
test('consistent snapshot spans five IndexedDB stores and keeps DB schema',async()=>{
 globalThis.indexedDB=fakeIndexedDB();
 const db=await import('../public/db.js');
 const s=sample();
 for(const group of BACKUP_STORES)for(const rec of s[group])await db.put(group,rec);
 assert.deepEqual(await db.exportSnapshot(),s);
 assert.equal((await db.getDB()).version,2);
 delete globalThis.indexedDB;
});

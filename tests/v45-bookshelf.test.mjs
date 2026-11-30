import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {fakeIndexedDB} from './helpers/fake-idb.mjs';
import {normalizeShelfPreferences,sortShelfBooks} from '../public/bookshelf.js';
import {mapBook} from '../public/core.js';
import {mergeRemote} from '../public/weread.js';
import {createVerifiedBackup,inspectBackupFile} from '../public/backup.js';
const books=[
 {id:'a',title:'读书 A',lastRead:9,addedAt:0,favorite:true},
 {id:'b',title:'读书 B',lastRead:3,addedAt:40,favorite:false},
 {id:'c',title:'读书 C',lastRead:6,addedAt:20,favorite:true},
 {id:'d',title:'读书 D',lastRead:2,addedAt:0,favorite:false}
];
const lines=[
 {id:'a1',bookId:'a',type:'highlight'},
 {id:'c1',bookId:'c',type:'highlight'},
 {id:'c2',bookId:'c',type:'highlight'},
 {id:'c3',bookId:'c',type:'thought'},
 {id:'b1',bookId:'b',type:'highlight'}
];
test('bookshelf sorting handles all requested orderings and unknown historical dates',()=>{
 assert.deepEqual(sortShelfBooks(books,lines,{sort:'count'}).map(x=>x.id),['c','a','b','d']);
 assert.deepEqual(sortShelfBooks(books,lines,{sort:'recent'}).map(x=>x.id),['a','c','b','d']);
 assert.deepEqual(sortShelfBooks(books,lines,{sort:'added-new'}).map(x=>x.id),['b','c','a','d']);
 assert.deepEqual(sortShelfBooks(books,lines,{sort:'added-old'}).map(x=>x.id),['c','b','a','d']);
 assert.equal(sortShelfBooks(books,lines,{sort:'added-old'})[2].addedAt,0);
 assert.deepEqual(sortShelfBooks(books,lines,{favoritesOnly:true,sort:'count'}).map(x=>x.id),['c','a']);
 assert.deepEqual(normalizeShelfPreferences({sort:'invalid',favoritesOnly:1}),{sort:'recent',favoritesOnly:false});
});
test('WeRead sync never overwrites local book stars or historical first-sync date',()=>{
 const old={id:'same',title:'旧标题',favorite:true,favoriteChangedAt:314,addedAt:1234};
 const merged=mergeRemote([old],[],{books:[{bookId:'same',book:{title:'新标题'}}]},[]);
 assert.equal(merged.length,1);
 assert.equal(merged[0].favorite,true);
 assert.equal(merged[0].favoriteChangedAt,314);
 assert.equal(merged[0].addedAt,1234);
 assert.equal(merged[0].title,'新标题');
});
test('backup merge restores untouched book stars, but protects explicit unfavorites',async()=>{
 globalThis.indexedDB=fakeIndexedDB();
 const db=await import('../public/db.js');
 await db.put('books',{id:'a',title:'A current',favorite:false,favoriteChangedAt:12});
 await db.put('books',{id:'b',title:'B current',favorite:false,favoriteChangedAt:0});
 const imported={books:[
  {id:'a',title:'A stale',favorite:true,favoriteChangedAt:4},
  {id:'b',title:'B stale',favorite:true,favoriteChangedAt:5,addedAt:99}],
  highlights:[],daily:[]};
 const result=await db.mergeBackup(imported);
 assert.equal(result.restoredBooks,1);
 assert.equal((await db.get('books','a')).favorite,false);
 assert.equal((await db.get('books','a')).title,'A current');
 assert.equal((await db.get('books','b')).favorite,true);
 assert.equal((await db.get('books','b')).addedAt,99);
 const again=await db.mergeBackup(imported);
 assert.equal(again.restoredBooks,0);
 delete globalThis.indexedDB;
});
test('backup includes book favorites and bookshelf preferences',async()=>{
 const item={id:'a',title:'重要书籍',favorite:true,favoriteChangedAt:99,addedAt:123};
 const payload=await createVerifiedBackup({books:[item],highlights:[],daily:[],reviewStates:[],reviewLogs:[]},{shelfSettings:{sort:'count',favoritesOnly:true}});
 assert.equal((await inspectBackupFile(payload)).verified,true);
 assert.equal(payload.books[0].favorite,true);
 assert.equal(payload.preferences.shelfSettings.sort,'count');
});
test('book open and star are independent accessible click targets',async()=>{
 const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');
 const css=await readFile(new URL('../public/styles.css',import.meta.url),'utf8');
 const sw=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');
 assert.match(app,/class="book-card-open"/);
 assert.match(app,/class="book-favorite-toggle/);
 assert.match(app,/data-action="toggle-book-favorite"/);
 assert.match(app,/id="shelf-favorites-only"/);
 assert.match(app,/id="shelf-sort"/);
 assert.match(app,/setMeta\('shelfSettings'/);
 assert.match(css,/\.book-favorite-toggle\{position:absolute/);
 assert.match(sw,/\/bookshelf\.js/);
});

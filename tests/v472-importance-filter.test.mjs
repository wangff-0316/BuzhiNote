import test from 'node:test';
import assert from 'node:assert/strict';
import {allHighlights,normalizeFreeReading,IMPORTANCE_FILTERS} from '../public/explore.js';

const items=[
  ...['low','normal','high','core','off'].map(importance=>({id:importance,importance,type:'highlight',text:'文字',bookId:'a',favorite:true})),
  {id:'unset',type:'highlight',text:'文字',bookId:'a'},
  {id:'legacy',type:'highlight',text:'文字',bookId:'b',priority:true},
  {id:'other',type:'highlight',text:'另一段',bookId:'b',importance:'off'},
  {id:'thought',type:'thought',text:'想法',bookId:'a',importance:'off'}
];
const ids=opts=>allHighlights(items,[],opts).map(x=>x.id).sort();
test('all seven filter choices respect actual assigned importance, including stopped and unset',()=>{
  assert.deepEqual(IMPORTANCE_FILTERS,['unset','low','normal','high','core','off']);
  for(const grade of ['unset','low','normal','core'])assert.deepEqual(ids({importance:grade}),[grade]);
  assert.deepEqual(ids({importance:'high'}),['high','legacy']);
  assert.deepEqual(ids({importance:'off'}),['off','other']);
  assert.equal(ids({}).length,8);
  assert.deepEqual(ids({importance:'off',bookId:'a',query:'文字'}),['off']);
  assert.deepEqual(ids({importance:'off',query:'不存在'}),[]);
});
test('importance selection is validated and restored without altering random theme preferences',()=>{
  assert.equal(normalizeFreeReading({}).allImportance,'');
  assert.equal(normalizeFreeReading({allImportance:'invalid'}).allImportance,'');
  const saved=normalizeFreeReading({allImportance:'off',tag:'哲学',onlyPriority:true});
  assert.equal(saved.allImportance,'off');
  assert.equal(saved.tag,'哲学');
  assert.equal(saved.onlyPriority,true);
  assert.deepEqual(normalizeFreeReading(saved),saved);
});

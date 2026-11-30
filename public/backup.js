// 拾光 V4.4.2：本地备份校验，绝不上传阅读原文。
// SHA-256 防意外损坏，不代表文件有数字签名。
export const BACKUP_STORES=Object.freeze(['books','highlights','daily','reviewStates','reviewLogs']);
export const BACKUP_MAX_BYTES=50*1024*1024;
export function validateBackupStructure(data) {
  if(!data||typeof data!=='object'||Array.isArray(data)||data.app!=='shiguang'||![1,2,3,4].includes(data.version))
    throw new Error('不是有效的不止划线备份文件');
  if(!Array.isArray(data.books)||!Array.isArray(data.highlights)||!Array.isArray(data.daily))
    throw new Error('备份缺少书籍、划线或每日回顾数据');
  const counts={};
  for(const name of BACKUP_STORES) {
    const list=data[name]??(['reviewStates','reviewLogs'].includes(name)?[]:null);
    if(!Array.isArray(list))throw new Error('备份字段 '+name+' 无效');
    const seen=new Set();
    for(const item of list) {
      if(!item||typeof item!=='object'||Array.isArray(item)||typeof item.id!=='string'||!item.id.trim())
        throw new Error(name+' 存在无效 ID');
      if(seen.has(item.id))throw new Error(name+' 存在重复 ID');
      seen.add(item.id);
    }
    counts[name]=list.length;
  }
  if(data.books.some(x=>typeof x.title!=='string')||
     data.highlights.some(x=>typeof x.bookId!=='string'||typeof x.text!=='string')||
     data.daily.some(x=>!Array.isArray(x.ids)||!Array.isArray(x.readIds)||
       x.ids.some(id=>typeof id!=='string')||x.readIds.some(id=>typeof id!=='string')))
    throw new Error('备份的书籍、划线或回顾字段不完整');
  if(data.preferences!==undefined&&(!data.preferences||typeof data.preferences!=='object'||Array.isArray(data.preferences)))
    throw new Error('备份设置字段无效');
  return counts;
}
async function sha256(text) {
  if(!globalThis.crypto?.subtle||typeof TextEncoder==='undefined')
    throw new Error('当前环境不支持 SHA-256，请使用 HTTPS 打开不止划线');
  const bytes=new TextEncoder().encode(text);
  const raw=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(raw)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export async function createVerifiedBackup(snapshot,preferences,when=new Date()){
  const data={app:'shiguang',version:4,createdAt:when.toISOString(),
    books:snapshot.books,highlights:snapshot.highlights,daily:snapshot.daily,
    reviewStates:snapshot.reviewStates,reviewLogs:snapshot.reviewLogs,preferences};
  const counts=validateBackupStructure(data);
  return {...data,integrity:{algorithm:'SHA-256',digest:await sha256(JSON.stringify(data)),counts}};
}
export async function inspectBackupFile(data){
  const counts=validateBackupStructure(data);
  if(data.integrity===undefined)return {verified:false,legacy:true,counts};
  const info=data.integrity;
  if(!info||info.algorithm!=='SHA-256'||!/^[a-f0-9]{64}$/.test(info.digest||''))
    throw new Error('备份校验信息无效');
  if(!info.counts||BACKUP_STORES.some(name=>info.counts[name]!==counts[name]))
    throw new Error('备份记录数量与校验信息不一致');
  const body={...data};delete body.integrity;
  if(await sha256(JSON.stringify(body))!==info.digest)
    throw new Error('SHA-256 校验失败，文件可能已损坏或被修改；未写入任何数据');
  return {verified:true,legacy:false,counts};
}
export function inspectLocalSnapshot(snapshot){
  const counts=validateBackupStructure({app:'shiguang',version:4,...snapshot});
  const books=new Set(snapshot.books.map(x=>x.id));
  const lines=new Set(snapshot.highlights.map(x=>x.id));
  const warnings=[];
  const missingBooks=snapshot.highlights.filter(x=>x.bookId&&!books.has(x.bookId)).length;
  const missingLines=snapshot.daily.reduce((n,x)=>n+x.ids.filter(id=>!lines.has(id)).length,0);
  const invalidRead=snapshot.daily.reduce((n,x)=>n+x.readIds.filter(id=>!x.ids.includes(id)).length,0);
  const missingStates=snapshot.reviewStates.filter(x=>!lines.has(x.id)).length;
  const missingLogs=snapshot.reviewLogs.filter(x=>!lines.has(x.highlightId)).length;
  if(missingBooks)warnings.push(missingBooks+' 条划线找不到对应书籍');
  if(missingLines)warnings.push(missingLines+' 条历史清单引用缺失划线');
  if(invalidRead)warnings.push(invalidRead+' 条已读记录不在对应清单中');
  if(missingStates)warnings.push(missingStates+' 条复习状态没有对应划线');
  if(missingLogs)warnings.push(missingLogs+' 条复习日志没有对应划线');
  return {counts,warnings};
}

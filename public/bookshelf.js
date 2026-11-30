// Pure shelf helpers: no changes to quote favorites or review scheduling.
export const SHELF_SORTS=Object.freeze(['recent','count','added-new','added-old','title']);
export function normalizeShelfPreferences(value={}){
  const o=value&&typeof value==='object'&&!Array.isArray(value)?value:{};
  return {sort:SHELF_SORTS.includes(o.sort)?o.sort:'recent',favoritesOnly:o.favoritesOnly===true};
}
export function sortShelfBooks(books=[],highlights=[],options={}){
  const {sort,favoritesOnly}=normalizeShelfPreferences(options);
  const counts=new Map();
  for(const line of highlights)if(line?.type==='highlight'&&line.bookId)
    counts.set(line.bookId,(counts.get(line.bookId)||0)+1);
  const time=(book,key)=>Number.isFinite(Number(book[key]))&&Number(book[key])>0?Number(book[key]):0;
  const count=b=>counts.get(b.id)||0;
  const recent=b=>time(b,'lastRead');
  const added=b=>time(b,'addedAt');
  const byTitle=(a,b)=>String(a.title||'').localeCompare(String(b.title||''),'zh-CN')||String(a.id).localeCompare(String(b.id));
  return books.filter(book=>!favoritesOnly||book.favorite===true).sort((a,b)=>{
    if(sort==='count')return count(b)-count(a)||recent(b)-recent(a)||byTitle(a,b);
    if(sort==='added-new')return added(b)-added(a)||byTitle(a,b);
    if(sort==='added-old'){
      const ua=!added(a),ub=!added(b);
      return Number(ua)-Number(ub)||(ua?0:added(a)-added(b))||byTitle(a,b);
    }
    if(sort==='title')return byTitle(a,b);
    return recent(b)-recent(a)||byTitle(a,b);
  });
}

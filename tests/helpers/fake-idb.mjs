export function fakeIndexedDB() {
  const databases=new Map();
  class DB {
    constructor(data){this.data=data;this.objectStoreNames={contains:name=>data.stores.has(name)};}
    get version(){return this.data.version;}
    createObjectStore(name){
      if(this.data.stores.has(name))throw Error('store already exists');
      this.data.stores.set(name,new Map());
    }
    transaction(names,mode){
      const db=this, tx={oncomplete:null,onerror:null,onabort:null,error:null,aborted:false,pending:0,completed:false};
      const storeNames=Array.isArray(names)?names:[names];
      for(const name of storeNames) if(!db.data.stores.has(name))throw Error('missing store: '+name);
      const request=(name,method,arg)=>{
        if(tx.completed||tx.aborted)throw Error('transaction inactive');
        const req={onsuccess:null,onerror:null,result:undefined,error:undefined};
        tx.pending++;
        setImmediate(()=>{
          if(tx.aborted)return;
          try {
            const store=db.data.stores.get(name);
            if(method==='get') req.result=structuredClone(store.get(arg));
            if(method==='getAll') req.result=Array.from(store.values()).map(x=>structuredClone(x));
            if(method==='count') req.result=store.size;
            if(method==='put'||method==='add'){
              if(method==='add'&&store.has(arg.id))throw Error('ConstraintError');
              store.set(arg.id,structuredClone(arg));req.result=arg.id;
            }
            if(method==='delete')store.delete(arg);
            if(method==='clear')store.clear();
            req.onsuccess?.();
          }catch(err){req.error=err;tx.error=err;req.onerror?.();tx.aborted=true;tx.onabort?.();}
          tx.pending--;
          if(tx.pending===0&&!tx.aborted)setImmediate(()=>{
            if(!tx.pending&&!tx.aborted&&!tx.completed){tx.completed=true;tx.oncomplete?.();}
          });
        });
        return req;
      };
      tx.objectStore=name=>({get:id=>request(name,'get',id),getAll:()=>request(name,'getAll'),count:()=>request(name,'count'),put:item=>request(name,'put',item),add:item=>request(name,'add',item),delete:id=>request(name,'delete',id),clear:()=>request(name,'clear')});
      tx.abort=()=>{tx.aborted=true;tx.error=new Error('Aborted');tx.onabort?.();};
      return tx;
    }
    close(){}
  }
  return {open(name,version){
    const req={onupgradeneeded:null,onsuccess:null,onerror:null,onblocked:null,result:null,error:null};
    setImmediate(()=>{
      let data=databases.get(name);
      if(!data){data={version:0,stores:new Map()};databases.set(name,data);}
      if(version<data.version){req.error=new Error('VersionError');req.onerror?.();return;}
      req.result=new DB(data);
      if(version>data.version){
        const oldVersion=data.version;
        data.version=version;
        req.transaction=req.result.transaction([...data.stores.keys()],'readwrite');
        req.transaction.oncomplete=()=>req.onsuccess?.();
        req.transaction.onabort=()=>{req.error=req.transaction.error;req.onerror?.();};
        req.onupgradeneeded?.({oldVersion});
        // A V1 schema creation can finish with no queued requests.
        setImmediate(()=>{if(!req.transaction.pending&&!req.transaction.completed){
          req.transaction.completed=true;req.onsuccess?.();
        }});
      }else req.onsuccess?.();
    });
    return req;
  }};
}


// Old installations have an array at the base key. Leave it intact, append
// new entries individually, compact only on explicit import or reset.
export function journal(storage,key,valid){
  const records=[],prefix=key+'.trial.';
  const separate=typeof storage?.key==='function';
  let cursor=0,error='';
  function reload(){
    error='';records.length=cursor=0;
    try{
      const data=JSON.parse(storage?.getItem(key)||'[]');
      if(!Array.isArray(data)||!data.every(valid))throw Error();
      for(const row of data)records.push(row);
      if(separate)for(;;){
        const raw=storage.getItem(prefix+cursor);
        if(raw===null)break;
        const row=JSON.parse(raw);
        if(!valid(row))throw Error();
        records.push(row);cursor++;
      }
    }catch{error='Нет доступа к части журнала. Экспортируй доступные записи до закрытия игры.'}
  }
  reload();
  return {
    records,reload,get error(){return error},
    add(entry){
      records.push(entry);
      if(error||!storage)return;
      try{
        if(separate){
          if(storage.getItem(prefix+cursor)!==null)throw Error();
          storage.setItem(prefix+cursor,JSON.stringify(entry));cursor++;
        }else storage.setItem(key,JSON.stringify(records));
      }catch{error='Журнал не записан. Сохрани опыт в файл до закрытия игры.'}
    },
    clear(){
      try{
        // Include orphaned tails left by an interrupted write.
        if(separate)for(let i=storage.length-1;i>=0;i--){
          const k=storage.key(i);if(k.startsWith(prefix))storage.removeItem(k);
        }
        storage?.removeItem(key);error='';records.length=cursor=0;return true;
      }catch{error='Не удалось очистить журнал.';return false}
    }
  };
}

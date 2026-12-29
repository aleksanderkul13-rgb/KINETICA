const KEY='kinetica_memory_v1';
export function createMemory(storage){
  const data=Object.create(null);
  try{
    const rows=JSON.parse(storage?.getItem(KEY));
    for(const [id,row] of Object.entries(rows||{})){
      if([row?.yes,row?.no].every(n=>Number.isSafeInteger(n)&&n>=0))data[id]={yes:row.yes,no:row.no};
    }
  }catch{}
  return {
    snapshot(){return {...data}},
    restore(rows){for(const k of Object.keys(data))delete data[k];Object.assign(data,rows)},
    note(what,ok){ // ok: получилось или нет
      const row=data[what]??={yes:0,no:0};
      row[ok?'yes':'no']++;
      try{storage?.setItem(KEY,JSON.stringify(data))}catch{}
    },
    trust(what){ // от 0 до 1, новое дело получает 0.5
      const {yes=0,no=0}=data[what]||{};
      return (yes+1)/(yes+no+2);
    }
  };
}

import {memoryKey,validRecord} from './invention.js';
import {notebookKey,trialKey,validNotebook,validTrial} from './notebook.js';
import {dreams} from './dream.js';
import {traitNames} from './mood.js';

const kind='KINETICA-experience';
const backup='kinetica_restore_experience_v1';
const profileKeys={actions:'kinetica_memory_v1',character:'kinetica_character_v1',taste:'kinetica_taste_v1',
  buildings:'kinetica_dreams_v1',devices:'kinetica_devices_v1'};
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const text=x=>typeof x==='string'&&x.length<512;
const count=x=>Number.isSafeInteger(x)&&x>=0;
const each=(o,p)=>object(o)&&Object.entries(o).every(([k,v])=>text(k)&&!Object.hasOwn(Object.prototype,k)&&p(v));
const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
const building=id=>text(id)&&Object.hasOwn(dreams,id);
function validProfile(p){
  const c=p?.character,t=p?.taste;
  return unit(c?.bond)&&object(c.traits)&&Object.keys(c.traits).length===Object.keys(traitNames).length&&
    Object.keys(traitNames).every(k=>unit(c.traits[k]))&&each(p.actions,row=>count(row?.yes)&&count(row.no))&&
    count(t?.drafts)&&each(t.love,n=>Number.isFinite(n)&&Math.abs(n)<=.6)&&Array.isArray(t.past)&&t.past.length<=40&&
    t.past.every(b=>building(b?.kind)&&text(b.name)&&Array.isArray(b.tags)&&b.tags.every(text))&&
    Array.isArray(p.buildings)&&p.buildings.length<=30&&p.buildings.every(building)&&
    Array.isArray(p.devices)&&p.devices.every(text);
}
export function validExperience(data){
  if(!Array.isArray(data?.records)||!data.records.every(validRecord))return false;
  if(data.version===1)return !data.kind&&!data.notebook&&!data.profile;
  const n=data.notebook;
  if(data.version!==2||data.kind!==kind||!validProfile(data.profile)||!validNotebook(n)||!Array.isArray(n.trials))return false;
  const ids=new Set();
  for(const t of n.trials){
    if(!validTrial(t)||!t.id||ids.has(t.id)||t.previous&&!ids.has(t.previous))return false;
    ids.add(t.id);
  }
  return n.list.every(r=>!r.testId||ids.has(r.testId));
}
// Only the named sections can be written. Scenes, undo history, audio and
// player preferences are deliberately outside the portable experience file.
function sections(d){
  const writes=new Map([[memoryKey,JSON.stringify(d.records)]]);
  if(d.version===2){
    const {list,love,tries,trials}=d.notebook;
    writes.set(notebookKey,JSON.stringify({list,love,tries}));
    writes.set(trialKey,JSON.stringify(trials));
    for(const [name,key] of Object.entries(profileKeys))writes.set(key,JSON.stringify(d.profile[name]));
  }
  return writes;
}
function replace(storage,incoming,previous){
  // A read-only profile can allow removeItem but refuse every setItem.
  // Write the backup first, then replace each base value atomically. Keep
  // the journal tails in place until the last write succeeds.
  const writes=previous?new Map([[backup,JSON.stringify(previous)]]):new Map();
  for(const [k,v] of sections(incoming))writes.set(k,v);
  const old=new Map(),changed=[];
  for(let i=0;i<storage.length;i++){
    const k=storage.key(i);
    if(k.startsWith(memoryKey+'.trial.')||writes.has(trialKey)&&k.startsWith(trialKey+'.trial.'))writes.set(k,null);
  }
  for(const k of writes.keys())old.set(k,storage.getItem(k));
  try{
    for(const [k,v] of writes){
      if(v===null)storage.removeItem(k);
      else storage.setItem(k,v);
      changed.push(k);
    }
  }catch{
    let incomplete=false;
    for(const k of changed.reverse()){
      // On a second storage failure, keep the full pre-import copy available.
      if(incomplete&&k===backup)continue;
      try{
        const v=old.get(k);
        if(v===null)storage.removeItem(k);
        else storage.setItem(k,v);
      }catch{incomplete=true}
    }
    if(incomplete)throw Error('Браузер прервал запись. Скачай опыт до закрытия страницы и проверь резервную копию.');
    throw Error('Запись недоступна или не хватает места для импорта и копии. Прежний опыт сохранён.');
  }
}
function overlap(local,incoming){
  const counts=new Map();
  for(const row of local){
    const k=JSON.stringify(row);counts.set(k,(counts.get(k)||0)+1);
  }
  let same=0;
  for(const row of incoming){
    const k=JSON.stringify(row);
    if(counts.get(k)){same++;counts.set(k,counts.get(k)-1)}
  }
  return {local:local.length,total:incoming.length,same};
}
export function experience({storage,mind,lab}){
  const notes=mind.inventor.book,book=lab.book;
  const snapshot=(version=2)=>version===1?{version:1,records:book.records}:
    {kind,version:2,records:book.records,notebook:notes.snapshot(),profile:mind.profile()};
  function preview(data){
    if(!validExperience(data))throw Error('Файл опыта повреждён или имеет неподдерживаемый формат.');
    const summary={records:overlap(book.records,data.records)};
    if(data.version===2){
      summary.drawings=overlap(notes.list,data.notebook.list);
      summary.trials=overlap(notes.trials,data.notebook.trials);
    }
    return summary;
  }
  function apply(data,undo=false){
    if(lab.report().active||mind.inventor.active)throw Error('Заверши текущий опыт перед заменой памяти.');
    if(!storage||book.error||data?.version===2&&notes.error)throw Error('Сначала сохрани доступные записи в файл. Хранилище недоступно или заполнено.');
    preview(data);
    const before=snapshot(data.version);
    if(JSON.stringify(data)===JSON.stringify(before))return false;
    if(!validExperience(before))throw Error('Не удалось проверить резервную копию. Сохрани текущий опыт в файл.');
    replace(storage,data,undo?null:before);
    book.reload();
    if(data.version===2){notes.reload();mind.applyProfile(data.profile)}
    return true;
  }
  return {snapshot,preview,apply,
    hasBackup(){try{return !!storage?.getItem(backup)}catch{return false}},
    previous(){const data=JSON.parse(storage.getItem(backup));preview(data);return data}
  };
}

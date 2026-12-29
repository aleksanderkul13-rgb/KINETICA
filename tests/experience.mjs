import assert from 'node:assert/strict';
import {experience,validExperience} from '../src/experience.js';
import {archive,memoryKey,propose} from '../src/invention.js';
import {notebook,trialKey,notebookKey} from '../src/notebook.js';

class Storage {
  map=new Map();
  get length(){return this.map.size}
  key(i){return [...this.map.keys()][i]}
  getItem(k){return this.map.get(k)??null}
  setItem(k,v){
    if(k===this.fail){this.fail=null;throw Error('QuotaExceeded')}
    this.map.set(k,v);
  }
  removeItem(k){this.map.delete(k)}
}
const fresh=()=>({actions:{paint:{yes:4,no:1}},character:{bond:.38,traits:{playful:.4,bold:.63,inventive:.6,neat:.25}},
  taste:{love:{'roof:gable':.17},drafts:7,past:[{kind:'home',name:'Дом №1',tags:['roof:gable']}]},
  buildings:['home'],devices:['fan']});
function setup(storage=new Storage()){
  let current=fresh();
  // Match the profile reload that the real mood module performs at startup.
  const character=storage.getItem('kinetica_character_v1');
  if(character)current.character=JSON.parse(character);
  const notes=notebook(storage),book=archive(storage),lab={book,report:()=>({active:false})};
  const mind={inventor:{book:notes},profile:()=>current,applyProfile:p=>{current=p}};
  return {storage,mem:experience({mind,lab,storage}),mind,notes,book};
}
const {mem,book,notes,storage}=setup();
const labRecord={goal:'brake',...propose([],'brake',9.81,0,()=>.42),pass:true,tail:.1,travel:.5,floor:1,gravity:9.81,wind:0,score:72};
for(let i=0;i<3;i++)book.add({...labRecord,score:72+i});
assert(!storage.getItem(memoryKey));assert(storage.getItem(memoryKey+'.trial.2'));
const gene={nodes:[{t:'panel',m:42,p:-1},{t:'piston',p:0,k:0,f:2,j:'weld',r:1,u:0,w:0,g:100}]};
const task={kind:'lift',parts:'поршень',gene,mass:65,version:1,gravity:9.81,wind:0,spans:[2,1,1.4],count:2,prediction:.9,seconds:4};
for(const pass of [true,true,false,null]){
  const testId=notes.record({...task,pass,note:'Замер',flaw:pass?'fine':pass===null?'interrupted':'stuck',score:pass?1:0});
  if(pass)notes.add({...task,testId,name:'Машина',wins:1,fails:0,note:'Сработало'});
}
assert.equal(notes.families.length,1);
assert.deepEqual([notes.families[0].wins,notes.families[0].fails,notes.families[0].versions.size],[2,1,1]);
const copy=x=>JSON.parse(JSON.stringify(x));
const all=copy(mem.snapshot()),old=copy(mem.snapshot(1));
assert(validExperience(all));assert(validExperience(old));
const other=setup();
other.storage.setItem('kinetica_base_v1','untouched');
all.profile.character.bond=.77;
assert.equal(other.mem.preview(all).trials.same,0);
assert(other.mem.apply(all));assert(other.mem.hasBackup());
assert.deepEqual(copy(other.mem.snapshot()),all);
assert.equal(other.mem.preview(all).trials.same,4);
assert.equal(other.mem.apply(all),false);
assert.deepEqual(other.mem.previous().records,[]);
assert.equal(other.mind.profile().character.bond,.77);
const saved=new Map(other.storage.map);
const bad=copy(all);bad.notebook.trials[0].gene.nodes[1].p=1;
assert.throws(()=>other.mem.apply(bad));
assert.throws(()=>other.mem.apply({...all,version:9}));
assert.throws(()=>other.mem.apply({...old,records:[{...labRecord,design:{...labRecord.design,density:1e11}}]}));
assert.deepEqual(other.storage.map,saved);
other.storage.fail=trialKey;
assert.throws(()=>other.mem.apply({...all,records:[]}),/места/);
assert.deepEqual(other.storage.map,saved);assert.equal(other.book.records.length,3);
assert(other.mem.apply(other.mem.previous(),true));assert.equal(other.notes.list.length,0);
assert.equal(other.storage.getItem('kinetica_base_v1'),'untouched');
assert(mem.apply({...old,records:[]}));assert.equal(book.records.length,0);
assert.equal(notes.list.length,2);assert.equal(notes.trials.length,4);
assert(mem.apply(mem.previous(),true));assert.equal(book.records.length,3);
book.add(labRecord);
assert.equal(archive(storage).records.length,4);
assert.equal(notebook(storage).trials.length,4);
assert(book.clear());assert.equal(archive(storage).records.length,0);
assert(storage.getItem(notebookKey));assert(notes.clear());assert.equal(notebook(storage).trials.length,0);
storage.fail=memoryKey+'.trial.0';book.add(labRecord);
assert(book.error);assert.equal(mem.snapshot().records.length,1);
// A browser may allow reads and deletion but reject all writes. Opening
// another instance after a refused import must yield the complete journal.
for(const version of [1,2]){
  const locked=setup();
  for(let i=0;i<5;i++)locked.book.add({...labRecord,score:i});
  const stored=new Map(locked.storage.map),before=copy(locked.mem.snapshot());
  locked.storage.setItem=()=>{throw Error('Writes blocked')};
  assert.throws(()=>locked.mem.apply(version===1?old:all),/Прежний опыт сохранён/);
  assert.deepEqual(locked.storage.map,stored);
  assert.deepEqual(copy(setup(locked.storage).mem.snapshot()),before);
}
// A persistent failure of just one key must not remove that key or erase
// already stored entries in other sections while rolling back.
{
  const blocked=setup();
  blocked.mem.apply(all);blocked.book.add(labRecord);
  const stored=new Map(blocked.storage.map),before=copy(blocked.mem.snapshot());
  const write=blocked.storage.setItem.bind(blocked.storage);
  blocked.storage.setItem=(k,v)=>{if(k===trialKey)throw Error('QuotaExceeded');write(k,v)};
  assert.throws(()=>blocked.mem.apply({...all,records:[]}),/Прежний опыт сохранён/);
  assert.deepEqual(blocked.storage.map,stored);
  assert.deepEqual(copy(setup(blocked.storage).mem.snapshot()),before);
}
{
  const blocked=setup();
  blocked.mem.apply(all);
  const old=blocked.storage.removeItem.bind(blocked.storage);
  blocked.storage.removeItem=()=>{throw Error('Deletion blocked')};
  assert(!blocked.notes.clear());
  assert.deepEqual(copy(setup(blocked.storage).mem.snapshot()),all);
  blocked.storage.removeItem=old;
  blocked.storage.setItem=()=>{throw Error('Storage full')};
  assert(blocked.notes.clear());
  const reloaded=copy(setup(blocked.storage).mem.snapshot());
  assert(validExperience(reloaded));assert.deepEqual(reloaded.records,all.records);
  assert.equal(reloaded.notebook.list.length,0);assert.equal(reloaded.notebook.trials.length,0);
}
console.log('Experience OK · v1/v2, families, interrupted tests, preview, duplication, quota rollback, restore, isolated reset');

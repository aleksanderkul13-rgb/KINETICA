// Робот сам придумывает вид построек: каждая прочная, без пересечений, в дом можно войти, и они разные.
import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
await R.init();
const {createArchitect,kindsOf,examine,heightOf,footprint}=await import('../src/architect.js');
const {validateSketch}=await import('../src/sketch.js');
const mem=new Map(),store={getItem:k=>mem.get(k)??null,setItem:(k,x)=>mem.set(k,x)};
const finish=g=>{let r,long=0;do{const t=performance.now();r=g.next();long=Math.max(long,performance.now()-t)}while(!r.done);return {look:r.value,long}};
for(const kind of kindsOf){
  const a=createArchitect({storage:store,traits:{bold:.5,neat:.5,playful:.5,inventive:.7}}),seen=new Set(),shapes=new Set();let long=0;
  for(let i=0;i<10;i++){
    const {look,long:l}=finish(a.design(kind,{yaw:i*Math.PI/4}));long=Math.max(long,l);
    assert(look?.slots,kind+' не придуман');a.remember(look);
    assert.equal(examine({slots:look.slots,entry:kind==='home'}),'',kind+' '+look.name);
    assert(footprint(look.slots)<=3.46&&heightOf(look.slots)<9.6);assert(look.slots.every(s=>!s.data||validateSketch(s.data)));
    assert(look.tried>=40);seen.add(look.name+look.palette);shapes.add(look.slots.map(s=>s.type+s.p.toArray().map(n=>n.toFixed(1))).join());
  }
  console.log(kind.padEnd(9),'разных из 10:',shapes.size,'| шаг расчёта до',long.toFixed(0)+' мс |',[...seen].slice(0,2).join(' | '));
  assert(shapes.size>=(kind==='pads'?3:8),kind+' повторяется');
}
{ // Вкус: похваленная крыша встречается чаще, нелюбимая реже.
  const count=by=>{mem.clear();const a=createArchitect({storage:store,traits:{}});a.learn(['roof:gable'],by);a.learn(['roof:gable'],by);let n=0;for(let i=0;i<24;i++)if(finish(a.design('home')).look.tags.includes('roof:gable'))n++;return n};
  const yes=count(.3),no=count(-.3);console.log('двускатных из 24: любит',yes,'не любит',no);assert(yes>no+5);
}
console.log('Architect OK');

// Два толчка на качающемся стенде. Между ними К-01 возвращается домой,
// но ящики и платформа продолжают двигаться, как при нажатии «Вернуть».
import assert from 'node:assert/strict';
import {V,Q,v,dt} from '../src/physics.js';
import {createSim} from './bench.mjs';

const yaw=a=>new Q().setFromAxisAngle(new V(0,1,0),a);
const cases=[[18,4],[20,7],[20,9],[21,15],[22,0],[22,3],[22,11],[23,8],
  [25,0],[25,13],[25,14],[26,8],[27,13],[27,15],[28,6],[30,12],
  // Shift the first shove to reproduce a folded boot and a perch above the box.
  [22,7,41],[27,15,60]];
let pairs=0,staggered=0,longest=0;
for(const [before,warm,first=45] of cases){
  const home=new V(0,.925,0),s=createSim({seed:11,stand:true,at:home});
  const r=s.robot,label='Возврат на стенд '+first+'/'+before+'/'+warm;
  s.spawn('crate',new V(-4.3,.46,-1.7),yaw(.15));
  s.spawn('crate',new V(-5.4,.46,-1.62),yaw(-.04));
  s.spawn('crate',new V(-5.31,1.38,-1.66),yaw(-.08));
  s.spawn('beam',new V(2.94,.14,-4.32),yaw(-.5));
  s.spawn('pillar',new V(4.66,.91,-3.95));
  const force=new V(-.72,.1,-.69).normalize().applyQuaternion(yaw(.41));
  const advance=n=>{for(let i=0;i<n;i++)s.step()};
  r.reset(home,.22);advance(first);
  r.push(force,2.6);advance(before);
  r.reset(home,.22);advance(warm);
  r.push(force,8);
  let held=0,last=0,upright=0,both=false,single=false;
  for(let i=1;i<=645&&upright<45;i++){
    const prev=v(r.body.translation());
    s.step();
    assert(prev.distanceTo(r.body.translation())<1,label+' скачок таза');
    const grips=r.balance.grips;
    if(grips)held++;
    if(grips===2)both=true;
    if(both&&grips===1)single=true;
    if(r.fallen){last=i;upright=0}
    else if(last)upright++;
  }
  assert(held&&last,label+' не воспроизвёл падение с захватом');
  assert(last*dt<10,label+' слишком долгий выход из падения');
  assert.equal(upright,45,label+' застрял между стендом и ящиками');
  assert.equal(r.balance.grips,0,label+' остался захват');
  assert.equal(s.world.impulseJoints.len(),13,label+' осталась связь');
  assert(r.balance.contacts>0,label+' нет опоры при подъёме');
  if(both)pairs++;
  if(single)staggered++;
  longest=Math.max(longest,last*dt);
  s.free();
}
assert(pairs>=12&&staggered>=12,'не проверено поочерёдное освобождение ладоней');
console.log('Повторный толчок, восстановление',cases.length,'из',cases.length,
  'поочерёдно',staggered,'из',pairs,'максимум',longest.toFixed(2),'с');

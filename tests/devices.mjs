// Поршень, вентилятор, магнит, трамплин, кнопка с воротами. И закон: сам себя за волосы не вытащишь.
import assert from 'node:assert/strict';
import {V,Q,v} from '../src/physics.js';
import {createSim} from './bench.mjs';
const y=o=>o.body.translation().y,far=(a,b)=>v(a.body.translation()).setY(0).distanceTo(b);
function lab(setup,seconds,each=()=>{}){
  const s=createSim({seed:1,stand:false,at:new V(-9,.025,-9)}),o=setup(s);
  for(let i=0;i<seconds*60;i++){s.step();each(s,o,i)}
  return {s,o};
}
{
  const {s,o}=lab(s=>{const p=s.spawn('piston',new V(4,.41,0),new Q(),{active:true}),k=s.spawn('crate',new V(4,1.3,0),new Q(),{mass:500});s.connect(p,k,'slide',new V(4,.82,0),'y');return {p,k}},2.5);
  assert(y(o.k)>1.6,'поршень поднимает полтонны');o.p.active=false;for(let i=0;i<150;i++)s.step();assert(y(o.k)<1.4,'и опускает');s.free();
}
{
  const {s,o}=lab(s=>({f:s.spawn('fan',new V(4,.56,-5),new Q(),{active:true,rpm:240,fixed:true}),b:s.spawn('ball',new V(4,.36,-3))}),2);
  assert(o.b.body.translation().z>0,'вентилятор сдувает шар');s.free();
}
{
  const {s,o}=lab(s=>({m:s.spawn('magnet',new V(4,.26,0),new Q(),{active:true,fixed:true}),w:s.spawn('motor',new V(5.9,.6,0)),b:s.spawn('ball',new V(4,.36,1.8))}),2);
  assert(far(o.w,new V(4,0,0))<1.2,'магнит притягивает мотор');assert(far(o.b,new V(4,0,0))>1.5,'а резиновый шар нет');s.free();
}
{
  let top=0;const {s}=lab(s=>({j:s.spawn('jumper',new V(4,.16,0)),k:s.spawn('crate',new V(4,1.3,0))}),2,(s,o,i)=>{if(i>40)top=Math.max(top,y(o.k))});
  assert(top>2.4,'трамплин подбрасывает');s.free();
}
{
  const {s,o}=lab(s=>({g:s.spawn('gate',new V(4,1.1,0),new Q(),{fixed:true}),b:s.spawn('button',new V(7,.09,0)),k:s.spawn('crate',new V(7,.7,0))}),2);
  assert(o.b.pressed&&o.g.open===1&&o.g.collider.translation().y>3,'груз на кнопке открывает ворота');
  s.drop(o.k);for(let i=0;i<120;i++)s.step();assert(o.g.open===0&&o.g.collider.translation().y<1.2,'без груза закрываются');s.free();
}
{ // Магниты и трамплин на своей же тележке не должны её двигать.
  const {s,o}=lab(s=>{
    const p=s.spawn('panel',new V(4,.09,0)),a=s.spawn('magnet',new V(3.6,.43,0),new Q(),{active:true}),b=s.spawn('magnet',new V(4.5,.43,0),new Q(),{active:true,gain:200}),j=s.spawn('jumper',new V(4,.84,0));
    for(const x of [a,b])s.connect(p,x,'weld',v(x.body.translation()).setY(.18),'x');s.connect(a,j,'weld',new V(3.6,.69,0),'x');return {p}},4);
  assert(far(o.p,new V(4,0,0))<.12,'машина тянет сама себя');s.free();
}
{ // Под открытыми воротами стоит ящик: створка ждёт над ним, а не проходит насквозь.
  const {s,o}=lab(s=>({g:s.spawn('gate',new V(4,1.11,0),new Q(),{fixed:true,active:true})}),2);assert(o.g.open===1);
  const k=s.spawn('crate',new V(4,.46,0));o.g.active=false;for(let i=0;i<240;i++)s.step();
  assert(o.g.open>.2&&o.g.stuck,'ворота закрылись сквозь ящик '+o.g.open);assert(v(k.body.translation()).distanceTo(new V(4,.45,0))<.1);
  s.drop(k);for(let i=0;i<240;i++)s.step();assert(o.g.open===0,'проём освободился, закрылись');s.free();
}
{ // Открытые незакреплённые ворота стоят на полу, а не проваливаются.
  const {s,o}=lab(s=>({g:s.spawn('gate',new V(4,1.12,0),new Q(),{active:true})}),4);assert(o.g.open===1&&Math.abs(y(o.g)-1.1)<.06,'рама ушла в пол '+y(o.g));s.free();
}
console.log('Devices OK');
// Закрытая створка перекрывает струю уже на первом шаге.
for(const blocked of [false,true]){
  const s=createSim({seed:11,stand:false,at:new V(-9,.025,3)});
  s.spawn('fan',new V(6,.5,-4),new Q(),{fixed:true,rpm:240});
  const ball=s.spawn('ball',new V(6,.36,-1));
  if(blocked)s.spawn('gate',new V(6,1.101,-2.5),new Q(),{fixed:true,active:false});
  for(let i=0;i<60;i++){
    s.step();if(blocked)assert(Math.abs(ball.body.translation().z+1)<.01);
  }
  if(!blocked)assert(ball.body.translation().z>-.5);
  s.free();
}

// При одном и том же нажатии включается только исправный вентилятор.
{
  const {s,o}=lab(s=>{
    const f=s.spawn('fan',new V(-7,.6,0),new Q(),{fixed:true,active:false});
    const g=s.spawn('fan',new V(-5,.6,0),new Q(),{fixed:true,active:false});
    f.channel=g.channel=1;f.cutout=true;
    const b=s.spawn('button',new V(7,.09,0));
    s.spawn('crate',new V(7,.7,0));return {f,g,b};
  },2);
  assert(o.b.pressed&&o.g.active&&!o.f.active&&o.f.cutout);
  s.free();
}

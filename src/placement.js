import * as T from 'three';
import {V,Q,q,v,colliderDesc} from './physics.js';
import {real,shift} from './rigid.js';

// Одно место - одна деталь. Перед установкой форма примеряется к тому, что уже стоит рядом,
// и мягко сдвигается к ближайшему свободному месту. Работает и на паузе: проверка чисто геометрическая.
const slop=.004,gap=.003,up=new V(0,1,0);
const still=c=>c.collisionGroups()!==0; // детали в руках у магнита пока никому не мешают
export function fitting(type,custom){
  const d=colliderDesc(type,custom),t=d.translation,r=d.rotation;
  return {shape:d.shape,off:new V(t.x,t.y,t.z),rot:new Q(r.x,r.y,r.z,r.w)};
}
const fittings=new WeakMap();
export function fittingOf(o){
  let f=fittings.get(o);
  if(!f){
    const c=o.collider,b=o.body,inv=q(b.rotation()).invert(); // у ворот створка ездит: берём исходное место
    f={shape:c.shape,off:o.type==='gate'?new V():v(c.translation()).sub(b.translation()).applyQuaternion(inv),rot:inv.multiply(q(c.rotation()))};
    fittings.set(o,f);
  }
  return f;
}
const reachOf=f=>{
  const s=f.shape;
  if(s.halfExtents)return Math.hypot(s.halfExtents.x,s.halfExtents.y,s.halfExtents.z);
  if(s.vertices){let m=0;for(let i=0;i<s.vertices.length;i+=3)m=Math.max(m,Math.hypot(s.vertices[i],s.vertices[i+1],s.vertices[i+2]));return m}
  return s.halfHeight===undefined?s.radius:Math.hypot(s.halfHeight+(s.type===2?s.radius:0),s.radius);
};
// list - что ставим: [{f,p,q}] с координатами в ангаре. skip(body) - кого не считать соседом.
export function neighbours(world,list,skip,range=2.2){
  world.propagateModifiedBodyPositionsToColliders(); // на паузе сдвинутые детали иначе числятся на старом месте
  const near=[],box=new T.Box3();
  for(const x of list)box.expandByPoint(x.p);
  const r=Math.max(...list.map(x=>reachOf(x.f)))+range;box.expandByScalar(r);
  world.forEachCollider(c=>{
    const b=c.parent();
    if(b&&(skip?.(b)||!still(c)))return;
    const at=v(c.translation()),size=b?reachOf({shape:c.shape}):Infinity;
    if(box.distanceToPoint(at)<size)near.push({c,p:at,r:size});
  });
  return near;
}
function deepest(list,shift,near){
  let worst=null;
  for(const x of list){
    const p=x.f.off.clone().applyQuaternion(x.q).add(x.p).add(shift),rot=x.q.clone().multiply(x.f.rot);
    for(const {c,p:at,r} of near){
      if(at.distanceTo(p)>r+(x.r??=reachOf(x.f)))continue;
      const hit=c.contactShape(x.f.shape,p,rot,0);
      if(hit&&hit.distance<(worst?.distance??-slop))worst={distance:hit.distance,normal:v(hit.normal1),floor:!c.parent()};
    }
  }
  return worst;
}
export const overlap=(world,list,skip)=>-(deepest(list,new V(),neighbours(world,list,skip,.1))?.distance??0);
// Ближайшее свободное место. Сначала раздвигает по нормалям, потом пробует поставить сверху, потом по кругу.
export function settle(world,list,{skip,reach=1.6,rise=3.2}={}){
  const near=neighbours(world,list,skip,Math.max(reach,rise)+.6),none=new V(),first=deepest(list,none,near);
  if(!first)return {shift:none,ok:true,moved:false,depth:0};
  const depth=-first.distance;
  const slide=from=>{
    const s=from.clone();
    for(let k=0;k<28;k++){
      const h=deepest(list,s,near);
      if(!h)return s;
      s.addScaledVector(h.normal,gap-h.distance);
      if(s.length()>rise+reach)return null;
    }
    return null;
  };
  const options=[],add=s=>{if(s)options.push(s)};
  add(slide(none));
  // Вверх: первая высота, где уже ничего не задевает. Потом опускает вплотную.
  for(let y=.1;y<=rise;y+=.1){
    const s=new V(0,y,0);if(deepest(list,s,near))continue;
    let lo=y-.1,hi=y;for(let k=0;k<5;k++){const m=(lo+hi)/2;if(deepest(list,new V(0,m,0),near))lo=m;else hi=m}
    options.push(new V(0,hi+gap,0));break;
  }
  if(!options.some(s=>s.length()<.5))for(const r of [.35,.7,1.1,1.6]){
    if(r>reach)break;
    for(let k=0;k<8;k++)add(slide(new V(Math.sin(k*Math.PI/4)*r,0,Math.cos(k*Math.PI/4)*r)));
    if(options.length>2)break;
  }
  // Уйти под чужую деталь или в пол - хуже, чем встать рядом или сверху.
  // Всё, что дальше просмотренной зоны, не проверено: туда не двигаем.
  const cost=s=>Math.hypot(s.x,s.z)+Math.abs(s.y)*(s.y<-.02?3:.8);
  const best=options.filter(s=>Math.hypot(s.x,s.z)<=reach+.4&&Math.abs(s.y)<=rise+.01).sort((a,b)=>cost(a)-cost(b))[0];
  return {shift:best||none,ok:!!best,moved:true,depth};
}
export const pose=(o,p=v(o.body.translation()),rot=q(o.body.rotation()))=>({f:fittingOf(o),p,q:rot});
// Вытолкнуть уже стоящие детали из чужих. Возвращает false, если свободного места рядом нет.
export function untangle(world,items,skipToo){
  const own=new Set(items.map(o=>real(o.body))),r=settle(world,items.map(o=>pose(o)),{skip:b=>own.has(b)||skipToo?.(b)});
  if(r.moved&&r.ok)shift(items,r.shift);
  return r;
}

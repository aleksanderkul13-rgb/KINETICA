import {Vector3 as V,Matrix4} from 'three';
import R from '@dimforge/rapier3d-compat';
import {parts,q} from './physics.js';

// Use the physical colliders, including user-made convex profiles. Navigation
// knows the workshop layout, but a tool needs a clear line to its target.
export function visible(objects,eye,target,partner){
  const ray=new R.Ray(eye,new V().subVectors(target.body.translation(),eye));
  return !objects.some(o=>o!==target&&o!==partner&&o.collider.intersectsRay(ray,.998));
}
export const sensor=robot=>new V().copy(robot.mechanics.parts[2].body.translation());
const cell=.45,N=57,half=(N-1)/2,count=N*N;
const xOf=i=>(i%N-half)*cell,zOf=i=>(Math.floor(i/N)-half)*cell;
const index=(x,z)=>Math.round(x/cell)+half+N*(Math.round(z/cell)+half);
const inside=(x,z)=>Math.max(Math.abs(x),Math.abs(z))<12.83;
const steps=[[1,0],[0,1],[-1,0],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];

// Rasterise a horizontal projection of each rotated box with walking clearance.
// A low step is traversable. The circular stand is an exit when already on it.
export function survey(objects,origin,pad=.68){
  const solid=new Uint8Array(count),matrix=new Matrix4(),bounds=[];
  // На стенде ли робот. Под его весом край опускается, поэтому высоту меряет от самой плиты, а не от пола.
  const plate=objects.find(o=>o.type==='deck'),over=plate&&new V().subVectors(origin,plate.body.translation()).applyQuaternion(q(plate.body.rotation()).invert());
  const onDeck=origin.y>1.62&&Math.hypot(origin.x,origin.z)<3.45||!!over&&over.y>.6&&Math.hypot(over.x,over.z)<3.02;
  const heights=new Float32Array(count);
  const stairs=objects.some(o=>o.fixed&&o.data?.step===true);
  for(const o of objects){
    const deck=o.type==='deck';
    const p=o.collider.translation(),s=o.size||parts[o.type][1];
    bounds.push({o,p,r2:(s[0]**2+s[1]**2+s[2]**2)*.25+.001});
    if(stairs&&(deck||o.fixed&&o.data?.step===true)){
      const inv=q(o.body.rotation()).invert(),d=new V();
      for(let i=0;i<count;i++){
        d.set(xOf(i)-p.x,0,zOf(i)-p.z).applyQuaternion(inv);
        if(deck?d.length()<3:Math.abs(d.x)<=s[0]/2&&Math.abs(d.z)<=s[2]/2)
          heights[i]=Math.max(heights[i],p.y+s[1]/2);
      }
      continue;
    }
    if(o.type==='base'||deck&&onDeck)continue;
    const m=matrix.makeRotationFromQuaternion(q(o.body.rotation())).elements;
    const extent=(a,b,c)=>(Math.abs(a)*s[0]+Math.abs(b)*s[1]+Math.abs(c)*s[2])*.5;
    const h=extent(m[1],m[5],m[9]);
    if(p.y+h<.21||p.y-h>2.23+(onDeck?.9:0))continue;
    let axis=0;
    for(const k of [1,2])if(s[k]*Math.hypot(m[4*k],m[4*k+2])>s[axis]*Math.hypot(m[4*axis],m[4*axis+2]))axis=k;
    const angle=Math.atan2(m[axis*4+2],m[axis*4]),c=Math.cos(angle),u=Math.sin(angle);
    const w=extent(c*m[0]+u*m[2],c*m[4]+u*m[6],c*m[8]+u*m[10]);
    const d=extent(c*m[2]-u*m[0],c*m[6]-u*m[4],c*m[10]-u*m[8]);
    const r=deck?3.5:Math.hypot(w,d)+pad;
    const lo=x=>Math.max(0,half+Math.ceil((x-r)/cell));
    const hi=x=>Math.min(N-1,half+Math.floor((x+r)/cell));
    for(let j=lo(p.z);j<=hi(p.z);j++)for(let i=lo(p.x);i<=hi(p.x);i++){
      const x=(i-half)*cell-p.x,z=(j-half)*cell-p.z;
      const a=Math.max(0,Math.abs(c*x+u*z)-w),b=Math.max(0,Math.abs(c*z-u*x)-d);
      // Рядом с роботом запас меньше, иначе он запирает сам себя.
      const near=Math.hypot((i-half)*cell-origin.x,(j-half)*cell-origin.z)<.95;
      const edge=near?Math.min(.4,pad):pad,round=near?3.1:r;
      if(deck?x*x+z*z<round*round:a*a+b*b<edge*edge)solid[j*N+i]=1;
    }
  }
  // Use a conservative bounding sphere before crossing into Rapier. This
  // cache belongs to one decision only, never to the next physics step.
  function sight(eye,target,partner){
    const dir=new V().subVectors(target.body.translation(),eye);
    const ray=new R.Ray(eye,dir),den=dir.lengthSq()||1;
    for(const {o,p,r2} of bounds){
      if(o===target||o===partner)continue;
      const x=p.x-eye.x,y=p.y-eye.y,z=p.z-eye.z;
      const t=Math.max(0,Math.min(1,(x*dir.x+y*dir.y+z*dir.z)/den));
      if((x-dir.x*t)**2+(y-dir.y*t)**2+(z-dir.z*t)**2>r2)continue;
      if(o.collider.intersectsRay(ray,.998))return false;
    }
    return true;
  }
  const start=index(Math.max(-12.6,Math.min(12.6,origin.x)),Math.max(-12.6,Math.min(12.6,origin.z)));
  solid[start]=0;
  function clear(a,b){
    const n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)/.12);
    let last=index(a.x,a.z);
    for(let k=1;k<=n;k++){
      const x=a.x+(b.x-a.x)*k/n,z=a.z+(b.z-a.z)*k/n;
      const i=index(x,z);
      if(inside(x,z)&&(solid[i]||heights[i]-heights[last]>.21))return false;
      last=i;
    }
    return true;
  }
  // One flood for all candidate jobs. Do not cut diagonally between obstacles.
  let parent,cost;
  function flood(){
    parent=new Int16Array(count).fill(-1);cost=new Uint16Array(count);
    const queue=new Int16Array(count);
    let tail=1;queue[0]=start;parent[start]=start;
    for(let head=0;head<tail;head++){
      const i=queue[head],x=i%N;
      for(const [a,b] of steps){
        const j=i+a+b*N;
        if(x+a<0||x+a>=N||j<0||j>=count||parent[j]!==-1||solid[j]||heights[j]-heights[i]>.21)continue;
        if(a&&b&&(solid[i+a]||solid[i+b*N]))continue;
        parent[j]=i;cost[j]=cost[i]+1;queue[tail++]=j;
      }
    }
  }
  // Какая доля свободного пола доступна пешком. Мало - значит, робот заперт.
  function share(){
    if(!parent)flood();
    let free=0,reached=0;
    for(let i=0;i<count;i++){
      if(solid[i]||!inside(xOf(i),zOf(i)))continue;
      free++;if(parent[i]>=0)reached++;
    }
    return reached/Math.max(1,free);
  }
  function route(goal,radius,target,partner){
    if(!parent)flood();
    let best=-1,score=Infinity;
    const span=Math.ceil(radius/cell),cx=half+Math.round(goal.x/cell),cz=half+Math.round(goal.z/cell);
    const eye=new V();
    for(let z=Math.max(0,cz-span);z<=Math.min(N-1,cz+span);z++){
      for(let x=Math.max(0,cx-span);x<=Math.min(N-1,cx+span);x++){
        const i=x+z*N;
        if(i===start||parent[i]<0)continue;
        const px=xOf(i),pz=zOf(i),gap=Math.hypot(px-goal.x,pz-goal.z);
        const rank=cost[i]+.35*Math.hypot(px-origin.x,pz-origin.z)+.1*gap;
        if(gap>radius-.24||rank>=score)continue;
        eye.set(px,onDeck&&Math.hypot(px,pz)<3?2.8:1.9+heights[i],pz);
        if(target&&(!sight(eye,target,partner)||partner&&!sight(eye,partner,target)))continue;
        best=i;score=rank;
      }
    }
    if(best<0)return null;
    const path=[];
    for(let i=best;i!==start;i=parent[i])path.push(new V(xOf(i),0,zOf(i)));
    const points=[];
    let from=origin,length=0;
    while(path.length){
      let i=0;
      while(i<path.length-1&&!clear(from,path[i]))i++;
      const p=path[i];
      points.push(p);length+=Math.hypot(p.x-from.x,p.z-from.z);
      from=p;path.length=i;
    }
    return {points,length};
  }
  return {route,clear,sight,share,height:p=>heights[index(p.x,p.z)]};
}

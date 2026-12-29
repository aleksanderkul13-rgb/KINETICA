import * as T from 'three';
import {V,Q,v,q,rebuildSuspension} from './physics.js';

export const flexible=kind=>kind==='spring'||kind==='rope';
export const localPoint=(item,point)=>v(point).sub(item.root.position).applyQuaternion(q(item.root.quaternion).invert());
export const mountedPoint=(item,anchor)=>v(anchor).applyQuaternion(item.body.rotation()).add(item.body.translation());
const up=new V(0,1,0),normal=new V(),a=new V(),b=new V(),side=new V(),p=new V(),z=new V(0,0,1);
const capGeometry=new T.SphereGeometry(.068,12,8);
const caps=new T.MeshStandardMaterial({color:0x9caab5,metalness:.63,roughness:.27});
const collarGeometry=new T.CylinderGeometry(.115,.115,.084,20);
const collarMaterial=new T.MeshStandardMaterial({color:0x252f39,metalness:.42,roughness:.37});
const coilColors=[0xf7a644,0x63dccc];
const ropeColor=0xe1e5ed;
const rings=6,coilSteps=120;
const ringX=Array.from({length:rings},(_,j)=>Math.cos(j*2*Math.PI/rings));
const ringY=Array.from({length:rings},(_,j)=>Math.sin(j*2*Math.PI/rings));
const helix=Array.from({length:coilSteps+1},(_,i)=>{
  const t=i/coilSteps,r=Math.min(1,t*18,(1-t)*18);
  return [r*Math.cos(t*20*Math.PI),r*Math.sin(t*20*Math.PI)];
});

// Stable topology with movable endpoints. The wire radius stays constant
// throughout compression, and the renderer never writes physics transforms.
export function makeSuspension(scene,link){
  const spring=link.kind==='spring',group=new T.Group();
  scene.add(group);
  const geometry=new T.BufferGeometry(),steps=spring?coilSteps:24;
  const vertices=new T.BufferAttribute(new Float32Array((steps+1)*rings*3),3);
  const normals=new T.BufferAttribute(new Float32Array(vertices.array.length),3);
  geometry.setAttribute('position',vertices.setUsage(T.DynamicDrawUsage));
  geometry.setAttribute('normal',normals.setUsage(T.DynamicDrawUsage));
  const idx=[];
  for(let n=0;n<steps;n++)for(let j=0;j<rings;j++){
    const u=n*rings+j,t=n*rings+(j+1)%rings;
    idx.push(u,t,u+rings,t,t+rings,u+rings);
  }
  geometry.setIndex(idx);
  const wire=new T.MeshStandardMaterial({metalness:spring?.42:.1,roughness:.35,side:T.DoubleSide});
  const mesh=new T.Mesh(geometry,wire);
  mesh.frustumCulled=false;group.add(mesh);
  const sockets=[0,1].map(()=>{
    const cap=new T.Mesh(capGeometry,caps);
    const collar=new T.Mesh(collarGeometry,collarMaterial);
    if(spring)cap.add(collar);
    group.add(cap);
    return cap;
  });
  const points=Array.from({length:steps+1},()=>new V());
  const lastA=new V(Infinity,0,0),lastB=new V(),axis=new V(),radial=new V(),cross=new V(),lastSide=new V();
  let lastLength,gravitySign;
  function draw(gravity){
    wire.color.setHex(spring?coilColors[Number(link.damping>=250)]:ropeColor);
    a.copy(link.anchor).applyQuaternion(link.a.root.quaternion).add(link.a.root.position);
    b.copy(link.end).applyQuaternion(link.b.root.quaternion).add(link.b.root.position);
    if(lastA.distanceToSquared(a)+lastB.distanceToSquared(b)<1e-10&&lastLength===link.length&&gravitySign===Math.sign(gravity))return;
    lastLength=link.length;gravitySign=Math.sign(gravity);
    lastA.copy(a);lastB.copy(b);
    const dist=a.distanceTo(b);
    group.visible=dist>.002;
    if(!group.visible)return;
    normal.subVectors(b,a).normalize();
    // Transport the first ring smoothly instead of flipping it as the axis crosses Z.
    side.copy(lastSide).addScaledVector(normal,-lastSide.dot(normal));
    if(side.lengthSq()<1e-8)side.crossVectors(normal,Math.abs(normal.z)<.94?z:up);
    lastSide.copy(side.normalize());
    const forward=p.crossVectors(side,normal);
    const sag=spring?0:Math.sqrt(Math.max(0,link.length**2-dist**2))*.45;
    const radius=Math.min(.097,dist*.18);
    for(let i=0;i<2;i++){
      sockets[i].position.copy(i?b:a);
      sockets[i].quaternion.setFromUnitVectors(up,normal);
    }
    for(let i=0;i<=steps;i++){
      const t=i/steps,x=points[i].lerpVectors(a,b,t);
      if(spring){
        x.addScaledVector(side,radius*helix[i][0]).addScaledVector(forward,radius*helix[i][1]);
      }else{
        const bend=4*t*(1-t)*sag;
        x.y-=gravitySign*bend;
        x.addScaledVector(side,bend*normal.y**4);
      }
    }
    radial.copy(side);
    const pos=vertices.array,n=normals.array;let k=0;
    for(let i=0;i<=steps;i++){
      axis.subVectors(points[Math.min(steps,i+1)],points[Math.max(0,i-1)]).normalize();
      cross.crossVectors(axis,radial);
      if(cross.lengthSq()<1e-8)cross.crossVectors(axis,Math.abs(axis.z)<.94?z:up);
      cross.normalize();radial.crossVectors(cross,axis).normalize();
      // The centre-to-surface direction is already the unit normal.
      // Write both attributes now, without accumulating triangle normals.
      const c=points[i];
      for(let j=0;j<rings;j++){
        const u=ringX[j],w=ringY[j];
        const x=radial.x*u+cross.x*w,y=radial.y*u+cross.y*w,z0=radial.z*u+cross.z*w;
        n[k]=x;pos[k++]=c.x+.019*x;
        n[k]=y;pos[k++]=c.y+.019*y;
        n[k]=z0;pos[k++]=c.z+.019*z0;
      }
    }
    vertices.needsUpdate=normals.needsUpdate=true;
  }
  return {draw,dispose(){group.removeFromParent();geometry.dispose();wire.dispose()}};
}

export function linkControls(links,slider){
  return links.map((l,i)=>'<section class="coupling">'+'<div class="title"><strong>'+
    (l.kind==='spring'?'Пружина':'Трос')+(links.length>1?' '+(i+1):'')+'</strong>'+
    '<small id="span'+i+'"></small></div>'+
    slider('length'+i,l.kind==='spring'?'Свободная длина':'Длина троса',+l.length.toFixed(2),.05,40,' м',.01)+
    (l.kind==='spring'?slider('stiffness'+i,'Жёсткость',l.stiffness,50,15000,' Н/м',50)+
    slider('damping'+i,'Демпфирование',l.damping,0,1500,' Н·с/м',5):'')+'</section>').join('');
}
export function bindLinks(world,links,track){
  links.forEach((l,i)=>{
    const on=(key,unit)=>track(key+i,unit,n=>{l[key]=n;rebuildSuspension(world,l)});
    on('length',' м');
    if(l.kind==='spring'){on('stiffness',' Н/м');on('damping',' Н·с/м')}
  });
}

export function suspensionTrial(spawn,connect){
  const z=3.8,x=-5.8,top=4.26;
  // Fixed suspension rods run from the crossbeam to the hangar ceiling.
  const data={points:[[-.05,-1.05],[.05,-1.05],[.05,1.05],[-.05,1.05]],depth:.14};
  for(const s of [-1,1])for(let i=0;i<3;i++){
    spawn('custom',new V(x+s*1.14,top+.25+1.05+2.1*i,z),new Q(),{fixed:true,data});
  }
  const rail=spawn('beam',new V(x,top+.125,z),new Q(),{fixed:true});
  for(const s of [-1,1]){
    const center=x+s*.76;
    const load=spawn('crate',new V(center,3,z),new Q(),{mass:65});
    connect(rail,load,'spring',new V(center,top,z),'x',
      {end:new V(center,3.45,z),length:1.55,stiffness:1800,damping:s<0?25:560});
  }
  return rail;
}

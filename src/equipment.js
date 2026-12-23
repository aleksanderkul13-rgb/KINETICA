import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

export const paints={
  factory:['Заводской',0xff630d],ocean:['Лагуна',0x10c9c1],cobalt:['Кобальт',0x427eff],
  red:['Рубин',0xe53243],sun:['Янтарь',0xffc225],iris:['Ирис',0x9358fa],night:['Графит',0x394659]
};
export const tools={
  bare:['Без модуля','Базовый захват и сборка',0xff630d],
  magnet:['Магнит','Притягивает деталь к роботу',0x30f7ef],
  pulse:['Импульсная пушка','Отбрасывает деталь по лучу',0xffa32e],
  cutter:['Резак','Срезает крепления, затем раскалывает деталь',0xff4351]
};
const accents=[0xff630d,0xfe7111,0xff7812,0xe7eeed,0xe7ebeb].map(c=>new T.Color(c));
// Catalog objects share geometry. Clone just the painted batches on the first edit.
function tint(root,key,personal=false){
  const color=new T.Color(paints[key][1]);
  root.traverse(n=>{
    if(!n.isMesh||!n.geometry.attributes.color)return;
    const g=n.geometry;
    const src=g.attributes.color;
    let channel=n.enamel;
    if(!channel){
      const ids=[],sample=new T.Color();
      for(let i=0;i<src.count;i++){
        sample.fromBufferAttribute(src,i);
        if(accents.some((c,j)=>(!personal||j===0)&&(Math.abs(c.r-sample.r)+Math.abs(c.g-sample.g)+Math.abs(c.b-sample.b))<.002))ids.push(i);
      }
      if(!ids.length)return;
      if(!personal)n.geometry=g.clone();
      channel=n.enamel={ids,original:g};
    }
    const attr=n.geometry.attributes.color;
    for(const i of channel.ids)attr.setXYZ(i,color.r,color.g,color.b);
    attr.needsUpdate=true;
  });
}
export function clearPaint(o){
  o.root.traverse(n=>{
    if(n.enamel){n.geometry.dispose();n.geometry=n.enamel.original;delete n.enamel}
  });
  delete o.paint;
}
export function paint(o,key){
  if(key==='factory'){clearPaint(o);return}
  tint(o.root,key);o.paint=key;
}

// A two-axis shoulder mount follows the chest, including when it separates.
export function equipment(scene,robot){
  const chest=robot.mechanics.parts[1].node,mount=new T.Object3D();
  mount.position.set(.298,.694,-.105);
  chest.add(mount);
  const lamp=new T.MeshBasicMaterial();
  const metal=new T.MeshStandardMaterial({vertexColors:true,metalness:.48,roughness:.36});
  const variants={};
  for(const key of ['magnet','pulse','cutter']){
    const solid=[],lit=[];
    function block(x,y,z,w,h,d,c){
      const g=new RoundedBoxGeometry(w,h,d,1,Math.min(w,h,d)*.15);
      g.translate(x,y,z);
      if(c===null){lit.push(g);return}
      const rgb=new T.Color(c),arr=new Float32Array(g.attributes.position.count*3);
      for(let i=0;i<arr.length;i+=3)rgb.toArray(arr,i);
      g.setAttribute('color',new T.BufferAttribute(arr,3));
      solid.push(g);
    }
    block(0,0,-.015,.15,.123,.226,0x24303d);
    block(0,.038,-.012,.158,.061,.17,0xdbe2e4);
    block(0,.071,-.01,.066,.012,.09,null);
    if(key==='pulse'){
      for(const z of [.118,.154,.19,.226,.262])block(0,0,z,.104,.104,.048,z===.19?null:0x536273);
      block(0,0,.29,.129,.124,.066,0x26303a);
      block(0,0,.326,.081,.081,.009,null);
    }else{
      for(const s of [-1,1]){
        const x=key==='magnet'?s*.062:0,y=key==='magnet'?0:s*.037;
        block(x,y,.155,.05,.058,.175,0x526576);
        block(x,y,.25,.052,.061,.057,null);
      }
    }
    const group=variants[key]=new T.Object3D();
    for(const [list,material] of [[solid,metal],[lit,lamp]]){
      const mesh=new T.Mesh(mergeGeometries(list),material);
      mesh.castShadow=material===metal;group.add(mesh);
      list.forEach(g=>g.dispose());
    }
    mount.add(group);
  }
  const stand=new T.Mesh(new T.CylinderGeometry(.052,.073,.23,12),new T.MeshStandardMaterial({color:0x394659}));
  chest.add(stand);stand.position.set(.298,.563,-.105);
  const beam=new T.Mesh(new T.CylinderGeometry(.009,.015,1,8),new T.MeshBasicMaterial({transparent:true,opacity:.83,depthWrite:false}));
  const dot=new T.Mesh(new T.IcosahedronGeometry(.046,1),beam.material);
  scene.add(beam,dot);beam.visible=dot.visible=false;
  let previous,tool,ttl=0;
  function fit(color,id){
    if(previous!==color){tint(robot.root,color,true);previous=color}
    tool=id;
    for(const [k,g] of Object.entries(variants))g.visible=k===id;
    stand.visible=id!=='bare';
    lamp.color.setHex(tools[id][2]);
  }
  function flash(target,color,duration=.17){
    dot.position.copy(target);beam.material.color.setHex(color);ttl=duration;
  }
  const origin=new T.Vector3(),axis=new T.Vector3(0,1,0),dir=new T.Vector3(),neutral=new T.Quaternion();
  function draw(delta){
    const powered=robot.powered&&!robot.fault;
    lamp.color.setHex(powered?tools[tool][2]:0x212c32);
    ttl=Math.max(0,ttl-delta);
    dot.visible=beam.visible=powered&&ttl>0;
    if(!dot.visible){mount.quaternion.rotateTowards(neutral,delta*4);return}
    mount.lookAt(dot.position);
    if(tool==='bare')robot.mechanics.parts[9].node.localToWorld(origin.set(0,-.46,0));
    else mount.localToWorld(origin.set(0,0,.26));
    beam.position.lerpVectors(origin,dot.position,.5);
    dir.subVectors(dot.position,origin);beam.scale.y=dir.length();
    beam.quaternion.setFromUnitVectors(axis,dir.normalize());
    beam.material.opacity=Math.min(.87,ttl*10);
  }
  fit('factory','bare');
  return {fit,flash,draw};
}

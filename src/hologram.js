import * as T from 'three';
import {express,fits} from './evolve.js';

// Голограмма идеи: что робот сейчас придумывает и куда это должно попасть.
export function createHologram(scene){
  const root=new T.Group();root.visible=false;scene.add(root);
  const box=new T.EdgesGeometry(new T.BoxGeometry(1,1,1)),round=new T.EdgesGeometry(new T.CylinderGeometry(.5,.5,1,14).rotateZ(Math.PI/2),30);
  const idea=new T.LineBasicMaterial({color:0x4bf9e7,transparent:true,opacity:.75,toneMapped:false});
  const plan=new T.LineBasicMaterial({color:0xffb45a,transparent:true,opacity:.9,toneMapped:false});
  const face=new T.MeshBasicMaterial({color:0x37e8da,transparent:true,opacity:.09,depthWrite:false,toneMapped:false});
  const cube=new T.BoxGeometry(1,1,1),pool=[];
  const ring=new T.Mesh(new T.RingGeometry(.92,1,56),new T.MeshBasicMaterial({color:0xffb45a,transparent:true,opacity:.85,side:T.DoubleSide,toneMapped:false,depthWrite:false}));
  ring.rotation.x=-Math.PI/2;ring.visible=false;scene.add(ring);
  let shown=null,items=[],age=0;
  function piece(i){
    if(!pool[i]){
      const g=new T.Group(),edge=new T.LineSegments(box,idea),body=new T.Mesh(cube,face);
      g.add(edge,body);root.add(g);pool[i]=g;
    }
    return pool[i];
  }
  function draw(h){
    age++;
    ring.visible=!!h?.target;
    if(h?.target){ring.position.copy(h.target).setY(.05);ring.scale.setScalar(h.radius*(1+.04*Math.sin(age*.08)))}
    root.visible=!!h?.gene;
    if(!root.visible){shown=null;return}
    if(shown!==h.gene){
      shown=h.gene;items=express(h.gene);
      const y=fits(items,h.job);
      items.forEach((it,i)=>{
        const g=piece(i),wheel=['wheel'].includes(it.n.t);
        g.children[0].geometry=wheel?round:box;
        g.position.copy(it.mid);g.position.y+=y;
        if(wheel){g.quaternion.copy(it.rot);g.scale.set(.34,1.04,1.04)}
        else{g.quaternion.identity();g.scale.copy(it.box).multiplyScalar(2)}
      });
      root.position.copy(h.job.at);root.quaternion.copy(h.job.turn);
    }
    pool.forEach((g,i)=>{
      g.visible=i<items.length&&i>=h.skip;
      if(g.visible){g.children[0].material=h.solid?plan:idea;g.children[1].visible=!h.solid}
    });
    idea.opacity=.5+.3*Math.sin(age*.13);
  }
  // Проект мечты: чего ещё не хватает. Деталь, которую ставят сейчас, светится ярче.
  const site=new T.Group(),bricks=[],outlines=new Map();scene.add(site);
  // Контур профиля: крыша на проекте видна крышей, а не коробкой.
  function outline(data){
    const key=JSON.stringify([data.points,data.depth]);let g=outlines.get(key);
    if(!g){
      const l=[],n=data.points.length,z=data.depth/2;
      data.points.forEach(([x,y],i)=>{const [u,w]=data.points[(i+1)%n];l.push(x,y,z,u,w,z,x,y,-z,u,w,-z,x,y,z,x,y,-z)});
      g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(l,3));if(outlines.size>80)outlines.clear();outlines.set(key,g);
    }
    return g;
  }
  const faint=new T.LineBasicMaterial({color:0x8fb8ff,transparent:true,opacity:.3,toneMapped:false});
  const solids=new Map(),veil=new T.MeshBasicMaterial({color:0x37e8da,transparent:true,opacity:.13,depthWrite:false,side:T.DoubleSide,toneMapped:false});
  function solid(data){
    const key=JSON.stringify([data.points,data.depth]);let g=solids.get(key);
    if(!g){g=new T.ExtrudeGeometry(new T.Shape(data.points.map(p=>new T.Vector2(...p))),{depth:data.depth,bevelEnabled:false}).translate(0,0,-data.depth/2);if(solids.size>80)solids.clear();solids.set(key,g)}
    return g;
  }
  const draft=new T.LineBasicMaterial({color:0x4bf9e7,transparent:true,opacity:.75,toneMapped:false});
  function frame(g){
    site.visible=!!g;if(!g)return;
    const list=g.now?[...g.slots,g.now]:g.slots;
    list.forEach((s,i)=>{
      const b=bricks[i]??=(()=>{const x=new T.LineSegments(box,faint);x.add(new T.Mesh(cube,veil));site.add(x);return x})();
      b.visible=true;b.position.copy(s.p);b.quaternion.copy(s.q);b.geometry=s.data?outline(s.data):box;if(s.data)b.scale.set(1,1,1);else b.scale.set(...s.size);b.material=s===g.now?plan:g.draft?draft:faint;b.children[0].visible=!!g.draft;b.children[0].geometry=s.data?solid(s.data):cube;
    });
    for(let i=list.length;i<bricks.length;i++)bricks[i].visible=false;
  }
  return {draw,frame};
}

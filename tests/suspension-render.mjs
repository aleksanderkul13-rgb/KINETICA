import assert from 'node:assert/strict';
import {Scene,Object3D,Vector3 as V} from 'three';
import {makeSuspension} from '../src/suspension.js';

for(const kind of ['spring','rope']){
  const scene=new Scene(),a={root:new Object3D()},b={root:new Object3D()};
  const link={kind,a,b,anchor:new V(.1,.2,0),end:new V(.1,.2,0),length:3,damping:100};
  const item=makeSuspension(scene,link),group=scene.children[0];
  const {position,normal}=group.children[0].geometry.attributes;
  item.draw(9.81);assert(!group.visible);
  let frame=0;
  for(const g of [9.81,0,-9.81])for(const offset of [[.003,0,0],[0,.2,0],[0,-.8,0],[.01,0,1],[0,0,1],[-.01,0,1],[2,4,0],[.3,.15,-1]]){
    b.root.position.fromArray(offset);item.draw(g);assert(group.visible);
    assert.deepEqual(b.root.position.toArray(),offset);
    assert.equal(position.version,++frame);
    assert.equal(normal.version,frame);
    item.draw(g);assert.equal(position.version,frame,'не обновлять неподвижную пружину');
    for(let i=0;i<position.count;i+=6){
      const center=new V();
      for(let j=0;j<6;j++){
        const n=new V().fromBufferAttribute(normal,i+j),p=new V().fromBufferAttribute(position,i+j);
        assert(Math.abs(n.length()-1)<1e-5);
        const c=p.addScaledVector(n,-.019);
        if(!j)center.copy(c);
        assert(c.distanceTo(center)<1e-5);
      }
      if(!i)assert(center.distanceTo(link.anchor)<1e-5);
      if(i+6===position.count)assert(center.distanceTo(link.end.clone().add(b.root.position))<1e-5);
    }
  }
  link.length=6;item.draw(-9.81);assert.equal(position.version,frame+1);
  item.dispose();assert.equal(scene.children.length,0);
}
console.log('Suspension render OK: compression, direction changes, anchors, wire radius, normals and caching');

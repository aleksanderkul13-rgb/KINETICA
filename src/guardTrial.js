import {Vector3 as V} from 'three';

// Launch coordinates in the robot's frame. The camera can orbit independently.
export const throws={
  right:['К правому плечу',[-.42,1.72,4],[0,2,-9]],
  left:['К левому плечу',[.42,1.72,4],[0,2,-9]],
  sideR:['Справа',[-3.8,2.4,.15],[9,0,0]],
  sideL:['Слева',[3.8,2.4,.15],[-9,0,0]],
  overhead:['Сверху',[0,5,0],[0,-6,0]],
  miss:['Мимо',[1.5,1.72,4],[0,2,-9]]
};

export const aimed=from=>from==='right'||from==='left';
export function trajectory({from,far}){
  const [,position,velocity]=throws[from];
  if(aimed(from)&&far)return [[position[0],position[1],6.5],[0,3.55,-9]];
  return [position,velocity];
}

export function trialView(from,far){
  const [x,,z]=throws[from][1];
  if(far&&aimed(from))return {az:-Math.sign(x)*.19,target:new V(Math.sign(x)*.33,1.34,1.1),zoom:6.7};
  if(from==='miss')return {az:-.25,target:new V(.52,1.23,.38),zoom:6.25};
  if(from==='overhead')return {az:.55,target:new V(0,1.74,0),zoom:7.45};
  if(z<1)return {az:-Math.sign(x)*.25,target:new V(x*.19,1.28,0),zoom:6.25};
  return {az:Math.sign(x)*1.62,target:new V(0,1.28,.73),zoom:6.25};
}

// Observe the solver after each step. This instrument never changes motion.
// If several links touch in one tick, report the most heavily loaded one.
export function observeThrow(world,robot,item){
  const start=new V().copy(robot.body.translation());
  const speed=item.body.linvel();
  const across=new V(-speed.z,0,speed.x).normalize();
  const offset=new V();
  const record={first:'В полёте',helmet:0,shift:0};
  let elapsed=0,stop=1.1,touched=false;
  const parts=robot.mechanics.parts;
  record.sample=dt=>{
    if(elapsed>=stop||!item.collider.isValid())return;
    elapsed+=dt;
    if(!touched){
      offset.subVectors(robot.body.translation(),start);
      record.shift=Math.max(record.shift,Math.abs(across.dot(offset)));
    }
    let peak=.01,link=null;
    for(const p of parts){
      if(touched&&p.index!==2)continue;
      let impulse=0;
      world.contactPair(item.collider,p.collider,m=>{
        for(let i=0;i<m.numContacts();i++)impulse+=Math.max(0,m.contactImpulse(i));
      });
      if(p.index===2)record.helmet+=impulse;
      if(impulse>peak){peak=impulse;link=p}
    }
    if(!touched&&link){
      touched=true;stop=elapsed+.3;
      record.first=link.node.name;
    }
    if(!touched&&elapsed>=stop)record.first='Нет контакта';
  };
  return record;
}

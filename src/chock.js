import {V,Q,q,v,addBody,createWorld,parts} from './physics.js';

// Search for a printable wheel stop. Reject profiles the wheel climbs over or
// rebounds from too far. Trials use real mass, spin and contact properties.
export function designStop(o,objects,robot,gravity){
  const origin=v(o.body.translation()),speed=v(o.body.linvel()),dir=speed.clone().setY(0).normalize();
  const roll=speed.length();
  if(roll<.7||roll>3.7||gravity<1||Math.abs(speed.y)>.4||origin.y>.65)return;
  const rot=new Q().setFromAxisAngle(new V(0,1,0),Math.atan2(-dir.z,dir.x));
  const lead=Math.max(1.05,roll*.57);
  const site=origin.clone().addScaledVector(dir,lead).setY(0);
  const clear=x=>{
    if(x===o)return true;
    const [w,,d]=x===robot?[1.5,2,1.5]:x.size||parts[x.type][1];
    return v(x.body.translation()).setY(0).distanceTo(site)>Math.hypot(w,d)*.5+.65;
  };
  if(Math.max(Math.abs(site.x),Math.abs(site.z))>12.5||!clear(robot)||!objects.every(clear))return;
  const energy=roll**2/gravity;
  const depth=Math.min(1,.5+.1*Math.ceil(roll));
  const options=[];
  for(const rise of [Math.ceil(energy*6),Math.ceil(energy*10)+1,6]){
    const h=Math.min(7,Math.max(1,rise))*.05;
    const w=Math.min(.5,.2+Math.round(energy*3)*.05);
    const bevel=Math.min(2*w-.1,Math.max(.1,Math.round((.4-h)*10)/10));
    const points=[[-w,-h],[w,-h],[w,h],[-w+bevel,h]];
    const vertices=new Float32Array(points.flatMap(([x,y])=>[x,y,-depth/2,x,y,depth/2]));
    const p=site.clone().setY(h),world=createWorld();
    try{
      world.gravity=new V(0,-gravity,0);
      const wheel=addBody(world,'wheel',origin,q(o.body.rotation()),o.mass);
      wheel.collider.setFriction(o.collider.friction());wheel.collider.setRestitution(o.collider.restitution());
      wheel.body.setLinvel(speed,true);wheel.body.setAngvel(o.body.angvel(),true);
      addBody(world,'custom',p,rot,20,true,{vertices,size:[w*2,h*2,depth]});
      let passed=false;
      for(let i=0;i<100;i++){
        world.step();
        if(v(wheel.body.translation()).sub(site).dot(dir)>0){passed=true;break}
      }
      const residual=v(wheel.body.linvel()).length();
      if(!passed&&residual<roll*.8&&v(wheel.body.translation()).setY(0).distanceTo(site)<1.9)
        options.push({p,rot,data:{points,depth},score:residual+w*h*2});
    }finally{world.free()}
  }
  return options.sort((a,b)=>a.score-b.score)[0];
}

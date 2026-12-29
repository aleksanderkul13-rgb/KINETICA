import {createGrasp} from './grasp.js';
import {Vector3 as V,Quaternion as Q,MathUtils} from 'three';

const {clamp,smoothstep}=MathUtils;
const DOWN=new V(0,-1,0),X=new V(1,0,0);
const PALM=new V(0,-.485,0), ARM=.392, HAND=.485;
const vec=o=>new V().copy(o);
const local=(point,body)=>vec(point).sub(body.translation()).applyQuaternion(new Q().copy(body.rotation()).invert());


// Use the last 20 cm of the forearm collider as the hand. Its point of
// application moves with the fingers, including when a beam spins or slides.
export function createHands({world,legs,chest,head,external,groundRay,balance,canGrip=()=>true}){
  const grasp=createGrasp({world,chest,external:c=>external(c)&&canGrip(c)});
  const arms=legs.map(({s,fore,upper,fingers})=>({s,fore,upper,fingers,palm:new V()}));
  function clear(){
    Object.assign(balance,{action:'',grips:0,hands:0,press:0});
    for(const a of arms){
      grasp.release(a);
      a.contact=null;a.target=null;
      a.closure=0;a.fingers.setGrip?.(0);
    }
  }
  clear();

  function sense(a){
    const p=a.fore;
    a.palm.copy(PALM).applyQuaternion(p.ori).add(p.origin);
    a.contact=null;
    world.contactPairsWith(p.collider,other=>{
      if(!external(other))return;
      world.contactPair(p.collider,other,(manifold,flipped)=>{
        const n=vec(manifold.normal()).multiplyScalar(flipped?1:-1);
        for(let i=0;i<manifold.numSolverContacts();i++){
          if(manifold.solverContactDist(i)>.004)continue;
          const point=vec(manifold.solverContactPoint(i));
          const finger=local(point,p.body);
          if(finger.y>-.36||a.contact&&finger.y>=a.contact.finger.y)continue;
          a.contact={point,n,finger,other};
        }
      });
    });
    if(a.contact?.n.y>.48)balance.hands++;
  }

  // Two-link inverse kinematics only sets motor targets. A second, limited
  // internal force helps the palm track a nearby object during fast rotations.
  function reach(a,goal,dt,power){
    const {upper,fore,palm}=a;
    const d=goal.clone().sub(upper.origin);
    const r=clamp(d.length(),.37,ARM+HAND-.009);
    const elbow=-Math.acos(clamp((r*r-ARM*ARM-HAND*HAND)/(2*ARM*HAND),-1,1));
    const shoulder=Math.acos(clamp((ARM*ARM+r*r-HAND*HAND)/(2*ARM*r),-1,1));
    d.normalize().applyQuaternion(chest.ori.clone().invert());
    upper.local.setFromUnitVectors(DOWN,d).multiply(new Q().setFromAxisAngle(X,shoulder));
    fore.local.setFromAxisAngle(X,elbow);
    const relative=vec(chest.body.velocityAtPoint(palm)).sub(fore.body.velocityAtPoint(palm));
    const impulse=goal.clone().sub(palm).multiplyScalar(1180).addScaledVector(relative,54)
      .clampLength(0,290).multiplyScalar(dt*power*a.strength);
    fore.body.applyImpulseAtPoint(impulse,palm,true);
    chest.body.applyImpulseAtPoint(impulse.negate(),palm,true);
  }

  // Load the palm against a real contact. Internal extension forces cancel
  // in free space. Only the solver's reaction at the surface can lift K-01.
  function press(a,dt,force){
    const c=a.contact;
    if(!c||c.n.y<.48)return;
    const axis=a.upper.origin.clone().sub(c.point).normalize();
    if(axis.dot(c.n)<.26)return;
    const speed=vec(chest.body.velocityAtPoint(a.upper.origin)).sub(a.fore.body.velocityAtPoint(c.point)).dot(axis);
    const load=clamp(force-105*speed,0,465);
    const impulse=axis.multiplyScalar(dt*load*a.strength);
    balance.press+=impulse.y;
    chest.body.applyImpulseAtPoint(impulse,a.upper.origin,true);
    a.fore.body.applyImpulseAtPoint(impulse.negate(),c.point,true);
  }

  // Contract the elbow against an anchor. Both forces share a line of action.
  // A light beam is pulled toward the robot instead of supporting its weight.
  function pull(a,dt,goal,effort){
    const arm=goal.clone().sub(a.upper.origin);
    const length=arm.length();
    if(length<.03)return;
    const axis=arm.divideScalar(length);
    const dv=vec(a.grip.body.velocityAtPoint(goal)).sub(chest.body.velocityAtPoint(a.upper.origin));
    const load=clamp(1450*(length-.54)+dv.dot(axis)*125+effort*145,0,520);
    const impulse=axis.multiplyScalar(dt*load*a.strength);
    chest.body.applyImpulseAtPoint(impulse,a.upper.origin,true);
    a.fore.body.applyImpulseAtPoint(impulse.negate(),goal,true);
  }

  function update(dt,travel,{powered=true,stage='fall',effort=0,unload=0,leading=0,lateral=0,back=0,post=0,free=false,open=false,drop=false,rush=0}={}){
    const rising=stage==='rise',approach=stage==='stumble';
    balance.grips=balance.hands=balance.press=0;
    let reaching=false,bracing=false;
    // Keep a counterweight arm free only while the intended post can
    // reach solid ground. At a gap let the other palm take over.
    if(post&&free){
      const arm=arms.find(a=>a.s===post);
      if(!arm.grip&&!groundRay(arm.upper.origin,1.02))free=false;
    }
    const faceFirst=!rising&&head.velocity.y<-2&&head.point.y<chest.point.y+.32;
    const shield=faceFirst?arms.reduce((a,b)=>a.palm.y<b.palm.y?a:b):null;
    for(const a of arms){
      a.strength=Math.min(a.upper.drive,a.fore.drive);
      if(a.fore.loose||a.strength<.12){
        grasp.release(a);a.contact=a.target=null;a.guarding=false;a.fingers.setGrip(0);continue;
      }
      sense(a);
      a.guarding=false;
      a.release-=dt;
      // Preserve load-bearing grips through the pull. Open one hand at
      // a time as the legs take over, without a time limit on hanging.
      const letGo=unload>(a.s<0?.35:.78);
      if(!powered||letGo)grasp.release(a,.18);
      const tracking=powered&&!letGo&&(a.grip||a!==shield&&(!rising||stage==='rise'&&effort>.1));
      const target=tracking&&a.release<=0?grasp.seek(a,dt):null;
      a.closure=MathUtils.damp(a.closure,a.grip?1:target?.08:0,a.grip?35:18,dt);
      a.fingers.setGrip?.(a.closure);
      if(a.grip){
        balance.grips++;
        pull(a,dt,target,effort);
      }
      if(target){
        reach(a,target,dt,a.grip?.45:1.45);
        reaching=true;
        continue;
      }
      if(approach||stage==='roll')continue;
      if(open&&!a.contact){bracing=true;continue}
      if(rising&&post&&free&&a.s!==post)continue;
      const origin=a.upper.origin;
      const lead=clamp((-chest.velocity.y-4)*.26,0,1.8);
      const floor=groundRay(origin,1.85+lead);
      const h=floor?.timeOfImpact??Infinity;
      // Predict when this shoulder will enter arm's reach of the surface.
      // The trailing arm can guard the temple longer in a sideways fall.
      const outward=new V(a.s,0,0).applyQuaternion(chest.ori).setY(0);
      const horizon=(drop?.22:.137)+.041*outward.dot(travel)+.034*back+.046*Math.min(0,lateral*a.s);
      const closing=Math.max(0,-a.upper.velocity.y);
      if(!rising&&!a.contact&&h>.73+horizon*(closing-.5*world.gravity.y*horizon)){
        a.guarding=true;
        continue;
      }
      if(rising&&(unload>(leading?a.s===leading?.28:.82:.5)||h>1.02))continue;
      const span=rising?.16:clamp(.17+h*.35,.22,.59)*(1-.55*back)*(drop?.6:1);
      const aim=origin.clone().addScaledVector(outward,.14+.14*back).addScaledVector(travel,span);
      aim.y=origin.y-clamp(h-.032,.22,.77);
      if(drop&&!a.contact){
        // A ray under the shoulder can still hit the deck after the palm
        // has passed the edge. Keep the elbow bent until a real post is near.
        const surface=groundRay(aim.clone().setY(origin.y),3.7);
        if(!surface||surface.timeOfImpact>h+.28){a.guarding=true;continue}
        if(rush){
          const near=clamp(head.velocity.y/-4,0,1)*clamp((origin.y+.42-head.point.y)/.35,0,1);
          const shield=head.point.clone().addScaledVector(outward,.18);
          shield.y=Math.max(shield.y-.45,origin.y-.76);
          aim.lerp(shield,near*.83*rush);
        }
      }
      if(a.contact?.n.y>.48){
        const behind=a.contact.point.clone().sub(origin).dot(travel)<-.16;
        aim.lerp(a.contact.point,behind?.16:.84);
        aim.y=a.contact.point.y+.025;
        press(a,dt,rising?355*effort:powered?205:0);
      }
      reach(a,aim,dt,powered?1:.22);
      bracing=true;
    }
    balance.action=balance.grips?'Захват':reaching?'Тянется к опоре':
      rising&&balance.press>.1?'Отталкивание':balance.hands?'Упор руками':
      bracing?'Защита':rising||approach?'':'Группировка';
  }
  return {update,clear,arms,nearby:()=>arms.some(a=>!a.fore.loose&&grasp.nearby(a))};
}

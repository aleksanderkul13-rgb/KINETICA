import {armor} from './armor.js';
import {incomingVelocity} from './dynamics.js';
import {MathUtils,Vector3 as V,Quaternion as Q} from 'three';

const {clamp,smoothstep}=MathUtils;
const labels=['Таз','Корпус','Голова','Правое плечо','Правый локоть','Правое бедро','Правое колено','Правая стопа',
  'Левое плечо','Левый локоть','Левое бедро','Левое колено','Левая стопа'];
// Stroke in metres per radian of pinion rotation. A separate rack on each
// side slides parallel to the parent link, even when the joint folds fully.
export const racks={
  'Предплечье':{radius:.043,sign:-1,range:2.4,neutral:.38,area:.00034,k:3100,d:62,span:.35},
  'Голень':{radius:.054,sign:1,range:2.45,neutral:.26,area:.00055,k:4700,d:98,span:.425},
  'Стопа':{radius:.042,sign:1,range:1.75,offset:1,neutral:-.11,area:.00029,k:2700,d:56,span:.365}
};
export function rackTravel(q,spec){
  const angle=2*Math.atan2(q.x*Math.sign(q.w||1),Math.abs(q.w));
  return spec.radius*clamp(angle*spec.sign+(spec.offset||0),0,spec.range);
}
const ambient=22;
function cylinder(p,spec,system){
  const {radius,area,k,d,neutral,sign}=spec;
  const axis=new V(),spin=new V(),rot=new Q();
  const arm=sign*radius;
  const natural=arm*neutral+radius*(spec.offset||0);
  return {stroke:0,spring:0,pressure:0,speed:0,torque:0,
    transmit(dt){
      const base=p.parent;
      axis.set(1,0,0).applyQuaternion(base.ori);
      rot.copy(base.ori).invert().multiply(p.ori);
      this.stroke=rackTravel(rot,spec);
      this.speed=spin.subVectors(p.spin,base.spin).dot(axis)*arm;
      // Virtual work: dx = r dθ, τ = F r. The valve requests the remainder
      // after the return spring and dashpot. With the pump off only passive
      // forces remain. Relief and flow limits bound both directions.
      this.spring=k*(natural-this.stroke);
      const passive=this.spring-d*this.speed;
      const request=p.moment.dot(axis)/dt;
      const demand=(request/arm-passive)/area;
      const supply=system.power?system.pump*1e6*system.oil*p.drive:0;
      const limit=supply/(1+.18*Math.abs(this.speed));
      const pressure=clamp(demand,-limit,limit);
      this.pressure=pressure/1e6;
      this.torque=(passive+pressure*area)*arm;
      // Replace the commanded axis torque in the composite drive. The
      // differential is internal, so pressure loss cannot propel the robot.
      p.moment.addScaledVector(axis,-request*dt).addScaledVector(axis,this.torque*dt);
      base.moment.addScaledVector(axis,(request-this.torque)*dt);
    }
  };
}

export function validDamage(data){
  const range=(x,max)=>Number.isFinite(x)&&x>=0&&x<=max;
  const covers=data?.covers??[];
  if(!Array.isArray(covers)||covers.length>13||!covers.every(a=>Array.isArray(a)&&a.length===8&&
    Number.isInteger(a[0])&&range(a[0],12)&&a.slice(1).every(n=>range(Math.abs(n),40))&&
    Math.abs(Math.hypot(...a.slice(4))-1)<.01))return false;
  return data&&(data.toughness===undefined||range(data.toughness,300)&&data.toughness>=50)&&typeof data.enabled==='boolean'&&range(data.pump,24)&&range(data.oil,1)&&
    Array.isArray(data.links)&&data.links.length===labels.length&&data.links.every((l,i)=>
      Array.isArray(l)&&l.length===5&&range(l[0],1)&&range(l[1],1)&&range(l[2],200)&&
      typeof l[3]==='boolean'&&(!l[3]||i>0)&&range(l[4],1));
}

export function createMechanics(world,sk,model){
  const {parts,bodies,main}=sk;
  const plates=armor(world,parts,model.root);
  const system={enabled:false,toughness:180,power:true,pump:20,oil:1,parts,broken:0,last:null};
  let fresh=true;
  for(const [i,p] of parts.entries()){
    p.label=labels[i];
    p.index=i;
    const spec=racks[p.node.name];
    if(spec)p.ram=cylinder(p,spec,system);
    p.health={};
  }
  function service(){
    fresh=true;plates.clear();
    system.oil=1;system.broken=0;system.last=null;
    for(const p of parts){
      Object.assign(p.health,{wear:0,strain:0,temp:ambient,leak:0,crush:0,delay:0});
      p.drive=1;
      if(p.ram)Object.assign(p.ram,{pressure:0,spring:0,speed:0,torque:0});
    }
    model.clearEffects();
  }
  function breakAt(p){
    if(!p.joint)return;
    sk.fracture(p);
    system.broken++;
    model.burst(p,true);
  }
  function hit(p,j,dt=0,closing=Infinity){
    // J²/(2m) is an equivalent impact energy for this link. Separate
    // short shocks from sustained clamping loads and normal foot pressure.
    const h=p.health;
    const foot=p.node.name==='Стопа';
    const capacity=(420+44*p.mass+(foot?430:p.node.name==='Предплечье'?190:0))*system.toughness/100;
    // Impacts on a planted foot or palm decelerate the rest of the
    // frame too. Limit the work by the measured closing speed.
    const energy=.5*j*Math.min(j/p.mass,closing);
    const shock=Math.max(0,energy-(foot?195:68)-3*p.mass)/capacity;
    const crush=dt&&h.crush>.08?Math.max(0,j/dt-2900-p.mass*85)*dt/(capacity*2):0;
    const dose=shock+(dt?crush:0);
    if(dose<.002)return;
    const absorbed=Math.min(1-h.wear,dose);
    h.wear=Math.min(1,h.wear+dose);
    // The crumple zone absorbs most of the first blow. Further hits on
    // exposed bearings do considerably more structural damage.
    h.strain=Math.min(1,h.strain+absorbed*.18+(dose-absorbed)*.54);
    if(p.ram||p===parts[1])h.leak=Math.max(h.leak,smoothstep(h.wear,.64,1)*.52+.48*smoothstep(h.strain,.28,.85));
    if(!system.last||system.last.age>.65||energy>=system.last.energy)
      system.last={index:p.index,energy:Math.round(energy),age:0};
    if(shock>.12)model.burst(p,false);
    if(h.wear>=1&&!p.debris){
      plates.release(p);
      model.burst(p,true);
    }
    // Propagate only residual stress through neighbouring fasteners. The
    // first yielding joint unloads the rest. No global destruction flag.
    if(dose>1){
      for(const link of parts){
        if(!link.joint||!(link.parent===p||p.joint&&link===p.parent))continue;
        const lever=link.origin.distanceTo(p.point);
        link.health.strain=Math.min(1,link.health.strain+Math.min(.36,(dose-1)*(.055+.13*lever)));
      }
    }
  }
  function collisions(dt){
    // Collect first. Removing a joint while Rapier is visiting a contact
    // manifold would invalidate the borrowed world.
    for(const p of parts){
      let impulse=0,closing=0;
      world.contactPairsWith(p.collider,other=>{
        if(other.isSensor()||bodies.includes(other.parent()))return;
        world.contactPair(p.collider,other,(m,flipped)=>{
          let sum=0;
          for(let n=0;n<m.numContacts();n++)sum+=Math.max(0,m.contactImpulse(n));
          if(sum<=impulse)return;
          impulse=sum;
          const point=m.numSolverContacts()?m.solverContactPoint(0):p.point;
          const v=new V().subVectors(point,p.point).cross(p.spin).negate().add(p.velocity);
          const object=other.parent();
          if(object)v.sub(incomingVelocity(object,point));
          closing=Math.max(0,v.dot(m.normal())*(flipped?-1:1));
        });
      });
      p.health.crush=impulse/dt>2900+p.mass*85?p.health.crush+dt:0;
      if(impulse>0)hit(p,impulse,dt,closing);
    }
  }
  function tick(dt,power){
    system.power=power;
    if(system.last)system.last.age+=dt;
    if(system.enabled&&!fresh)collisions(dt);
    fresh=false;
    for(const p of parts){
      const h=p.health,ram=p.ram;
      if(system.enabled&&h.strain>=1&&p.joint){
        h.delay+=dt;
        if(h.delay>.075)breakAt(p);
      }
      if(p.loose){
        p.drive=0;
        if(ram)ram.pressure=ram.torque=0;
        continue;
      }
      if(system.enabled){
        const watts=ram?Math.abs(ram.pressure*1e6*ram.speed)*racks[p.node.name].area:0;
        const loss=power&&system.oil>0?h.leak*system.pump/20:0;
        system.oil=Math.max(0,system.oil-loss*dt*.024);
        h.temp=clamp(h.temp+dt*(watts*.006+loss*12-(h.temp-ambient)*.085),ambient,200);
        if(h.temp>105)h.wear=Math.min(1,h.wear+dt*(h.temp-105)*.001);
        // Accumulated excessive relative velocity damages the bearings.
        if(p.parent){
          const excess=Math.max(0,p.spin.distanceTo(p.parent.spin)-28);
          h.strain=Math.min(1,h.strain+dt*excess*excess*.0005);

        }
      }
      const heat=1-.85*smoothstep(h.temp,78,135);
      const integrity=(1-.29*smoothstep(h.wear,.36,1))*(1-smoothstep(h.strain,.24,.92));
      const hydraulic=ram?(.18+.82*system.oil*system.pump/20)*(1-.66*h.leak):1;
      p.drive=clamp(integrity*heat*hydraulic,0,1);
    }
    model.stepEffects(dt,system.enabled&&power&&system.oil>0&&system.pump>0);
  }
  function save(){
    return {toughness:system.toughness,covers:plates.save(),enabled:system.enabled,pump:system.pump,oil:system.oil,links:parts.map(p=>{
      const h=p.health;
      return [h.wear,h.strain,h.temp,!!p.parent&&!p.joint,h.leak];
    })};
  }
  function load(data){
    if(!data){system.enabled=false;system.pump=20;system.toughness=180;return}
    if(!validDamage(data))throw Error('Повреждены данные приводов');
    system.toughness=data.toughness??180;
    for(const [index,...pose] of data.covers??[])plates.release(parts[index],pose);
    system.enabled=data.enabled;system.oil=data.oil;system.pump=data.pump;
    data.links.forEach(([wear,strain,temp,broken,leak],i)=>{
      const p=parts[i];
      Object.assign(p.health,{wear,strain,temp,leak});
      if(broken){sk.fracture(p);system.broken++}
    });
  }
  // Instrumented hammer, specified by the kinetic energy delivered to
  // this mass. The same impulse also enters the ordinary contact model.
  function strike(index,direction,energy){
    const p=parts[index];
    const j=Math.sqrt(2*p.mass*clamp(energy,1,5000));
    p.body.applyImpulse(direction.clone().normalize().multiplyScalar(j),true);
    if(system.enabled){system.last=null;hit(p,j)}
  }
  return Object.assign(system,{plates,service,save,load,tick,strike});
}

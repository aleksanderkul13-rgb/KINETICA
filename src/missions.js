import {shaftSpeed} from './physics.js';
import {magnetReach} from './devices.js';

export const missions={
  circle:{
    title:'Ящик в круге',hint:'Отпусти ящик на полу в круге на 2 с',
    time:40,parts:0,hold:2,target:{x:.5,z:-6.6,r:1.2}
  },
  aim:{
    title:'Меткий бросок К-01',hint:'Дождись броска К-01 и остановки его ящика в круге',
    time:40,parts:0,hold:2,target:{x:.5,z:-6.6,r:1.2}
  },
  drive:{
    title:'Привод вместе с К-01',hint:'Поставь отдельно мотор и колесо, включи интеллект',
    time:60,parts:2,hold:1
  }
};

function onFloor({objects,links,world,drag},o,target){
  if(o.type!=='crate'||o.fixed||!o.body.isDynamic()||o.inventing||drag===o||links.some(l=>l.a===o||l.b===o))return false;
  const p=o.body.translation(),v=o.body.linvel(),w=o.body.angvel();
  if(Math.hypot(p.x-target.x,p.z-target.z)>=target.r||p.y>.85||
     Math.hypot(v.x,v.y,v.z)>.3||Math.hypot(w.x,w.y,w.z)>.6)return false;
  if(objects.some(x=>{
    if(x.type!=='magnet'||!x.active||!x.gain)return false;
    const c=x.body.translation();
    return Math.hypot(c.x-p.x,c.y-p.y,c.z-p.z)<magnetReach;
  }))return false;
  let supported=false;
  world.contactPairsWith(o.collider,c=>{
    if(!c.parent())world.contactPair(o.collider,c,m=>{
      for(let j=0;j<m.numContacts();j++)if(m.contactDist(j)<.008)supported=true;
    });
  });
  return supported;
}

// Undo retains indices in its own snapshot. No stale physics references are
// reused when a scene is reconstructed, even after deletion or a mission reset.
export function tracker(mission,saved={}){
  let {time=0,held=0,used=0,thrown=false,interrupted=false}=saved;
  let cargo=null,candidate=null,result=null;
  const approved=new Set(),prefab=new Set();
  const drive=mission===missions.drive,aim=mission===missions.aim;
  return {mission,
    bind(mind,objects,links){
      cargo=saved.cargo===undefined?objects.find(o=>o.type==='crate'):objects[saved.cargo];
      candidate=(drive?links:objects)[saved.subject];
      for(const i of saved.approved||[])if(links[i])approved.add(links[i]);
      for(const i of saved.prefab||[])if(objects[i])prefab.add(objects[i]);
      mind.assist(drive?'axle':'');
      if(aim&&cargo&&!thrown&&!interrupted)mind.throwTo(cargo,mission.target.x,mission.target.z);
    },
    copy(objects,links){
      return tracker(mission,{time,held,used,thrown,interrupted,cargo:objects.indexOf(cargo),
        subject:(drive?links:objects).indexOf(candidate),
        approved:[...approved].map(l=>links.indexOf(l)).filter(i=>i>=0),
        prefab:[...prefab].map(o=>objects.indexOf(o)).filter(i=>i>=0)});
    },
    created(){used++},
    prebuilt(parts){for(const o of parts)prefab.add(o)},
    assembled(l){
      if(drive&&l?.drive&&l.kind==='hinge'&&[l.a.type,l.b.type].sort().join()==='motor,wheel'&&!prefab.has(l.a)&&!prefab.has(l.b))approved.add(l);
    },
    released(o){if(aim&&o===cargo)thrown=true},
    touched(o){if(aim&&o===cargo)interrupted=true},
    get progress(){
      if(aim&&(interrupted||!cargo))return 'Ящик изменён · повтори миссию через дискету';
      if(held>0)return (drive?'Привод вращается':'Ящик на полу')+' · '+held.toFixed(1).replace('.',',')+' / '+mission.hold+' с';
      return mission.hint;
    },
    get report(){return {title:mission.title,used,held,time,thrown,interrupted}},
    step(dt,scene){
      if(result)return null;
      time+=dt;
      let next;
      if(drive){
        next=scene.links.find(l=>approved.has(l)&&l.drive.active&&l.drive.rpm&&
          scene.drag!==l.a&&scene.drag!==l.b&&Math.abs(shaftSpeed(l))>.35);
      }else if(aim){
        if(!scene.objects.includes(cargo))interrupted=true;
        if(!interrupted&&thrown&&onFloor(scene,cargo,mission.target))next=cargo;
      }else{
        const ok=o=>onFloor(scene,o,mission.target);
        next=candidate&&scene.objects.includes(candidate)&&ok(candidate)?candidate:scene.objects.find(ok);
      }
      if(!next||next!==candidate)held=0;
      candidate=next;
      if(!next)return null;
      held+=dt;
      if(held+1e-8<mission.hold)return null;
      const stars=1+(time<=mission.time)+(used<=mission.parts);
      return result={time:Math.round(time*10)/10,used,stars};
    }
  };
}

const flat=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const missions={
  circle:{
    title:'Ящик в круге',hint:'Перетащи ящик в круг и отпусти',
    time:40,parts:0,hold:2,           // 40 секунд, без новых деталей
    target:{x:.5,z:-6.6,r:1.2},
    done:({objects},m)=>objects.some(o=>o.type==='crate'&&
      flat(o.body.translation(),m.target)<m.target.r&&
      Math.hypot(o.body.linvel().x,o.body.linvel().z)<.3)
  },
  aim:{
    title:'Меткий бросок К-01',hint:'Смотри, как робот бросает ящик в круг',
    time:40,parts:0,hold:2,
    target:{x:.5,z:-6.6,r:1.2},
    start:({mind,objects},m)=>mind.throwTo(
      objects.find(o=>o.type==='crate'),m.target.x,m.target.z),
    done:(world,m)=>missions.circle.done(world,m)
  },
  drive:{
    title:'Привод вместе с К-01',
    hint:'Поставь мотор и колесо, потом включи интеллект',
    time:60,parts:2,hold:0,
    done:({links})=>links.some(l=>l.kind==='hinge'&&
      [l.a.type,l.b.type].sort().join()==='motor,wheel')
  }
};
// Следит за временем и считает звёзды.
export function tracker(mission,partsAtStart){
  let time=0,held=0,result=null;
  return {mission,step(dt,world){
    if(result)return null;
    time+=dt;
    held=mission.done(world,mission)?held+dt:0;
    if(held<=mission.hold)return null;
    const used=world.objects.length-partsAtStart;
    const stars=1+(time<=mission.time)+(used<=mission.parts);
    return result={time:Math.round(time),used,stars};
  }};
}

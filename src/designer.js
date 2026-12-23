import {V,Q,q,v,addBody,createWorld,makeLink,rebuildSuspension,parts} from './physics.js';
import {windLoad} from './dynamics.js';

const pos=o=>v(o.body.translation());
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const pack=p=>p.toArray().map(n=>Math.round(n*1000)/1000);
const up=new V(0,1,0);
const nodeData={points:[[-.2,-.2],[.2,-.2],[.2,.2],[-.2,.2]],depth:.4};
const close=(a,b)=>a.distanceTo(b)<.55;

// Each edge pulls from a socket on an existing body or from a new anchor.
// Balance the vertical load analytically, then measure the coupled system.
export function generate(load,target,objects,gravity,index,prior,random=Math.random){
  const s=parts[load.type][1],mass=load.body.mass();
  const anchors=objects.filter(o=>o.fixed&&o.type!=='base'&&pos(o).distanceTo(target)<5.5&&pos(o).y>target.y+.4);
  const known=prior?.design;
  const refine=index>=10&&known;
  const count=refine?clamp(known.edges.length+(prior.speed>.3?1:0),3,5):index===0&&known?known.edges.length:1+index%5;
  const span=refine?clamp(known.span*1.35,1.9,2.4):index===0&&known?known.span:.6+random()*1.5;
  const rise=refine?1.55:index===0&&known?known.rise:1.55+random()*1.6;
  const phase=random()*Math.PI*2;
  const edges=[];
  for(let i=0;i<count;i++){
    const angle=phase+i*Math.PI*2/count;
    const radial=new V(Math.cos(angle),0,Math.sin(angle));
    const socket=radial.clone().multiply(new V(...s)).multiplyScalar(count===1?0:.32);
    socket.y=s[1]*.36;
    const at=target.clone().add(socket);
    const anchor=at.clone().addScaledVector(up,rise).addScaledVector(radial,count===1?0:span);
    const reuse=!refine&&anchors.length&&i<anchors.length&&index%3===1?anchors[i]:null;
    const branch=!refine&&!reuse&&i>0&&index%3===2&&random()<.58;
    if(reuse)anchor.copy(pos(reuse));
    else if(branch)anchor.fromArray(edges[i-1].anchor);
    else if(objects.some(o=>o!==load&&o.collider.containsPoint(anchor))||edges.some(e=>close(new V(...e.anchor),anchor)))return null;
    if(Math.max(Math.abs(anchor.x),Math.abs(anchor.z))>12.95||anchor.y>10.2)return null;
    const gap=anchor.distanceTo(at),vertical=Math.max(.2,(anchor.y-at.y)/gap);
    const k=clamp(mass*(index===0&&known?known.rate:34+index*6)/count,90,14000);
    const length=clamp(gap-mass*gravity/(count*k*vertical),.08,15);
    const cable=!refine&&i>0&&count>2&&index%4===3&&random()<.55;
    edges.push({anchor:pack(anchor),socket:pack(socket),reuse:reuse?objects.indexOf(reuse):-1,
      kind:cable?'rope':'spring',length:cable?gap+.045:length,stiffness:k,damping:clamp(1.75*Math.sqrt(k*mass/count),15,1450)});
  }
  return {edges,span,rise,rate:edges[0].stiffness*count/mass};
}
export function attachDesign(api,load,design){
  const made=[],joints=[],mounts=new Map();
  for(const e of design.edges){
    const at=new V(...e.anchor),end=new V(...e.socket).add(pos(load));
    const key=e.anchor.join(',');
    let a=e.reuse>=0?api.objects[e.reuse]:mounts.get(key);
    if(!a){
      a=api.spawn('custom',at,new Q(),{data:nodeData,fixed:true,mass:6,paint:'sun'});
      made.push(a);mounts.set(key,a);
      if(api.conditions){
        const n=Math.ceil((10.62-at.y)/3.2),half=Math.ceil((10.62-at.y)*10/n)/20;
        const data={points:[[-half,-.1],[half,-.1],[half,.1],[-half,.1]],depth:.2};
        const rot=new Q().setFromAxisAngle(new V(0,0,1),Math.PI/2);
        for(let i=0;i<n;i++)made.push(api.spawn('custom',at.clone().addScaledVector(up,(2*i+1)*half),rot,{data,fixed:true,mass:8,paint:'night'}));
      }
    }
    joints.push(api.connect(a,load,e.kind,at,'x',{...e,end}));
  }
  return {made,joints};
}
export function meter(load,target){
  let error=0,velocity=0,n=0,peak=0;
  return {sample(t){
    const speed=v(load.body.linvel()).length();
    peak=Math.max(peak,speed);
    if(t>2){n++;error+=pos(load).distanceTo(target);velocity+=speed}
  },result(){
    const miss=error/Math.max(1,n),speed=velocity/Math.max(1,n);
    return {miss,speed,peak,pass:miss<.32&&speed<.36,
      score:Math.round(clamp(100-65*miss-28*speed-2*Math.max(0,peak-6),0,100))};
  }};
}
// A private disposable Rapier world keeps failed drafts out of the player's scene.
// Nearby clutter is treated as static during design. The live test is authoritative.
export function simulate(load,design,target,objects,gravity,wind){
  const world=createWorld();world.gravity=new V(0,-gravity,0);
  try{
    const cargo=addBody(world,load.type,pos(load),q(load.body.rotation()),load.mass);
    cargo.collider.setFriction(load.collider.friction());
    cargo.collider.setRestitution(load.collider.restitution());
    cargo.body.setLinvel(load.body.linvel(),true);cargo.body.setAngvel(load.body.angvel(),true);
    const proxies=[];
    for(const [i,o] of objects.entries()){
      if(o===load)continue;
      if(o.type==='custom'){
        const s=o.size;
        if(!s)continue;
        const vertices=[];
        for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])vertices.push(x*s[0]/2,y*s[1]/2,z*s[2]/2);
        proxies[i]=addBody(world,o.type,pos(o),q(o.body.rotation()),o.mass,true,{size:s,vertices});
      }else proxies[i]=addBody(world,o.type,pos(o),q(o.body.rotation()),o.mass,true);
    }
    const {joints}=attachDesign({objects:proxies,spawn:(_,at)=>addBody(world,'custom',at,new Q(),6,true,
      {size:[.4,.4,.4],vertices:[-.2,-.2,-.2,.2,-.2,-.2,.2,.2,-.2,-.2,.2,-.2,-.2,-.2,.2,.2,-.2,.2,.2,.2,.2,-.2,.2,.2]}),
      connect:(...args)=>makeLink(world,...args)},cargo,design);
    const test=meter(cargo,target);
    for(let i=0;i<165;i++){
      for(const j of joints)rebuildSuspension(world,j,true);
      if(wind)windLoad(cargo.body,parts[load.type][1],wind,1/60);
      world.step();test.sample((i+1)/60);
    }
    return test.result();
  }finally{world.free()}
}
export const eligible=(o,attached)=>!o.fixed&&!o.prototypePart&&['crate','wheel','gyro','beam','panel','motor','pillar'].includes(o.type)&&!attached(o).length;

export function project(api,load,offset,history,say,focus){
  const {gravity,wind}=api.conditions(),start=pos(load),target=start.clone().add(offset);
  if(gravity<=0||offset.length()<.4||target.y<.52||target.y>6.3||Math.max(Math.abs(target.x),Math.abs(target.z))>12.4){
    say('Выбери другую точку внутри ангара и положительную гравитацию.');return null;
  }
  const prior=history.filter(r=>r.goal==='delivery'&&r.type===load.type&&Math.abs(r.gravity-gravity)<.5&&Math.abs(r.wind-wind)<2&&
    Math.abs(r.mass-load.mass)<5&&new V(...r.offset).distanceTo(offset)<.8).sort((a,b)=>b.score-a.score)[0];
  const center=target.clone().lerp(start,.5);
  if(focus)api.view(center,true);
  const owned=[load],drafts=[];
  const layout=api.objects.map(o=>({o,fixed:o.fixed,at:pos(o)}));
  let age=0,elapsed=0,best,test,baseline,installed,stage='Расчёт',index=0;
  const label=()=>stage==='Расчёт'?'Расчёт · '+index+'/12':stage;
  say(prior?'Нашёл похожую задачу в журнале. Пересчитаю крепления.':'Куда тянуть, понятно. Теперь выясню, за что.');
  function tick(dt){
    if((!installed&&api.objects.length!==layout.length)||layout.some(({o,fixed,at},i)=>
      api.objects[i]!==o||o.fixed!==fixed||fixed&&pos(o).distanceTo(at)>.02)){
      say('Крепления изменились. Старый расчёт отменяю.');return null;
    }
    age+=dt;elapsed+=dt;
    const at=pos(load),delta=at.clone().sub(api.robot.body.translation());
    const response={move:new V(),yaw:Math.atan2(delta.x,delta.z),attention:{point:at,work:age},status:label()};
    if(!installed&&at.distanceTo(start)>.42){say('Груз уже в пути. Расчёт устарел.');return null}
    if(stage==='Расчёт'&&elapsed>.15){
      elapsed=0;
      if(!baseline)baseline=simulate(load,{edges:[]},target,api.objects,gravity,wind);
      const parent=index>=10&&best?{design:best.design,...best.result}:prior;
      const design=generate(load,target,api.objects,gravity,index++,parent,api.random);
      if(design){
        const result=simulate(load,design,target,api.objects,gravity,wind);
        const cost=(result.pass?0:1)+result.miss+.42*result.speed+.025*design.edges.length+.02*Math.max(0,result.peak-6);
        drafts.push({design,...result});
        if(!best||cost<best.cost)best={design,cost,result};
      }
      if(index===12){
        if(!best||best.result.miss>=baseline.miss){say('Свободного пути для груза нет. Сдвинь препятствие или цель.');return null}
        stage='Монтаж';
        const n=best.design.edges.length;
        say('Проверил '+drafts.length+' схем. Установлю '+n+(n===1?' тягу':n<5?' тяги':' тяг')+'. По расчёту до цели останется '+Math.round(best.result.miss*100)+' см.');
      }
    }else if(stage==='Монтаж'&&elapsed>1.3){
      api.remember();
      installed=attachDesign(api,load,best.design);
      for(const o of installed.made){o.experiment=true;owned.push(o)}
      api.sound?.('spring',.8,1,at);api.kit.flash(at,0x42ffe4,.3);
      test=meter(load,target);stage='Доставка';elapsed=0;
    }else if(stage==='Доставка'){
      if(installed.joints.some(j=>!api.links.includes(j)))return null;
      test.sample(elapsed);
      if(elapsed>=2.75){
        const result=test.result();
        const idea=(result.pass?'Доставлено. ':'Промах. ')+
          'До цели было '+Math.round(start.distanceTo(target)*100)+' см, осталось '+Math.round(result.miss*100)+' см. '+
          (result.pass?'Ни один грузчик не пострадал.':result.speed>.36?'Нужно лучше гасить раскачку.':'Проверю, что мешало грузу.');
        const record={goal:'delivery',type:load.type,mass:load.mass,gravity,wind,offset:pack(offset),target:pack(target),
          design:best.design,parent:prior?history.indexOf(prior)+1:null,baseline:baseline.miss,drafts,idea,...result};
        load.prototypePart=true;
        for(const o of installed.made)o.prototypePart=true;
        say(idea,5);return {record,response};
      }
    }
    return {response};
  }
  return {tick,owned,target,gravity,wind,label};
}

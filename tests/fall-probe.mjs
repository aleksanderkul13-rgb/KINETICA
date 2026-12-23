// Diagnostic only. Match the starting pose, impulse and deck in balance-probe.
// node tests/fall-probe.mjs 8 5.2 7 [deck]
import R from '@dimforge/rapier3d-compat';
import {Scene} from 'three';
import {createRobot} from '../src/robot.js';
import {supportImpulse} from './impact.mjs';
import {V,Q,createWorld,dt,addBody,bearing,applyGyro,defaultSettings} from '../src/physics.js';

const args=process.argv.slice(2),deck=args.includes('deck');
const values=args.filter(a=>a!=='deck').map(Number);
const [dirs=4,force=5.2,seconds=6]=values;
if(values.length>3||!Number.isSafeInteger(dirs)||dirs<1||!Number.isFinite(force)||force<0||
   !Number.isFinite(seconds)||seconds<dt){
  console.log('node tests/fall-probe.mjs [направлений=4] [толчок=5.2] [секунд=6] [deck]');
  process.exit(args.includes('--help')?0:2);
}
await R.init();

function trial(angle){
  const world=createWorld(),settings=defaultSettings();
  const robot=createRobot({world,scene:new Scene(),position:new V(0,(deck?.9:0)+.025,0)});
  let table;
  if(deck){
    const base=addBody(world,'base',new V(0,.36,0),new Q(),500,true);
    table=addBody(world,'deck',new V(0,.72,0));
    bearing(world,base,table);
  }
  const arms=[],head=robot.bodyFor(robot.eye),chest=robot.bodyFor(robot.root.getObjectByName('Корпус'));
  robot.root.traverse(node=>{if(node.name==='Предплечье')arms.push(robot.bodyFor(node))});
  if(arms.length!==2||head===robot.body||chest===robot.body)throw Error('Не найдены звенья К-01');
  const step=yaw=>{
    if(table)applyGyro(table.body,settings);
    robot.step(dt,undefined,yaw);
    world.step();
    robot.sync();
  };
  try{
    for(let i=0;i<Math.round(1.5/dt);i++)step(0);
    robot.push(new V(Math.sin(angle),.1,Math.cos(angle)).normalize(),force);
    let firstPalm,firstHead,peakHead=0,riseFrames=0,liftFrames=0,riseImpulse=0,gripFrames=0,tuckFrames=0;
    for(let i=1;i<=Math.round(seconds/dt);i++){
      step();
      const palms=arms.reduce((total,arm)=>total+supportImpulse(world,robot,arm,true),0);
      const skull=supportImpulse(world,robot,head);
      if(palms>0)firstPalm??=i*dt;
      if(skull>0)firstHead??=i*dt;
      peakHead=Math.max(peakHead,skull);
      if(robot.state==='Подъём'&&palms>0){
        riseFrames++;
        riseImpulse+=palms;
        if(chest.linvel().y>.1)liftFrames++;
      }
      if(robot.balance.grips>0)gripFrames++;
      if(robot.balance.action==='Группировка')tuckFrames++;
    }
    return [Math.round(angle*180/Math.PI)+'°',firstPalm?.toFixed(2)??'·',firstHead?.toFixed(2)??'·',
      peakHead.toFixed(2),riseFrames,liftFrames,riseImpulse.toFixed(2),tuckFrames,gripFrames,robot.state];
  }finally{robot.dispose();world.free()}
}

const header=['Курс','Ладонь,с','Голова,с','Пик головы','Упор,к','Вверх,к','Σ ладоней','Групп,к','Хват,к','Финал'];
const print=row=>console.log(row.map((v,i)=>String(v).padStart(header[i].length)).join('  '));
console.log(deck?'Стенд':'Пол',force,'м/с',seconds,'с, 0° вдоль +Z, 90° вдоль +X.');
print(header);
for(let i=0;i<dirs;i++)print(trial(2*Math.PI*i/dirs));
console.log('Первые контакты с опорой в секундах. · = контакта нет. Импульсы по вертикали из Rapier в Н·с.');
console.log('Упор и Σ ладоней учитывают только подъём. Вверх = те же шаги при движении груди вверх > 0,1 м/с.');
console.log('к = число физических шагов при '+Math.round(1/dt)+' Гц. Группировка и хват показаны по данным контроллера.');

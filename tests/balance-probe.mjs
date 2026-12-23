// Diagnostic only. No target values and no pass/fail thresholds.
// node tests/balance-probe.mjs walk tilt
// node tests/balance-probe.mjs push,deck 8 2.5,5.2
import { parseArgs } from 'node:util';
import R from '@dimforge/rapier3d-compat';
import { Scene } from 'three';
import { createRobot } from '../src/robot.js';
import { V, Q, createWorld, dt, addBody, bearing, applyGyro, defaultSettings } from '../src/physics.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    dirs: { type:'string', short:'n' }, force: { type:'string', short:'f' },
    time: { type:'string', short:'t' }, tilt: { type:'string' }, help: { type:'boolean', short:'h' }
  }
});
const usage = `node tests/balance-probe.mjs [stand walk tilt push deck] [число направлений] [силы]
  stand    покой на полу, 10 с
  walk     ходьба с фиксированным взглядом, поворот на 180°, остановка
  tilt     плавный крен вокруг X и Z, удержание, возврат
  push     толчки на полу (0° вдоль +Z, 90° вдоль +X)
  deck     те же толчки на игровом стенде со стабилизацией
  По умолчанию stand walk tilt push. all включает также deck.
  -n, --dirs 4     число направлений
  -f, --force 2.5,5.2     значения второго аргумента push
  -t, --time 6     секунды наблюдения после толчка
  --tilt 12        максимальный крен в градусах
  Пример: node tests/balance-probe.mjs push 8 3.5`;
if (values.help) { console.log(usage); process.exit(0); }
const numbers = positionals.filter(v => /^[0-9.]/.test(v));
const selected = positionals.filter(v => !numbers.includes(v)).flatMap(v => v.split(','));
const scenarios = ['stand','walk','tilt','push','deck'];
const dirs = Number(values.dirs ?? numbers[0] ?? 4);
const forces = (values.force ?? numbers[1] ?? '2.5,5.2').split(',').map(Number);
const seconds = Number(values.time ?? 6), slope = Number(values.tilt ?? 12);
if (numbers.length>2 || selected.some(s => s!=='all' && !scenarios.includes(s)) ||
    !Number.isSafeInteger(dirs) || dirs<1 || forces.some(f => !Number.isFinite(f) || f<0) ||
    !Number.isFinite(seconds) || seconds<dt || !Number.isFinite(slope) || Math.abs(slope)>=90) {
  console.error(usage);
  process.exit(2);
}
const enabled = s => selected.length ? selected.includes(s) || selected.includes('all') : s!=='deck';
await R.init();
const deg = 180/Math.PI, up = new V(0,1,0), still = new V();
const fmt = (v, precision=2) => v == null ? '·' :
  (Math.abs(v)<.5*10**(-precision) ? 0 : v).toFixed(precision);
const widths = [17,5,6,6,5,5,5,5,5,6,5,5,5,6,9];
const print = row => console.log(row.map((v,i)=>i===0 ? String(v).padEnd(widths[0]) :
  String(v).padStart(widths[i] || 0)).join(' '));
const range = values => {
  const low = Math.min(...values), high = Math.max(...values);
  return low===high ? low : low+'–'+high;
};
print(['Сценарий','с','ΔX','ΔZ','курс°','Ymin','пик°','шаги','оп.%','запас','Vmax','Vкон','пад.','уст.с','тела/св.','Финал']);

// Each push uses a fresh world. The walk rows deliberately share one world
// so that momentum, feet and heading carry over between phases.
function trial(kind, run) {
  const world = createWorld(), scene = new Scene(), settings = defaultSettings();
  const hasDeck = kind==='deck', tilted = kind==='tilt';
  const top = hasDeck ? .9 : tilted ? 1.8 : 0;
  const robot = createRobot({world,scene,position:new V(0,top+.025,0)});
  let support;
  if (hasDeck) {
    const base = addBody(world,'base',new V(0,.36,0),new Q(),500,true);
    const deck = addBody(world,'deck',new V(0,.72,0));
    bearing(world,base,deck);
    support = deck.body;
  } else if (tilted) {
    support = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(0,top-.18,0));
    world.createCollider(R.ColliderDesc.cuboid(4,.18,4).setFriction(.82),support);
  }
  function advance(move, heading) {
    if (hasDeck) applyGyro(support,settings);
    robot.step(dt,move,heading);
    world.step();
    robot.sync();
  }
  // Measure the pelvis relative to the surface underneath, including after
  // stepping off a moving platform. Exclude all the robot's own colliders.
  function height(p) {
    if (!support) return p.y;
    const hit = world.castRay(new R.Ray(p,new V(0,-1,0)),12,true,undefined,undefined,
      undefined,undefined,c => !robot.bodies.includes(c.parent()));
    return hit?.timeOfImpact ?? p.y;
  }
  const fallen = () => robot.fallen ?? ['Падение','Заблокирован','Обесточен'].includes(robot.state);
  function measure(label,duration,{move=still,yaw,before,frame,settleAt=0}={}) {
    const start = robot.body.translation(), frames = Math.round(duration/dt);
    const firstStep = robot.balance?.steps, counts = new Set(), joints = new Set();
    let minY=Infinity, peak=0, contacts=0, samples=0, minMargin=null, vmax=0, speed, heading;
    let wasDown=false, falls=0, calm=0, recovery=null, elapsed=0;
    const count = () => {
      counts.add(robot.bodies.length);
      joints.add(world.impulseJoints.len() - Number(hasDeck));
    };
    count();
    before?.();
    for (let i=1;i<=frames;i++) {
      elapsed = i*dt;
      frame?.(elapsed,support);
      advance(move,yaw);
      count();
      const {body,balance} = robot, p = body.translation(), vel = body.linvel(), rot = body.rotation();
      const lean = deg*up.angleTo(up.clone().applyQuaternion(rot));
      const front = new V(0,0,1).applyQuaternion(rot);
      heading = Math.atan2(front.x,front.z)*deg;
      const h = height(p);
      const pelvisSpeed = Math.hypot(vel.x,vel.z);
      speed = balance?.speed ?? pelvisSpeed;
      peak = Math.max(peak,lean);
      vmax = Math.max(vmax,speed);
      minY = Math.min(minY,h);
      if (Number.isFinite(balance?.contacts)) {
        contacts += Number(balance.contacts>0);
        samples++;
      }
      if (Number.isFinite(balance?.margin)) minMargin = Math.min(minMargin ?? Infinity,balance.margin);
      const down = fallen();
      if (down && !wasDown) { falls++; recovery=null; }
      wasDown = down;
      // Classification for reporting only. A single quiet frame is not recovery.
      const steady = !down && robot.state!=='Подъём' && h>.8 && lean<15 &&
        pelvisSpeed<.35 && Math.abs(vel.y)<.35;
      calm = elapsed>settleAt && steady ? calm+1 : 0;
      if (calm*dt>=.4 && recovery==null) recovery = elapsed-calm*dt-settleAt;
    }
    const end = robot.body.translation(), steps = robot.balance?.steps;
    print([label,fmt(elapsed,1),fmt(end.x-start.x),fmt(end.z-start.z),fmt(heading,0),fmt(minY),
      fmt(peak,1),Number.isFinite(steps) ? steps-(firstStep??0) : '·',fmt(samples ? 100*contacts/samples : null,0),
      fmt(minMargin),fmt(vmax),fmt(speed),falls,settleAt===Infinity ? '·' : recovery==null ? '—' : fmt(recovery),
      range(counts)+'/'+range(joints),robot.state]);
  }
  try {
    if (kind!=='stand') for (let i=0;i<Math.round(1.5/dt);i++) advance(still,0);
    run(measure,robot);
  } finally {
    robot.dispose();
    world.free();
  }
}

if (enabled('stand')) trial('stand', measure => measure('Покой',10));
if (enabled('walk')) trial('walk', measure => {
  for (const [label,x,z,yaw] of [
    ['Вперёд',0,1,0],['Назад',0,-1,0],['Вправо',1,0,0],['Влево',-1,0,0],
    ['Разворот 180°',0,-1,Math.PI]
  ]) measure(label,1.5,{move:new V(x,0,z),yaw,settleAt:Infinity});
  measure('Стоп',3,{yaw:Math.PI});
});
if (enabled('tilt')) for (const axis of ['x','z']) trial('tilt', measure => {
  const dir = new V(); dir[axis] = 1;
  measure('Крен '+axis.toUpperCase()+' '+slope+'°',7,{
    settleAt:4,
    frame(t,platform) {
      const ramp = Math.max(0,Math.min(1,t,4-t));
      const angle = slope/deg*(1-Math.cos(Math.PI*ramp))/2;
      platform.setNextKinematicRotation(new Q().setFromAxisAngle(dir,angle));
    }
  });
});
for (const kind of ['push','deck']) {
  if (!enabled(kind)) continue;
  for (const force of forces) for(let i=0;i<dirs;i++) trial(kind,(measure,robot)=>{
    const angle = 2*Math.PI*i/dirs;
    const direction = new V(Math.sin(angle),.1,Math.cos(angle)).normalize();
    measure((kind==='deck'?'Стенд ':'Пол ')+force+' '+Math.round(angle*deg)+'°',seconds,{
      before:()=>robot.push(direction,force)
    });
  });
}
console.log('ΔX, ΔZ, Ymin и мин. запас в м, пик наклона таза в °, V в м/с, оп.% = кадры с опорой. · = нет данных.');
console.log('уст.с = время до 0,4 с устойчивой позы, от толчка, остановки или выравнивания. — = не достигнута.');

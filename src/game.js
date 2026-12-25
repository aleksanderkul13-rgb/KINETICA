import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {V,Q,q,v,dt,parts,catalog,defaultSettings,createWorld,addBody,bearing,applyGyro,tilt,fix,stopBody,makeLink,updateDrive,removeLink,support} from './physics.js';
import {createHangar} from './hangar.js';
import {makeModel} from './models.js';
import {createRobot} from './robot.js';
import {createMind,validMind} from './intellect.js';
import {equipment,paint,clearPaint,paints} from './equipment.js';
import {mindPanel} from './mindPanel.js';
import {createLab} from './invention.js';
import {createAudio} from './voice.js';
import {diagnostics} from './diagnostics.js';
import {validDamage} from './mechanics.js';
import {icon} from './icons.js';
import {openSketch,customModel,validateSketch} from './sketch.js';
import {buildRover} from './rover.js';
import {missions,tracker} from './missions.js';
import {createMemory} from './memory.js';
import {throws,aimed,trajectory,trialView,observeThrow} from './guardTrial.js';
import {configureWorld,driveBearing,shaftSpeed,rebuildSuspension} from './physics.js';
import {pullAtPoint,sampleMotion,renderPose,windLoad,kineticEnergy,surfaces,setSurface} from './dynamics.js';
import {flexible,makeSuspension,linkControls,bindLinks,localPoint,mountedPoint,suspensionTrial} from './suspension.js';

const $=id=>document.getElementById(id);
const {clamp}=T.MathUtils,PI=Math.PI,up=new V(0,1,0),zero=new V();
const toAngle=x=>x*PI/180, V3=(...xyz)=>new V(...xyz);
const yawQ=angle=>new Q().setFromAxisAngle(up,angle);
const worldLimit=V3(13.1,10.3,13.1),worldMin=V3(-13.1,.05,-13.1);
const view=$('view'),modal=$('modal'),quick='<span><kbd>ЛКМ</kbd> Тянуть за выбранную точку</span>'+$('quick').innerHTML;
const keyset=new Set();
let toastTimer,quality=1;
function toast(message){
  clearTimeout(toastTimer);
  delete $('toast').dataset.start;
  $('toast').textContent=message;$('toast').className='visible';
  toastTimer=setTimeout(()=>$('toast').className='',2600);
}
function lightMode(scene,warm){
  const lights=scene.children.filter(n=>n.isLight);
  lights[0].color.set(warm?0xffead5:0xe4f3ff);
  lights[1].color.set(warm?0xff984a:0xc0e5ff);
  lights[2].color.set(warm?0xffdbaa:0xfff4e3);
  scene.fog.color.set(warm?0xa5806d:0x7994ae);
}
async function start(){
 await R.init();
 const renderer=new T.WebGLRenderer({canvas:view,alpha:true,antialias:true,powerPreference:'high-performance'});
 renderer.toneMapping=T.ACESFilmicToneMapping;
 renderer.shadowMap.type=T.PCFSoftShadowMap;
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(40,1,.045,86);
 const pmrem=new T.PMREMGenerator(renderer),room=new RoomEnvironment();
 scene.environment=pmrem.fromScene(room,.035).texture;scene.environmentIntensity=.48;
 pmrem.dispose();room.dispose();
 const {floor}=createHangar(scene);
 const world=createWorld();
 const robot=createRobot({scene,world,position:V3(0,.925,0)});
 robot.type='robot';
 const visor=V3();
 let followingHead=false;
 // Soft contact darkening below each foot, projected onto the actual supporting slope.
 const disk=document.createElement('canvas');disk.width=disk.height=96;
 const ctx=disk.getContext('2d'),fade=ctx.createRadialGradient(48,48,3,48,48,48);
 fade.addColorStop(0,'#000f');fade.addColorStop(.4,'#0009');fade.addColorStop(1,'#0000');
 ctx.fillStyle=fade;ctx.fillRect(0,0,96,96);
 const pad=new T.PlaneGeometry(.71,.81).rotateX(-PI/2),shadowMap=new T.CanvasTexture(disk);
 const contacts=[];
 robot.root.traverse(node=>{
   if(node.name!=='Стопа')return;
   const blob=new T.Mesh(pad,new T.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));
   scene.add(blob);contacts.push({node,blob});
 });
 function groundContacts(){
   for(const {node,blob} of contacts){
     const p=node.localToWorld(V3(0,0,.06));
     const hit=world.castRayAndGetNormal(new R.Ray(p,V3(0,-1,0)),.72,false,undefined,undefined,undefined,undefined,
       c=>!robot.bodies.includes(c.parent()));
     blob.visible=!!hit&&hit.normal.y>.65;
     if(!blob.visible)continue;
     blob.position.copy(p);blob.position.y+=.004-hit.timeOfImpact;
     blob.quaternion.setFromUnitVectors(up,v(hit.normal));
     blob.material.opacity=clamp(.65-hit.timeOfImpact,0,.48);
   }
 }
 const objects=[],links=[],history=[];
 let deck,base,selected=robot,settings=defaultSettings(),warm=false;
 let paused=false,rate=1,driver=false,first=false,car=null,grid=false,tool='cursor',placing=null,ghost=null,firstLink=null,axis='x',turnAxis='y',rot=new Q();
 let drag=null,zoom=8.95,az=.53,elev=.305,focus=V3(.41,1.22,-.23),offsetY=0;
 const ray=new T.Raycaster(),ndc=new T.Vector2(),cursor={x:innerWidth/2,y:innerHeight/2};
 const candidates=[floor,robot.root],owners=new Map([[robot.root,robot]]);
 const highlight=new T.Box3Helper(new T.Box3(),0xffab5b);highlight.visible=false;scene.add(highlight);
 const gridLines=new T.GridHelper(27,108,0x68efd7,0x93d9ed);
 gridLines.position.y=.008;gridLines.material.transparent=true;gridLines.material.opacity=.27;gridLines.visible=false;scene.add(gridLines);
 const pivots=new T.Group();scene.add(pivots);
 const pinGeo=new T.SphereGeometry(.055,12,8),pinMaterials={hinge:new T.MeshBasicMaterial({color:0x5ffadb}),weld:new T.MeshBasicMaterial({color:0xff9a53})};
 const tether=new T.Line(new T.BufferGeometry().setFromPoints([V3(),V3()]),
   new T.LineBasicMaterial({color:0x5ffadb,transparent:true,opacity:.88,depthTest:false}));
 tether.visible=false;tether.frustumCulled=false;scene.add(tether);
 const grip=new T.Mesh(pinGeo,pinMaterials.hinge);
 grip.scale.setScalar(.68);tether.add(grip);
 let atBeam=false,atFloor=false,atSprings=false,followFall=false,followMind=false,mindWasOn=false,firstAnchor=null;
 let guardTrial=null,reading=null,nextShove=null;
 const floorStart=V3(-6,.025,5.6);
 const shoveAngles={forward:0,back:PI,left:PI/2,right:-PI/2};
 function shoveDirection(){
   if(atFloor&&roller.aim!=='camera'){
     const a=robot.yaw+shoveAngles[roller.aim];
     return V3(Math.sin(a),.1,Math.cos(a)).normalize();
   }
   return V3(-.72,.1,-.69).normalize().applyQuaternion(yawQ(az));
 }
 function frameTrial(){
   const pos=robot.body.translation(),dir=shoveDirection();
   focus.set(pos.x+dir.x*1.45,1,pos.z+dir.z*1.45);
 }
 function recallRobot(){
   lab.cancel();
   followFall=false;reading=nextShove=null;
   if(atBeam||atFloor||guardTrial)robot.reset(atBeam?V3(0,.025,5.8):floorStart);
   else robot.reset(V3(0,.925,0),.22);
   home();
 }
 const name=o=>o===robot?'К-01':o.type==='custom'?'Профиль':parts[o.type][0];
 const sizeOf=o=>o.size||parts[o.type][1];
 const kit=equipment(scene,robot);
 const voice=createAudio(camera),sound=voice.play;
 let storage;
 try{storage=localStorage}catch{}
 const lab=createLab({robot,objects,links,remember,spawn,connect,drop,kit,storage,sound,
   attached:o=>attached(o),conditions:()=>settings,
   view:(center,delivery)=>{
     followMind=followFall=false;
     if(delivery){focus.copy(center).add(V3(0,1.1,0));az=.54;elev=.34;zoom=10;return}
     focus.copy(center).add(V3(0,1.8,-1.05));az=.83;elev=.24;zoom=8.9;
   }});
 const mind=createMind({spawn,drop,detach,robot,objects,links,remember,split,paint,kit,lab,voice,
   memory:createMemory(storage),
   connect:(a,b,...args)=>{
     connect(a,b,...args);sound(args[0]==='weld'?'weld':'latch',1,1,a.body.translation());
     if(selected===a||selected===b)select(selected);
   },
   attached:o=>attached(o),gravity:()=>settings.gravity,
   ground:()=>{
     const pos=v(robot.body.translation());
     const hit=world.castRay(new R.Ray(pos,V3(0,-1,0)),12,true,undefined,undefined,undefined,undefined,
       c=>!robot.bodies.includes(c.parent())&&!robot.mechanics.parts.some(p=>p.debris?.body===c.parent()));
     return pos.setY(Math.max(.025,hit?pos.y-hit.timeOfImpact+.025:.025));
   }});
 // First cut separates joints. A second cut yields two physical profile
 // offcuts in the object's local frame, preserving mass and velocity.
 function split(o){
   sound('cutter',1,1,o.body.translation());
   const edges=attached(o);
   if(edges.length){
     edges.forEach(detach);
     select(selected);
     return 'Снял крепления · '+edges.length+'.';
   }
   if(objects.length>=152||o.mass<2||o.fragment)return 'Дальше резать нельзя.';
   const [w,h,d]=sizeOf(o);
   const x=clamp(Math.floor(w*5),1,16)/20,y=clamp(Math.floor(h*10),1,22)/20;
   const data={points:[[-x,-y],[x,-y],[x,y],[-x,y]],depth:Math.min(1,d)};
   const at=v(o.body.translation()),rot=q(o.body.rotation()),speed=v(o.body.linvel()),spin=v(o.body.angvel());
   if(selected===o)select(robot);
   const color=o.paint;
   drop(o);
   for(const side of [-1,1]){
     const dir=V3(side,0,0).applyQuaternion(rot);
     const piece=spawn('custom',at.clone().addScaledVector(dir,x+.01),rot,
       {mass:o.mass/2,data,surface:o.surface,paint:color,fragment:true});
     piece.body.setLinvel(speed.clone().addScaledVector(dir,.81),true);
     piece.body.setAngvel(spin,true);
   }
   return 'Разрезал деталь. Обе половины можно использовать.';
 }
 function spawn(type,pos,rot=new Q(),options={}){
   const data=options.data, model=data?customModel(data):null;
   const obj=addBody(world,type,pos,rot,options.mass,options.fixed,model);
   if(options.surface)setSurface(obj,options.surface);
   obj.data=data;obj.size=model?.size;obj.root=model?.root||makeModel(type);
   obj.gain=options.gain??100;
   obj.rotor=obj.root.getObjectByName('rotor');
   obj.root.position.copy(pos);obj.root.quaternion.copy(rot);
   obj.active=options.active??true;obj.rpm=options.rpm??45;
   if(options.paint)paint(obj,options.paint);
   if(options.fragment)obj.fragment=true;
   scene.add(obj.root);candidates.push(obj.root);objects.push(obj);owners.set(obj.root,obj);
   return obj;
 }
 function connect(a,b,kind,point,axis,options){
   const link=makeLink(world,a,b,kind,point,axis,options);
   links.push(link);
   if(flexible(kind))link.visual=makeSuspension(scene,link);
   else{
     link.pin=new T.Mesh(pinGeo,pinMaterials[kind]);pivots.add(link.pin);
   }
   return link;
 }
 function detach(link){
   if(link.pin)pivots.remove(link.pin);
   link.visual?.dispose();removeLink(world,link);links.splice(links.indexOf(link),1);
 }
 const attached=o=>links.filter(l=>l.a===o||l.b===o);
 function drop(o){
   mind.forget(o);clearPaint(o);
   if(firstLink===o||drag?.obj===o)switchTool('cursor');
   attached(o).forEach(detach);objects.splice(objects.indexOf(o),1);
   owners.delete(o.root);candidates.splice(candidates.indexOf(o.root),1);
   scene.remove(o.root);world.removeRigidBody(o.body);
 }
 // A floor guide in the navigation trial follows the live waypoints only.
 const goalMark=new T.Mesh(new T.IcosahedronGeometry(.56,0),new T.MeshBasicMaterial({
   color:0xffffff,wireframe:true,transparent:true,opacity:.92,toneMapped:false
 }));
 goalMark.visible=false;scene.add(goalMark);
 let routeTrial=false,hearingTrial=false;
 const routeLine=new T.Line(new T.BufferGeometry(),new T.LineDashedMaterial({
   color:0x42ffe4,dashSize:.19,gapSize:.1,toneMapped:false
 }));
 const destination=new T.Mesh(new T.RingGeometry(.22,.29,32),new T.MeshBasicMaterial({color:0x42ffe4,toneMapped:false}));
 destination.rotation.x=-PI/2;
 scene.add(routeLine,destination);
 let drawnPath=null,drawnCount=0;
 function routeGuide(){
   goalMark.visible=!!lab.target;
   if(lab.target)goalMark.position.copy(lab.target);
   const path=(routeTrial||hearingTrial)&&mind.path;
   routeLine.visible=destination.visible=!!path?.length;
   if(!routeLine.visible)return;
   if(drawnPath!==path||drawnCount!==path.length){
     drawnPath=path;drawnCount=path.length;
     routeLine.geometry.dispose();
     routeLine.geometry=new T.BufferGeometry().setFromPoints([V3(),...path]);
     routeLine.frustumCulled=false;
     routeLine.position.y=.045;
     destination.position.copy(path.at(-1)).setY(.045);
     routeLine.computeLineDistances();
   }
   const pos=robot.body.translation(),a=routeLine.geometry.attributes;
   a.position.setXYZ(0,pos.x,0,pos.z);a.position.needsUpdate=true;
   a.lineDistance.setX(0,a.lineDistance.getX(1)-Math.hypot(pos.x-path[0].x,pos.z-path[0].z));
   a.lineDistance.needsUpdate=true;
 }
 function clear(){
   mind.cancelCart();
   routeTrial=hearingTrial=false;
   mission=null;ring.visible=false;
   voice.reset();
   lab.reset();
   drag=null;followFall=false;reading=nextShove=null;switchTool('cursor');drive(false);
   for(const o of objects.slice())drop(o);
   selected=robot;
 }
 function initial(trial=''){
   clear();
   let create=mind.settings.create;
   try{const saved=storage?.getItem('kinetica_fabrication');if(saved!=null)create=saved==='1'}catch{}
   mind.reset({create});
   roller.force=2.6;roller.aim='camera';turnAxis='y';axis='x';
   settings=defaultSettings();configureWorld(world,settings);
   base=spawn('base',V3(0,.36,0),new Q(),{fixed:true});
   deck=spawn('deck',V3(0,.72,0));bearing(world,base,deck);
   routeTrial=trial==='routeTrial';
   hearingTrial=trial==='hearingTrial';
   atBeam=trial==='gripTrial';atFloor=trial==='floorTrial'||routeTrial||hearingTrial;atSprings=trial==='springTrial';
   guardTrial=trial==='guardTrial'?{from:'left',mass:10,far:true}:null;
   recallRobot();
   if(guardTrial){select(robot);sync();return}
   if(hearingTrial){
     for(let i=-5;i<=5;i++)for(const y of [.9,2.7])
       spawn('pillar',V3(-6+i*.4,y,3.55),new Q(),{fixed:true});
     spawn('crate',V3(-7.3,3.4,1.3));
     mind.configure({on:true});select(robot);sync();return;
   }
   if(routeTrial){
     for(let i=-4;i<=4;i++)spawn('pillar',V3(-6+i*.4,.9,8.6),new Q(),{fixed:true});
     const cargo=spawn('crate',V3(-6,.46,11.6));
     mind.order('paint',cargo);select(robot);sync();return;
   }
   if(atSprings){
     const rail=suspensionTrial(spawn,connect);
     select(attached(rail)[0].b);sync();return;
   }
   spawn('crate',V3(-4.3,.46,-1.7),yawQ(.15));
   spawn('crate',V3(-5.4,.46,-1.62),yawQ(-.04));
   spawn('crate',V3(-5.31,1.38,-1.66),yawQ(-.08));
   spawn('beam',V3(2.94,.14,-4.32),yawQ(-.5));
   spawn('pillar',V3(4.66,.91,-3.95));
   if(atBeam||atFloor)roller.force=5.2;
   if(trial==='gripTrial'){
     // Standard construction parts. The same hand controller sees them as
     // any beam and supports built by the player. Aim the usual push along Z.
     for(const s of [-1,1])spawn('pillar',V3(1.17*s,.9,7.55),new Q(),{fixed:true});
     const data={points:[[-1.3,-.05],[1.3,-.05],[1.3,.05],[-1.3,.05]],depth:.1};
     spawn('custom',V3(0,1.1,7.3),new Q(),{fixed:true,mass:24,data});
   }
   select(robot);sync();
 }
 function home(){
   followMind=false;
   if(hearingTrial){
     focus.set(-6.8,1.0,3.6);az=-1.52;elev=.97;zoom=10;
   }else if(routeTrial){
     focus.set(-7.3,1,8.85);az=-1.55;elev=1.03;zoom=10;
   }else if(guardTrial){
     const preset=trialView(guardTrial.from,guardTrial.far);
     focus.copy(robot.feet()).add(preset.target.applyQuaternion(yawQ(robot.yaw)));
     az=preset.az+robot.yaw;elev=.14;zoom=preset.zoom;
   }else if(atSprings){
     focus.set(-5.8,2.18,3.8);az=-.17;elev=.115;zoom=9.35;
   }else if(atBeam||atFloor){
     az=Math.atan2(.72,-.69);elev=.19;zoom=atFloor?6.6:5.8;
     if(atFloor)frameTrial();
     else focus.set(0,1,6.12);
   }else{
     az=.41;elev=.24;zoom=9.1;focus.set(.55,1.05,-.24);
   }
 }
 function resize(){
   renderer.setPixelRatio(Math.min(devicePixelRatio,1.6)*quality);
   renderer.setSize(innerWidth,innerHeight,false);
   camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
 }
 function aim(o=selected){
   if(driver)return;
   followMind=o===robot&&mind.settings.on;
   if(followMind)toast('Камера следует за К-01 · WASD для свободного обзора');
   focus.copy(o.body.translation());zoom=clamp(zoom,4.8,9.5);
 }
 // Табличка над головой: три лучших дела и их очки.
 const tag=document.createElement('div');
 tag.id='thoughts';tag.className='glass';$('hud').append(tag);
 function showThoughts(){
   const list=mind.report().thoughts,p=robot.root.position.clone();
   p.y+=1.45;p.project(camera);
   tag.hidden=!mind.settings.on||driver||!list.length||p.z>1;
   if(tag.hidden)return;
   tag.style.left=(p.x+1)*innerWidth/2+'px';
   tag.style.top=(1-p.y)*innerHeight/2+'px';
   const html=list.map((t,i)=>i?'<span>'+t.title+' · '+t.score+'</span>':
     '<b>'+t.title+(t.score===undefined?'':' · '+t.score)+'</b>').join('');
   if(tag.innerHTML!==html)tag.innerHTML=html;
 }
 function cameraStep(elapsed){
   const mindOn=mind.settings.on;
   if(mindOn&&!mindWasOn&&!routeTrial&&!hearingTrial)followMind=true;
   mindWasOn=mindOn;
   if(driver){
     focus.copy((car?.frame||robot).root.position);focus.y+=.34;
   }else if(!modal.open){
     const n=direction();n.y=Number(keyset.has('KeyE'))-Number(keyset.has('KeyQ'));
     // Keep the landing visible on the floor trial. Panning or moving
     // the camera by hand immediately gives the player control again.
     if(drag?.kind==='pan'||n.lengthSq())followFall=followMind=false;
     if(!mind.settings.on||placing)followMind=false;
     if(followMind){
       const site=mind.worksite;
       const target=site?robot.root.position.clone().lerp(site,.46):robot.root.position;
       focus.lerp(target,1-Math.exp(-elapsed*5)).clamp(worldMin,worldLimit);
     }else if(followFall&&(robot.fallen||robot.balance.phase==='Ловит баланс'||robot.balance.phase==='Меняет опору')){
       const p=robot.root.position;
       const target=V3(p.x,clamp(.57+.43*p.y,.72,1.08),p.z);
       focus.lerp(target,1-Math.exp(-elapsed*6)).clamp(worldMin,worldLimit);
     }else if(!paused&&!robot.fallen&&robot.state==='Равновесие')followFall=false;
     focus.addScaledVector(n,elapsed*(keyset.has('ShiftLeft')?10:4)).clamp(worldMin,worldLimit);
   }
   const eye=driver&&first&&(!!car||!robot.fallen&&!robot.mechanics.parts[2].loose);
   camera.fov=eye?74:driver?56:routeTrial||hearingTrial?46:40;camera.updateProjectionMatrix();
   if(eye){
     if(car)camera.position.copy(focus).addScaledVector(up,.17);
     else{
       // Filter the visor's vibration without delaying mouse look. Keep the
       // eye near the visor even at double speed or immediately after a fall.
       robot.eye.getWorldPosition(visor);
       if(!followingHead)camera.position.copy(visor);
       else camera.position.sub(visor).multiplyScalar(Math.exp(-24*elapsed)).clampLength(0,.105).add(visor);
     }
     camera.rotation.order='YXZ';camera.rotation.set(-elev,az,0);
   }else{
     const site=followMind&&!driver&&mind.worksite;
     let distance=driver?4.7:site?Math.max(zoom,site.distanceTo(robot.root.position)*1.25+3):zoom;
     const delta=new V(Math.sin(az)*Math.cos(elev),Math.sin(elev),Math.cos(az)*Math.cos(elev));
     for(const k of ['x','y','z']){
       const bound=k==='y'?(delta.y>0?10.3:.16):Math.sign(delta[k])*13.23;
       if(Math.abs(delta[k])>.0001)distance=Math.min(distance,Math.max(.22,(bound-focus[k])/delta[k]));
     }
     camera.position.copy(focus).addScaledVector(delta,distance);
     camera.lookAt(focus);
   }
   followingHead=eye&&!car;
   robot.eye.parent.visible=!followingHead;
   camera.updateMatrixWorld();
   showThoughts();
 }
 function direction(){
   const key=key=>Number(keyset.has('Key'+key));
   return V3(key('D')-key('A'),0,key('S')-key('W')).normalize().applyQuaternion(yawQ(az));
 }
 function drive(on,eyes=false,vehicle=car){
   if(on&&!vehicle&&!robot.powered){toast('Включи питание робота');return}
   if(on&&!vehicle&&robot.fault){toast(robot.fault+' · требуется ремонт');return}
   if(on&&!driver){
     mind.cancelCart();
     car=vehicle;
     az=car?heading(car.frame)-PI:robot.yaw-PI;
     switchTool('cursor');select(car?.frame||robot);setPause(false)
   }
   if(!on&&driver){
     zoom=6.5;elev=.3;
     if(car){runMotors(0,0);car=null}
   }
   driver=on;first=eyes&&on;if(on)elev=first?.08:.28;
   document.body.classList.toggle('walk',on);
   $('quick').innerHTML=on?'<span><kbd>WASD</kbd> Движение</span><span><kbd>Shift</kbd> Прыжок</span><span><kbd>ПКМ</kbd> Обзор</span><span><kbd>C</kbd> Вид</span><span><kbd>V</kbd> Выйти</span>':quick;
   if(car)$('quick').innerHTML='<span><kbd>W S</kbd> Газ и реверс</span><span><kbd>A D</kbd> Поворот</span><span><kbd>C</kbd> Вид</span><span><kbd>V</kbd> Выйти</span>';
   else if(driver)$('quick').innerHTML+='<span><kbd>I</kbd> Модуль</span><span><kbd>ЛКМ</kbd> Применить</span>';
   keyset.clear();guidance();
 }
 function heading(frame){
   const front=V3(0,0,1).applyQuaternion(frame.body.rotation());
   return Math.atan2(front.x,front.z);
 }
 function runMotors(gas,turn){
   for(const [side,rpm] of [[car.left,gas-turn],[car.right,gas+turn]]){
     for(const m of side){
       if(m.rpm===rpm)continue;
       m.rpm=rpm;attached(m).forEach(updateDrive);
     }
   }
 }
 function findDrive(frame){
   if(frame.type!=='panel')return;
   const left=[],right=[];
   for(const l of attached(frame)){
     const m=l.a===frame?l.b:l.a;
     if(l.kind!=='weld'||m.type!=='motor'||!attached(m).some(h=>h.drive))continue;
     const x=v(m.body.translation()).sub(frame.body.translation()).applyQuaternion(q(frame.body.rotation()).invert()).x;
     (x>0?left:right).push(m);
   }
   if(left.length&&right.length)return {frame,left,right};
 }
 function addRover(){
   if(objects.length>143||links.length>292)return toast('Не хватает места для 9 деталей');
   const pos=[[-6,0,-6],[6,0,-6],[6,0,4],[-6,0,4],[9,0,-6],[-9,0,-6],[0,0,-8]].map(p=>V3(...p))
     .find(p=>[...objects,robot].every(o=>v(o.body.translation()).distanceTo(p)>2.35));
   if(!pos)return toast('Освободи площадку у стен ангара');
   switchTool('cursor');remember();
   const rover=buildRover(spawn,connect,pos);
   mind.notice(rover.frame);
   select(rover.frame);sync();aim(rover.frame);zoom=5.8;az=2.5;elev=.44;
   toast('Тележка собрана · V для управления');
 }
 function gripPoint(){
   return v(drag.anchor).applyQuaternion(drag.link.rotation()).add(drag.link.translation());
 }
 let machineRPM=0;
 function step(){
   machineRPM=0;
   if(nextShove&&nextShove.ticks--===0){
     robot.push(nextShove.direction,3);nextShove=null;
   }
   if(car){
     const key=k=>Number(keyset.has('Key'+k));
     runMotors((key('W')-key('S'))*75,(key('A')-key('D'))*160);
     const delta=heading(car.frame)-PI-az;
     if(!drag)az+=Math.atan2(Math.sin(delta),Math.cos(delta))*(first?1:.1);
   }
   if(drag?.active&&drag.link){
     pullAtPoint(drag.link,gripPoint(),drag.target,dt,drag.obj===robot);
   }
   for(const link of links){
     if(link.bearingAxis)driveBearing(link);
     else if(link.end)rebuildSuspension(world,link,true);
   }
   applyGyro(deck.body,settings);
   for(const item of objects){
     if(settings.wind)windLoad(item.body,sizeOf(item),settings.wind,dt);
     if(!item.rotor)continue;
     if(item.type==='gyro'){
       if(!item.active)continue;
       // A gyro welded to a large part corrects the whole assembly via the shared joint.
       const link=links.find(l=>l.kind==='weld'&&(l.a===item||l.b===item));
       const target=link?(link.a===item?link.b:link.a):item;
       applyGyro(target.body,{stabilizer:true,x:true,z:true,gain:item.gain},clamp(target.mass/180,.002,1));
       item.rotor.rotation.y+=dt*6;
     }else{
       const shaft=links.find(l=>l.drive===item);
       const omega=shaft?shaftSpeed(shaft):item.active?item.rpm*PI/30:0;
       item.rotor.rotation.x+=dt*omega;
       if(item.active)machineRPM=Math.max(machineRPM,Math.abs(omega)*30/PI);
     }
   }
   if(settings.wind)for(const p of robot.mechanics.parts)windLoad(p.body,p.size,settings.wind,dt);
   const self=driver&&!car;
   const intent=mind.step(dt,self,drag?.obj||firstLink||car?.frame||null,!!car);
   robot.step(dt,self?direction():intent,self?(first?az+PI:undefined):mind.yaw,mind.attention);
   if(driver&&!car&&robot.fault){drive(false);toast(robot.fault+' · требуется ремонт')}
   for(const item of objects)if(item.body.isDynamic())sampleMotion(item.body);
   for(const p of robot.mechanics.parts)if(p.debris)sampleMotion(p.debris.body);
   world.step();
   voice.physics(world,robot,objects);
   missionStep();
   reading?.sample(dt);
 }
 function sync(alpha=1){
   robot.sync(alpha);
   routeGuide();
   groundContacts();
   for(const o of objects){
     renderPose(o.root,o.body,o.fixed?1:alpha);
     o.root.updateMatrixWorld();
   }
   const drawing=flexible(tool)&&firstLink;
   tether.visible=!!(drawing||drag?.active&&drag.link&&!paused&&!drag.obj.fixed);
   if(tether.visible){
     const point=drawing?v(firstAnchor).applyQuaternion(firstLink.root.quaternion).add(firstLink.root.position):
       drag.obj===robot?gripPoint():v(drag.anchor).applyQuaternion(drag.obj.root.quaternion).add(drag.obj.root.position);
     let target=drag?.target;
     if(drawing){cast();target=pick()?.point??ray.ray.at(camera.position.distanceTo(point),V3())}
     grip.position.copy(point);
     const line=tether.geometry.attributes.position;
     line.setXYZ(0,point.x,point.y,point.z);
     line.setXYZ(1,target.x,target.y,target.z);
     line.needsUpdate=true;
   }
   pivots.visible=tool==='hinge'||tool==='weld'||paused;
   for(const l of links){
     if(l.visual)l.visual.draw(settings.gravity);
     else l.pin.position.copy(l.anchor).applyQuaternion(l.a.root.quaternion).add(l.a.root.position);
   }
   const target=firstLink||(!driver&&selected!==robot&&selected!==deck&&selected!==base?selected:null);
   highlight.visible=!!target;
   if(target)highlight.box.setFromObject(target.root).expandByScalar(.012);
 }

 // Local scene files contain construction plans, not executable scripts or renderer state.
 function snapshot(){
   return {version:1,settings:{...settings},atSprings,robot:{feet:robot.feet().toArray(),yaw:robot.yaw,power:robot.powered,pose:robot.poseSnapshot(),atBeam,atFloor,
     guardTrial:guardTrial?{...guardTrial}:undefined,damage:robot.mechanics.save(),mind:{...mind.settings}},
    parts:objects.map(o=>({type:o.type,pos:v(o.body.translation()).toArray(),rot:q(o.body.rotation()).toArray(),mass:o.mass,
     fixed:o.fixed,rpm:o.rpm,active:o.active,gain:o.gain,data:o.data,surface:o.surface,paint:o.paint,fragment:o.fragment})),
    links:links.map(l=>({a:objects.indexOf(l.a),b:objects.indexOf(l.b),kind:l.kind,axis:l.axis,
     pos:mountedPoint(l.a,l.anchor).toArray(),...(l.end?{end:mountedPoint(l.b,l.end).toArray(),
       length:l.length,stiffness:l.stiffness,damping:l.damping}:{})}))};
 }
 function valid(plan){
   const bounded=(n,lo,hi)=>Number.isFinite(n)&&n>=lo&&n<=hi;
   const vector=(a,n=3)=>Array.isArray(a)&&a.length===n&&a.every(k=>bounded(k,-32,32));
   const bool=n=>typeof n==='boolean';
   const {settings:s,parts:list,links:edges,robot:r}=plan;
   if(plan.version!==1||!Array.isArray(list)||!Array.isArray(edges)||list.length<2||list.length>152||edges.length>300||
     !vector(r.feet)||!Number.isFinite(r.yaw)||!bool(r.power)||(r.atBeam!==undefined&&!bool(r.atBeam))||
     (r.atFloor!==undefined&&!bool(r.atFloor))||(r.atFloor&&r.atBeam)||
     !bounded(s.gravity,-25,25)||!bounded(s.gain,0,200)||!bounded(s.wind??0,-35,35)||
     !bool(s.precision??false)||!bool(plan.atSprings??false)||
    ![s.stabilizer,s.x,s.z].every(bool))return false;
   // Older v1 scenes only stored the feet, heading and power state.
   if(r.guardTrial!==undefined&&(r.atBeam||r.atFloor||plan.atSprings||!bounded(r.guardTrial?.mass,1,65)||
     !bool(r.guardTrial.far??false)||typeof r.guardTrial.from!=='string'||!Object.hasOwn(throws,r.guardTrial.from)))return false;
   if(r.damage!==undefined&&!validDamage(r.damage))return false;
   if(!validMind(r.mind))return false;
   if(r.pose!==undefined&&(!Array.isArray(r.pose)||r.pose.length!==13||
     !r.pose.every(a=>vector(a,7)&&Math.abs(Math.hypot(...a.slice(3))-1)<.01)))return false;
   if(!list.every((o,i)=>(i===0?o.type==='base'&&o.fixed:i===1?o.type==='deck'&&!o.fixed:catalog.includes(o.type)||o.type==='custom')&&
     (o.type==='custom'?validateSketch(o.data):!o.data)&&vector(o.pos)&&vector(o.rot,4)&&Math.abs(Math.hypot(...o.rot)-1)<.01&&
     (o.surface===undefined||typeof o.surface==='string'&&Object.hasOwn(surfaces,o.surface))&&
     (o.paint===undefined||typeof o.paint==='string'&&Object.hasOwn(paints,o.paint))&&bool(o.fragment??false)&&
     bounded(o.mass,1,500)&&bool(o.fixed)&&bool(o.active)&&bounded(o.gain??100,0,200)&&bounded(o.rpm,-240,240)))return false;
   return edges.every(l=>[l.a,l.b].every(k=>Number.isInteger(k)&&list[k])&&l.a!==l.b&&
    (['weld','hinge'].includes(l.kind)||flexible(l.kind)&&vector(l.end)&&bounded(l.length,.05,40)&&
      bounded(l.stiffness,50,15000)&&bounded(l.damping,0,1500))&&['x','y','z'].includes(l.axis)&&vector(l.pos));
 }
 function restore(plan){
   if(!valid(plan))throw Error('Файл сцены не подходит');
   clear();atBeam=!!plan.robot.atBeam;atFloor=!!plan.robot.atFloor;
   atSprings=!!plan.atSprings;
   guardTrial=plan.robot.guardTrial?{...plan.robot.guardTrial}:null;
   settings={...defaultSettings(),...plan.settings};configureWorld(world,settings);
   for(const p of plan.parts)spawn(p.type,V3(...p.pos),new Q(...p.rot).normalize(),p);
   [base,deck]=objects;bearing(world,base,deck);
   for(const l of plan.links)connect(objects[l.a],objects[l.b],l.kind,V3(...l.pos),l.axis,
     flexible(l.kind)?{...l,end:V3(...l.end)}:undefined);
   robot.reset(V3(...plan.robot.feet),plan.robot.yaw);if(!plan.robot.power)robot.setPower(false);
   robot.mechanics.load(plan.robot.damage);
   if(plan.robot.pose)robot.restorePose(plan.robot.pose);
   mind.reset(plan.robot.mind);
   sync();select(robot);
 }
 function remember(sceneChange=false){
   const view=sceneChange?{az,elev,zoom,focus:focus.clone(),force:roller.force,aim:roller.aim}:null;
   history.push({plan:snapshot(),view});if(history.length>35)history.shift();$('undo').disabled=false;
 }
 function undo(){
   if(!history.length)return;
   const {plan,view}=history.pop();
   if(view){roller.force=view.force;roller.aim=view.aim}
   restore(plan);mind.pauseAfterUndo();
   if(view){az=view.az;elev=view.elev;zoom=view.zoom;focus.copy(view.focus)}
   $('undo').disabled=!history.length;sound('latch',.6,.8);toast('Изменение отменено');
 }
 const tools={cursor:'Выбор и перетаскивание · Esc',rotate:'Поворот · R',weld:'Сварка двух деталей · J',
   hinge:'Шарнир · L',spring:'Пружина · B',rope:'Трос · T',pin:'Закрепить или отпустить · P',trash:'Удалить · Del',grid:'Шаг сетки 25 см · G',undo:'Отменить · Ctrl + Z'};
 function guidance(){
   const msg={weld:firstLink?'Выбери вторую деталь для сварки':'Сварка · Выбери первую деталь',
    hinge:(firstLink?'Укажи место крепления на второй детали':'Шарнир · Выбери ось и первую деталь')+' · X Y Z · Ось '+axis.toUpperCase(),
    pin:'Нажми на деталь, чтобы закрепить или отпустить её',trash:'Нажми на деталь, чтобы убрать её',
    rotate:'Тяни мышью · X Y Z меняют ось · Сейчас '+turnAxis.toUpperCase()};
   if(flexible(tool))msg[tool]=(tool==='spring'?'Пружина':'Трос')+
     (firstLink?' · Укажи точку на другой детали':' · Выбери первую точку крепления');
   $('guide').textContent=driver?'':placing?'ЛКМ · Поставить     R · Повернуть     Shift · Ещё     Esc · Отмена':msg[tool]||'';
 }
 function switchTool(id){
   if(ghost){scene.remove(ghost);ghost=null}
   firstLink=null;firstAnchor=null;placing=null;tool=id;drag=null;
   for(const b of $('toolbar').querySelectorAll('button'))b.classList.toggle('on',b.id===tool||b.id==='grid'&&grid);
   for(const b of $('rack').children)b.classList.remove('on');
   view.style.cursor=tool==='cursor'?'default':'crosshair';guidance();
 }
 function choose(id){
   if(id==='grid'){
     grid=!grid;gridLines.visible=grid;$('grid').classList.toggle('on',grid);
     toast(grid?'Сетка 25 см включена':'Свободное размещение');return;
   }
   if(id==='undo')return undo();
   switchTool(tool===id?'cursor':id);
 }
 function catalogUI(){
   for(const el of document.querySelectorAll('[data-i]'))el.innerHTML=icon(el.dataset.i);
   for(const [id,title] of Object.entries(tools)){
     if(['weld','grid'].includes(id))$('toolbar').append(document.createElement('hr'));
     let b=document.createElement('button');b.id=id;b.innerHTML=icon(id,21);b.setAttribute('aria-label',title);
     b.onclick=()=>choose(id);$('toolbar').append(b);
   }
   $('undo').disabled=true;
   // Photograph the exact game meshes against alpha. No off-site images.
   const studio=new T.Scene(),lens=new T.OrthographicCamera(-1.32,1.32,1,-1,.1,18);
   studio.environment=scene.environment;
   const fill=new T.DirectionalLight(0xfff6ea,3);fill.position.set(1,4,3);
   studio.add(fill,new T.HemisphereLight(0xffffff,0x8292ae,1.35));
   renderer.setSize(180,136,false);
   for(const [i,t] of catalog.entries()){
     const m=makeModel(t);studio.add(m);if(t==='motor')m.position.y=.14;
     lens.position.set(t==='wheel'?4:2.6,2.1,4.1);lens.lookAt(zero);
     const size=parts[t][1];
     lens.zoom=(t==='beam'?2.29:t==='panel'?1.82:1.37)/Math.max(...size);lens.updateProjectionMatrix();
     renderer.render(studio,lens);
     const b=document.createElement('button');
     b.className='slot';b.dataset.item=t;
     b.innerHTML='<span class="num">'+(i+1)+'</span><img draggable="false" alt="" src="'+view.toDataURL()+'">'+parts[t][0];
     b.onclick=()=>startPlace(t);$('rack').append(b);studio.remove(m);
   }
   const demo=new T.Group();
   buildRover((t,p,r)=>{const m=makeModel(t);m.position.copy(p);m.quaternion.copy(r);demo.add(m);return m},()=>{},V3(0,-.62,0));
   studio.add(demo);lens.zoom=.52;lens.updateProjectionMatrix();renderer.render(studio,lens);
   const rover=document.createElement('button');rover.className='slot';rover.id='rover';
   rover.innerHTML='<span class="num">8</span><img draggable="false" alt="" src="'+view.toDataURL()+'">Тележка';
   rover.title='Собрать тележку из девяти деталей';rover.onclick=addRover;$('rack').append(rover);
   const b=document.createElement('button');b.className='slot';b.id='sketch';
   b.innerHTML='<span style="display:grid;place-items:center;height:52px;color:var(--hot)">'+icon('plus',28)+'</span>Чертёж';
   b.title='Нарисовать свою деталь';b.onclick=()=>{showModal('Новая деталь','');openSketch($('modalBody'),data=>{modal.close();startPlace('custom',data)})};
   $('rack').append(b);
   renderer.shadowMap.enabled=true;resize();
 }
 const btn=(id,label,pic,classes='')=>'<button id="'+id+'" class="'+classes+'">'+(pic?icon(pic,16):'')+label+'</button>';
 const toggle=(id,on,title)=>'<button role="switch" aria-label="'+title+'" aria-checked="'+on+'" title="'+title+'" class="switch '+(on?'on':'')+'" id="'+id+'"></button>';
 const section=(title,pic,extra='')=>'<div class="section">'+icon(pic,16)+title+extra+'</div>';
 const line=(left,right)=>'<div class="line"><span>'+left+'</span>'+right+'</div>';
 const slider=(id,title,value,min,max,unit,step=1)=>line(title,'<b id="'+id+'Val">'+value+unit+'</b>')+
   '<input aria-label="'+title+'" type="range" id="'+id+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+value+'">';
 function track(id,unit,cb){
   const el=$(id);el.onpointerdown=()=>remember();
   el.oninput=()=>{$(id+'Val').textContent=el.value+unit;cb(+el.value)};
 }
 const click=(id,fn)=>{$(id).onclick=fn};
 const roller={force:2.6,aim:'camera'};
 const aiUI=mindPanel({mind,robot,lab,storage,remember,showModal,select,paint,btn,toggle,line,modal,toast,
   invent:(goal,options)=>{drive(false);switchTool('cursor');select(robot);
     if(!robot.powered||robot.fault||robot.fallen)return toast('Сначала поставь исправного К-01 на ноги');
     if(mind.invent(goal,options))setPause(false);
     select(robot);
   },
   command:(action,o)=>{drive(false);switchTool('cursor');mind.order(action,o);select(robot);setPause(false)}});
 const panel=diagnostics({robot,remember,recallRobot,toast,select,sound,slider,track,icon,
   hideToast:()=>{$('toast').className=''},
   axis:()=>camera.getWorldDirection(V3())});
 function select(o){
   if(lab.owns(o))lab.cancel();
   selected=o||robot;
   const suspensions=attached(selected).filter(l=>flexible(l.kind));
   const bot=selected===robot, stand=selected===base||selected===deck, vehicle=findDrive(selected);
   let html='<section>'+section(bot?'Робот':stand?'Платформа':'Деталь',bot?'robot':'box',
     '<button id="focus" title="В центре камеры · F">'+icon('focus',17)+'</button>');
   if(bot){
     html+='<div class="title"><strong>К-01</strong>'+toggle('power',robot.powered,'Питание робота')+'</div>'+
     '<div class="title"><span class="status" id="state"></span><small id="footCount" title="Сколько стоп касается опоры"></small></div>'+
     '<small class="title" id="handStatus"><span id="handAction"></span><span id="handCount" title="Сколько рук опирается на поверхность"></span></small>'+
     (guardTrial?'<label class="line" for="throwFrom">Бросок<select id="throwFrom" title="Относительно К-01">'+
       Object.entries(throws).map(([id,[label]])=>'<option value="'+id+'">'+label+'</option>').join('')+'</select></label>'+
       '<div class="controls" id="throwRange" role="group" aria-label="Дальность броска">'+
       btn('nearThrow','Близко · 4 м')+btn('farThrow','Далеко · 6,5 м')+'</div>'+
       slider('throwMass','Масса груза',guardTrial.mass,1,65,' кг')+btn('throwBox','Бросить груз','box','wide primary')+
       '<small class="title">Первый контакт<b id="firstHit"></b></small>'+
       '<small class="title" title="Наибольшее боковое смещение таза до удара или за 1,1 секунды">Уход вбок<b id="sideShift"></b></small>'+
       '<small class="title" title="Первый удар и следующие 0,3 с">Импульс на шлем<b id="helmetLoad"></b></small>':
       slider('force','Сила толчка',roller.force,1,8,' м/с',.1))+
     (atFloor?'<label class="line" for="shoveAim">Направление<select id="shoveAim" title="Относительно К-01">'+
       '<option value="camera">По камере</option><option value="forward">Вперёд</option>'+
       '<option value="back">Назад</option><option value="left">Влево</option>'+
       '<option value="right">Вправо</option></select></label>':'')+
     (guardTrial?'':btn('push','Толкнуть','impulse','wide primary'))+
     '<div class="controls">'+btn('drive','Управлять','robot')+btn('recall','Вернуть','restart')+'</div>'+
     aiUI.controls()+
     (atFloor?'<div class="line">Серия · 4,3 вперёд и 3 м/с вбок</div><div class="controls">'+
       btn('pairLeft','Затем влево')+btn('pairRight','Затем вправо')+'</div>':'')+
     '</section><section class="service">'+section('Повреждения','bolt',toggle('damage',robot.mechanics.enabled,'Повреждения К-01'))+
     '<button class="wide" id="diagnose">'+icon('sliders',16)+'<span id="damageSummary">Диагностика</span></button>';
   }else{
     panel.open(false);
     html+='<div class="title"><strong>'+(vehicle?'Тележка':name(selected))+'</strong>'+(selected.rotor?toggle('power',selected.active,'Питание детали'):'')+'</div>';
     if(vehicle)html+=btn('ride','Управлять · V','play','wide primary');
     if(!stand){
       html+=slider('mass','Масса',selected.mass,1,500,' кг');
       html+='<label class="line" for="surface">Покрытие<select id="surface">'+
         Object.entries(surfaces).map(([id,[label]])=>'<option value="'+id+'">'+label+'</option>').join('')+
         '</select></label><div class="readings"><span id="speed"></span><span id="spin"></span><span id="energy"></span></div>';
       if(selected.type==='motor')html+=slider('rpm','Обороты',selected.rpm,-240,240,' об/мин');
       if(selected.type==='gyro')html+=slider('partGain','Мощность гироскопа',selected.gain,0,200,'%');
       html+=aiUI.partControls();
       html+='<div class="controls">'+btn('fix',selected.fixed?'Отпустить':'Закрепить','pin')+btn('delete','Убрать','trash')+'</div>';
       if(attached(selected).length)html+=btn('disconnect','Разъединить · '+attached(selected).length,'weld','wide');
       if(selected.type==='motor'&&!attached(selected).some(l=>l.drive))html+=btn('mount','Установить колесо','hinge','wide primary');
       if(selected.type==='gyro'||selected.type==='motor'){
         const welded=attached(selected).some(l=>l.kind==='weld');
         html+='<div class="line">'+(selected.type==='gyro'?(welded?'Гироскоп соединён с конструкцией.':'Привари к детали для стабилизации.'):'Шарнир по оси X передаёт вращение.')+'</div>';
       }
     }
     if(suspensions.length)html+='</section>'+linkControls(suspensions,slider)+'<section>';
     html+=btn('toRobot','К роботу К-01','robot','wide');
   }
   html+='</section><section>'+section('Гироскоп стенда','gyro',toggle('stabilizer',settings.stabilizer,'Гироскоп платформы'))+
     '<div class="meter"><span>Наклон стенда</span><b id="tilt"></b></div><div class="indicator"><u id="tiltBar"></u></div>'+
     slider('gain','Мощность',settings.gain,0,200,'%')+
     '<div class="line"><span>Оси</span><label><input id="gx" type="checkbox" '+(settings.x?'checked':'')+'> X</label><label><input id="gz" type="checkbox" '+(settings.z?'checked':'')+'> Z</label></div></section>';
   $('inspect').innerHTML=html;
   aiUI.bind(selected);
   click('focus',()=>aim());
   click('stabilizer',()=>{remember();settings.stabilizer=!settings.stabilizer;select(selected)});
   for(const k of ['x','z'])click('g'+k,()=>{remember();settings[k]=$('g'+k).checked});
   track('gain','%',n=>settings.gain=n);
   if(bot){
     $('diagnose').classList.toggle('on',panel.visible);
     click('diagnose',()=>panel.open(!panel.visible));
     click('damage',()=>{
       remember();robot.mechanics.enabled=!robot.mechanics.enabled;
       select(robot);panel.open(robot.mechanics.enabled||panel.visible);
       toast(robot.mechanics.enabled?'Повреждения включены':'Износ остановлен · для восстановления нажми «Ремонт»');
     });
     click('drive',()=>drive(true));click('recall',()=>{remember();recallRobot();select(robot)});
     if(guardTrial){
       const origin=$('throwFrom');
       origin.value=guardTrial.from;
       const showRange=()=>{
         $('throwRange').hidden=!aimed(guardTrial.from);
         for(const id of ['nearThrow','farThrow']){
           const chosen=(id==='farThrow')===!!guardTrial.far;
           $(id).classList.toggle('on',chosen);$(id).setAttribute('aria-pressed',chosen);
         }
       };
       showRange();
       origin.onchange=()=>{guardTrial.from=origin.value;origin.blur();showRange();home()};
       click('nearThrow',()=>{delete guardTrial.far;showRange();home()});
       click('farThrow',()=>{guardTrial.far=true;showRange();home()});
       track('throwMass',' кг',n=>guardTrial.mass=n);
       click('throwBox',throwBox);
     }else{
       track('force',' м/с',n=>roller.force=n);
       click('push',push);
     }
     if(atFloor){
       click('pairLeft',()=>pair(1));click('pairRight',()=>pair(-1));
       const chooser=$('shoveAim');
       chooser.value=roller.aim;
       chooser.onchange=()=>{
         roller.aim=chooser.value;
         if(!robot.fallen)frameTrial();
         chooser.blur();
       };
     }
     click('power',()=>{remember();robot.setPower(!robot.powered);select(robot)});
   }else{
     click('toRobot',()=>{select(robot);aim()});
     bindLinks(world,suspensions,track);
     if(vehicle)click('ride',()=>drive(true,false,vehicle));
     if(!stand){
       click('delete',()=>erase(selected));click('fix',()=>anchor(selected));
       const surface=$('surface');
       surface.value=selected.surface;
       surface.onchange=()=>{
         remember();setSurface(selected,surface.value);surface.blur();
         world.forEachRigidBody(b=>b.wakeUp());
       };
       track('mass',' кг',n=>{selected.mass=n;selected.collider.setMass(n);selected.body.recomputeMassPropertiesFromColliders();selected.body.wakeUp()});
       if($('disconnect'))click('disconnect',()=>{remember();attached(selected).forEach(detach);select(selected)});
       if(selected.rotor)click('power',()=>{remember();selected.active=!selected.active;attached(selected).forEach(updateDrive);select(selected)});
       if(selected.type==='motor')track('rpm',' об/мин',n=>{selected.rpm=n;attached(selected).forEach(updateDrive)});
       if(selected.type==='gyro')track('partGain','%',n=>{selected.gain=n});
       if($('mount'))click('mount',()=>{
         if(objects.length>=152||links.length>=300)return toast('Достигнут предел деталей');
         remember();
         const m=selected, pos=v(m.body.translation()), rot=q(m.body.rotation());
         const dir=V3(1,0,0).applyQuaternion(rot);
         pos.addScaledVector(dir,dir.dot(v(camera.position).sub(pos))>=0?.48:-.48);
         const wheel=spawn('wheel',pos,rot);
         connect(m,wheel,'hinge',pos,'x');select(m);
         sound('latch');
         mind.notice(wheel);
         toast('Колесо на оси X · Меняй обороты мотора');
       });
     }
   }
   telemetry();
 }
 function telemetry(){
   aiUI.update();
   panel.refresh();
   if($('speed')){
     const b=selected.body;
     const reading=n=>n.toFixed(1).replace('.',',');
     $('speed').textContent=reading(v(b.linvel()).length())+' м/с';
     $('spin').textContent=Math.round(v(b.angvel()).length()*30/PI)+' об/мин';
     $('energy').textContent=Math.round(kineticEnergy(b))+' Дж';
   }
   if($('span0'))attached(selected).filter(l=>l.end).forEach((l,i)=>{
     const gap=mountedPoint(l.a,l.anchor).distanceTo(mountedPoint(l.b,l.end));
     const display=$('span'+i);
     display.textContent=(l.relief?'Защита · ':l.reach>l.length?'Подтяжка · ':'')+gap.toFixed(2).replace('.',',')+' м';
   });
   if($('state')){
     if($('firstHit')){
       $('firstHit').textContent=reading?.first??'—';
       $('sideShift').textContent=reading?Math.round(reading.shift*100)+' см':'—';
       $('helmetLoad').textContent=reading?' '+reading.helmet.toFixed(1).replace('.',',')+' Н·с':'—';
     }
     const {dodge,dodgeSide}=robot.balance;
     const status=$('state'),phase=robot.fault||robot.balance.phase||robot.balance.guard||dodge||robot.state;
     if(status.textContent!==phase)status.textContent=phase;
     status.classList.toggle('off',!robot.powered||!!robot.fault);
     $('drive').disabled=!!robot.fault;
     const {contacts,hands=0,grips=0,action=''}=robot.balance;
     const contactText='Опора ног '+contacts+'/2';
     if($('footCount').textContent!==contactText)$('footCount').textContent=contactText;
     const handText=grips?(grips===2?'Обе руки':'Одна рука'):'Опора рук '+hands+'/2';
     const {guard,guardSide}=robot.balance;
     const shield=guardSide===0?'Обе руки':guardSide>0?'Левая рука':'Правая рука';
     const direction=dodgeSide>0?'Шаг влево':dodgeSide<0?'Шаг вправо':'Уход с линии';
     const reflex=grips?'Захват '+grips+'/2':guard?shield:dodge?direction:action||(hands?'Упор руками':'Руки свободны');
     if($('handCount').textContent!==handText)$('handCount').textContent=handText;
     if($('handAction').textContent!==reflex)$('handAction').textContent=reflex;
     $('handStatus').classList.toggle('active',!!(guard||dodge||action||hands||grips));
   }
   let angle=tilt(deck);
   $('tilt').textContent=angle.toFixed(1).replace('.',',')+'°';$('tiltBar').style.width=Math.min(100,angle*9.5)+'%';
   $('tiltBar').style.background=angle>6?'var(--hot)':'var(--cyan)';
 }
 function throwBox(){
   if(objects.length>=152)return toast('Достигнут предел деталей');
   const [start,speed]=trajectory(guardTrial),rot=yawQ(robot.yaw);
   const from=V3(...start).applyQuaternion(rot).add(robot.feet());
   if(world.intersectionWithShape(from,rot,new R.Cuboid(.45,.45,.45))||
      objects.some(o=>from.distanceTo(o.body.translation())<.91))return toast('Место броска занято');
   if(Math.max(Math.abs(from.x),Math.abs(from.z))>12.8||from.y>10.3||from.y<.46)
     return toast('Верни К-01 на площадку');
   remember();
   const item=spawn('crate',from,rot,{mass:guardTrial.mass});
   item.body.setLinvel(V3(...speed).applyQuaternion(rot),true);
   reading=observeThrow(world,robot,item);
   $('toast').className='';
   sound('pulse',.65,1.14);
   if(paused)toast('Пробел · Запустить бросок');
 }
 // Schedule the second shove in simulation ticks so pause and slow motion
 // leave the gap between the impacts unchanged.
 function pair(side){
   remember();
   const frame=yawQ(robot.yaw);
   followFall=true;
   robot.push(V3(0,.1,1).normalize().applyQuaternion(frame),4.3);
   nextShove={ticks:20,direction:V3(side,.1,0).normalize().applyQuaternion(frame)};
   $('toast').className='';
   if(paused)toast('Пробел · Начать серию');
 }
 function push(){
   remember();
   nextShove=null;
   followFall=atFloor&&!driver&&roller.force>3.25;
   robot.push(shoveDirection(),roller.force);sound('impact',.15+roller.force*.06,1.16);
   if(paused)toast('Нажми пробел, чтобы увидеть толчок');
 }
 const mutable=o=>o&&o!==deck&&o!==base&&o!==robot;
 function erase(o){
   if(!mutable(o))return toast('Стенд и робот остаются в ангаре');
   remember();drop(o);select(robot);sound('latch',.65,.72);
 }
 function anchor(o){
   if(!mutable(o))return toast('Выбери свободную деталь');
   remember();fix(o,!o.fixed);select(o);toast(o.fixed?'Закреплено':'Деталь свободна');
 }
 function setPause(on){
   if(!on&&atSprings&&$('toast').dataset.start)$('toast').className='';
   paused=on;$('pause').innerHTML=icon(on?'play':'pause');
   $('advance').hidden=!on;
   $('pause').title=(on?'Продолжить':'Пауза')+' · Пробел';$('pause').classList.toggle('on',on);
 }
 function advanceOne(){
   if(!paused)setPause(true);
   accumulator=0;step();sync();telemetry();
 }

 function cast(){
   ndc.set(cursor.x/innerWidth*2-1,1-cursor.y/innerHeight*2);
   ray.setFromCamera(ndc,camera);
 }
 function pick(exclude){
   cast();
   for(const hit of ray.intersectObjects(candidates,true)){
     let root=hit.object;while(root.parent&&root.parent!==scene)root=root.parent;
     let item=owners.get(root);
     if(exclude&&item===exclude)continue;
     hit.item=item;return hit;
   }
 }
 const ghostMat=new T.MeshStandardMaterial({color:0x61ffdc,emissive:0x155655,transparent:true,opacity:.59,depthWrite:false});
 function startPlace(type,data){
   if(driver)drive(false);
   switchTool('place');
   const custom=data?customModel(data):null;
   placing={type,data,custom};ghost=custom?.root||makeModel(type);
   ghost.traverse(m=>{if(m.isMesh){m.material=ghostMat;m.castShadow=false}});
   scene.add(ghost);rot.identity();offsetY=0;
   const slot=type==='custom'?$('sketch'):document.querySelector('[data-item="'+type+'"]');
   slot.classList.add('on');guidance();preview();
 }
 function preview(){
   let h=pick(robot);
   ghost.visible=!!h;if(!h)return;
   let normal=h.face.normal.clone().transformDirection(h.object.matrixWorld);
   if(normal.dot(ray.ray.direction)>0)normal.negate();
   if(h.item===deck&&normal.y>.65)normal=up.clone().applyQuaternion(deck.root.quaternion);
   const p=h.point.clone();
   if(grid){
     const snapped=p.clone().multiplyScalar(4).round().multiplyScalar(.25);
     p.copy(snapped.addScaledVector(normal,v(h.point).sub(snapped).dot(normal)));
   }
   let extent;
   if(placing.custom){
     const local=v(normal).applyQuaternion(q(rot).invert()),a=placing.custom.vertices;
     extent=0;for(let i=0;i<a.length;i+=3)extent=Math.max(extent,-local.dot(new V().fromArray(a,i)));
   }else extent=support(placing.type,rot,normal);
   p.addScaledVector(normal,extent+.012);p.y+=offsetY;
   ghost.position.copy(p.clamp(worldMin,worldLimit));ghost.quaternion.copy(rot);
 }
 function install(repeat){
   preview();if(!ghost.visible)return toast('Укажи место на полу или на детали');
   if(objects.length>=152)return toast('В этой сцене уже 150 деталей');
   remember();
   let obj=spawn(placing.type,ghost.position,ghost.quaternion,{data:placing.data});
   mind.notice(obj);
   select(obj);sound('latch',1,.98,obj.body.translation());
   if(!repeat)switchTool('cursor');
 }
 function rotateBy(obj,angle){
   const axis=new V();axis[turnAxis]=1;
   let rotation=new Q().setFromAxisAngle(axis,angle);
   if(placing){rot.premultiply(rotation);preview();return}
   if(!mutable(obj)||attached(obj).length)return toast('Выбери отдельную деталь');
   const b=obj.body;
   b.setRotation(rotation.multiply(q(b.rotation())),true);
   stopBody(b);
   const p=v(b.translation());
   const size=sizeOf(obj),n=v(up).applyQuaternion(q(b.rotation()).invert());
   const extent=obj.data?size.reduce((sum,k,i)=>sum+k*Math.abs(n.toArray()[i])/2,0):support(obj.type,b.rotation(),up);
   if(p.y<extent)b.setTranslation(p.setY(extent+.01),true);
 }
 function assemblyClick(o,hit){
   if(!o||o===robot)return toast('Выбери деталь конструкции');
   if(!firstLink){firstLink=o;firstAnchor=localPoint(o,hit.point);select(o);guidance();return}
   if(firstLink===o){firstLink=null;guidance();return}
   if(links.length>=300)return toast('Достигнут предел соединений');
   if(o.fixed&&firstLink.fixed)return toast('Освободи одну деталь');
   if((o===deck&&firstLink===base)||(o===base&&firstLink===deck))return toast('Между ними уже есть шаровая опора');
   if(attached(firstLink).some(l=>l.a===o||l.b===o))return toast('Уже соединены');
   if(flexible(tool)){
     const start=mountedPoint(firstLink,firstAnchor),end=mountedPoint(o,localPoint(o,hit.point));
     if(start.distanceTo(end)<.05)return toast('Разнеси точки хотя бы на 5 см');
     remember();connect(firstLink,o,tool,start,'x',{end});
     mind.notice(mutable(o)?o:firstLink);
     toast(tool==='spring'?'Пружина установлена':'Трос установлен');
     select(o.fixed?firstLink:o);sound(tool==='spring'?'spring':'latch');switchTool('cursor');return;
   }
   remember();
   const pair=[firstLink,o];
   const drivePart=pair.find(p=>p.type==='motor'),wheel=pair.find(p=>p.type==='wheel');
   const a=drivePart||wheel||firstLink,b=a===firstLink?o:firstLink;
   let center=v(hit.point);
   if(tool==='hinge'&&(drivePart||wheel))center.copy((wheel||drivePart).body.translation());
   connect(a,b,tool,center,axis);
   mind.notice(mutable(o)?o:firstLink);
   select(firstLink);
   toast(tool==='weld'?'Детали сварены':drivePart?'Привод подключён':'Шарнир установлен');sound(tool==='weld'?'weld':'latch');switchTool('cursor');
 }
 function cursorAt(e){cursor.x=e.clientX;cursor.y=e.clientY}
 view.oncontextmenu=e=>e.preventDefault();
 const fingers=new Map();
 let tap=null,multi=false;
 function gesture(){
   const [a,b]=fingers.values();
   return {x:(a.clientX+b.clientX)/2,y:(a.clientY+b.clientY)/2,
     span:Math.max(8,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))};
 }
 view.onpointerdown=e=>{
   if(modal.open)return;
   if(e.pointerType!=='touch'){
     if(!fingers.size)press(e);
     return;
   }
   if(drag&&!fingers.size)return;
   view.setPointerCapture(e.pointerId);
   fingers.set(e.pointerId,e);
   if(fingers.size===1)tap=e;
   else{tap=null;drag=null;multi=true}
 };
 function press(e){
   if(drag||modal.open)return;
   if(driver&&!car&&e.button===0&&!paused&&mind.report().tool!=='bare'){
     cursorAt(e);mind.fire(pick(robot)?.item);return;
   }
   cursorAt(e);
   if(e.pointerType!=='touch')view.setPointerCapture(e.pointerId);
   else if(placing)preview();
   if(e.button===2||e.button===1||driver){
     drag={kind:e.button===1&&!driver?'pan':'orbit',x:e.clientX,y:e.clientY};return;
   }
   if(e.button!==0)return;
   if(placing)return install(e.shiftKey);
   const h=pick(),o=h?.item;
   if(['weld','hinge'].includes(tool)||flexible(tool))return assemblyClick(o,h);
   if(!o){select(robot);return}
   if(tool==='trash')return erase(o);
   if(tool==='pin')return anchor(o);
   select(o);
   if(o===deck||o===base)return;
   if(tool==='rotate'&&(o===robot||attached(o).length))return toast('Поворот доступен для отдельных деталей');
   drag={kind:tool==='rotate'?'rotate':'pull',x:e.clientX,y:e.clientY,obj:o,distance:h.distance,target:v(h.point)};
   if(tool==='rotate')return;
   drag.link=o.body;drag.anchor=localPoint(o,h.point);
   if(o===robot){
     drag.link=robot.bodyFor(h.object);
     panel.focus(robot.bodies.indexOf(drag.link));
     drag.anchor=v(h.point).sub(drag.link.translation()).applyQuaternion(q(drag.link.rotation()).invert());
   }
 };
 view.onpointermove=e=>{
   if(e.pointerType==='touch'){
     if(!fingers.has(e.pointerId))return;
     const before=fingers.size===2?gesture():null;
     fingers.set(e.pointerId,e);
     if(multi){
       if(before&&!modal.open){
         const now=gesture();
         az-=(now.x-before.x)*.006;
         elev=clamp(elev+(now.y-before.y)*.005,first?-1.35:-1.22,1.52);
         zoom=clamp(zoom*before.span/now.span,.78,23);
       }
       return;
     }
     if(tap){
       if(Math.hypot(e.clientX-tap.clientX,e.clientY-tap.clientY)<6)return;
       press(tap);tap=null;
     }
   }else if(fingers.size)return;
   cursorAt(e);
   if(placing&&!drag)preview();
   if(!drag)return;
   const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
   if(drag.kind==='orbit'){
     az-=dx*.006;elev=clamp(elev+dy*.005,first?-1.35:-1.22,1.52);
   }else if(drag.kind==='pan'){
     focus.addScaledVector(V3(-dx,0,dy).applyQuaternion(yawQ(az)),zoom*.0013).clamp(worldMin,worldLimit);
   }else{
     if(!drag.active){
       if(Math.hypot(dx,dy)<4)return;
       remember();drag.active=true;
     }
     if(drag.kind==='rotate')rotateBy(drag.obj,dx*.016);
     else updatePull();
   }
   drag.x=e.clientX;drag.y=e.clientY;
 };
 function updatePull(){
   cast();drag.target.copy(ray.ray.at(drag.distance,new V())).clamp(worldMin,worldLimit);
   if(grid){
     const offset=v(gripPoint()).sub(drag.link.translation());
     drag.target.sub(offset).multiplyScalar(4).round().multiplyScalar(.25).add(offset);
   }
   let o=drag.obj;
   if(paused||o.fixed){
     // Rigid builds translate together. Soft links can be preloaded on pause.
     if(o===robot){
       const delta=v(drag.target).sub(gripPoint());
       const assembly=p=>{while(p.joint)p=p.parent;return p};
       const parts=robot.mechanics.parts;
       const fragment=assembly(parts[robot.bodies.indexOf(drag.link)]);
       for(const p of parts)if(assembly(p)===fragment){
         const b=p.body;b.setTranslation(v(b.translation()).add(delta),true);stopBody(b);
       }
     }else{
       const group=new Set([o]),bodies=new Set([o.body]);
       for(const node of group)for(const l of attached(node)){
         if(flexible(l.kind))continue;
         group.add(l.a);group.add(l.b);bodies.add(l.a.body);bodies.add(l.b.body);
       }
       if(group.has(base)||group.has(deck))return;
       const delta=v(drag.target).sub(gripPoint());
       for(const b of bodies){b.setTranslation(v(b.translation()).add(delta),true);stopBody(b)}
     }
   }
 }
 view.onpointerup=view.onpointercancel=view.onlostpointercapture=e=>{
   if(e.pointerType==='touch'){
     if(!fingers.delete(e.pointerId))return;
     if(tap&&e.type==='pointerup')press(tap);
     tap=null;
     if(!fingers.size)multi=false;
   }else if(fingers.size)return;
   drag=null;
 };
 view.onwheel=e=>{
   e.preventDefault();const step=Math.sign(e.deltaY);
   if(drag?.kind==='pull'){
     if(drag.link&&!drag.active){remember();drag.active=true}
     drag.distance=clamp(drag.distance+step*.3,.6,32);updatePull();
   }
   else if(placing){offsetY=clamp(offsetY-step*.15,0,9);preview()}
   else zoom=clamp(zoom*Math.exp(step*.115),.78,23);
 };
 function showModal(title,content){
   keyset.clear();drag=null;
   $('modalTitle').innerHTML=title+'<button id="close" aria-label="Закрыть">'+icon('close')+'</button>';
   $('modalBody').innerHTML=content;click('close',()=>modal.close());
   modal.showModal();
 }
 modal.addEventListener('click',e=>{if(e.target===modal&&e.clientX<modal.getBoundingClientRect().left||e.target===modal&&e.clientX>modal.getBoundingClientRect().right)modal.close()});
 function settingsUI(){
   showModal('Настройки мира',slider('gravity','Гравитация',settings.gravity,-25,25,' м/с²',.01)+
    slider('wind','Ветер по оси X',settings.wind,-35,35,' м/с',1)+
    line('Повышенная точность',toggle('precision',settings.precision,'Повышенная точность физики'))+
    '<small>16 итераций и до 6 шагов для быстрых столкновений. Выше нагрузка на процессор.</small>'+
    slider('quality','Разрешение',Math.round(quality*100),50,125,'%',5)+
    line('Динамические тени',toggle('shadow',renderer.shadowMap.enabled,'Тени'))+
    line('Тёплый свет',toggle('warm',warm,'Тёплый свет'))+
    line('Звук игры',toggle('sound',!voice.muted,'Звуки'))+
    slider('effectsVolume','Эффекты',voice.effects,0,100,'%')+
    slider('voiceVolume','Голос К-01',voice.speech,0,100,'%')+
    '<hr>'+btn('full','Полный экран','expand','wide')+btn('home','Вернуть камеру','focus','wide'));
   track('gravity',' м/с²',n=>{settings.gravity=n;world.gravity=V3(0,-n,0);world.forEachRigidBody(b=>b.wakeUp())});
   track('wind',' м/с',n=>{settings.wind=n;world.forEachRigidBody(b=>b.wakeUp())});
   click('precision',()=>{remember();settings.precision=!settings.precision;configureWorld(world,settings);settingsUI()});
   track('quality','%',n=>{quality=n/100;resize()});
   click('shadow',()=>{renderer.shadowMap.enabled=!renderer.shadowMap.enabled;settingsUI()});
   click('warm',()=>{lightMode(scene,warm=!warm);settingsUI()});
   track('effectsVolume','%',n=>voice.effects=n);
   track('voiceVolume','%',n=>voice.speech=n);
   click('sound',()=>{voice.muted=!voice.muted;settingsUI()});
   click('home',()=>{modal.close();drive(false);home()});
   click('full',async()=>{modal.close();try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{toast('Браузер не включил полный экран')}});
 }
 function helpUI(){
   showModal('Первые опыты','<b>К-01 · Интеллект</b><p>I — мастерская, модули и регенерация. Включи автономию, поставь мотор и колесо или поручи сборку в мастерской. К-01 может разбирать твои постройки. Выбери робота и нажми F для слежения. V — взять управление, ЛКМ по детали — применить модуль.</p>'+
    '<b>Удержи равновесие</b><p>Зажми ЛКМ и потяни К-01 за руку или ногу. Колесом мыши меняй глубину захвата. На паузе робот перемещается целиком.</p>'+
    '<p>Поставь «Груз» у края стенда. Выключи стабилизацию, сравни крен и движения К-01. Увеличь силу толчка до 5 м/с и нажми «Толкнуть».</p>'+
    '<b>Уклонение и защита</b><p>Дискета → «Летящий груз». Включи ¼× и брось груз к плечу с 6,5 м. Нажми Ctrl + Z и повтори с 4 м. Смотри, как К-01 меняет опору и когда он прикрывает голову.</p>'+
    '<b>Поймай перекладину</b><p>Нажми на дискету и выбери «Испытание с перекладиной». Включи ¼× и нажми «Толкнуть». Следи за хватом и переносом веса. Сравни с опытом «Падение на пол». Кнопка «Вернуть» повторно ставит К-01 на старт.</p>'+
    '<p>В «Падении на пол» выбери направление относительно К-01. Сравни, как он встаёт после толчка вперёд, назад и вбок. «По камере» меняет направление вместе с ракурсом.</p>'+
    '<b>Испытай приводы</b><p>Включи «Повреждения» справа. Выбери узел на схеме и сравни несколько ударов по одному месту. Сначала повреждается броня, затем сам шарнир. Прочность регулируется отдельно. «Ремонт» восстанавливает узлы, а при разрывах собирает робота на старте.</p>'+
    '<b>Собери привод</b><p>На паузе поставь мотор, нажми «Закрепить» и «Установить колесо». Запусти время. Поменяй направление регулятором оборотов. Для ручной сборки выбери шарнир и нажми по двум деталям.</p>'+
    '<b>Проверь физику</b><p>Потяни балку за конец. У детали можно сменить покрытие и сравнить отскок. Для пружины (B) или троса (T) укажи по одной точке на двух деталях. Настрой длину у любой из них. Готовый опыт «Две пружины» находится в меню с дискетой. На паузе клавиша «.» продвигает время на 1/60 с.</p><hr>'+
    [['ЛКМ','Выбрать или тянуть'],['Колесо','Масштаб или высота новой детали'],['ПКМ / СКМ','Обзор / перемещение'],['WASD · Q E','Камера · высота'],['1–7 · Shift','Деталь · ставить серией'],['8','Тележка с четырьмя моторами'],['R · X Y Z','Поворот · выбор оси'],['J · L · P','Сварка · шарнир · фиксатор'],['G · F','Сетка · фокус'],['V · C','Управлять · вид от первого лица'],['Shift','Прыжок робота'],['Пробел','Пауза'],['Ctrl Z · Esc','Отменить · выход из инструмента']].map(([k,t])=>line('<kbd>'+k+'</kbd>',t)).join(''));
 }
 // Миссии. Кольцо на полу показывает, куда ставить ящик.
 let mission=null;
 const ring=new T.Mesh(new T.RingGeometry(.93,1,48),
   new T.MeshBasicMaterial({color:0xff813f,toneMapped:false}));
 ring.rotation.x=-PI/2;ring.visible=false;scene.add(ring);
 function startMission(id){
   modal.close();remember(true);initial();
   const m=missions[id];
   mission=tracker(m,objects.length);
   ring.visible=!!m.target;
   if(m.target){
     ring.position.set(m.target.x,.05,m.target.z);ring.scale.setScalar(m.target.r);
     focus.set(-1.6,.6,-3.9);az=.1;elev=.86;zoom=11;
   }
   setPause(false);toast(m.title+' · '+m.hint);
   m.start?.({mind,objects},m);
 }
 function missionStep(){
   const win=mission?.step(dt,{objects,links});
   if(!win)return;
   const {title}=mission.mission;
   mission=null;ring.visible=false;
   showModal('Миссия пройдена','<b>'+title+'</b><p>'+
     '★'.repeat(win.stars)+'☆'.repeat(3-win.stars)+'</p><p>Время: '+win.time+
     ' с. Новых деталей: '+win.used+'.</p>');
 }
 function saveUI(){
   showModal('Сцена ангара','Сохраняются детали, их положение, соединения и настройки мира. При загрузке движение начнётся с нулевой скорости, робот восстановит позу.'+
    btn('save','Сохранить в браузере','save','wide primary')+btn('load','Загрузить из браузера','restart','wide')+'<hr>'+
    btn('export','Скачать файл сцены','file','wide')+btn('import','Открыть файл сцены','plus','wide')+
    '<hr><b>Опыты</b> · Ctrl + Z вернёт текущую сцену'+btn('guardTrial','Летящий груз','box','wide')+
    btn('springTrial','Две пружины','spring','wide')+btn('gripTrial','Испытание с перекладиной','robot','wide')+
     btn('floorTrial','Падение на пол','impulse','wide')+
     btn('routeTrial','Обход преграды','robot','wide')+
     btn('hearingTrial','Шум за стеной','robot','wide')+
     '<hr><b>Миссии</b>'+Object.entries(missions).map(([id,m])=>
       btn('mission-'+id,m.title,'focus','wide')).join(''));
   for(const id of Object.keys(missions))click('mission-'+id,()=>startMission(id));
   for(const id of ['gripTrial','floorTrial','springTrial','guardTrial','routeTrial','hearingTrial'])click(id,()=>{
     modal.close();remember(true);initial(id);
     if(hearingTrial){
       setPause(false);toast('Груз падает за спиной К-01. Проследи за его взглядом и маршрутом.');return;
     }
     if(routeTrial){
       setPause(false);toast('К-01 должен покрасить груз за стеной · Бирюзовая линия показывает путь');return;
     }
     if(guardTrial){
       toast('Выбери ¼× и брось груз · Ctrl + Z для повтора с другой дальности');return;
     }
     if(atSprings){
       setPause(true);
       toast('Пробел · Сравни, какой груз остановится раньше');$('toast').dataset.start='1';return;
     }
     toast(atFloor?'Выбери направление и нажми «Толкнуть»':'Выбери ¼× и нажми «Толкнуть»');
   });
   function load(json){
     try{const data=JSON.parse(json);if(!valid(data))throw Error();remember(true);restore(data);home();modal.close();toast('Сцена загружена')}
     catch{modal.close();toast('Не удалось прочитать сцену KINETICA')}
   }
   click('save',()=>{
     modal.close();try{localStorage.setItem('kinetica_v1',JSON.stringify(snapshot()));toast('Сцена сохранена в браузере')}
     catch{toast('Хранилище недоступно. Скачай файл сцены')}
   });
   click('load',()=>{
     try{const s=localStorage.getItem('kinetica_v1');if(s)load(s);else{modal.close();toast('Сохранённых сцен пока нет')}}
     catch{modal.close();toast('Хранилище недоступно')}
   });
   click('export',()=>{
     const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(snapshot())],{type:'application/json'}));
     a.download='KINETICA-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);modal.close();
   });
   click('import',()=>$('upload').click());
   $('upload').onchange=async e=>{
     const file=e.target.files[0];e.target.value='';if(!file)return;
     if(file.size>500000){modal.close();toast('Файл сцены слишком большой');return}
     load(await file.text());
   };
 }

 catalogUI();
 initial();
 click('pause',()=>setPause(!paused));click('restart',()=>{remember(true);initial();setPause(false);toast('Стенд готов · Ctrl + Z вернёт постройку')});
 click('advance',advanceOne);
 click('options',settingsUI);click('help',helpUI);click('saves',saveUI);
 $('speeds').onclick=e=>{
   if(!e.target.dataset.rate)return;
   rate=+e.target.dataset.rate;
   for(const b of $('speeds').children)b.classList.toggle('on',b===e.target);
   setPause(false);
 };
 window.addEventListener('pointerdown',e=>{
   voice.unlock();
   if(e.target.closest('button'))sound('latch',.19,1.75);
 },true);
 window.addEventListener('keydown',e=>{
   voice.unlock();
   if(modal.open||e.target.tagName==='SELECT')return;
   const code=e.code;
   if(e.ctrlKey||e.metaKey){
     if(code==='KeyZ'){e.preventDefault();undo()}return;
   }
   if(e.altKey)return;
   if(['Space','Tab'].includes(code))e.preventDefault();
   keyset.add(code);
   if(e.repeat)return;
   if(code==='Space')return setPause(!paused);
   if(code==='Period')return advanceOne();
   if(code==='KeyH')return helpUI();
   if(code==='KeyI')return aiUI.open();
   if(code==='Escape'){if(driver)drive(false);else switchTool('cursor');return}
   if(code==='KeyV')return drive(!driver,false,findDrive(selected));
   if(code==='KeyC')return drive(true,!first,findDrive(selected));
   if(driver){
     if(!car&&(code==='ShiftLeft'||code==='ShiftRight'))robot.jump(direction());
     return;
   }
   if(code==='Digit8')return addRover();
   if(/^Digit[1-7]$/.test(code))return startPlace(catalog[Number(code.slice(-1))-1]);
   if(['KeyX','KeyY','KeyZ'].includes(code)){
     let k=code.slice(-1).toLowerCase();axis=turnAxis=k;guidance();toast('Ось '+k.toUpperCase());return;
   }
   if(code==='KeyR'){
     if(!placing)remember();
     rotateBy(selected,toAngle(e.shiftKey?15:90));return
   }
   if(code==='KeyG')choose('grid');
   if(code==='KeyP')anchor(selected);
   if(code==='KeyJ')choose('weld');
   if(code==='KeyL')choose('hinge');
   if(code==='KeyB')choose('spring');
   if(code==='KeyT')choose('rope');
   if(code==='KeyF')aim();
   if(code==='Delete')erase(selected);
   if(code==='Home')home();
   if(code==='Tab')$('rack').firstElementChild.focus();
 });
 window.addEventListener('keyup',e=>keyset.delete(e.code));
 window.addEventListener('blur',()=>{drag=null;keyset.clear()});
 window.addEventListener('resize',resize);
 let last=performance.now(),accumulator=0,frames=0,stamp=last,statsTime=last,hasInterval=false;
 function render(now){
   let elapsed=Math.max(0,Math.min(.1,(now-last)/1000));last=now;
   if(!paused&&!modal.open){
     accumulator+=elapsed*rate;
     while(accumulator>=dt){step();accumulator-=dt;hasInterval=true}
   }else hasInterval=false;
   // After paused edits wait for a fresh pair of samples before blending.
   sync(hasInterval?accumulator/dt:1);cameraStep(elapsed);
   kit.draw(paused||modal.open?0:elapsed*rate);
   voice.rpm(paused||modal.open||document.hidden?0:machineRPM);
   if(placing&&!drag)preview();
   renderer.render(scene,camera);
   frames++;
   if(now-stamp>650){
     $('fps').textContent=Math.round(1000*frames/(now-stamp))+' FPS';frames=0;stamp=now;
   }
   if(now-statsTime>80){telemetry();statsTime=now}
   requestAnimationFrame(render);
 }
 cameraStep(0);renderer.render(scene,camera);
 $('boot').hidden=true;
 if(location.search.includes('check=1'))window.lab={
   ready:true,
   project:(x,y,z)=>{let p=V3(x,y,z).project(camera);return [(p.x+1)*innerWidth/2,(1-p.y)*innerHeight/2]},
   camera:()=>({az,elev,zoom,touches:fingers.size,drag:drag?.kind}),
   report:()=>({fps:$('fps').textContent,draws:renderer.info.render.calls,tris:renderer.info.render.triangles,
     fallen:robot.fallen,balance:{...robot.balance},joints:world.impulseJoints.len(),mind:mind.report(),lab:lab.report(),audio:voice.report(),
     state:robot.state,feet:robot.feet().toArray(),powered:robot.powered,bodies:robot.bodies.length,driver,first,paused,rate,tool,tilt:tilt(deck),selected:name(selected),...snapshot(),
     velocities:objects.map(o=>v(o.body.angvel()).toArray())})
 };
 requestAnimationFrame(render);
}
start().catch(e=>{console.error(e);$('boot').textContent='Не удалось запустить 3D. Включи аппаратное ускорение в браузере. '+e.message});


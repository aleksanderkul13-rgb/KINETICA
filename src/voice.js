import {speechEvent} from './speech.js';

// Injected by build.mjs. Only audio bytes travel with the game.
const clips=__KINETICA_AUDIO__;
const clamp=(x,min,max)=>Math.max(min,Math.min(max,x));
const cooldown={step:.13,impact:.16,crack:.35,latch:.07,scan:.65,spring:.35,weld:.32,repair:1};
const intensity={step:.36,impact:.53,latch:.29,scan:.19,weld:.28,cutter:.27,pulse:.59,magnet:.26,
  boot:.26,repair:.28,spring:.23,crack:.46};

export function createAudio(camera){
  const decoded=new Map(),plays={},last=new Map();
  let ctx,fx,speech,drive,motorFilter,speaker,pending,generation=0,scene=0,muted=false;
  let current=null;
  let fxVolume=.8,voiceVolume=.82,loopSpeed=0;
  let steps=0,broken=0,plates=0,power=true,landing=0;
  const levels=()=>{
    if(!ctx)return;
    const at=ctx.currentTime;
    fx.gain.setTargetAtTime(muted?0:fxVolume*(speaker ? .5 : 1),at,.04);
    speech.gain.setTargetAtTime(muted?0:voiceVolume,at,.02);
  };
  function load(id){
    if(!decoded.has(id)){
      const raw=atob(clips[id]);
      const data=Uint8Array.from(raw,c=>c.charCodeAt(0));
      decoded.set(id,ctx.decodeAudioData(data.buffer).then(buffer=>{
        const values=buffer.getChannelData(0);
        let peak=0;
        for(const v of values)peak=Math.max(peak,Math.abs(v));
        return {buffer,scale:Math.min(3,.9/Math.max(.05,peak))};
      }).catch(()=>{console.warn('Недоступен звук',id);return null}));
    }
    return decoded.get(id);
  }
  function unlock(){
    if(!window.AudioContext)return;
    if(ctx){if(ctx.state==='suspended')ctx.resume();return}
    ctx=new AudioContext();
    const master=ctx.createDynamicsCompressor();
    master.threshold.value=-12;master.ratio.value=5;master.attack.value=.004;
    master.connect(ctx.destination);
    fx=ctx.createGain();speech=ctx.createGain();fx.connect(master);speech.connect(master);
    drive=ctx.createGain();drive.gain.value=0;
    motorFilter=ctx.createBiquadFilter();motorFilter.type='lowpass';motorFilter.frequency.value=900;
    drive.connect(motorFilter).connect(fx);
    levels();ctx.resume();
  }
  function start(id,clip,rate){
    const src=ctx.createBufferSource();
    src.buffer=clip.buffer;src.playbackRate.value=rate;
    plays[id]=(plays[id]||0)+1;
    return src;
  }
  async function play(id,level=1,rate=1,at){
    if(!ctx||muted||!fxVolume||!Object.hasOwn(intensity,id))return;
    const now=ctx.currentTime,stamp=scene;
    if(now-(last.get(id)??-10)<(cooldown[id]??.22))return;
    last.set(id,now);
    const clip=await load(id);
    if(!clip||stamp!==scene||muted||ctx.currentTime-now>.45)return;
    const gain=ctx.createGain(),src=start(id,clip,rate);
    let distance=1,output=fx;
    if(at){
      const pan=ctx.createStereoPanner();
      const dx=at.x-camera.position.x,dy=at.y-camera.position.y,dz=at.z-camera.position.z;
      const right=camera.matrixWorld.elements,d=Math.hypot(dx,dy,dz);
      distance=Math.min(1,9/Math.max(1,d));
      pan.pan.value=clamp((dx*right[0]+dy*right[1]+dz*right[2])/Math.max(4,d),-.8,.8);
      pan.connect(fx);output=pan;
    }
    const volume=clip.scale*intensity[id]*level*distance;
    gain.gain.value=volume;
    const end=ctx.currentTime+clip.buffer.duration/rate;
    gain.gain.setValueAtTime(volume,end-.045);gain.gain.linearRampToValueAtTime(0,end);
    src.connect(gain).connect(output);src.start();
  }
  function finishVoice(){
    if(!speaker)return;
    const old=speaker;speaker=null;old.stop();levels();
  }
  function stop(){
    generation++;pending=current=null;finishVoice();
  }
  function nextVoice(){
    current=null;
    const next=pending;pending=null;
    if(next&&ctx.currentTime<next.until)speak(next.text,next.event);
  }
  async function speak(text,event=speechEvent(text)){
    if(!ctx||muted||!voiceVolume)return;
    const {clip:id,priority}=event,now=ctx.currentTime;
    // Reserve the channel during decoding as well as playback. An older
    // comment must not start after a collision warning has already arrived.
    if(!id){if(priority===4&&current?.priority<4)stop();return}
    if(now-(last.get(id)??-Infinity)<(priority===4?2:priority===3?3:12))return;
    if(current){
      if(current.id===id)return;
      if(priority>current.priority)stop();
      else{
        if(current.priority<4&&priority>=2&&(!pending||priority>=pending.event.priority))
          pending={text,event,until:now+2.3};
        return;
      }
    }
    current={id,priority};
    const token=++generation,clip=await load(id);
    if(token!==generation)return;
    if(!clip||muted||!voiceVolume||ctx.currentTime-now>1.3){nextVoice();return}
    last.set(id,ctx.currentTime);
    const src=speaker=start(id,clip,.965),gain=ctx.createGain(),filter=ctx.createBiquadFilter();
    const carrier=ctx.createOscillator(),depth=ctx.createGain(),echo=ctx.createDelay(),mix=ctx.createGain();
    filter.type='highpass';filter.frequency.value=160;
    gain.gain.value=.78*clip.scale;carrier.frequency.value=48;depth.gain.value=.22*clip.scale;
    carrier.connect(depth).connect(gain.gain);
    src.connect(filter).connect(gain).connect(speech);
    echo.delayTime.value=.023;mix.gain.value=.19;
    gain.connect(echo).connect(mix).connect(speech);
    src.onended=()=>{
      carrier.stop();
      if(src!==speaker)return;
      speaker=null;levels();
      nextVoice();
    };
    levels();carrier.start();src.start();
  }
  let motor;
  function rpm(value){
    if(!ctx)return;
    const speed=muted||!fxVolume?0:Math.min(260,Math.round(value));
    if(loopSpeed===speed)return;
    loopSpeed=speed;
    if(!motor&&speed){
      load('motor').then(clip=>{
        if(!clip||!loopSpeed||motor)return;
        motor=start('motor',clip,.8);motor.loop=true;motor.connect(drive);motor.start();
        const current=loopSpeed;loopSpeed=-1;rpm(current);
      });
    }
    const at=ctx.currentTime;
    if(motor)motor.playbackRate.setTargetAtTime(.57+speed*.006,at,.09);
    motorFilter.frequency.setTargetAtTime(600+speed*5,at,.1);
    drive.gain.setTargetAtTime(speed ? .045+speed*.00023 : 0,at,.06);
  }
  // Score only impulses with a real change in velocity. Ignore static
  // supporting forces, leaving one dominant impact per physics step.
  function physics(world,robot,objects){
    if(!ctx||muted)return;
    const b=robot.balance,m=robot.mechanics,origin=robot.body.translation();
    if(b.steps>steps&&robot.powered&&!robot.fallen)
      play('step',clamp(.65+b.speed*.2,.6,1.3),b.steps%2 ? .94 : 1.04,origin);
    const vy=robot.body.linvel().y;
    if(landing< -2&&vy-landing>1.3)play('impact',Math.min(1,-landing*.15),.88,origin);
    landing=vy;steps=b.steps;
    const loose=m.parts.filter(part=>part.debris).length;
    if(m.broken>broken||loose>plates)play('crack',1,1,origin);
    if(m.broken<broken||loose<plates)play('repair',1,1,origin);
    if(!power&&robot.powered)play('boot',1,1,origin);
    power=robot.powered;broken=m.broken;plates=loose;
    let force=0,hit=null;
    for(const o of objects){
      if(o.fixed||o.type==='deck'||o.body.isSleeping())continue;
      const before=o.audioVelocity,v=o.body.linvel();o.audioVelocity=v;
      if(!before||Math.hypot(v.x-before.x,v.y-before.y,v.z-before.z)<.88)continue;
      world.contactPairsWith(o.collider,other=>{
        world.contactPair(o.collider,other,manifold=>{
          let impulse=0;
          for(let i=0;i<manifold.numContacts();i++)impulse+=manifold.contactImpulse(i);
          if(impulse>force){hit=o;force=impulse}
        });
      });
    }
    if(hit&&force>5)play('impact',clamp(Math.sqrt(force/155),.2,1.3),
      clamp(1.23-hit.mass*.004,.67,1.2),hit.body.translation());
  }
  function reset(){
    scene++;stop();rpm(0);last.clear();broken=plates=steps=landing=0;power=true;
  }
  return {unlock,play,speak,stop,physics,rpm,reset,
    set muted(value){muted=value;if(value){stop();rpm(0)}levels()},
    get muted(){return muted},
    get effects(){return Math.round(fxVolume*100)},set effects(value){fxVolume=value/100;levels()},
    get speech(){return Math.round(voiceVolume*100)},set speech(value){voiceVolume=value/100;if(!voiceVolume)stop();levels()},
    report:()=>({plays:{...plays},speed:loopSpeed,muted,loaded:decoded.size,speaking:current?.id})};
}

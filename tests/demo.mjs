import {writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';

// Only the rendered 3D viewport in the isolated browser is recorded.
export default async function record(page,hands=false,falls=false){
  const stunt=process.argv.includes('--stunt');
  const damage=process.argv.includes('--damage-video');
  const physics=process.argv.includes('--physics-video');
  const guard=process.argv.includes('--guard-video');
  const dodge=process.argv.includes('--dodge-video');
  const model=process.argv.includes('--model-video');
  const mind=process.argv.includes('--mind-video');
  const invent=process.argv.includes('--invention-video');
  const withAudio=process.argv.includes('--audio-video');
  const wait=ms=>page.waitForTimeout(ms);
  await wait(800);
  if(withAudio){
    // Record only the game's master bus. No microphone or system capture.
    await page.evaluate(()=>{
      const connect=AudioNode.prototype.connect;
      AudioNode.prototype.connect=function(destination,...args){
        if(destination===this.context.destination&&!window.gameBus){
          const bus=this.context.createMediaStreamDestination();
          connect.call(this,bus);window.gameBus=bus;
          AudioNode.prototype.connect=connect;
        }
        return connect.call(this,destination,...args);
      };
    });
    await page.click('#brain');await page.click('#labMenu');
    await wait(380);
  }else if(invent){
    await page.click('#brain');await page.click('#labMenu');await page.click('#brake');
    await page.waitForFunction(()=>window.lab.report().lab.active);
  }else if(mind){
    for(const [key,x,y] of [[3,768,423],[7,536,414]]){
      await page.keyboard.press('Digit'+key);await page.mouse.move(x,y);await page.mouse.click(x,y);
    }
    await page.click('#toRobot');
    await page.mouse.move(640,350);
    for(let i=0;i<3;i++)await page.mouse.wheel(0,-110);
    await page.click('[data-rate="0.5"]');
    await wait(480);
  }else if(model){
    await frameRobot(page);
    await page.mouse.wheel(0,-110);
    await page.mouse.wheel(0,-110);
    await page.locator('#hud').evaluate(el=>el.style.visibility='hidden');
    await wait(300);
  }else if(guard||dodge){
    await page.click('#saves');await page.click('#guardTrial');
    if(!dodge)await page.click('#nearThrow');
    await page.click('[data-rate="0.25"]');await wait(700);
  }else if(physics){
    await page.click('#saves');
    await page.click('#springTrial');
    await wait(450);
  }else if(damage){
    await page.click('#damage');
    await page.click('[data-rate="0.25"]');
    await frameRobot(page);
  }else if(falls){
    await page.click('#saves');
    await page.click('#floorTrial');
    await prepareFall(page,'forward');
  }else if(hands){
    await page.click('#saves');
    await page.click('#floorTrial');
    await page.click('[data-rate="0.25"]');
    await wait(1400);
    // Queue the normal shove while paused, then move to a fixed side view.
    // Turning the camera before pushing would change the shove direction.
    await page.keyboard.press('Space');
    await page.click('#push');
    await page.mouse.move(550,340);
    await page.mouse.down({button:'right'});
    await page.mouse.move(710,332,{steps:10});
    await page.mouse.up({button:'right'});
    await page.mouse.wheel(0,-110);
    await wait(300);
  }
  const format=await page.evaluate(()=>{
    const formats=window.gameBus?['video/mp4;codecs=avc1.42002a,mp4a.40.2','video/webm;codecs=vp9,opus']:
      ['video/mp4;codecs=avc1.42002a','video/webm;codecs=vp9','video/webm'];
    const type=formats.find(t=>MediaRecorder.isTypeSupported(t));
    const stream=document.querySelector('#view').captureStream(30);
    if(window.gameBus)stream.addTrack(window.gameBus.stream.getAudioTracks()[0]);
    const video=new MediaRecorder(stream,{mimeType:type,videoBitsPerSecond:5600000});
    video.onerror=e=>console.error(e.error.message);
    const frames=[];
    video.ondataavailable=event=>frames.push(event.data);
    window.finishDemo=()=>new Promise(resolve=>{
      video.onstop=()=>{
        for(const track of stream.getTracks())track.stop();
        const reader=new FileReader();
        reader.onload=()=>resolve(reader.result.split(';base64,')[1]);
        window.demoRecording=new Blob(frames,{type});
        reader.readAsDataURL(window.demoRecording);
      };
      video.stop();
    });
    video.start();return type.includes('mp4')?'mp4':'webm';
  });
  if(withAudio||invent){
    if(withAudio)await page.click('#brake');
    await page.waitForFunction(()=>window.lab.report().lab.total>=3&&!window.lab.report().lab.active,null,{timeout:42000});
    console.log('Final score',await page.evaluate(()=>window.lab.report().lab.score));
  }else if(mind){
    await wait(600);
    await page.click('#brain');await page.click('#stabilizerJob');
    await page.waitForFunction(()=>window.lab.report().mind.builds===1,null,{timeout:16000});
    await wait(950);
    await page.click('[data-rate="1"]');
    await page.click('#focus');
    await wait(6200);
  }else if(model)await modelDemo(page);
  else if(dodge)await dodgeDemo(page);
  else if(guard)await guardDemo(page);
  else if(physics)await suspensionDemo(page);
  else if(damage)await damageDemo(page);
  else if(stunt)await compareShoves(page);
  else if(falls)await compareFalls(page);
  else if(hands)await catchBeam(page);
  else await platform(page);
  await wait(1050);
  const bytes=Buffer.from(await page.evaluate(()=>window.finishDemo()),'base64');
  assert(bytes.length>100000);
  if(withAudio){
    const result=await page.evaluate(async()=>{
      const ctx=window.gameBus.context;
      const buffer=await ctx.decodeAudioData(await window.demoRecording.arrayBuffer());
      const samples=buffer.getChannelData(0);
      return {duration:buffer.duration,rms:Math.sqrt(samples.reduce((s,x)=>s+x*x,0)/samples.length),
        events:window.lab.report().audio.plays};
    });
    console.log('Game audio',result);
    assert(result.rms>.001&&result.duration>7&&result.events['speech-push']&&result.events.spring);
  }
  const playback=await verify(page);
  assert(playback.seconds>7&&playback.width>0&&playback.height>0);
  await writeFile('checks/KINETICA-K01'+(withAudio?'-sound':invent?'-invention':mind?'-mind':model?'-model':dodge?'-evasion':guard?'-reflexes':physics?'-physics':damage?'-damage':stunt?'-stunt':falls?'-falls':hands?'-recovery':'')+'.'+format,bytes);
  console.log('Recorded and played',format,bytes.length,'bytes',playback);
}

async function modelDemo(page){
  const shot=name=>page.screenshot({path:'checks/K01-'+name+'.jpg',quality:98});
  await shot('front');
  await page.mouse.move(1190,360);
  await page.mouse.down({button:'right'});
  // Drive the normal orbit input once per frame, independently of GPU speed.
  const orbit=async (start,end,duration)=>page.evaluate(async ([start,end,duration])=>{
    const view=document.querySelector('#view');
    const t0=performance.now();
    let t=0;
    while(t<1){
      await new Promise(requestAnimationFrame);
      t=Math.min(1,(performance.now()-t0)/duration);
      const a=start+(end-start)*t;
      view.dispatchEvent(new PointerEvent('pointermove',{buttons:2,
        clientX:1190-a/.006,clientY:360-34*Math.sin(a*1.5)}));
    }
  },[start,end,duration]);
  await orbit(0,1.38,2000);
  await shot('profile');
  await orbit(1.38,3.18,2600);
  await shot('back');
  await orbit(3.18,5.55,3400);
  await shot('hero');
  await page.mouse.up({button:'right'});
  await Promise.all([page.keyboard.press('e',{delay:168}),(async()=>{
    for(let i=0;i<6;i++)await page.mouse.wheel(0,-110);
  })()]);
  await page.waitForTimeout(300);
  await shot('detail');
}

async function dodgeDemo(page){
  const wait=ms=>page.waitForTimeout(ms);
  for(const [side,far,rate] of [['left',true,.25],['right',true,.5],['right',false,.25]]){
    await page.selectOption('#throwFrom',side);
    await page.click(far?'#farThrow':'#nearThrow');
    await page.click('[data-rate="'+rate+'"]');
    await wait(530);await page.click('#throwBox');
    if(far){
      await page.waitForFunction(()=>window.lab.report().balance.dodge==='Уклонение');
      await page.waitForFunction(()=>document.querySelector('#firstHit').textContent==='Нет контакта',null,{timeout:8500});
      assert(parseInt(await page.textContent('#sideShift'))>45);
      await wait(270);await page.click('#undo');
    }else{
      await page.waitForFunction(()=>window.lab.report().balance.guard==='Смягчает удар');
      await wait(920);await page.click('[data-rate="0.5"]');await wait(1450);
    }
  }
}

async function guardDemo(page){
  const wait=ms=>page.waitForTimeout(ms);
  for(const from of ['left','sideR','overhead']){
    if(from!=='left'){
      await page.click('#undo');
      await page.selectOption('#throwFrom',from);
      await page.click('[data-rate="0.25"]');
    }
    await wait(450);await page.click('#throwBox');
    await page.waitForFunction(()=>window.lab.report().balance.guard==='Смягчает удар');
    await wait(720);await page.click('[data-rate="0.5"]');await wait(1230);
  }
  await page.click('#saves');await page.click('#floorTrial');
  await wait(780);await page.click('#pairRight');
  await page.waitForFunction(()=>window.lab.report().balance.phase==='Меняет опору');
  await wait(1350);await page.click('[data-rate="1"]');
  await page.waitForFunction(()=>window.lab.report().state==='Равновесие',null,{timeout:8500});
}

async function suspensionDemo(page){
  const wait=ms=>page.waitForTimeout(ms);
  await wait(480);
  await page.keyboard.press('Space');
  await wait(3150);
  const [x,y]=await page.evaluate(()=>{
    const [x,y,z]=window.lab.report().parts.at(-1).pos;
    return window.lab.project(x+.23,y+.18,z+.44);
  });
  await page.mouse.move(x,y);await page.mouse.down();
  for(let i=1;i<=27;i++){
    const t=.5-.5*Math.cos(Math.PI*i/27);
    await page.mouse.move(x+175*t,y-133*t);
    await wait(20);
  }
  await wait(270);
  await page.mouse.up();
  await wait(1200);
  await page.mouse.move(640,350);
  await page.mouse.down({button:'right'});
  for(let i=1;i<=44;i++){
    const t=.5-.5*Math.cos(Math.PI*i/44);
    await page.mouse.move(640+95*t,350+21*t);await wait(22);
  }
  await page.mouse.up({button:'right'});
  await wait(650);
}

async function frameRobot(page){
  await page.click('#focus');
  await page.mouse.move(640,350);
  for(let i=0;i<6;i++)await page.mouse.wheel(0,-110);
  await page.waitForTimeout(500);
}
async function damageDemo(page){
  const wait=ms=>page.waitForTimeout(ms);
  async function hit(index,energy){
    await page.selectOption('#unit',String(index));
    await page.locator('#hammer').evaluate((input,n)=>{
      input.value=n;input.dispatchEvent(new Event('input',{bubbles:true}));
    },energy);
    await page.click('#strike');
  }
  await page.mouse.down({button:'right'});
  for(let i=0;i<55;i++){
    await page.mouse.move(640+135*(1-Math.cos(Math.PI*i/54))*.5,350-i*.32);
    await wait(21);
  }
  await page.mouse.up({button:'right'});
  await hit(4,1700);await wait(1870);
  await hit(4,2700);await wait(580);
  await page.screenshot({path:'checks/impact.jpg',quality:94});
  await wait(3100);
  await page.click('#repair');await page.click('#recall');await frameRobot(page);
  await wait(650);await hit(2,3500);await wait(4500);
  assert.equal((await page.evaluate(()=>window.lab.report())).state,'Нет связи с головой');
}

async function compareShoves(page){
  for(const [force,phase] of [[4.3,'Ловит баланс'],[7.5,'Перекат'],[5.2,'Выпрямление']]){
    if(force!==4.3){
      await page.click('#recall');
      await prepareFall(page,'forward');
    }
    await page.locator('#force').evaluate((input,n)=>{
      input.value=n;
      input.dispatchEvent(new Event('input',{bubbles:true}));
    },force);
    await page.waitForTimeout(650);
    await page.click('#push');
    await page.waitForFunction(p=>window.lab.report().balance.phase===p,phase,{timeout:16000});
    if(force!==5.2)await page.waitForTimeout(force===4.3?850:1320);
    await page.screenshot({path:'checks/shove-'+force+'.jpg',quality:92});
    await page.click('[data-rate="0.5"]');
    await page.waitForFunction(()=>window.lab.report().state==='Равновесие',null,{timeout:16000});
    const b=await page.evaluate(()=>window.lab.report().balance);
    console.log('Shove',force,phase,b.steps);
    if(force===4.3)assert(b.steps>=2);
    await page.waitForTimeout(650);
  }
}

async function prepareFall(page,direction){
  if(direction!=='forward')await page.click('#recall');
  await page.selectOption('#shoveAim',direction);
  await page.click('[data-rate="0.25"]');
  // Named shoves keep the same direction when the player orbits.
  await page.mouse.move(440,340);
  await page.mouse.down({button:'right'});
  await page.mouse.move(direction==='left'?871:614,337,{steps:8});
  await page.mouse.up({button:'right'});
  if(direction!=='left')await page.mouse.wheel(0,-100);
  await page.waitForTimeout(600);
  if(!process.argv.includes('--stunt'))assert.equal(await page.inputValue('#force'),'5.2');
}

async function compareFalls(page){
  const report=()=>page.evaluate(()=>window.lab.report());
  for(const [direction,route] of [['forward','prone'],['back','back'],['left','side']]){
    if(direction!=='forward')await prepareFall(page,direction);
    await page.waitForTimeout(440);
    await page.click('#push');
    await page.waitForFunction(()=>window.lab.report().state==='Подъём',null,{timeout:8500});
    const b=(await report()).balance;
    console.log('Fall',direction,b.recovery,b.phase);
    await page.click('[data-rate="0.5"]');
    await page.waitForTimeout(600);
    await page.screenshot({path:'checks/fall-'+direction+'.jpg',quality:92});
    assert.equal((await report()).balance.grips,0,'unexpected obstacle in floor trial');
    await page.waitForFunction(()=>!window.lab.report().fallen,null,{timeout:14000});
    assert.equal(b.recovery,route);
    await page.waitForTimeout(400);
  }
}

async function catchBeam(page){
  const shot=async label=>page.screenshot({path:'checks/'+label+'.jpg',quality:92});
  await page.waitForTimeout(720);
  await page.keyboard.press('Space');
  await page.waitForFunction(()=>window.lab.report().balance.action==='Отталкивание',null,{timeout:7500});
  await shot('pushup');
  await page.click('[data-rate="0.5"]');
  await page.waitForFunction(()=>!window.lab.report().fallen,null,{timeout:14000});
  await page.waitForTimeout(700);
  await page.click('#saves');await page.click('#gripTrial');
  await page.click('[data-rate="0.25"]');
  await page.waitForTimeout(920);
  await page.click('#push');
  await page.waitForFunction(()=>window.lab.report().balance.grips>0);
  await page.waitForTimeout(70);
  await shot('hold');
  await page.mouse.move(620,350);
  await page.mouse.down({button:'right'});
  for(let i=1;i<=62;i++){
    const t=.5-.5*Math.cos(Math.PI*i/62);
    await page.mouse.move(620+113*t,350+33*t);
    await page.waitForTimeout(22);
  }
  await page.mouse.up({button:'right'});
  await shot('brace');
  await page.waitForFunction(()=>window.lab.report().balance.grips===0,null,{timeout:8000});
  await shot('let-go');
  await page.click('[data-rate="0.5"]');
  await page.waitForFunction(()=>!window.lab.report().fallen,null,{timeout:12000});
  await shot('upright');
}

async function platform(page){
  const wait=ms=>page.waitForTimeout(ms);
  const [x,y]=await page.evaluate(()=>{
    const hand=window.lab.report().robot.pose[9];
    return window.lab.project(hand[0]+.055,hand[1]-.25,hand[2]+.025);
  });
  await wait(450);
  await page.mouse.move(x,y);await page.mouse.down();
  for(let i=1;i<=26;i++){await page.mouse.move(x+4*i,y-3.5*i);await wait(17)}
  await wait(250);await page.mouse.up();await wait(920);
  await page.click('[data-rate="0.5"]');
  await page.click('#push');await wait(2500);
  // Follow the landing around the edge of the stand using the normal camera
  // controls. The low starting angle hides the floor behind the platform.
  async function camera(button,dx,dy,steps){
    await page.mouse.move(570,350);
    await page.mouse.down({button});
    for(let i=1;i<=steps;i++){
      const t=(1-Math.cos(Math.PI*i/steps))*.5;
      await page.mouse.move(570+dx*t,350+dy*t);
      await wait(12);
    }
    await page.mouse.up({button});
  }
  await camera('middle',145,-105,26);
  await page.focus('#force');await page.keyboard.press('Home');
  for(let i=0;i<42;i++)await page.keyboard.press('ArrowRight');
  await page.click('#push');
  await camera('right',151,48,38);
  assert(await page.evaluate(()=>window.lab.report().fallen));
  await page.click('[data-rate="1"]');
  try{
    await page.waitForFunction(()=>!window.lab.report().fallen,null,{timeout:9500});
  }catch(error){
    await page.screenshot({path:'checks/recovery.jpg',quality:92});
    console.log('Recovery',await page.evaluate(()=>{
      const {state,robot,balance}=window.lab.report();
      return {state,pose:robot.pose.map(a=>a.map(v=>+v.toFixed(2))),balance};
    }));
    throw error;
  }
}

function verify(page){
  return page.evaluate(async()=>{
    const clip=document.createElement('video');
    clip.muted=true;
    clip.src=URL.createObjectURL(window.demoRecording);
    clip.playbackRate=4;
    try{
      await clip.play();
      await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('Playback timeout')),20000);
        clip.onended=()=>{clearTimeout(timer);resolve()};
        clip.onerror=()=>{clearTimeout(timer);reject(Error(clip.error.message))};
      });
      return {seconds:clip.currentTime,width:clip.videoWidth,height:clip.videoHeight};
    }finally{
      URL.revokeObjectURL(clip.src);
      delete window.demoRecording;
    }
  });
}

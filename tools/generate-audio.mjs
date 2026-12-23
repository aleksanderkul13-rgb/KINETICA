// Developer-only generator. Run manually, never from build.mjs or the game.
import {mkdir,writeFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {effects,lines} from '../src/soundList.js';

const dir=new URL('../audio/',import.meta.url);
const voice='JBFqnCBsd6RMkjVDRZzb';
const limit=1200;
const file=name=>new URL(name+'.mp3',dir);
const items=[
  ...Object.entries(effects).map(([name,[duration_seconds,description,loop=false]])=>({
    name,path:'sound-generation',cost:Math.ceil(duration_seconds*40),kind:'effect',
    body:{text:description+'. Isolated game audio, no music, no speech, no background ambience.',
      model_id:'eleven_text_to_sound_v2',duration_seconds,prompt_influence:.45,loop}
  })),
  ...Object.entries(lines).map(([id,text])=>({name:'speech-'+id,kind:'voice',cost:text.length,
    path:'text-to-speech/'+voice,body:{text,model_id:'eleven_multilingual_v2',language_code:'ru',
    voice_settings:{stability:.58,similarity_boost:.76,style:.16,use_speaker_boost:true}}}))
].filter(item=>!existsSync(file(item.name)));
async function secret(){
  if(process.env.ELEVENLABS_API_KEY)return process.env.ELEVENLABS_API_KEY;
  if(!process.stdin.isTTY)throw Error('Use an interactive console or ELEVENLABS_API_KEY.');
  process.stdin.setRawMode(true);
  process.stdout.write('ElevenLabs key (hidden input): ');
  return new Promise(resolve=>{
    let value='';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data',function read(chunk){
      if(chunk.includes('\u0003'))process.exit(1);
      value+=chunk;
      if(!/[\r\n]/.test(value))return;
      process.stdin.removeListener('data',read);
      process.stdin.setRawMode(false);process.stdin.pause();
      process.stdout.write('\n');resolve(value.trim());
    });
  });
}
async function run(){
  console.log('Missing assets:',items.length,'estimated credits:',items.reduce((sum,t)=>sum+t.cost,0));
  if(!items.length||process.argv.includes('--list'))return;
  const key=await secret();
  if(!key)return;
  await mkdir(dir,{recursive:true});
  const api=(path,body)=>fetch('https://api.elevenlabs.io/v1/'+path,{
    method:body?'POST':'GET',headers:{'xi-api-key':key,'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined,redirect:'error',signal:AbortSignal.timeout(60000)
  });
  const quota=await api('user/subscription');
  let budget=limit;
  if(quota.ok){
    const info=await quota.json();
    if(Number.isFinite(info.character_limit-info.character_count))
      budget=Math.max(0,Math.min(limit,info.character_limit-info.character_count));
  }
  console.log('Quota check:',quota.status,'batch ceiling:',budget);
  const skip=new Set();
  for(const item of items){
    if(skip.has(item.kind)||budget<item.cost)continue;
    const r=await api(item.path+'?output_format=mp3_44100_128',item.body);
    if(!r.ok){
      const error=await r.json().catch(()=>({}));
      const status=error?.detail?.status;
      console.log(item.kind,r.status,/^[a-z_]{2,45}$/.test(status)?status:'request rejected');
      if(['invalid_api_key','quota_exceeded','detected_unusual_activity'].includes(status)||r.status===429)break;
      skip.add(item.kind);continue;
    }
    const audio=new Uint8Array(await r.arrayBuffer());
    if(!r.headers.get('content-type')?.startsWith('audio/')||audio.length<400)throw Error('Invalid audio');
    await writeFile(file(item.name),audio,{flag:'wx'});
    const cost=Number(r.headers.get('character-cost'))||item.cost;
    budget-=cost;
    console.log(item.name,audio.length,'bytes, budget left',budget);
  }
}
run().catch(e=>{console.error('Generation stopped:',e.cause?.code||e.name);process.exitCode=1});

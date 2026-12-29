import {lines} from './soundList.js';

const byText=new Map(Object.entries(lines).map(([id,line])=>[line,id]));
const clips={collision:'dodge',evade:'dodge',reroute:'explore',arrival:'scanArea',study:'scanArea',weigh:'bolts',
  resume:'return',replan:'test',release:'throw',mark:'paint'};
const alarms=new Set(['guard','fall','collision','evade','dodge','fault','caught']);
const replies=new Set(['pilot','ready','return','request','reply']);
const results=new Set(['balance','gravity','floor','repairDone','result','test','brace','push','science','release']);
// A direct event survives a change of wording. Older call sites can still
// use their exact recorded line, including a suffix with measurements.
export function speechEvent(text,event){
  let clip=byText.get(text);
  if(!clip)for(const [line,k] of byText)if(text.startsWith(line+' ')){clip=k;break}
  const cue=event||clip||'comment';
  clip??=clips[cue]||(Object.hasOwn(lines,cue)?cue:null);
  const priority=alarms.has(cue)?4:replies.has(cue)?3:results.has(cue)?2:1;
  return {cue,clip:clip?'speech-'+clip:null,priority};
}
export function narration(){
  let until=0,priority=0,last=-Infinity;
  const recent=new Map();
  return {
    reset(){until=priority=0;last=-Infinity;recent.clear()},
    accept(message,event,mode,time){
      const p=event.priority;
      if(p<priority&&time<until)return false;
      if(p<2&&mode==='brief')return false;
      const gap=p===4?.65:p===3?.25:mode==='chatty'?1:p===2?2:6;
      if(time-(recent.get(message)??-Infinity)<gap)return false;
      if(p===1&&time-last<(mode==='chatty'?.4:1.55))return false;
      if(recent.size>=32)recent.delete(recent.keys().next().value);
      recent.set(message,time);last=time;priority=p;until=time+(p===4?1.6:p===3?1.25:1);
      return true;
    }
  };
}

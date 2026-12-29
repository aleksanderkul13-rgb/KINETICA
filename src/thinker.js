import {createQuest,pack} from './quest.js';

// Раздаёт задачу нескольким потокам. Каждый ищет по-своему, побеждает первый, кто решил.
// Если потоки недоступны, считает понемногу в основном, как раньше.
export function createThinker({clock,random=Math.random,source}={}){
  const crew=[];let next=0,current=null;
  if(source&&typeof Worker!=='undefined')try{
    const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
    const n=Math.max(1,Math.min(3,(navigator.hardwareConcurrency||4)-2));
    for(let i=0;i<n;i++){
      const w=new Worker(url),m={w,ready:false};
      w.onmessage=({data})=>{
        if(data.hello){m.ready=true;return}
        const c=current;if(!c||data.id!==c.id||c.solved)return;
        c.counts[i]=data.tried;if(data.top)c.tops[i]=data.top;
        if(data.best&&(data.solved||!c.best||data.best.result.score>c.best.result.score))c.best=data.best;
        if(data.solved){c.solved=data.best;for(const x of crew)if(x!==m)x.w.postMessage({stop:true})}
      };
      w.onerror=()=>{m.dead=true};
      crew.push(m);
    }
  }catch{crew.length=0}
  function start(job,{love,seeds=[],ban=new Map()}={}){
    const live=crew.filter(m=>m.ready&&!m.dead);
    current={id:++next,counts:[],tops:[],best:null,solved:null};
    const c=current;
    if(live.length){
      const task={id:c.id,job:pack(job),love,seeds,ban:[...ban]};
      for(const m of live)m.w.postMessage({...task,seed:Math.floor(random()*2**31)});
      return {tick(){},get best(){return c.best},get solved(){return c.solved},get tried(){return c.counts.reduce((a,b)=>a+(b||0),0)},
        get genes(){return c.tops.flat().slice(0,10)},get idea(){return c.best?.gene},threads:live.length,
        stop(){if(current===c){current=null;for(const m of crew)m.w.postMessage({stop:true})}}};
    }
    const q=createQuest({job,rand:random,love,seeds,ban,clock,allowed:t=>!job.stock||job.stock[t]>0});let last=-1;
    return {tick(ms){
        const now=clock?.()||0;if(now&&now-last<9)return;
        const end=now+ms;do q.tick();while(now&&!q.solved&&clock()<end);last=clock?.()||0;
      },get best(){return q.best},get solved(){return q.solved},get tried(){return q.tried},get genes(){return q.pool.slice(0,8).map(r=>r.gene)},get idea(){return q.idea},threads:0,stop(){}};
  }
  return {start,get threads(){return crew.filter(m=>m.ready&&!m.dead).length}};
}

import {V,Q} from './physics.js';
import {search,trial} from './evolve.js';

// Решить задачу целиком: найти идею, проверить запас прочности, выкинуть лишние детали.
const copy=g=>JSON.parse(JSON.stringify(g));
const shakes=[{mass:1.05,nudge:[.03,.02]},{mass:.96,nudge:[-.03,.02],grip:.9},{mass:1.02,nudge:[.02,-.035],grip:1.1}];
function vary(gene,{mass,nudge}){
  const g=copy(gene),w=g.nodes.find(n=>n.load);
  g.nodes[0].m=(g.nodes[0].m||42)*mass;
  if(w){w.m*=mass;w.nudge=nudge}
  return g;
}
function without(gene,i){
  const gone=new Set([i]);gene.nodes.forEach((n,k)=>{if(k&&gone.has(n.p))gone.add(k)});
  if([...gone].some(k=>gene.nodes[k].load))return null;
  const g=copy(gene),map=[];let c=0;gene.nodes.forEach((n,k)=>map[k]=gone.has(k)?-1:c++);
  g.nodes=g.nodes.filter((n,k)=>!gone.has(k));for(const n of g.nodes)if(n.p>=0)n.p=map[n.p];
  return g;
}
export function createQuest(o){
  const {job,clock,seeds=[]}=o;let s=search(o),reserve=null,done=0,solved=null,brittle=0,checked=0;
  function* attempt(gene,j=job){checked++;return yield* trial(gene,j,3,clock)}
  function* sturdy(gene,need){
    let pass=0,left=shakes.length;
    for(const k of shakes){
      left--;if((yield* attempt(vary(gene,k),{...job,grip:k.grip})).done)pass++;
      if(pass>=need)return true;if(pass+left<need)return false;
    }
    return false;
  }
  function* run(){
    for(;;){
      s.step(()=>false);yield;
      const b=s.best;
      // Топчется на месте: отложить лучшую идею и начать с чистого листа.
      if(s.since>420&&!b?.result.done){
        if(b&&(!reserve||b.result.score>reserve.result.score))reserve=b;
        done+=s.tried;s=search({...o,seeds:done%3?[]:[reserve.gene]});continue;
      }
      if(!b?.result.done||s.since<(seeds.length?1:5))continue;
      if(!(yield* sturdy(b.gene,brittle<3?2:1))){
        brittle++;s.correct(b,{score:b.result.score*.55,done:false,flaw:'broken'});continue;
      }
      // Работает. Лишнее колесо или балка только мешают: пробует убрать каждую деталь.
      let gene=copy(b.gene),result=b.result;
      for(let i=gene.nodes.length-1,tries=0;i>0&&tries<30;i--){
        if(i>=gene.nodes.length)continue;
        const g=without(gene,i);if(!g||g.nodes.length<2)continue;
        tries++;const r=yield* attempt(g);
        if(r.done&&r.score>result.score-.06&&(yield* sturdy(g,1))){gene=g;result=r}
      }
      solved={gene,result,id:done+s.tried};return;
    }
  }
  const it=run();
  return {tick(){if(!solved)it.next()},get solved(){return solved},get best(){return solved||(reserve&&!(s.best?.result.score>reserve.result.score)?reserve:s.best)},get tried(){return done+s.tried+checked},
    get pool(){return s.pool},get idea(){return s.idea}};
}
// Перевод задачи в простые данные и обратно: потоки не умеют передавать векторы three.js.
const v3=a=>a&&[a.x,a.y,a.z],v4=a=>a&&[a.x,a.y,a.z,a.w];
export const pack=j=>({...j,at:v3(j.at),turn:v4(j.turn),goal:v3(j.goal),scene:j.scene.map(s=>({...s,pos:v3(s.pos),rot:v4(s.rot)}))});
export const unpack=j=>({...j,at:new V(...j.at),turn:new Q(...j.turn),goal:j.goal&&new V(...j.goal),scene:j.scene.map(s=>({...s,pos:new V(...s.pos),rot:new Q(...s.rot)}))});

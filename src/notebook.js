import {journal} from './journal.js';

export const notebookKey='kinetica_inventions_v1',trialKey='kinetica_trials_v1';
const tasks=['haul','throw','lift','topple'];
const parts=['panel','beam','pillar','wheel','crate','barrel','motor','piston','fan','ball','jumper','magnet','custom','gyro'];
const range=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b;
const count=n=>Number.isSafeInteger(n)&&n>=0;
const text=s=>typeof s==='string'&&s.length<1500;
const vec=(v,n,m)=>Array.isArray(v)&&v.length===n&&v.every(x=>range(x,-m,m));
const object=o=>!!o&&typeof o==='object'&&!Array.isArray(o);
const entries=(o,fn)=>object(o)&&Object.entries(o).every(([k,v])=>fn(k,v));
export function validGene(g,kind){
  if(!Array.isArray(g?.nodes)||!g.nodes.length||g.nodes.length>80||
    g.steer!==undefined&&!range(g.steer,-10,10)||
    g.aim!==undefined&&(kind==='lift'||!range(g.aim,-10,10)||kind!=='haul'&&!vec(g.hit,3,44)))return false;
  return g.nodes.every((n,i)=>n&&parts.includes(n.t)&&(n.t!=='gyro'||i===0||n.load===true)&&(n.load===undefined||typeof n.load==='boolean')&&
    (!n.load||i>0&&n.j==='rest'&&['lift','throw'].includes(kind))&&
    n.nudge===undefined&&(n.t!=='custom'||vec(n.d,3,2)&&n.d.every((x,k)=>x>=.1&&x<=(k===2?1:2)&&Math.abs(Math.round(x*10)-x*10)<1e-5))&&
    (n.m===undefined||range(n.m,1,500))&&(n.rot===undefined||vec(n.rot,4,1)&&Math.abs(Math.hypot(...n.rot)-1)<1e-4)&&
    (n.rpm===undefined||range(n.rpm,-240,240))&&(n.g===undefined||range(n.g,0,200))&&
    (i===0?n.p===-1:count(n.p)&&n.p<i&&!g.nodes[n.p].load&&count(n.f)&&n.f<6&&count(n.k)&&n.k<4&&count(n.r)&&n.r<24&&
      range(n.u,-1,1)&&range(n.w,-1,1)&&['weld','turn','rest','slide','swing'].includes(n.j)));
}
const common=r=>r&&tasks.includes(r.kind)&&validGene(r.gene,r.kind)&&range(r.mass,1,500)&&text(r.parts);
const climate=r=>range(r.gravity,-25,25)&&range(r.wind,-35,35);
export const validTrial=r=>common(r)&&text(r.id)&&text(r.note)&&text(r.flaw)&&
  (r.flaw==='interrupted'?r.pass===null:typeof r.pass==='boolean')&&climate(r)&&
  (r.previous===undefined||text(r.previous))&&vec(r.spans,3,200)&&count(r.count)&&
  [r.score,r.seconds,r.prediction].every(Number.isFinite)&&count(r.version);
export const validNotebook=d=>d&&count(d.tries)&&Array.isArray(d.list)&&d.list.every(r=>common(r)&&text(r.name)&&text(r.note)&&
  count(r.wins)&&count(r.fails)&&(r.testId===undefined||text(r.testId)&&climate(r)))&&entries(d.love,(k,o)=>tasks.includes(k)&&entries(o,(t,x)=>parts.includes(t)&&range(x,.4,3)));

// Two variants with the same mechanism stay in one family even if they
// were assembled in a different order. A new joint or motor is a new branch.
export function familyCode(r){
  const tree=r.gene.nodes.map(n=>[n.t,n.j||'root',n.k||0,!!n.load,[]]);
  for(let i=1;i<tree.length;i++)tree[r.gene.nodes[i].p][4].push(tree[i]);
  const key=n=>[...n.slice(0,4),n[4].map(key).sort()];
  return r.kind+JSON.stringify(key(tree[0]));
}
export function drawingCode(r){
  return JSON.stringify([r.kind,r.gene.steer,r.gene.aim,r.gene.hit,
    r.gene.nodes.map(n=>[n.t,n.j,n.p,n.k,n.f,n.u,n.w,n.r,n.rpm,n.g,n.d,n.rot,n.load])]);
}
export function families(data){
  const all=new Map();
  function find(r){
    const key=familyCode(r);
    if(!all.has(key))all.set(key,{kind:r.kind,parts:r.parts,list:[],trials:[],versions:new Set(),wins:0,fails:0});
    const group=all.get(key);group.versions.add(drawingCode(r));return group;
  }
  for(const record of data.list){
    const f=find(record);
    f.list.push(record);
    // Legacy drawings have aggregate counters only, with no individual journal entries.
    if(!record.testId){f.wins+=record.wins;f.fails+=record.fails}
  }
  for(const t of data.trials||[]){
    const f=find(t);f.trials.push(t);
    if(t.pass===true)f.wins++;else if(t.pass===false)f.fails++;
  }
  return [...all.values()];
}
export function notebook(storage){
  let data,error='';
  const trials=journal(storage,trialKey,validTrial);
  function reload(){
    error='';data={list:[],love:{},tries:0};
    try{
      const d=JSON.parse(storage?.getItem(notebookKey)||'null');
      if(d){
        if(!validNotebook(d))throw Error();
        data={list:d.list,love:d.love,tries:d.tries};
      }
    }catch{error='Не удалось прочитать блокнот. Его прежняя копия сохранена.'}
  }
  reload();
  function save(){
    if(error||trials.error)return;
    try{storage?.setItem(notebookKey,JSON.stringify(data))}
    catch{error='Блокнот заполнен. Экспортируй опыт в файл.'}
  }
  const snapshot=()=>({...data,trials:trials.records});
  return {
    get list(){return data.list},get tries(){return data.tries},get trials(){return trials.records},
    get families(){return families(snapshot())},get error(){return error||trials.error},
    snapshot,reload(){reload();trials.reload()},
    love:kind=>data.love[kind]||{},
    count(){data.tries++;save()},
    learn(kind,items,ok){
      const love=data.love[kind]??={};
      for(const t of new Set(items.slice(1).filter(i=>!i.n.load).map(i=>i.n.t)))love[t]=Math.max(.4,Math.min(3,(love[t]??1)*(ok?1.25:.93)));
      save();
    },
    record(row){
      const id=globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+trials.records.length;
      trials.add({...row,id});return id;
    },
    add(r){data.list.unshift(r);save()},save,
    similar(kind,mass,gravity=9.81,wind=0){
      const distance=r=>Math.abs(Math.log(r.mass/mass))+(r.gravity===undefined?.15:Math.abs(r.gravity-gravity)/10+Math.abs(r.wind-wind)/30);
      const reliability=r=>(1+r.wins)/(2+r.wins+r.fails);
      const seen=new Set(),genes=[];
      for(const r of data.list.filter(r=>r.kind===kind&&r.wins>0).sort((a,b)=>distance(a)-distance(b)||reliability(b)-reliability(a))){
        const key=drawingCode(r);
        if(!seen.has(key)){seen.add(key);genes.push(r.gene)}
        if(genes.length===4)break;
      }
      return genes;
    },
    clear(){
      // Remove references before their measurements. Clearing a full
      // profile must not require room for another setItem.
      try{storage?.removeItem(notebookKey)}
      catch{error='Не удалось очистить блокнот.';return false}
      data={list:[],love:{},tries:0};error='';
      return trials.clear();
    }
  };
}

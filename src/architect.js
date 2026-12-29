import R from '@dimforge/rapier3d-compat';
import {V,Q,q,v,parts,support,createWorld,addBody,makeLink,hulls} from './physics.js';
import {validateSketch} from './sketch.js';

// Архитектор К-01. Готовых чертежей нет: из правил «что должно быть у дома» он набрасывает десятки видов,
// отбрасывает те, где детали пересекаются, висят или не пускают внутрь, проверяет лучший в уме на прочность
// и строит тот, который ему больше нравится. Вкус запоминается.
const up=new V(0,1,0),yawQ=a=>new Q().setFromAxisAngle(up,a);
const lay=new Q().setFromAxisAngle(new V(1,0,0),Math.PI/2),quarter=yawQ(Math.PI/2);
const r1=n=>Math.round(n*10)/10;
export const HEAVY=300;
// Цвета подобраны наборами: стены, крыша, отделка.
export const palettes={
  sea:['ocean','cobalt','sun','Морская'],fire:['red','night','sun','Огненная'],dusk:['iris','night','ocean','Вечерняя'],
  sunny:['sun','red','cobalt','Солнечная'],steel:['night','ocean','factory','Стальная'],candy:['iris','red','sun','Карнавальная'],
  classic:['factory','night','ocean','Заводская'],forest:['ocean','sun','night','Лесная']};
const profile=(points,depth,tone)=>{
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),cx=(Math.min(...xs)+Math.max(...xs))/2,cy=(Math.min(...ys)+Math.max(...ys))/2;
  return {points:points.map(([x,y])=>[+(x-cx).toFixed(4),+(y-cy).toFixed(4)]),depth:r1(depth),...(tone?{tone}:{})};
};
const rect=(w,h,d,tone)=>{w=r1(w)/2;h=r1(h)/2;return profile([[-w,-h],[w,-h],[w,h],[-w,h]],d,tone)};
const spanOf=data=>{const xs=data.points.map(p=>p[0]),ys=data.points.map(p=>p[1]);return [Math.max(...xs)*2,Math.max(...ys)*2,data.depth]};
// Чертёжная доска. put ставит деталь нижней гранью на заданную высоту.
function board(rand){
  const slots=[],tags=[];
  const b={slots,tags,rand,
    pick:l=>l[Math.floor(rand()*l.length)],chance:p=>rand()<p,
    tag(...t){tags.push(...t)},
    put(stage,type,x,y,z,o={}){
      const rot=o.rot||new Q(),h=o.data?spanOf(o.data)[1]*.5:support(type,rot,up);
      const s={stage,type,rot,...o,p:new V(x,y+h+.004,z)};slots.push(s);s.top=y+2*(o.data?h:type==='motor'?h-.14:h)+.008;return s;
    },
    slab(stage,x,y,z,w,h,d,tone,rot){return b.put(stage,'custom',x,y,z,{data:rect(w,h,d,tone),...(rot?{rot}:{})})}
  };
  return b;
}
// Угловая стойка: из чего сложена и какой толщины у пола.
const posts={
  pillar:{list:[[.6,.4,.6],'pillar'],w:.6,name:'на тонких опорах'},block:{list:['crate','pillar'],w:.9,name:'на каменных тумбах'},
  drum:{list:['barrel','pillar'],w:.7,name:'на бочках'},solid:{list:['crate','crate','crate'],w:.9,name:'из блоков'},
  stilt:{list:['pillar','crate'],w:.9,name:'на высоких ногах'}};
function post(b,stage,kind,x,z,color){
  let y=0;posts[kind].list.forEach((t,i)=>{const s=typeof t==='string'?b.put(i?'Столбы':stage,t,x,y,z,{paint:color}):b.slab(stage,x,y,z,...t,color);y=s.top});return y;
}
// Крыши. Возвращают высоту верха. Рисуются профилями, поэтому форма любая, а не из списка деталей.
const roofs={
  gable:['с двускатной крышей',(w,h)=>[[-w/2,0],[w/2,0],[w/2,.2],[0,h],[-w/2,.2]],.9,1.3],
  shed:['с наклонной крышей',(w,h)=>[[-w/2,0],[w/2,0],[w/2,.2],[-w/2,h]],.6,.9],
  vault:['с круглой крышей',(w,h)=>[[-w/2,0],[w/2,0],[r1(w*.43),r1(h*.5)],[r1(w*.27),r1(h*.86)],[0,h],[-r1(w*.27),r1(h*.86)],[-r1(w*.43),r1(h*.5)]],.9,1.2],
  mansard:['с мансардой',(w,h)=>[[-w/2,0],[w/2,0],[r1(w/2-.5),h],[-r1(w/2-.5),h]],.7,1],
  flat:['с плоской крышей',(w,h)=>[[-w/2,0],[w/2,0],[w/2,h],[-w/2,h]],.2,.3]};
function roof(b,kind,y,w,d,tone,z0=0){
  const [,shape,lo,hi]=roofs[kind],h=r1(lo+b.rand()*(hi-lo)),width=r1(Math.round(Math.min(3.2,w)*5)/5),depth=r1(d),n=Math.ceil(depth/1);
  const piece=r1(Math.ceil(depth/n*10-.001)/10),data=profile(shape(width,h),piece,tone);
  for(let i=0;i<n;i++)b.put('Крыша','custom',0,y,z0+(i-(n-1)/2)*(piece+.004),{data});
  b.tag('roof:'+kind);return y+h;
}
function pillars(b,stage,kind,w,d,color){let y=0;for(const [x,z] of [[-1,-1],[1,-1],[-1,1],[1,1]])y=post(b,stage,kind,x*w,z*d,color);return y}
function rafters(b,y,w,d,tone){
  const wide=r1(Math.min(3.2,2*w+.4));
  for(const s of [-1,1])b.slab('Крыша',0,y,s*d,wide,.2,.4,tone);
  return y+.208;
}
// Стена снаружи стоек. at: сдвиг и поворот; виды: глухая, низкая, с окном, рейки.
function wall(b,kind,len,H,place,tone){
  const put=(y,h)=>{const [x,z,rot]=place;b.slab('Стены',x,y,z,Math.min(3.2,len),h,.1,tone,rot)};
  const full=Math.min(2.2,H-.1);
  if(kind==='full')put(0,full);else if(kind==='low')put(0,.9);
  else if(kind==='window'){put(0,.8)}
  b.tag('wall:'+kind);
}
function flag(b,x,y,z,tone){
  const pole=b.slab('Отделка',x,y,z,.1,1.4,.1,'night');
  b.put('Отделка','custom',x+.36,pole.top-.5,z,{data:profile([[0,0],[.6,.2],[0,.4]],.1,tone)});b.tag('flag');
}
const recipes={
  home(b,ctx){
    const c=palettes[ctx.palette],kind=b.pick(Object.keys(posts)),w=b.pick(posts[kind].w>.6?[1.3,1.4]:[1.1,1.2,1.3]),d=b.pick([1.1,1.2,1.3,1.4]),k=b.pick(Object.keys(roofs));
    const H=pillars(b,'Фундамент',kind,w,d,c[0]);b.tag('post:'+kind);
    const off=posts[kind].w/2+.056,side=2*d+posts[kind].w;
    const walls=[b.pick(['full','low','window','full']),b.pick(['full','low','window','none']),b.pick(['full','low','window','none'])];
    if(walls[0]!=='none')wall(b,walls[0],2*w+posts[kind].w,H,[0,-(d+off)],c[0]);
    for(const s of [-1,1]){const t=walls[s<0?1:2];if(t!=='none')wall(b,t,side,H,[s*(w+off),0,quarter],c[0])}
    let y=rafters(b,H,w,d,c[2]);
    const over=b.pick([.2,.4,.6]),deep=2*d+.4+over;
    if(k!=='flat'&&b.chance(.3)){ // мезонин: вторая, маленькая крыша на первой
      y=roof(b,'flat',y,2*w+.8,deep,c[1]);const hi=.6;
      for(const sx of [-1,1])b.slab('Мезонин',sx*.7,y,0,.3,hi,1,c[0]);
      y=roof(b,k,y+hi+.008,1.9,1.4,c[2]);b.tag('loft');
    }else y=roof(b,k,y,2*w+.8,deep,c[1]);
    if(k==='flat'||k==='mansard'){if(b.chance(.6)){b.put('Отделка','barrel',.55,y+.004,-.4,{paint:c[2]});b.tag('chimney')}else flag(b,-.6,y+.004,0,c[2])}
    const front=d+posts[kind].w/2;
    if(b.chance(.5)){ // крыльцо
      for(const s of [-1,1])b.put('Крыльцо','barrel',s*(w+.2),0,front+.62,{paint:c[2],loose:true});b.tag('porch');
    }
    b.put('Удобства','charger',0,0,-d+.12-(posts[kind].w>.6?0:.05),{active:true});
    b.put('Удобства','lamp',(b.chance(.5)?1:-1)*(w+.95),0,front+.1);
    b.name='Дом '+roofs[k][0]+' '+posts[kind].name;b.entry=true;b.ideal=[3.2,4.6];
  },
  beacon(b,ctx){
    const c=palettes[ctx.palette],base=b.pick(['blocks','drums','cross','steps']);let y=0,size=1.9;
    if(base==='blocks'){for(const [x,z] of [[-1,-1],[1,-1],[-1,1],[1,1]])y=b.put('Основание','crate',.455*x,0,.455*z,{paint:c[0]}).top}
    else if(base==='drums'){for(const [x,z] of [[-1,-1],[1,-1],[-1,1],[1,1]])y=b.put('Основание','barrel',.6*x,0,.6*z,{paint:c[0]}).top}
    else if(base==='cross'){for(const [x,z] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]])y=b.put('Основание','crate',.91*x,0,.91*z,{paint:c[0]}).top;size=2.4}
    else{for(let i=0;i<3;i++){const s=2.4-i*.5;for(const z of [-1,1])b.slab('Основание',0,y,z*s/4,s,.4,Math.min(1,s/2-.004),c[i%2]);y+=.41}size=1.4}
    b.tag('base:'+base);
    const floors=b.pick([1,2,2,3]),twist=b.pick([0,0,Math.PI/12,Math.PI/8,Math.PI/4]),col=b.pick(['pillar','barrel','pillar','crate']),legs=b.pick([3,4]);
    let s=Math.min(2,size);
    const plate=(stage,k)=>{const rot=yawQ(twist*k),n=s>1?2:1,dz=s/n;for(let i=0;i<n;i++){const o=new V(0,0,(i-(n-1)/2)*dz).applyQuaternion(rot);b.slab(stage,o.x,y,o.z,s,.2,Math.min(1,dz-.006),c[1],rot)}y+=.208};
    plate('Площадка',0);
    for(let f=1;f<=floors;f++){
      const R0=Math.max(col==='crate'?.7:.45,s*.36),rot=twist*(f-1);let top;
      if(col==='crate'){top=b.put('Этаж '+f,'crate',0,y,0,{rot:yawQ(rot),paint:c[0]}).top}
      else for(let i=0;i<legs;i++){const a=rot+(i+.5)*2*Math.PI/legs;top=b.put('Этаж '+f,col,Math.sin(a)*R0,y,Math.cos(a)*R0,{rot:yawQ(a),paint:c[0]}).top}
      y=top;s=r1(Math.max(1.2,s-b.pick([0,.2,.4])));plate('Этаж '+f,f);
    }
    b.tag('floors:'+floors,'col:'+col,twist?'twist':'straight');
    b.put('Огонь','lamp',0,y,0);
    if(b.chance(.5))for(const sx of [-1,1])b.slab('Огонь',sx*(s/2-.1),y,0,.1,.7,Math.min(1,s-.3),c[2]);
    const ang=b.pick([-1,1]);b.slab('Дрон',ang*1.95,0,.5,1,.2,1,c[2]);b.put('Дрон','drone',ang*1.95,.21,.5,{free:true,active:true});
    b.name=({1:'Маяк',2:'Двухэтажный маяк',3:'Трёхэтажный маяк'})[floors]+(twist?' с поворотом':'')+' на '+({blocks:'блоках',drums:'бочках',cross:'крестовине',steps:'ступенях'})[base];b.ideal=[4,7];
  },
  power(b,ctx){
    const c=palettes[ctx.palette],face=yawQ(-(ctx.yaw||0)),kind=b.pick(['ground','terrace','tower']),n=b.pick([2,3]);
    const along=new V(1,0,0).applyQuaternion(face);
    const spots=Array.from({length:n},(_,i)=>along.clone().multiplyScalar((i-(n-1)/2)*(n===3?1.75:2)));
    for(const p of spots){
      let y=0;
      if(kind==='terrace'){y=b.slab('Помост',p.x,0,p.z,1.7,.5,1,c[0],face).top}
      else if(kind==='tower'){const q0=new V(0,0,.0);y=b.put('Мачты','crate',p.x+q0.x,0,p.z+q0.z,{rot:face,paint:c[0]}).top;if(b.chance(.5)&&!b.tall){b.tall=true;y=b.put('Мачты','crate',p.x,y,p.z,{rot:face,paint:c[1]}).top}}
      b.put('Панели','solar',p.x,y,p.z,{rot:face});
    }
    const back=new V(0,0,-1.5).applyQuaternion(face),m=b.pick([1,2]);
    for(let i=0;i<m;i++){const p=back.clone().addScaledVector(along,(i-(m-1)/2)*1.1);b.put('Аккумуляторы','battery',p.x,0,p.z,{rot:face,charge:.45,paint:c[2]})}
    const wall0=back.clone().add(new V(0,0,-.355).applyQuaternion(face));b.slab('Щит',wall0.x,0,wall0.z,b.pick([1.6,2.4]),b.pick([1.4,1.8,2]),.2,c[1],face);
    if(b.chance(.6)){const f=new V(0,0,1.7).applyQuaternion(face);for(const s of [-1,1])b.put('Ограда','beam',f.x+along.x*s*1.35,0,f.z+along.z*s*1.35,{rot:face,paint:c[2]});b.tag('fence')}
    b.tag('kind:'+kind,'solar:'+n);b.name='Энергостанция '+({ground:'в один ряд',terrace:'на помосте',tower:'на мачтах'})[kind]+', '+n+' панели';b.ideal=[1.4,3.2];
  },
  workshop(b,ctx){
    const c=palettes[ctx.palette],kind=b.pick(['pillar','block','drum','stilt']),w=1.4,d=1.1,k=b.pick(Object.keys(roofs)),z=-.55;
    let H=0;for(const [x,s] of [[-1,-1],[1,-1],[-1,1],[1,1]])H=post(b,'Стойки',kind,x*1.4,z+s*d,c[0]);
    let y=H;const wide=3.2;for(const s of [-1,1])b.slab('Навес',0,y,z+s*d,wide,.2,.4,c[2]);y+=.208;
    b.slots.forEach(s=>{if(s.stage==='Столбы')s.stage='Стойки'});
    const n=b.slots.length;roof(b,k,y,3.2,2*d+.6,c[1],z);b.slots.slice(n).forEach(s=>s.stage='Навес');
    if(b.chance(.6)){b.slab('Навес',0,0,z-d-posts[kind].w/2-.06,3,b.pick([1,1.6,2.1]),.1,c[0]);b.tag('back')}
    b.put('Станки','printer',0,0,z-.35,{active:true});b.put('Станки','conveyor',0,0,z+1.42,{rot:yawQ(-Math.PI/2),rpm:60});
    b.tag('post:'+kind);b.name='Мастерская '+roofs[k][0]+' '+posts[kind].name;b.ideal=[2.6,4.4];
  },
  stadium(b,ctx){
    const c=palettes[ctx.palette],kind=b.pick(['pillar','drums','blocks','slim']);let H=0;
    for(const s of [-1,1]){
      if(kind==='pillar')H=b.put('Ворота','pillar',s*1.15,0,0,{paint:c[0]}).top;
      else if(kind==='slim'){const l=b.slab('Ворота',s*1.2,0,0,.3,2,.4,c[0]);l.mass=90;H=l.top}
      else{let y=0;for(let i=0;i<2;i++)y=b.put('Ворота',kind==='drums'?'barrel':'crate',s*(kind==='drums'?1.2:1.35),y,0,{paint:c[0]}).top;H=y}
    }
    const wide=kind==='blocks'?3.2:2.8,bar=b.pick(['flat','gable','mansard']);
    b.put('Ворота','custom',0,H,0,{data:profile(roofs[bar][1](wide,bar==='flat'?.3:.6),.3,c[1])});
    const net=b.pick(['boards','slab','low']);
    if(net==='boards')for(const s of [-1,1])b.put('Сетка','panel',s*1.02,0,-1,{rot:lay,paint:c[2]});
    else b.slab('Сетка',0,0,-1,3.2,net==='low'?.9:1.6,.2,c[2]);
    for(const s of [-1,1])b.put('Бортики','beam',s*2.2,0,1,{rot:quarter,paint:c[2]});
    const row=b.pick(['steps','crates','none']);
    if(row==='steps')for(let i=0;i<3;i++)b.slab('Трибуна',0,0,-1.55-i*.41,2.8,.4+i*.4,.4,c[i%2]);
    else if(row==='crates')for(const x of [-.92,0,.92])b.put('Трибуна','crate',x,0,-1.75,{paint:c[0]});
    b.put('Свет','lamp',2.35,0,-.6);b.put('Мяч','ball',0,0,3.1,{free:true});
    b.tag('gate:'+kind,'net:'+net,'row:'+row);b.name='Стадион '+({pillar:'с воротами на опорах',drums:'с воротами из бочек',blocks:'с каменными воротами',slim:'с тонкими воротами'})[kind]+(row==='none'?'':' и трибуной');b.ideal=[2,3];
  },
  rocket(b,ctx){
    const c=palettes[ctx.palette],six=b.chance(.5),n=six?6:4,tanks=six?2:1;
    b.put('Стартовый стол','panel',0,0,0,{ground:true,paint:c[2]});
    let y=.168;for(let i=0;i<tanks;i++)y=b.put('Корпус','barrel',0,y,0,{ground:!i,clamp:!i,paint:c[i?1:0]}).top;
    // Двигатели вплотную к корпусу, ярусами: на одном уровне соседние рамы не помещаются.
    const a0=b.pick([0,Math.PI/4]),motor=(a,h)=>b.slots.push({stage:'Двигатели',type:'fan',rot:yawQ(a+a0).multiply(lay),active:false,rpm:240,p:new V(Math.sin(a+a0)*.912,h,Math.cos(a+a0)*.912),paint:c[0]});
    const step=tanks>1?.62:.46,deck=.44;
    for(let i=0;i<n;i++)motor(i%2*Math.PI+Math.floor(i/2)*(n===4?Math.PI/2:Math.PI/3),deck+Math.floor(i/2)*step); // винты не дуют друг на друга
    y=b.put('Автопилот','gyro',0,y,0,{gain:100,active:true}).top;
    const tip=b.pick(['cone','round','needle']),W=tip==='needle'?.4:.6,h=tip==='needle'?.8:tip==='cone'?.6:.4;
    const pts=tip==='round'?[[-W/2,0],[W/2,0],[W/2,.2],[.1,h],[-.1,h],[-W/2,.2]]:[[-W/2,0],[W/2,0],[.1,h],[-.1,h]];
    b.put('Обтекатель','custom',0,y,0,{data:profile(pts,tip==='needle'?.4:.6,c[1]),mass:tip==='needle'?12:20});
    if(b.chance(.5)){for(const s of [-1,1])b.put('Заправка','barrel',s*2.1,0,-1.4,{paint:c[2],ground:true});b.tag('fuel')}
    b.tag('fans:'+n,'tanks:'+tanks,'tip:'+tip);b.name='Ракета, '+n+' двигател'+(n===4?'я':'ей')+(tanks>1?', два бака':'')+', '+({cone:'острый нос',round:'круглый нос',needle:'нос-игла'})[tip];b.ideal=[2,4.4];b.flies=true;
  },
  pads(b,ctx){
    const c=palettes[ctx.palette];b.put('Площадка','teleport',0,0,0);
    const kind=b.pick(['arch','posts','plain']);
    if(kind==='arch'){
      const top=b.pick(Object.keys(roofs)),wide=b.pick([1.2,1.3,1.4]),deep=b.pick([.5,.7,.9]);
      for(const s of [-1,1])b.slab('Арка',s*wide,0,0,.4,2.2,deep,c[0]).mass=110;
      b.put('Арка','custom',0,2.21,0,{data:profile(roofs[top][1](r1(2*wide+.6),b.pick([.4,.6,.8])),deep,c[1])});b.tag('roof:'+top);
    }else if(kind==='posts'){const w=b.pick([1.25,1.4]),z=b.pick([-.4,0,.4]);for(const s of [-1,1])b.put('Арка','pillar',s*w,0,z,{paint:c[0],mass:80})}
    b.tag('arch:'+kind);b.name='Телепорт '+({arch:'с аркой',posts:'между опорами',plain:'без ограды'})[kind];b.ideal=[.1,3];
  }
};
// Благоустройство: фонарь, флаг, ёлка, скамейка вокруг готовой постройки. Место проверяет тот, кто строит.
export function dress(slots,palette,random=Math.random){
  const b=board(random),c=palettes[palette]||palettes.classic,R=footprint(slots),list=[];
  const things={
    lamp:(x,z)=>b.put('Двор','lamp',x,0,z,{active:true}),
    flag:(x,z)=>{const foot=b.slab('Двор',x,0,z,.5,.3,.5,'night'),pole=b.slab('Двор',x,foot.top,z,.1,2,.1,c[0]);b.put('Двор','custom',x+.36,pole.top-.6,z,{data:profile([[0,0],[.6,.2],[0,.4]],.1,c[2])})},
    tree:(x,z)=>{const t=b.slab('Двор',x,0,z,.3,.4,.3,'night');b.put('Двор','custom',x,t.top,z,{data:profile([[-.5,0],[.5,0],[.1,1.2],[-.1,1.2]],.6,'ocean')})},
    bench:(x,z,rot)=>{const f=b.slab('Двор',x,0,z,1.2,.3,.4,'night',rot);b.slab('Двор',x,f.top,z,1.4,.1,.5,c[2],rot)}};
  const kinds=Object.keys(things).sort(()=>random()-.5).slice(0,3);
  kinds.forEach((k,i)=>{
    const tries=[];for(let n=0;n<14;n++){const a=(random()*2-1)*2.5,r=R+.35+random()*.5;if(Math.abs(a)<.38)continue;
      const from=b.slots.length;things[k](Math.sin(a)*r,Math.cos(a)*r,yawQ(a));tries.push(b.slots.splice(from))}
    list.push(tries);
  });
  return {list,tags:kinds};
}
export const kindsOf=Object.keys(recipes);
export const boxOf=s=>s.data?spanOf(s.data):parts[s.type][1];
export const footprint=slots=>Math.max(...slots.filter(s=>!s.free).map(s=>{ // дальний угол детали от центра
  const [w,h,d]=boxOf(s);let m=0;for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]){const p=new V(x*w/2,y*h/2,z*d/2).applyQuaternion(s.rot);m=Math.max(m,Math.hypot(p.x+s.p.x,p.z+s.p.z))}return m}));
export const heightOf=slots=>Math.max(...slots.map(s=>s.p.y+(s.data?spanOf(s.data)[1]*.5:support(s.type,s.rot,up))));
const vertices=d=>new Float32Array(d.points.flatMap(([x,y])=>[x,y,-d.depth/2,x,y,d.depth/2]));
const model=s=>s.data?{vertices:vertices(s.data),size:spanOf(s.data)}:undefined;
export function touching(slots,s){return slots.filter(t=>t!==s&&t.near?.includes(s)||s.near?.includes(t))}
// Черновик: собрать фигуру в пустом мире и проверить геометрию. Возвращает причину отказа.
export function examine(b){
  const world=new R.World({x:0,y:0,z:0});
  try{
    const bodies=b.slots.map(s=>addBody(world,s.type,s.p,s.rot,1,true,model(s)));
    for(let i=0;i<bodies.length;i++){
      const s=b.slots[i];s.near=[];
      if(s.data&&!validateSketch(s.data))return 'профиль';
      for(let j=0;j<i;j++){
        const hit=bodies[i].collider.contactCollider(bodies[j].collider,.045);if(!hit)continue;
        if(hit.distance<-.012)return 'пересечение';
        s.near.push(b.slots[j]);
      }
    }
    // Каждая деталь на чём-то держится: стоит на полу или касается уже поставленной.
    for(const s of b.slots){const low=s.p.y-(s.data?spanOf(s.data)[1]*.5:support(s.type,s.rot,up));if(low>.03&&!s.near.length)return 'висит'}
    if(b.entry)for(const z of [0,.6,1.2,1.8,2.4])for(const c of bodies)if(c.collider.contactShape(new R.Cuboid(.42,.95,.3),{x:0,y:.98,z},{x:0,y:0,z:0,w:1},0))return 'не войти';
    return '';
  }finally{world.free()}
}
// Испытание в уме: сварить, отпустить и толкнуть сверху. Постройка должна устоять.
export function* stress(b){
  const world=createWorld();
  try{
    if(b.slots.every(s=>s.free||s.loose||s.type==='teleport'))return 0;
    const list=b.slots.filter(s=>!s.free&&!s.loose),bodies=list.map(s=>addBody(world,s.type,s.p,s.rot,s.mass||(s.data?25:parts[s.type][2]),false,model(s))),links=[];
    list.forEach((s,i)=>{for(const n of s.near||[]){const j=list.indexOf(n);if(j>=0&&!(s.ground&&!s.clamp)&&!(n.ground&&!n.clamp))links.push(makeLink(world,bodies[j],bodies[i],'weld',s.p.clone().lerp(n.p,.5),'x'))}});
    let top=0;list.forEach((s,i)=>{if(s.p.y>list[top].p.y)top=i});
    for(let k=0;k<150;k++){
      if(k===60){const m=bodies[top].body.mass();bodies[top].body.applyImpulse({x:m*1.4,y:0,z:m*.7},true)}
      world.step();if(k%6===5)yield;
    }
    return Math.max(...bodies.map((o,i)=>v(o.body.translation()).distanceTo(list[i].p)));
  }finally{world.free()}
}
const KEY='kinetica_taste_v1';
export function createArchitect({storage,random=Math.random,traits={}}){
  let data={love:{},past:[],drafts:0};
  try{const d=JSON.parse(storage?.getItem(KEY)||'null');if(d&&typeof d.love==='object'&&Array.isArray(d.past))data={love:d.love||{},past:d.past.slice(0,40),drafts:+d.drafts||0}}catch{}
  const save=()=>{try{storage?.setItem(KEY,JSON.stringify(data))}catch{}};
  function judge(b,kind){
    const h=heightOf(b.slots),[lo,hi]=b.ideal,past=data.past.filter(p=>p.kind===kind).slice(0,4);
    const fit=1-Math.min(1,Math.max(0,lo-h,h-hi)/2);
    const same=past.length?Math.max(...past.map((p,i)=>b.tags.filter(t=>p.tags.includes(t)).length/Math.max(1,b.tags.length)*(1-.15*i))):0;
    const love=b.tags.reduce((n,t)=>n+(data.love[t]||0),0);
    // Характер: смелому выше, игривому ярче, аккуратному проще, изобретателю непохоже на прошлое.
    const t=traits,n=b.slots.length;
    return fit*1.2+(1-same)*(.7+.9*(t.inventive??.5))+love+(t.bold??.5)*.28*(h/hi)+(t.playful??.5)*.03*b.tags.length-(t.neat??.5)*.018*Math.max(0,n-16)-.02*Math.max(0,n-24)+random()*.8;
  }
  // Придумать вид. Генератор: считает понемногу, пока робот идёт к площадке.
  function* design(kind,{yaw=0,count=40+Math.floor(random()*50),room=30,radius=3.45}={}){
    const all=[],drafts=[],no={};let tried=0;
    while(all.length<count&&tried<count*6){
      tried++;const b=board(random),palette=b.pick(Object.keys(palettes));
      recipes[kind](b,{yaw,palette});b.tag('palette:'+palette);b.palette=palette;
      const why=footprint(b.slots)>radius?'велик':b.slots.length>room?'дорого':examine(b);
      if(why)no[why]=(no[why]||0)+1;else{b.score=judge(b,kind);all.push(b);if(all.length%7===1)drafts.push(b)}
      if(tried%2===0)yield {drafts,tried};
    }
    data.drafts+=tried;all.sort((a,b)=>b.score-a.score);
    let shaken=0;
    for(const b of all.slice(0,30)){
      if(!b.flies){const test=stress(b);let r=test.next();while(!r.done){yield {drafts:[b],tried};r=test.next()}if(!(r.value<.12)){shaken++;continue}}
      const first=b.slots.find(s=>s.type==='crate'&&s.p.y<.6&&!s.free);
      if(first&&(kind==='home'||kind==='beacon')){first.mass=HEAVY;b.slots.splice(b.slots.indexOf(first),1);b.slots.unshift(first)} // краеугольный камень
      return {kind,slots:b.slots,tags:b.tags,name:b.name,palette:b.palette,tried,valid:all.length,shaken,no};
    }
    return {failed:no};
  }
  return {design,snapshot:()=>data,restore(d){data=d},
    get drafts(){return data.drafts},get love(){return data.love},
    remember(look){data.past.unshift({kind:look.kind,tags:look.tags,name:look.name});data.past.length=Math.min(40,data.past.length);save()},
    // Похвалили или сломали: признаки этой постройки нравятся больше или меньше.
    learn(tags,by){for(const t of tags||[])data.love[t]=Math.max(-.6,Math.min(.6,(data.love[t]||0)+by));save()},
    favourite(){const l=Object.entries(data.love).filter(([,n])=>n>.05).sort((a,b)=>b[1]-a[1]);return l.slice(0,3).map(([t])=>tagName(t)).filter(Boolean)}};
}
const words={'roof:gable':'двускатные крыши','roof:vault':'круглые крыши','roof:shed':'наклонные крыши','roof:mansard':'мансарды','roof:flat':'плоские крыши','post:block':'каменные тумбы','post:drum':'бочки в опорах','post:stilt':'высокие ноги','post:solid':'стены из блоков',twist:'закрученные башни',flag:'флаги',porch:'крыльцо',loft:'мезонин',fence:'ограды'};
export const tagName=t=>words[t]||(t.startsWith('palette:')?palettes[t.slice(8)]?.[3].toLowerCase()+' раскраска':'');

// The diagram is a front view. Left and right refer to K-01.
const shapes=[
  'M36 58H76L72 71H40Z','M32 29L41 24H71L80 29L73 55H39Z','M45 6Q56 0 67 6V17L62 21H50L45 17Z',
  'M14 30L23 24H30L26 51H12Z','M11 55H25L21 82L16 90L7 85Z',
  'M38 74H54L52 104H36Z','M36 108H52L51 139H36Z','M35 143H51V153H28V148Z'
];
export function diagnostics({robot,remember,recallRobot,toast,select,axis,sound,slider,track,icon,hideToast}){
  const sys=robot.mechanics,parts=sys.parts;
  const $=id=>document.getElementById(id);
  const el=document.createElement('aside');
  el.id='diagnostics';el.className='glass';el.hidden=true;
  $('hud').append(el);
  let index=6,energy=200;
  const readout=(label,id)=>'<div class="line"><span>'+label+'</span><b id="'+id+'"></b></div>';
  const svg=parts.map((p,i)=>'<path data-part="'+i+'" role="button" aria-label="'+p.label+'" d="'+shapes[i>7?i-5:i]+'" '+
    (i>7?'transform="translate(112 0) scale(-1 1)"':'')+'><title>'+p.label+'</title></path>').join('');
  el.innerHTML='<section><div class="section">'+icon('sliders',16)+'К-01 · Диагностика<button id="shut" title="Закрыть">'+icon('close',16)+'</button></div>'+
    '<select aria-label="Узел" id="unit">'+parts.map((p,i)=>'<option value="'+i+'">'+p.label+'</option>').join('')+'</select>'+
    '<div class="schematic"><svg viewBox="0 0 112 158">'+svg+'</svg><div>'+
    '<b id="fault"></b>'+readout('Броня','armor')+readout('Шарнир','bearing')+readout('Привод','servo')+readout('Нагрев','heat')+'</div></div>'+
    '<div id="ram">'+readout('Ход штока','stroke')+readout('Пружина','coil')+readout('Давление','pressure')+'</div>'+
    readout('Гидравлика','fluid')+slider('pump','Насос',20,0,24,' МПа')+
    '</section><section>'+slider('toughness','Прочность',sys.toughness,50,300,'%',10)+slider('hammer','Энергия удара',energy,50,5000,' Дж',50)+
    '<div class="controls"><button id="strike">'+icon('bolt',15)+'Удар</button><button id="repair">'+icon('restart',15)+'Ремонт</button></div>'+
    '<div id="impactLog"></div></section>';
  const pct=n=>Math.round(n*100)+'%';
  const unit=(id,t)=>{if($(id).textContent!==t)$(id).textContent=t};
  function refresh(){
    if($('damageSummary')){
      const damaged=parts.filter(p=>p.loose||p.health.wear>.01||p.health.strain>.05).length;
      unit('damageSummary',sys.broken?'Разрывы '+sys.broken+'/12':damaged?'Повреждено '+damaged+'/13':'Диагностика');
      $('diagnose').classList.toggle('warn',damaged>0);
    }
    if(el.hidden)return;
    const p=parts[index],h=p.health,r=p.ram;
    for(const shape of el.querySelectorAll('path[data-part]')){
      const i=+shape.dataset.part,l=parts[i],d=Math.max(l.health.wear,l.health.strain);
      shape.style.fill=l.loose?'#505867':d>.68?'#ff685b':d>.08?'#ffa149':'#56cebd';
      shape.classList.toggle('target',i===index);
    }
    const fault=p.loose?'Отделён':h.strain===1?'Разрушен':robot.fault?'Авария':h.temp>95?'Перегрев':p.drive<.12?'Отказ':h.leak?'Утечка':h.wear>.08?'Износ':'Исправен';
    unit('fault',fault);$('fault').classList.toggle('warn',fault!=='Исправен');
    unit('armor',pct(1-h.wear));unit('bearing',p===parts[0]?'—':p.joint?pct(1-h.strain):'Разрыв');
    unit('heat',Math.round(h.temp)+' °C');unit('servo',pct(p.loose||!robot.powered||robot.fault?0:p.drive));
    $('ram').hidden=!r;
    if(r){
      unit('stroke',p.loose?'—':Math.round(r.stroke*1000)+' мм');
      unit('coil',p.loose?'—':Math.round(r.spring)+' Н');
      unit('pressure',p.loose?'—':Math.abs(r.pressure).toFixed(2).replace('.',',')+' МПа');
    }
    unit('fluid',pct(sys.oil)+' масла');
    $('pump').value=sys.pump;unit('pumpVal',sys.pump+' МПа');
    $('toughness').value=sys.toughness;unit('toughnessVal',sys.toughness+'%');
    const last=sys.last;
    unit('impactLog',!sys.enabled?'Износ выключен':last?parts[last.index].label+' · '+last.energy+' Дж':'Выбери узел на схеме');
  }
  function focus(i){if(i>=0){index=i;$('unit').value=i;refresh()}}
  function open(on){el.hidden=!on;$('diagnose')?.classList.toggle('on',on);focus(index)}
  $('unit').onchange=e=>{focus(+e.target.value);e.target.blur()};
  $('shut').onclick=()=>open(false);
  el.querySelector('svg').onclick=e=>focus(+e.target.dataset.part);
  track('pump',' МПа',n=>sys.pump=n);
  track('toughness','%',n=>sys.toughness=n);
  $('hammer').oninput=e=>{energy=+e.target.value;unit('hammerVal',energy+' Дж')};
  $('strike').onclick=()=>{
    hideToast();remember();robot.strike(index,axis(),energy);sound('impact',Math.min(1,Math.sqrt(energy/900)),.88);refresh();
  };
  $('repair').onclick=()=>{
    remember();
    if(sys.broken||robot.fault)recallRobot();
    else sys.service();
    sound('repair');select(robot);refresh();toast('К-01 отремонтирован');
  };
  return {refresh,open,focus,get visible(){return !el.hidden}};
}

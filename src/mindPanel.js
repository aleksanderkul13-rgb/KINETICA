import {jobs,styles} from './intellect.js';
import {paints,tools} from './equipment.js';
import {goals} from './invention.js';
import {parts,V} from './physics.js';

const $=id=>document.getElementById(id);
const swatches=auto=>'<div class="paints">'+(auto?'<button data-hue="auto" title="По стилю">А</button>':'')+
  Object.entries(paints).map(([id,[label,color]])=>'<button title="'+label+'" aria-label="'+label+
    '" data-hue="'+id+'" style="--hue:#'+color.toString(16).padStart(6,'0')+'"></button>').join('')+'</div>';
function chooseColor(id,cb){
  const buttons=document.querySelectorAll('[data-hue]');
  const draw=key=>buttons.forEach(b=>b.setAttribute('aria-pressed',b.dataset.hue===key));
  draw(id);
  for(const b of buttons)b.onclick=()=>{cb(b.dataset.hue);draw(b.dataset.hue)};
}
const choice=(id,options,value)=>'<select id="'+id+'"><option value="auto">Авто</option>'+
  Object.entries(options).map(([k,[label]])=>'<option value="'+k+'" '+(value===k?'selected':'')+'>'+label+'</option>').join('')+'</select>';

export function mindPanel({mind,robot,lab,storage,invent,remember,showModal,select,paint,btn,toggle,line,modal,toast,command}){
  const prefs=mind.settings;
  const radio=document.createElement('div');
  radio.id='radio';radio.className='glass';radio.hidden=true;
  radio.innerHTML='<b>К-01</b><span></span><small></small>';
  $('hud').append(radio);
  function controls(){
    return '<div class="brainRow"><button id="brain" title="Задания и модули · I">Интеллект <kbd>I</kbd></button>'+
      toggle('smart',prefs.on,'Интеллект К-01')+'</div>';
  }
  function partControls(){
    return '<div class="controls">'+btn('paintPart','Цвет')+btn('orderPart','Задание К-01')+'</div>';
  }
  function set(key,value){
    remember();mind.configure({[key]:value});
    if(key==='create')try{storage?.setItem('kinetica_fabrication',value?'1':'0')}catch{}
    if($('smart'))select(robot);
  }
  function bind(o){
    if($('smart')){
      $('smart').onclick=()=>{set('on',!prefs.on);toast(prefs.on?'Автономия · К-01 может разбирать постройки · Ctrl+Z для отмены':'Автономия отключена')};
      $('brain').onclick=open;
    }else if($('paintPart')){
      $('paintPart').onclick=()=>{
        showModal('Эмаль детали','<small>Выбери цвет. Оранжевый возвращает заводскую отделку.</small>'+swatches(false));
        chooseColor(o.paint||'factory',key=>{remember();paint(o,key);modal.close()});
      };
      $('orderPart').onclick=()=>{
        showModal('Задача для К-01','<small>Включает интеллект. После задания робот продолжит работать самостоятельно.</small>'+
          '<div class="orders">'+Object.entries(jobs).map(([id,label])=>btn('do-'+id,label,null,'wide')).join('')+'</div>'+
          '<small>Разборка сначала снимает соединения. Отдельная деталь распадается на два профиля. Ctrl+Z отменяет изменение.</small>');
        for(const id of Object.keys(jobs))$('do-'+id).onclick=()=>{remember();modal.close();command(id,o)};
      };
    }
  }
  function experiments(){
    const {book}=lab,r=lab.report();
    const cargo=lab.cargo();
    const options=cargo.map((o,i)=>{
      const {x,y,z}=o.body.translation();
      return '<option value="'+i+'">'+parts[o.type][0]+' · '+o.mass+' кг · X '+x.toFixed(1)+' Y '+y.toFixed(1)+' Z '+z.toFixed(1)+'</option>';
    }).join('');
    const axis=(id,title,min,max,value)=>line(title,'<b id="'+id+'Val">'+value+' м</b>')+
      '<input type="range" min="'+min+'" max="'+max+'" step=".25" value="'+value+'" id="'+id+'">';
    const list=book.records,best=goal=>list.filter(t=>t.goal===goal).reduce((max,t)=>Math.max(max,t.score),0);
    showModal('К-01 · Изобретения','<div id="experiments">'+
      line('Опыты при автономной работе',toggle('autoLab',r.automatic,'Опыты при автономной работе'))+
      '<b>Доставить деталь в точку</b><small>Выбери свободную деталь и задай смещение от её центра. К-01 рассчитает до 12 схем тяг и установит лучшую прямо в ангаре. Белый контур отмечает цель.</small>'+
      (cargo.length?'<select id="payload" aria-label="Груз">'+options+'</select>'+
        axis('offsetX','Сдвиг по X',-3,3,0)+axis('offsetY','Подъём',0,3,1.5)+axis('offsetZ','Сдвиг по Z',-3,3,1):
        '<small>Поставь свободный груз на пол.</small>')+
      btn('delivery','Спроектировать и доставить','robot','wide primary')+
      '<small>За последние 0,75 с среднее отклонение должно быть меньше 32 см, скорость ниже 0,36 м/с. Выбор груза прерывает опыт. Ctrl + Z отменяет монтаж.</small>'+
      '<hr><b>Стенд подвесок</b><small>Три варианта подвески с одинаковым толчком.</small>'+
      '<div class="controls">'+btn('brake','Погасить толчок')+btn('swing','Сохранить раскачку')+'</div>'+
      '<small>Кнопка включает интеллект. Успех от 65 баллов, если груз не коснулся пола.</small>'+
      (r.active?btn('stopLab','Остановить серию',null,'wide'):'')+
      '<hr><b>Память · '+list.length+' опытов</b>'+
      '<small>Лучшие баллы за торможение и раскачку — '+best('brake')+' и '+best('swing')+'. Хранение в этом браузере, отдельно от сцен.</small>'+
      '<div id="results"></div><small id="archiveError"></small>'+
      '<div class="controls">'+btn('exportLab','Экспорт JSON')+btn('clearLab','Сбросить память')+'</div></div>');
    $('archiveError').textContent=book.error;
    for(const entry of list.slice(-15).reverse()){
      const row=document.createElement('div'),detail=document.createElement('small');
      row.className='result';row.dataset.pass=String(entry.pass);
      row.textContent=goals[entry.goal]+' · '+entry.score+'/100 · '+(entry.pass?'Успех':'Неудача');
      const d=entry.design,n=d.edges.filter(e=>e.kind==='spring').length;
      detail.textContent='№ '+(list.indexOf(entry)+1)+(entry.parent?' из № '+entry.parent:'')+' · пружин '+n+' · тросов '+(d.edges.length-n)+
        ' · размах '+Math.round(entry.travel*100)+' см · минимум '+Math.round(entry.floor*100)+' см';
      if(entry.goal==='delivery')detail.textContent='Схем '+entry.drafts.length+' · тяг '+n+' · без тяг '+Math.round(entry.baseline*100)+' см до цели · с тягами '+Math.round(entry.miss*100)+' см';
      row.append(detail);
      if(typeof entry.idea==='string'){
        const reasoning=document.createElement('small');reasoning.textContent=entry.idea;
        row.append(reasoning);
      }
      $('results').append(row);
    }
    $('autoLab').onclick=()=>{lab.setAuto(!r.automatic);experiments()};
    for(const goal of Object.keys(goals)){
      $(goal).disabled=r.active;
      $(goal).onclick=()=>{modal.close();invent(goal)};
    }
    $('delivery').disabled=r.active||!cargo.length;
    if(cargo.length){
      for(const id of ['offsetX','offsetY','offsetZ'])$(id).oninput=()=>$(id+'Val').textContent=$(id).value+' м';
      $('delivery').onclick=()=>{
        const offset=new V(...['offsetX','offsetY','offsetZ'].map(id=>Number($(id).value)));
        const load=cargo[Number($('payload').value)];
        modal.close();invent('delivery',{load,offset});
      };
    }
    if(r.active)$('stopLab').onclick=()=>{lab.cancel();modal.close()};
    $('exportLab').onclick=()=>{
      const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,records:list},null,2)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='KINETICA-experiments.json';a.click();
      setTimeout(()=>URL.revokeObjectURL(url),2000);
    };
    $('clearLab').onclick=()=>{
      if(confirm('Удалить все результаты опытов К-01 из памяти этого браузера?')){book.clear();experiments()}
    };
  }
  function open(){
    const report=mind.report();
    showModal('К-01 · Мастерская','<div id="workshop">'+
      line('Автономная работа',toggle('autoBot',prefs.on,'Автономная работа'))+
      '<small>В поле зрения '+report.senses.visible+' · в памяти '+report.senses.known+
      (report.senses.sound?' · шум '+(report.senses.muffled?'за преградой':'рядом'):'')+
      (report.senses.eta?' · сближение через '+report.senses.eta.toFixed(1)+' с':'')+'</small>'+
      '<small>Разрешает менять и разбирать постройки. V передаёт управление тебе. Ctrl+Z отменяет последнее действие.</small>'+
      btn('labMenu','Изобретения',null,'wide')+
      line('Создавать детали',toggle('fabricate',prefs.create,'Создавать недостающие детали'))+
      '<small>К‑01 может изготавливать детали и ступени до общего лимита сцены.</small>'+
      line('Реплики',toggle('speech',prefs.talk,'Реплики'))+
      line('Регенерация',toggle('regen',prefs.regen,'Регенерация'))+
      '<small id="regenHelp">Полный ремонт за 3,3 с после удара. '+(robot.mechanics.enabled?'Повреждения включены.':'Активируется вместе с повреждениями.')+'</small><hr>'+
      line('Стиль',choice('style',styles,prefs.style))+
      '<small>Авто подбирает поведение, окраску и оснащение под задачу.</small>'+
      line('Модуль',choice('module',tools,prefs.tool))+
      '<small id="toolTip"></small>'+swatches(true)+
      '<small>А — окраска по стилю. Выбери цвет, чтобы закрепить его.</small><hr>'+
      '<b>Поручить сборку</b><div class="controls">'+btn('tower','Башня · 2 груза')+btn('axle','Мотор + колесо')+'</div>'+
      btn('stack','Башня · 4 груза без сварки',null,'wide')+
      btn('rideTest','Испытать тележку и прокатиться',null,'wide')+
      btn('cart','Собрать тележку · плита, 4 мотора и 4 колеса',null,'wide')+
      btn('stabilizerJob','Гироплатформа · плита + гироскоп',null,'wide')+
      '<small>Задание включает интеллект. Для других действий выбери деталь → «Задание К-01».</small>'+
      '<div id="journal"><b>Журнал · изучено '+report.scans+' · собрано '+report.builds+'</b></div></div>');
    $('labMenu').onclick=experiments;
    for(const text of mind.log.slice(0,6)){
      const p=document.createElement('small');p.textContent=text;$('journal').append(p);
    }
    for(const [id,key] of [['autoBot','on'],['fabricate','create'],['speech','talk'],['regen','regen']]){
      const button=$(id);
      button.onclick=()=>{
        set(key,!prefs[key]);button.classList.toggle('on',prefs[key]);button.setAttribute('aria-checked',prefs[key]);
        if(key==='regen'&&prefs.regen&&!robot.mechanics.enabled){
          robot.mechanics.enabled=true;
          $('regenHelp').textContent='Повреждения включены. Ремонт после удара занимает до 3,3 с.';
          if($('smart'))select(robot);
        }
        tooltip();
      };
    }
    function tooltip(){
      $('toolTip').textContent=tools[mind.report().tool][1]+'. В ручном режиме нажми ЛКМ по детали.';
    }
    tooltip();
    for(const [id,key] of [['style','style'],['module','tool']])$(id).onchange=e=>{set(key,e.target.value);tooltip()};
    chooseColor(prefs.color,key=>set('color',key));
    for(const id of ['tower','axle','cart','stack','rideTest'])$(id).onclick=()=>{remember();modal.close();command(id)};
    $('stabilizerJob').onclick=()=>{remember();modal.close();command('stabilizer')};
  }
  function update(){
    const r=mind.report();
    const wanted=prefs.on?r.needed:'';
    if(radio.dataset.need!==wanted){
      radio.dataset.need=wanted;
      for(const slot of document.querySelectorAll('#rack [data-item]'))slot.classList.toggle('wanted',slot.dataset.item===wanted);
    }
    radio.hidden=!r.line&&!prefs.on&&!r.regen;
    if(radio.hidden)return;
    const trial=lab.report();
    const label=trial.active&&trial.goal==='delivery'?trial.stage:trial.active?trial.stage+' · '+trial.attempt+'/3'+(trial.scores.length?' · '+trial.scores.join(' / ')+' б.':''):
      r.regen?'Регенерация · '+Math.min(99,Math.floor(r.regen*100/3.3))+'%':prefs.on?styles[r.style][0]+' · '+r.status:tools[r.tool][0];
    const a=radio.children[1],b=radio.children[2];
    if(a.textContent!==label)a.textContent=label;
    if(b.textContent!==r.line)b.textContent=r.line;
  }
  return {controls,partControls,bind,open,update};
}

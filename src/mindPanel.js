import {jobs,styles} from './intellect.js';
import {paints,tools} from './equipment.js';
import {goals} from './invention.js';
import {experiencePanel} from './experiencePanel.js';
import {parts,V} from './physics.js';
import {kinds} from './inventor.js';
import {moodNames} from './mood.js';
import {dreams} from './dream.js';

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

export function mindPanel({mind,tech,icon,robot,lab,storage,invent,remember,showModal,showSite,select,paint,btn,toggle,line,modal,toast,command}){
  const prefs=mind.settings;
  const radio=document.createElement('div');
  radio.id='radio';radio.className='glass';radio.hidden=true;
  radio.innerHTML='<b>К-01</b><span></span><small></small>';
  $('hud').append(radio);
  // Душа робота: настроение и мечта. Видно всегда, какая бы деталь ни была выбрана.
  const tones={calm:'#5ee1ca',joy:'#8dff7a',anger:'#ff9a3d',rage:'#ff3a22',fear:'#c79bff',bored:'#7fb2e6',curious:'#ffe36b',proud:'#ffb347'};
  const faces={calm:['M13 19h4M27 19h4','M16 29h12'],joy:['M12 20q3-5 6 0M26 20q3-5 6 0','M13 26q9 10 18 0'],anger:['M12 15l7 4M32 15l-7 4','M15 31q7-5 14 0'],rage:['M11 14l8 5M33 14l-8 5','M14 32v-5h16v5zM19 27v5M25 27v5'],
    fear:['M13 17v4M31 17v4','M14 30l3-3 3 3 3-3 3 3 3-3'],bored:['M12 20h6M26 20h6','M17 30h10'],curious:['M13 18v3M27 14q5 0 5 5t-5 5-5-5 5-5','M18 30q4-3 8 0'],proud:['M12 19q3-3 6 0M26 19q3-3 6 0','M14 27q8 6 16 0']};
  let showDetails=false;
  function soul(){
    return '<section id="soul"><div class="title" id="soulOn"><label id="smart" for="alive"><strong>Интеллект</strong></label>'+toggle('alive',prefs.on,'Включить или выключить интеллект К-01')+'</div>'+
      '<div id="baseNow"><div id="goalHint"></div><strong id="dreamStage"></strong><small id="baseGives"></small></div>'+
      '<div class="indicator"><u id="dreamBar"></u></div>'+
      '<div class="line"><select id="dreamPick" aria-label="Что строить дальше"><option value="auto">Решит сам</option>'+Object.entries(dreams).map(([k,d])=>'<option value="'+k+'">'+d.title+'</option>').join('')+'</select><button id="chronicle" title="Постройки, их виды и история базы">'+icon('book',15)+'Летопись</button></div>'+
      '<div id="baseStats"><span id="sClock"></span><span id="sGrid" title="Заряд аккумуляторов базы"></span><span id="sCell" title="Заряд К-01"></span></div>'+
      '<details id="insights"'+(showDetails?' open':'')+'><summary>Настроение и карта</summary>'+
      '<div id="statusPlan"></div><div class="section">Настроение<b id="moodPower"></b></div>'+
      '<div class="moodRow"><svg id="moodFace" viewBox="0 0 44 44" width="52" height="52" fill="none" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="38" height="34" rx="9"></rect><path id="faceEyes"></path><path id="faceMouth"></path></svg>'+
      '<div><strong id="moodWord"></strong><small id="moodWhy"></small></div></div>'+
      '<div id="moodBars">'+Object.entries(moodNames).map(([k,label])=>'<span>'+label+'<i><u data-mood="'+k+'"></u></i></span>').join('')+'</div>'+
      '<small id="moodDo"></small>'+
      '<div class="section" id="dreamHead">База К‑01<b id="dreamCount"></b></div>'+
      '<svg id="baseMap" viewBox="-14 -14 28 28" role="img" aria-label="Карта базы"></svg></details></section>';
  }
  function bindSoul(){
    const pick=$('dreamPick');if(!pick)return;
    $('alive').onclick=()=>{remember();mind.configure({on:!prefs.on});$('alive').blur();if($('brain'))select(robot);toast(prefs.on?'К-01 может разбирать постройки · Ctrl+Z для отмены':'Интеллект выключен')};
    pick.value=mind.dream.choice;
    $('insights').ontoggle=e=>{showDetails=e.currentTarget.open};
    $('chronicle').onclick=story;
    pick.onchange=()=>{pick.blur();remember();if(pick.value==='auto')mind.dream.choose('auto');else command('dream:'+pick.value)};
  }
  let shown='';
  function drawSoul(r){
    if(!$('soul'))return;
    const on=prefs.on&&prefs.react,key=on?r.ruling:'calm',tone=on?tones[key]:'#7d8b99',m=mind.mood.mood;
    if(shown!==key+on||!$('faceEyes').getAttribute('d')){
      shown=key+on;const [eyes,mouth]=faces[key]||faces.calm;
      $('faceEyes').setAttribute('d',eyes);$('faceMouth').setAttribute('d',mouth);$('moodFace').style.stroke=tone;$('moodWord').style.color=tone;$('moodPower').style.color=tone;
      $('soul').classList.toggle('rage',on&&key==='rage');
    }
    if($('alive').classList.contains('on')!==prefs.on){$('alive').classList.toggle('on',prefs.on);$('alive').setAttribute('aria-checked',prefs.on)}
    const text=(id,t)=>{if($(id).textContent!==t)$(id).textContent=t};
    const word=on?r.mood:prefs.on?'реакции выключены':'интеллект выключен';
    text('moodWord',word[0].toUpperCase()+word.slice(1));
    const main=key==='rage'?'anger':key;text('moodPower',on&&m[main]!==undefined?Math.round(m[main]*100)+'%':'');
    // Причина должна совпадать с чувством: радость - из-за хорошего, злость - из-за плохого.
    const want={joy:1,proud:1,anger:-1,rage:-1,fear:-1}[key];
    const why=r.diary.filter((d,i)=>d.ago<180&&(want===undefined||d.sign===want)&&r.diary.findIndex(x=>x.text===d.text)===i).slice(0,2).map(d=>d.text+(d.n>1?' ×'+d.n:'')).join(', ');
    text('moodWhy',!on?'Включи «Интеллект», чтобы ожил':key==='bored'?'Давно не было ничего нового':why?(want?'Потому что ':'Недавно: ')+why:'Пока ничего не случилось');
    text('moodDo',on?r.effect+(r.calmIn>4?' Остынет примерно через '+r.calmIn+' с.':''):'');
    for(const u of document.querySelectorAll('[data-mood]')){const k=u.dataset.mood;u.style.width=(on?Math.round(m[k]*100):0)+'%';u.style.background=tones[k]}
    const d=r.dream,target=dreams[d.choice],reached=target&&mind.dream.has(d.choice);
    const disabled=!prefs.on?'Включи «Интеллект»':!prefs.create?'I · Включи «Создавать детали»':!prefs.goal&&!mind.dream.active?'I · Включи «Строить свою базу»':'';
    const before=d.id&&!d.finished&&d.id!==d.choice&&!reached;
    const hint=target?(reached?'Цель достигнута · ':'Цель · ')+target.title+
      (before?(d.route.includes(d.id)?' · Сначала ':' · Сейчас ')+d.title.toLowerCase():''):'';
    const empty=!d.town.length;
    $('insights').hidden=empty&&!prefs.on;
    $('baseMap').style.display=empty?'none':'block';
    $('dreamHead').hidden=empty;
    $('baseNow').hidden=empty&&!prefs.on;
    $('dreamBar').parentElement.hidden=!d.total;
    const auto=empty&&!prefs.on?'Выбрать цель':'Решит сам';
    if($('dreamPick').options[0].text!==auto)$('dreamPick').options[0].text=auto;
    text('goalHint',disabled||hint);
    text('statusPlan',r.thoughts.map(t=>t.title+(t.score===undefined?'':' · '+t.score)).join('  /  '));
    text('dreamCount',d.town.filter(b=>b.finished).length+' из '+Object.keys(dreams).length);
    text('dreamStage',prefs.on?(r.request||r.status||d.name||'Выбираю площадку'):d.name||'');
    text('baseGives',d.total?(d.name||d.title)+' · '+(d.finished?d.why:d.done+' из '+d.total):'');
    $('dreamBar').style.width=(d.total?100*d.done/d.total:0)+'%';
    const {clock,grid}=tech,h=clock.t<.7?6+clock.t/.7*15:21+(clock.t-.7)/.3*9,mm=Math.floor(h*6)%6*10;
    text('sClock',clock.run?'День '+(clock.day+1)+' · '+String(Math.floor(h)%24).padStart(2,'0')+':'+String(mm).padStart(2,'0'):'День 1');
    text('sGrid',grid.room?'Сеть '+Math.round(grid.stored*100)+'%':'Без сети');text('sCell','К‑01 '+Math.round(r.cell*100)+'%');
    $('sCell').classList.toggle('low',r.cell<.28);$('sGrid').classList.toggle('low',grid.room>0&&grid.stored<.12);
    if(!empty&&$('insights').open)map(d);
  }
  // Карта: где что стоит, что строится и где сейчас робот.
  const glyph={home:'M-1.1 .1L0-1L1.1 .1M-.8 -.1V1H.8V-.1',power:'M.4-1.2-.7.2H0L-.4 1.2.7-.2H0Z',workshop:'M-1-.3H1V.3H-1ZM-.6.3V1M.6.3V1M0-.3V-1',beacon:'M0-1.1V.2M-.7 1 0 .2.7 1M-.9-.9-.4-.7M.9-.9.4-.7',stadium:'M-1 .8V-.6H1V.8',pads:'M0-1A1 1 0 1 0 0 1 1 1 0 1 0 0-1M0-.4V.4M-.4 0H.4',rocket:'M0-1.2Q.8-.4.5.6H-.5Q-.8-.4 0-1.2M-.3.6-.6 1.2M.3.6.6 1.2'};
  let mapped='';
  function map(d){
    const p=robot.body.translation(),box=$('baseMap');
    const key=d.town.map(b=>[b.id,b.name,b.done,b.total,b.finished,b.level,b.now,b.x,b.z,b.r].join('|')).join();
    if(mapped!==key||!box.firstChild){
      mapped=key;
      box.innerHTML='<rect x="-13.4" y="-13.4" width="26.8" height="26.8" rx="2"/><circle class="stand" r="3"/>'+d.town.map(b=>{
        const r=Math.max(1.5,Math.min(2.7,b.r)),len=2*Math.PI*r,part=b.finished?1:b.total?b.done/b.total:0;
        return '<g class="'+(b.finished?'done':b.now?'now':'todo')+'" transform="translate('+b.x.toFixed(2)+' '+b.z.toFixed(2)+')"><title></title><circle r="'+r+'"/><circle class="ring" r="'+r+'" transform="rotate(-90)" stroke-dasharray="'+(len*part).toFixed(2)+' '+len.toFixed(2)+'"/><path d="'+glyph[b.id]+'"/>'+(b.level>1?'<circle class="star" cx="'+(r*.72)+'" cy="'+(-r*.72)+'" r=".55"/>':'')+'</g>'}).join('')+'<path class="me" d="M0-1.1 .8 .9 0 .45-.8 .9Z"/>';
      box.querySelectorAll('g').forEach((marker,i)=>{
        const b=d.town[i];
        marker.querySelector('title').textContent='Показать · '+b.name;
        marker.onclick=()=>showSite(b);
      });
    }
    box.lastChild.setAttribute('transform','translate('+p.x.toFixed(2)+' '+p.z.toFixed(2)+') rotate('+(180-robot.yaw*180/Math.PI).toFixed(0)+')');
  }
  // Летопись базы: что построено, зачем, что дальше и как всё было.
  function story(){
    const d=mind.report().dream,love=mind.dream.architect.favourite(),plain=t=>t.replace(/[&<>]/g,'');
    const plan=d.route.length?'<b>Цель · '+dreams[d.choice].title+'</b><ol id="basePlan">'+d.route.map(id=>{
      const done=mind.dream.has(id),now=!done&&d.id===id;
      return '<li class="'+(done?'done':now?'now':'')+'">'+(done?'✓ ':'')+dreams[id].title+'</li>';
    }).join('')+'</ol>':'';
    showModal('База К‑01','<div id="story">'+plan+(d.town.length?'':'<p>База ещё не начата. Включи «Интеллект», и К‑01 выберет место, придумает первый дом и построит его.</p>')+
      d.town.map(b=>'<div class="site"><b>'+plain(b.name)+'</b><small>'+(b.finished?'Даёт: '+dreams[b.id].gives+(b.level>1?'. Двор обустроен':''):'Строится · '+b.done+' из '+(b.total||'?'))+'</small><div class="controls">'+
        btn('show-'+b.id,'Показать','focus')+(b.finished?btn('visit-'+b.id,{rocket:'Запустить',pads:'Прыгнуть',home:'Домой',stadium:'Сходить'}[b.id]||'Проверить'):'')+btn('again-'+b.id,'Перестроить')+'</div></div>').join('')+
      (d.locked.length?'<hr><b>Впереди</b>'+d.locked.map(k=>'<div class="line"><span>'+k.title+'</span><small>'+(k.open?'можно строить':'нужно: '+dreams[k.id].needs.filter(n=>!mind.dream.has(n)).map(n=>dreams[n].title.toLowerCase()).join(', '))+'</small></div>').join(''):'')+
      '<hr><small>'+(love.length?'Вкус К‑01: '+love.join(', ')+'. ':'')+'Вид каждой постройки К‑01 придумывает сам: набрасывает десятки вариантов, проверяет в уме на прочность и выбирает. Похвали, если понравилось, и он запомнит.</small>'+btn('likeBase','Похвалить К‑01',null,'wide primary')+
      (d.log.length?'<hr><b>Как всё было</b><div id="annals">'+d.log.slice().reverse().map(l=>'<div><i>День '+(l.day+1)+'</i>'+plain(l.text)+'</div>').join('')+'</div>':'')+'</div>');
    for(const b of d.town){
      $('show-'+b.id).onclick=()=>{modal.close();showSite(b)};
      if($('visit-'+b.id))$('visit-'+b.id).onclick=()=>{modal.close();command('visit:'+b.id)};
      const again=$('again-'+b.id);
      again.title='Разобрать постройку и собрать заново';
      again.onclick=()=>{
        if(!prefs.create){modal.close();toast('Для перестройки включи «Создавать детали» в меню I');return}
        remember();modal.close();
        if(command('rebuild:'+b.id))toast('К‑01 перестраивает · Ctrl + Z вернёт прежний вид');
      };
    }
    $('likeBase').onclick=()=>{modal.close();command('praise')};
  }
  function controls(){
    return '<div class="controls" id="robotActions"><button id="drive" title="Управлять роботом · V">Управлять <kbd>V</kbd></button>'+
      '<button id="brain" title="Задания и модули · I">Мастерская <kbd>I</kbd></button></div>';
  }
  function partControls(){
    return '<div class="controls">'+btn('paintPart','Цвет')+btn('orderPart','Задание К-01')+'</div>';
  }
  function set(key,value){
    remember();mind.configure({[key]:value});
    if(key==='create')try{storage?.setItem('kinetica_fabrication',value?'1':'0')}catch{}
    if($('brain'))select(robot);
  }
  function bind(o){
    if($('brain')){
      $('brain').onclick=open;
    }else if($('paintPart')){
      $('paintPart').onclick=()=>{
        showModal('Эмаль детали','<small>Выбери цвет. Оранжевый возвращает заводскую отделку.</small>'+swatches(false));
        chooseColor(o.paint||'factory',key=>{remember();paint(o,key);modal.close()});
      };
      $('orderPart').onclick=()=>{
        const retry=mind.retry;
        const replace=retry&&!retry.target&&retry.type===o.type;
        showModal('Задача для К-01','<small>Включает интеллект. После задания робот продолжит работать самостоятельно.</small>'+
          (replace?btn('retryPart','Повторить на этой детали · '+jobs[retry.action],'restart','wide'):'')+
          btn('inventPart','Придумать для неё машину','robot','wide primary')+
          '<div class="orders">'+Object.entries(jobs).map(([id,label])=>btn('do-'+id,label,null,'wide')).join('')+'</div>'+
          '<small>Разборка сначала снимает соединения. Отдельная деталь распадается на два профиля. Ctrl+Z отменяет изменение.</small>');
        if(replace)$('retryPart').onclick=()=>{remember();modal.close();command(retry.action,o)};
        $('inventPart').onclick=()=>{remember();modal.close();command('invent',o)};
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
    const notes=mind.inventor.book,history=experiencePanel({storage,mind,lab,btn,showModal,refresh:experiments});
    showModal('К-01 · Изобретения','<div id="experiments">'+
      '<b>Чертежи · '+notes.list.length+' &nbsp; Замеры · '+notes.trials.length+'</b><small>Открой семейство машин, чтобы сравнить версии. Прерванные замеры не влияют на надёжность.</small>'+
      '<div id="inventions"></div>'+
      '<div class="controls">'+Object.entries(kinds).map(([id,label])=>btn('make-'+id,label)).join('')+'</div>'+
      '<small>Снести башню · нужна стопка из трёх незакреплённых предметов. К-01 может сам сложить ящики.</small>'+
      '<div class="controls">'+btn('stackTopple','Сложить и снести')+(mind.report().waitingTower||mind.report().waitingParts?btn('cancelTower','Отменить заказ'):'')+'</div>'+
      (notes.list.length||notes.trials.length||notes.tries?btn('forgetInventions','Забыть чертежи и замеры',null,'wide'):'')+'<hr>'+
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
      '<hr><b>Опыты стенда · '+list.length+'</b>'+
      '<small>Лучшие баллы за торможение и раскачку — '+best('brake')+' и '+best('swing')+'. Хранение в этом браузере, отдельно от сцен.</small>'+
      '<div id="results"></div>'+
      '<div class="controls">'+btn('exportLab','Стенд JSON')+btn('clearLab','Забыть опыты')+'</div>'+history.html+'</div>');
    history.bind();
    for(const id of Object.keys(kinds))$('make-'+id).onclick=()=>{remember();modal.close();command('invent:'+id)};
    for(const id of ['stackTopple','cancelTower'])if($(id))$(id).onclick=()=>{remember();modal.close();command(id)};
    if($('forgetInventions'))$('forgetInventions').onclick=()=>{if(mind.inventor.active)return toast('Сначала заверши испытание');if(confirm('Стереть чертежи и замеры К-01 из памяти этого браузера?')){notes.clear();experiments()}};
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
    $('clearLab').disabled=r.active;
    $('clearLab').onclick=()=>{
      if(confirm('Удалить только результаты опытов стенда в этом браузере?')){book.clear();experiments()}
    };
  }
  function open(){
    const report=mind.report(),retry=mind.retry;
    showModal('К-01 · Мастерская','<div id="workshop">'+
      line('Автономная работа',toggle('autoBot',prefs.on,'Автономная работа'))+
      '<small>В поле зрения '+report.senses.visible+' · в памяти '+report.senses.known+
      (report.senses.sound?' · шум '+(report.senses.muffled?'за преградой':'рядом'):'')+
      (report.senses.eta?' · сближение через '+report.senses.eta.toFixed(1)+' с':'')+'</small>'+
      '<small>Разрешает менять и разбирать постройки. V передаёт управление тебе. Ctrl+Z отменяет последнее действие.</small>'+
      (retry?'<small>'+jobs[retry.action]+' · '+(parts[retry.type]?.[0]||'Профиль')+(retry.target?
        '. Заказ не принят. Повтори, когда К‑01 успокоится.</small>'+btn('retryOrder','Повторить задание','restart','wide'):
        '. Деталь убрали. Выбери такую же и открой «Задание К-01».</small>')+
        btn('dismissRetry','Забыть поручение',null,'wide'):'')+
      btn('inventAny','Придумай и построй что-нибудь сам','robot','wide primary')+
      btn('labMenu','Блокнот изобретателя',null,'wide')+
      line('Строить свою базу',toggle('aiming',prefs.goal,'Строить свою базу'))+
      '<small>Дом, энергостанция, мастерская, маяк, стадион, телепорт и космодром. К этому робот стремится, остальное для него перерывы.</small>'+
      line('Изобретать без приказа',toggle('inventing',prefs.invent,'Изобретать без приказа'))+
      line('Создавать детали',toggle('fabricate',prefs.create,'Создавать недостающие детали'))+
      '<small>К‑01 может изготавливать детали и ступени до общего лимита сцены.</small>'+
      line('Спонтанные реакции',toggle('react',prefs.react,'Спонтанные реакции'))+
      '<div id="feelings">'+Object.entries(moodNames).map(([k,label])=>'<span>'+label+'</span><i><u data-feel="'+k+'"></u></i>').join('')+'</div>'+
      '<small id="moodNow">Сейчас К‑01 '+report.mood+'. '+(report.diary.length?'Недавно: '+report.diary.slice(0,3).map(d=>d.text+(d.n>1?' ×'+d.n:'')).join(', ')+'. ':'')+
      'Характер: '+report.temper+'. '+(report.bond>.68?'Доверяет тебе.':report.bond<.3?'Обижен на тебя.':'К тебе относится спокойно.')+'</small>'+
      btn('praise','Похвалить К-01',null,'wide')+
      line('Реплики',toggle('speech',prefs.talk,'Реплики'))+
      line('Разговорчивость','<select id="verbosity" aria-label="Разговорчивость"><option value="brief">По делу</option><option value="normal">Обычно</option><option value="chatty">Часто</option></select>')+
      line('Регенерация',toggle('regen',prefs.regen,'Регенерация'))+
      '<small id="regenHelp">Полный ремонт за 3,3 с после удара. '+(robot.mechanics.enabled?'Повреждения включены.':'Активируется вместе с повреждениями.')+'</small><hr>'+
      line('Стиль',choice('style',styles,prefs.style))+
      '<small>Авто подбирает поведение, окраску и оснащение под задачу.</small>'+
      line('Модуль',choice('module',tools,prefs.tool))+
      '<small id="toolTip"></small>'+swatches(true)+
      '<small>А — окраска по стилю. Выбери цвет, чтобы закрепить его.</small><hr>'+
      '<b>Поручить сборку</b><div class="controls">'+btn('tower','Башня · 2 груза')+btn('axle','Мотор + колесо')+'</div>'+
      btn('stack','Башня · 4 груза без сварки',null,'wide')+
      btn('rideTest','Прокатиться на тележке',null,'wide')+
      '<div class="controls">'+btn('pins','Сыграть в кегли')+btn('tidy','Навести порядок')+'</div>'+
      '<div class="controls">'+btn('football','Погонять мяч')+btn('domino','Домино')+btn('pyramid','Пирамида')+'</div>'+
      btn('cart','Собрать тележку · плита, 4 мотора и 4 колеса',null,'wide')+
      btn('stabilizerJob','Гироплатформа · плита + гироскоп',null,'wide')+
      '<small>Задание включает интеллект. Для других действий выбери деталь → «Задание К-01».</small>'+
      '<div id="journal"><b>Журнал · изучено '+report.scans+' · собрано '+report.builds+'</b></div></div>');
    for(const u of document.querySelectorAll('[data-feel]'))u.style.width=Math.round(mind.mood.mood[u.dataset.feel]*100)+'%';
    if($('retryOrder'))$('retryOrder').onclick=()=>{
      if(mind.retry!==retry||!retry.target)return open();
      remember();modal.close();command(retry.action,retry.target);
    };
    if($('dismissRetry'))$('dismissRetry').onclick=()=>{mind.order('dismissRetry');open()};
    $('labMenu').onclick=experiments;
    $('verbosity').value=prefs.verbosity;$('verbosity').onchange=e=>set('verbosity',e.target.value);
    $('inventAny').onclick=()=>{remember();modal.close();command('invent')};
    for(const text of mind.log.slice(0,6)){
      const p=document.createElement('small');p.textContent=text;$('journal').append(p);
    }
    for(const [id,key] of [['autoBot','on'],['fabricate','create'],['react','react'],['inventing','invent'],['aiming','goal'],['speech','talk'],['regen','regen']]){
      const button=$(id);
      button.onclick=()=>{
        set(key,!prefs[key]);button.classList.toggle('on',prefs[key]);button.setAttribute('aria-checked',prefs[key]);
        if(key==='regen'&&prefs.regen&&!robot.mechanics.enabled){
          robot.mechanics.enabled=true;
          $('regenHelp').textContent='Повреждения включены. Ремонт после удара занимает до 3,3 с.';
          if($('brain'))select(robot);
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
    $('praise').onclick=()=>{modal.close();command('praise')};
    for(const id of ['tower','axle','cart','stack','rideTest','pins','tidy','football','domino','pyramid'])$(id).onclick=()=>{remember();modal.close();command(id)};
    $('stabilizerJob').onclick=()=>{remember();modal.close();command('stabilizer')};
  }
  function update(){
    const r=mind.report();drawSoul(r);
    const wanted=prefs.on?r.needed:'';
    if(radio.dataset.need!==wanted){
      radio.dataset.need=wanted;
      for(const slot of document.querySelectorAll('#rack [data-item]'))slot.classList.toggle('wanted',slot.dataset.item===wanted);
    }
    radio.hidden=!r.line&&!prefs.on&&!r.regen;
    if(radio.hidden)return;
    const trial=lab.report();
    const label=trial.active&&trial.goal==='delivery'?trial.stage:trial.active?trial.stage+' · '+trial.attempt+'/3'+(trial.scores.length?' · '+trial.scores.join(' / ')+' б.':''):
      r.regen?'Регенерация · '+Math.min(99,Math.floor(r.regen*100/3.3))+'%':prefs.on?styles[r.style][0]+' · '+r.status+(r.mood==='спокоен'||r.reaction?'':' · '+r.mood):tools[r.tool][0];
    const a=radio.children[1],b=radio.children[2];
    if(a.textContent!==label)a.textContent=label;
    if(b.textContent!==r.line)b.textContent=r.line;
  }
  return {soul,bindSoul,controls,partControls,bind,open,update};
}

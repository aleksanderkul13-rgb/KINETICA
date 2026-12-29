import {kinds} from './inventor.js';
import {experience} from './experience.js';

const $=id=>document.getElementById(id);
function add(row,type,value){
  const node=document.createElement(type);node.textContent=value;row.append(node);return node;
}
function page(parent,rows,render){
  let index=0;
  function show(){
    const end=Math.min(rows.length,index+15);
    for(;index<end;index++)render(rows[index]);
    if(index<rows.length){
      const next=add(parent,'button','Ещё · '+(rows.length-index));
      next.onclick=()=>{next.remove();show()};
    }
  }
  show();
}
const fmt=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:2});
const reasons={far:'перелёт',weak:'мало тяги',stuck:'нет хода',tipped:'потеря опоры',astray:'отклонение от цели',short:'не хватило хода'};
function changes(a,b){
  const fields={t:'состав',p:'связи',k:'симметрия',j:'шарнир',rpm:'обороты',g:'усилие',d:'размер',f:'крепление',u:'крепление',w:'крепление',r:'поворот'};
  const diff=new Set();
  if(a.nodes.length!==b.nodes.length)diff.add('число деталей');
  if(a.aim!==b.aim||a.steer!==b.steer)diff.add('наведение');
  a.nodes.forEach((n,i)=>{
    const m=b.nodes[i];if(!m)return;
    for(const [k,name] of Object.entries(fields))if(String(n[k])!==String(m[k]))diff.add(name);
  });
  return [...diff].join(', ');
}
function renderNotes(notes){
  const byId=new Map(notes.trials.map(t=>[t.id,t]));
  const list=$('inventions'),groups=notes.families;
  if(!groups.length)list.textContent='Выбери задачу. Здесь появятся чертежи и результаты испытаний.';
  page(list,groups,f=>{
    const row=add(list,'details','');row.className='result';
    const total=f.wins+f.fails,success=total?f.wins+'/'+total+' · '+Math.round(f.wins/total*100)+'%':'без оценки';
    const title=add(row,'summary',kinds[f.kind]+' · '+success);
    add(title,'small',(f.parts||'Основание')+' · вариантов '+f.versions.size);
    row.dataset.pass=String(f.wins>0);
    row.ontoggle=()=>{
      if(!row.open||row.children.length>1)return;
      const names=new Map(f.list.map(r=>[r.testId,r.name]));
      page(row,[...f.trials].reverse().concat(f.list.filter(r=>!r.testId)),t=>{
        if(!t.id){
          const legacy=add(row,'div',t.name+' · '+t.wins+' из '+(t.wins+t.fails)+' · '+fmt(t.mass)+' кг');
          add(legacy,'small',t.note+' Старая запись без отдельных замеров.');return;
        }
        const label=t.pass===null?'Прервано':t.pass?'Успех':'Неудача · '+(reasons[t.flaw]||'проверить схему');
        const card=add(row,'div',(names.get(t.id)||'Версия '+t.version)+' · '+label);
        card.className='measurement';card.dataset.pass=String(t.pass);
        add(card,'small',t.note);
        add(card,'small',fmt(t.mass)+' кг · g '+fmt(t.gravity)+' м/с² · ветер '+fmt(t.wind)+' м/с');
        add(card,'small',t.count+' дет. · '+t.spans.map(fmt).join(' × ')+' м · '+fmt(t.seconds)+' с');
        if(t.pass===null)return;
        add(card,'small','Оценка расчёта '+fmt(t.prediction)+' · результат '+fmt(t.score));
        const prev=byId.get(t.previous);
        if(!prev)return;
        const diff=changes(prev.gene,t.gene);
        const delta=t.score-prev.score;
        add(card,'small',(diff?'Изменены '+diff:'Повтор')+' · '+(prev.gravity===t.gravity&&prev.wind===t.wind&&prev.mass===t.mass?
          'результат '+(delta>0?'+':'')+fmt(delta):'изменились условия'));
      });
    };
  });
}
function download(data,name){
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='KINETICA-'+name+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
export function experiencePanel({storage,mind,lab,btn,showModal,refresh}){
  const mem=experience({storage,mind,lab});
  const html='<hr><b>Опыт К-01</b><small>Опыты стенда, чертежи, все замеры, навыки, характер и предпочтения. Сцены хранятся отдельно.</small>'+
    '<small id="archiveError" role="status"></small><div class="controls">'+btn('exportMemory','Скачать всё')+btn('importMemory','Загрузить JSON')+'</div>'+
    '<input hidden type="file" id="memoryFile" accept=".json,application/json">'+
    (mem.hasBackup()?btn('undoMemory','Вернуть копию до импорта',null,'wide'):'');
  function report(message){
    const info=$('archiveError');if(!info)return;
    info.textContent=message;if(message)info.scrollIntoView({block:'nearest'});
  }
  function preview(data,undo=false){
    const stats=mem.preview(data),full=data.version===2;
    const names={records:'Опыты стенда',drawings:'Чертежи',trials:'Замеры конструктора'};
    const counts=Object.entries(stats).map(([k,r])=>'<p><b>'+names[k]+'</b><br>Сейчас '+r.local+' · в файле '+r.total+' · совпало '+r.same+'</p>').join('');
    showModal(undo?'Восстановление опыта':'Перенос опыта',counts+
      '<small>'+(full?'Заменятся все разделы опыта, включая характер и навыки.':'Файл версии 1 заменит только опыты стенда.')+
      ' Сцены и настройки останутся прежними. '+(undo?'Изменения после импорта будут потеряны.':'Перед заменой игра сохранит одну предыдущую копию.')+
      '</small><small id="archiveError" role="alert"></small><div class="controls">'+btn('cancelImport','Отмена')+btn('applyImport',undo?'Восстановить':'Заменить',null,'primary')+'</div>');
    $('cancelImport').onclick=refresh;
    $('applyImport').onclick=()=>{
      try{
        const changed=mem.apply(data,undo);refresh();
        report(!changed?'Все записи уже совпадают.':undo?'Предыдущая копия восстановлена.':'Опыт загружен.');
      }catch(e){report(e.message)}
    };
  }
  function bind(){
    renderNotes(mind.inventor.book);
    $('archiveError').textContent=storage?[lab.book.error,mind.inventor.book.error].filter(Boolean).join(' '):
      'Хранилище недоступно. Скачай опыт в файл до закрытия страницы.';
    $('exportLab').onclick=()=>download(mem.snapshot(1),'experiments');
    $('exportMemory').onclick=()=>download(mem.snapshot(),'experience');
    const file=$('memoryFile');
    $('importMemory').onclick=()=>file.click();
    file.onchange=async()=>{
      const f=file.files[0];file.value='';if(!f)return;
      try{
        if(f.size>64*1024*1024)throw Error('Файл больше 64 МБ.');
        const data=JSON.parse(await f.text());
        if(file.isConnected)preview(data);
      }catch(e){report(e instanceof SyntaxError?'Не удалось прочитать JSON. Опыт не изменён.':e.message)}
    };
    if($('undoMemory'))$('undoMemory').onclick=()=>{
      try{preview(mem.previous(),true)}catch{report('Резервная копия повреждена. Опыт не изменён.')}
    };
  }
  return {html,bind};
}

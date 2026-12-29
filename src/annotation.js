const $=id=>document.getElementById(id);
const bounds=id=>$(id)?.getBoundingClientRect();
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi));

export function fitInspectors(){
  const rack=bounds('rack');
  for(const id of ['inspect','diagnostics']){
    const el=$(id);
    if(!el||!el.offsetWidth||!rack?.height)continue;
    const r=el.getBoundingClientRect(),scale=r.width/el.offsetWidth;
    const height=Math.floor((rack.top-10-r.top)/scale);
    if(height>0&&el.style.maxHeight!==height+'px')el.style.maxHeight=height+'px';
  }
}

// Work in client pixels. Some glass panels use CSS zoom on small screens.
// The label itself stays at zoom 1 so the camera projection never scales twice.
export function thoughtsOverlay(find){
  const tag=document.createElement('div'),locate=document.createElement('button');
  tag.id='thoughts';locate.id='locateBot';
  tag.className=locate.className='glass';tag.hidden=locate.hidden=true;
  $('hud').append(tag,locate);locate.onclick=find;
  let previous='';
  return (list,p)=>{
    if(!p){tag.hidden=locate.hidden=true;return}
    const W=innerWidth,H=innerHeight;
    const x=(p.x+1)*W/2,y=(1-p.y)*H/2;
    const left=Math.max(0,bounds('toolbar')?.right||0,bounds('diagnostics')?.right||0)+10;
    const right=Math.min(W,bounds('inspect')?.left||W)-10;
    const top=Math.max(0,document.querySelector('header').getBoundingClientRect().bottom,
      $('toast').classList.contains('visible')?bounds('toast').bottom:0,bounds('missionStatus')?.bottom||0)+10;
    const bottom=Math.min(H,bounds('rack')?.top||H,bounds('radio')?.top||H,bounds('guide')?.top||H)-10;
    const away=p.z>1||p.z< -1||x<0||x>W||y<0||y>H;
    tag.hidden=away||!list.length;locate.hidden=!away;
    const el=away?locate:tag;
    if(el.hidden)return;
    const key=list.map(t=>t.title+' · '+(t.score??'')).join('|');
    if(!away&&key!==previous){
      previous=key;
      tag.replaceChildren(...list.map((t,i)=>{
        const row=document.createElement(i?'span':'b');
        row.textContent=t.title+(t.score===undefined?'':' · '+t.score);
        return row;
      }));
    }
    const arrow=p.z>1||p.z< -1?'⦿':x<left?'←':x>right?'→':y<top?'↑':'↓';
    if(away){
      const label=arrow+' Найти К-01';
      if(el.textContent!==label)el.textContent=label;
    }
    if(right-left<108||bottom-top<34){el.hidden=true;return}
    el.style.maxWidth=Math.min(260,right-left)+'px';
    const compact=!away&&(W<1110||x<left||x>right||y<top+65||y>bottom||bottom-top<112);
    tag.classList.toggle('compact',compact);
    if(compact)tag.dataset.arrow=arrow;
    const {width:w,height:h}=el.getBoundingClientRect();
    let bx=x-w/2,by=y-h-9;
    if(by<top){by=y+14;bx=x<(left+right)/2?x+35:x-w-35}
    if(away&&p.z>1){bx=(left+right-w)/2;by=bottom-h}
    el.style.left=clamp(bx,left,right-w)+'px';
    el.style.top=clamp(by,top,bottom-h)+'px';
  };
}

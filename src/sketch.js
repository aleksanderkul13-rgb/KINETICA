import * as T from 'three';
import {paints} from './equipment.js';

// Grid coordinates are tenths of a metre. After centring, vertices can also
// land on half steps. The *differences* must still be whole grid steps.
const width = 340, height = 250, spacing = 10, limitX = 16, limitY = 11;
const maxPoints = 32, eps = 1e-7;
const bounds = points => {
  const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
};
const turn = ([x,y],[u,v],[p,q]) => (u-x)*(q-y)-(v-y)*(p-x);

function isConvex(points) {
  // Checking successive turns alone would incorrectly accept stars.
  const n = points.length, winding = Math.sign(turn(points[0],points[1],points[2]));
  for (let i=0; i<n; i++) {
    const j = (i+1)%n;
    for (let k=0; k<n; k++) {
      if (k!==i && k!==j && winding*turn(points[i],points[j],points[k]) <= eps) return false;
    }
  }
  return true;
}

export function validateSketch(data) {
  const points = data?.points;
  if (!Array.isArray(points) || points.length < 3 || points.length > maxPoints ||
      !Number.isFinite(data.depth) || data.depth < 0.1 || data.depth > 1 ||
      data.tone!==undefined && !(typeof data.tone==='string' && Object.hasOwn(paints,data.tone))) return false;
  for (const p of points) {
    if (!Array.isArray(p) || p.length !== 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) return false;
    if (Math.abs(p[0]) > limitX/10+eps || Math.abs(p[1]) > limitY/10+eps) return false;
  }
  const [x0,y0,x1,y1] = bounds(points);
  if (Math.abs(x0+x1)>eps || Math.abs(y0+y1)>eps) return false;
  const snapped = d => Math.abs(d*10-Math.round(d*10)) < eps;
  return points.every(([x,y]) => snapped(x-x0) && snapped(y-y0)) && isConvex(points);
}

const steel = new T.MeshStandardMaterial({ vertexColors:true, metalness:0.39, roughness:0.47 });
const templates = new WeakMap();

function makeProfile(data) {
  const [a,b,x,y] = bounds(data.points);
  const size = [x-a,y-b,data.depth], points = data.points.slice();
  if (turn(points[0],points[1],points[2])<0) points.reverse();
  const cx = points.reduce((v,p) => v+p[0],0) / points.length;
  const cy = points.reduce((v,p) => v+p[1],0) / points.length;
  const z = data.depth/2, profile = [], rgb = [], vertices = [];
  const side = new T.Color(0x46525e), ridge = new T.Color(0x97a8b2);
  const trim = new T.Color(0xff7812), seam = new T.Color(0x354151);
  const face = new T.Color(0xa6b6bf);
  if (data.tone && data.tone!=='factory') { // крашеный профиль: стены и крыши базы
    const c = new T.Color(paints[data.tone][1]);
    side.copy(c).lerp(new T.Color(0x1d2731),.28); face.copy(c).lerp(new T.Color(0xcfd9df),.12);
    ridge.copy(c).lerp(new T.Color(0xffffff),.35); trim.set(data.tone==='night'?0xff7812:0xe7eeed);
  }

  function triangle(v0,v1,v2,tint) {
    profile.push(...v0,...v1,...v2);
    for (let n=0;n<3;n++) rgb.push(tint.r,tint.g,tint.b);
  }
  const ring = (scale,h) => points.map(([u,v]) => [cx+(u-cx)*scale,cy+(v-cy)*scale,h]);
  const join = (lo,hi,tint) => {
    for (let i=0;i<points.length;i++) {
      const j = (i+1)%points.length;
      triangle(lo[i],lo[j],hi[j],tint);
      triangle(lo[i],hi[j],hi[i],tint);
    }
  };
  // Scale towards an interior point, so the trim cannot cross itself on
  // narrow triangles. The full-depth hull stays independent of cosmetic bevels.
  const inset = Math.min(0.13,0.07/Math.min(size[0],size[1]));
  const bevel = Math.min(0.009,z*0.1), shoulder = z-bevel;
  const low = ring(1,-shoulder), high = ring(1,shoulder);
  join(low,high,side);
  for (const dir of [-1,1]) {
    const h = dir*z;
    for (const p of ring(1,h)) vertices.push(...p);
    const rim = ring(1-inset*0.25,h), edge = ring(1-inset,h), field = ring(1-inset*1.27,h);
    if (dir===1) {
      join(high,rim,ridge); join(rim,edge,trim); join(edge,field,seam);
    } else {
      join(rim,low,ridge); join(edge,rim,trim); join(field,edge,seam);
      field.reverse();
    }
    for(let i=1;i<points.length-1;i++) triangle(field[0],field[i],field[i+1],face);
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(profile,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  return {geometry, vertices:new Float32Array(vertices), size};
}

/** Multiple copies of the same accepted sketch reuse its GPU buffers. */
export function customModel(data) {
  if (!validateSketch(data)) throw new RangeError('Требуется выпуклый контур на сетке.');
  const key = JSON.stringify([data.points,data.depth,data.tone]);
  let template = templates.get(data);
  if (!template || template.key !== key) {
    template = {key, ...makeProfile(data)};
    templates.set(data,template);
  }
  const root = new T.Group(), mesh = new T.Mesh(template.geometry,steel);
  mesh.castShadow = mesh.receiveShadow = true;
  root.add(mesh);
  return {root,vertices:template.vertices.slice(),size:template.size.slice()};
}

export function openSketch(container, onAccept) {
  container.innerHTML = `
    Расставь вершины по краю выпуклой детали. Последняя точка соединится с первой автоматически.
    <div style="width:340px;max-width:100%;margin:auto">
      <div class="line"><span>Шаг сетки 10 см</span><b data-span></b></div>
      <canvas tabindex="0" aria-label="Контур детали. Стрелки перемещают курсор, Enter добавляет точку."
        style="display:block;width:100%;height:auto;cursor:crosshair;touch-action:none;outline:1px solid var(--line);border-radius:7px;margin:6px 0"></canvas>
      <div role="status" style="font-size:12px;min-height:20px"></div>
      <div class="line"><label for="profileThickness">Толщина</label><b data-depth></b></div>
      <input id="profileThickness" type="range" min="0.1" max="1" value="0.3" step="0.1">
      <div class="controls"><button type="button" data-undo>Убрать точку</button>
        <button type="button" data-clear>Очистить</button>
        <button type="button" data-accept class="primary">Создать</button>
      </div>
    </div>`;
  const find = selector => container.querySelector(selector);
  const canvas = find('canvas'), ctx = canvas.getContext('2d');
  const depth = find('input'), undo = find('[data-undo]'), clear = find('[data-clear]');
  const create = find('[data-accept]'), status = find('[role=status]');
  const contour = [];
  let hover = null;
  canvas.width = width*2;
  canvas.height = height*2;
  ctx.scale(2,2);
  const px = x => width/2 + x*spacing;
  const py = y => height/2 - y*spacing;
  const clamp = (x,r) => Math.min(r,Math.max(-r,Math.round(x))) || 0;
  const position = e => {
    const r = canvas.getBoundingClientRect();
    return [clamp(((e.clientX-r.left)/r.width-0.5)*width/spacing,limitX),
            clamp((0.5-(e.clientY-r.top)/r.height)*height/spacing,limitY)];
  };
  const result = () => {
    const [x0,y0,x1,y1] = bounds(contour);
    const points = contour.map(([x,y]) => [(2*x-x0-x1)/20,(2*y-y0-y1)/20]);
    return {points,depth:Number(depth.value)};
  };
  const decimal = value => value.toFixed(1).replace('.',',');
  const duplicate = ([x,y]) => contour.some(([a,b]) => a===x && b===y);
  const valid = () => contour.length>=3 && isConvex(contour);

  function draw() {
    ctx.fillStyle = '#0c141d';
    ctx.fillRect(0,0,width,height);
    for (let i=-limitX; i<=limitX; i++) {
      ctx.fillStyle = !i ? '#65798a' : i%5 ? '#1c2a38' : '#354353';
      ctx.fillRect(px(i),0,1,height);
    }
    for (let i=-limitY; i<=limitY; i++) {
      ctx.fillStyle = !i ? '#65798a' : i%5 ? '#1c2a38' : '#354353';
      ctx.fillRect(0,py(i),width,1);
    }
    const n = contour.length, good = n<3 || valid();
    const tint = good ? '#5ee1ca' : '#ff816d';
    const dot = ([x,y],r,ink) => {
      ctx.fillStyle = ink;
      ctx.beginPath(); ctx.arc(px(x),py(y),r,0,Math.PI*2); ctx.fill();
    };
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (const [x,y] of contour) ctx.lineTo(px(x),py(y));
    ctx.closePath();
    ctx.lineWidth = 2;
    ctx.fillStyle = tint+'36'; ctx.strokeStyle = tint;
    ctx.fill(); ctx.stroke();
    if (hover && !duplicate(hover) && n<maxPoints) {
      if (n) {
        ctx.beginPath();
        for (const [x,y] of [contour[n-1],hover,contour[0]]) ctx.lineTo(px(x),py(y));
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4,4]);
        ctx.strokeStyle = n<2 || isConvex([...contour,hover]) ? '#ffc192' : '#ff735f';
        ctx.stroke(); ctx.setLineDash([]);
      }
      dot(hover,3.8,'#ff934a');
    }
    contour.forEach((v,i) => { dot(v,4.2,'#0c141d'); dot(v,3.2,i===0 ? '#ff934a' : tint); });
  }

  function refresh() {
    const n = contour.length, ok = valid();
    undo.disabled = clear.disabled = !n;
    create.disabled = !ok;
    const [x0,y0,x1,y1] = bounds(contour);
    find('[data-span]').textContent = n>1 ? decimal((x1-x0)/10)+' × '+decimal((y1-y0)/10)+' м' : '';
    find('[data-depth]').textContent = decimal(Number(depth.value))+' м';
    status.style.color = n<3 ? 'var(--muted)' : ok ? 'var(--cyan)' : 'var(--hot)';
    status.textContent = n<3 ? 'Нужно хотя бы три вершины' :
      !ok ? 'Убери лишние точки или пересечения' :
      n===maxPoints ? 'Достигнут предел в 32 вершины' : 'Контур готов · вершин '+n;
    draw();
  }
  function add(p) {
    if (contour.length < maxPoints && !duplicate(p)) contour.push(p);
    refresh();
  }
  canvas.onclick = e => add(position(e));
  canvas.onpointermove = e => { hover = position(e); draw(); };
  canvas.onpointerleave = () => { hover = null; draw(); };
  canvas.oncontextmenu = e => { e.preventDefault(); contour.pop(); refresh(); };
  canvas.onkeydown = e => {
    if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Enter','Backspace'].includes(e.key)) return;
    e.preventDefault(); e.stopPropagation();
    const [x,y] = hover || [0,0];
    hover = [clamp(x+(e.key==='ArrowRight')-(e.key==='ArrowLeft'),limitX),
      clamp(y+(e.key==='ArrowUp')-(e.key==='ArrowDown'),limitY)];
    if (e.key==='Enter') add(hover);
    else if (e.key==='Backspace') { contour.pop(); refresh(); }
    else draw();
  };
  depth.oninput = refresh;
  undo.onclick = () => { contour.pop(); refresh(); };
  clear.onclick = () => { contour.length = 0; refresh(); };
  create.onclick = () => {
    if (valid() && validateSketch(result())) onAccept(result());
  };
  refresh();
}

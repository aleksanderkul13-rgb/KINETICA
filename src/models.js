import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI, TAU = 2 * PI, signs = [-1, 1];
const ink = 0x121921, rubber = 0x20262d, gun = 0x374452, steel = 0x758693;
const light = 0xb5c4ce, white = 0xe7eeed, orange = 0xfe7111, copper = 0xc74609;
const housing = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.53, metalness: 0.32 });
const bright = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.33, metalness: 0.7 });
const tyre = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0.01 });
const led = new T.MeshStandardMaterial({
  vertexColors: true, emissive: 0x16f7fc, emissiveIntensity: 2, roughness: 0.35
});
const templates = new Map();
let tags;

function texture(size, paint) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d'));
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}

// Faces are batched by finish, even if they have different paint colours.
// The only separate subassemblies are independently animated rotors.
class Parts {
  constructor() {
    this.transform = new T.Matrix4();
    this.batches = new Map();
  }
  local([x,y,z], [a,b,c], draw) {
    const saved = this.transform;
    const m = new T.Matrix4().makeRotationFromEuler(new T.Euler(a,b,c)).setPosition(x,y,z);
    this.transform = saved.clone().multiply(m);
    draw();
    this.transform = saved;
  }
  radial(n, draw) {
    for (let i=0; i<n; i++) this.local([0,0,0], [0,TAU*i/n,0], () => draw(i));
  }
  put(g, color, pos, mat=housing) {
    const geom = g.index ? g.toNonIndexed() : g;
    geom.translate(...pos).applyMatrix4(this.transform);
    const colors = new Float32Array(geom.attributes.position.count * 3);
    const rgb = new T.Color(color);
    for (let i=0; i<colors.length; i+=3) rgb.toArray(colors, i);
    geom.setAttribute('color', new T.BufferAttribute(colors,3));
    if (!this.batches.has(mat)) this.batches.set(mat, []);
    this.batches.get(mat).push(geom);
  }
  box(col, size, pos, bevel=0, mat) {
    const g = bevel ? new RoundedBoxGeometry(...size, 1, bevel) : new T.BoxGeometry(...size);
    this.put(g, col, pos, mat);
  }
  disc(col, radius, height, y, sides=32, mat, bottom=radius) {
    this.put(new T.CylinderGeometry(radius, bottom, height, sides), col, [0,y,0], mat);
  }
  ring(col, radius, thickness, y, mat, segments=48) {
    this.put(new T.TorusGeometry(radius, thickness, 6, segments).rotateX(-PI/2), col, [0,y,0], mat);
  }
  stud(x,y,z,r, mat=housing) {
    this.put(new T.CylinderGeometry(r,r,r*0.52,6), light, [x,y,z], mat);
    this.put(new T.CircleGeometry(r*0.46,6).rotateX(-PI/2), ink, [x,y+r*0.27,z], mat);
  }
  // The atlas has eight engraved nameplates. Local +Z points out of the panel.
  plate(id, width, pos) {
    tags ??= new T.MeshStandardMaterial({ vertexColors:true, map:texture(1024, paintTags), roughness:0.6 });
    const g = new T.PlaneGeometry(width,width/4);
    const uv = g.attributes.uv;
    for (let i=0;i<uv.count;i++) {
      uv.setXY(i, (uv.getX(i)*0.986+0.007+(id%2))/2, 1-(Math.floor(id/2)+0.02+(1-uv.getY(i))*0.46)/4);
    }
    this.put(g, tags.map ? 0xffffff : ink, pos, tags);
  }
  finish(name) {
    const root = new T.Group();
    root.name = name;
    for (const [mat, chunks] of this.batches) {
      const mesh = new T.Mesh(mergeGeometries(chunks),mat);
      mesh.castShadow = mat !== led && mat !== tags;
      mesh.receiveShadow = true;
      root.add(mesh);
    }
    return root;
  }
}

function paintTags(c) {
  c.fillStyle = '#131e27';
  c.fillRect(0,0,1024,1024);
  const labels = ['K / 09','BX–26','P–14','BR–18','K / G3','EV–60','HUB–2','GYRO'];
  labels.forEach((s,i) => {
    c.save();
    c.translate(i%2 * 512, Math.floor(i/2)*256);
    c.fillStyle = '#ff7610';
    c.fillRect(18,18,14,92);
    c.fillStyle = '#d9e3ea';
    c.font = 'bold 22px Consolas, monospace';
    c.fillText('K I N E T I C A', 54,40);
    c.font = '900 58px Arial, sans-serif';
    c.fillText(s, 50,103);
    for (let j=0; j<32;j++) c.fillRect(296+j*6, 24, j%5===0 ? 5 : 1+j%3,48);
    c.font = 'bold 18px Consolas, monospace';
    c.fillText('0 3 2 7 – 0'+(i+1), 296,101);
    c.restore();
  });
}

// The entire circular working surface is a single opaque map. Its tick marks
// and bolt seats stay legible at grazing angles without floating decals.
function paintDeck(c) {
  let seed = 919;
  const random = () => (seed = Math.imul(seed,1664525)+1013904223 >>> 0) / 4294967296;
  const black = '#23303b', pale = '#dce4e5', orangePaint = '#ff8019';
  function arc(radius, width, color, start=0, end=TAU) {
    c.beginPath(); c.arc(0,0,radius,start,end); c.strokeStyle = color;
    c.lineWidth = width; c.stroke();
  }
  function rect(x,y,w,h,color) { c.fillStyle=color; c.fillRect(x,y,w,h); }
  function repeat(n, draw) {
    c.save();
    for (let i=0;i<n;i++) { draw(i); c.rotate(TAU/n); }
    c.restore();
  }
  function text(s, x,y,size,color,weight=900) {
    c.fillStyle = color;
    c.font = weight+' '+size+'px Arial, sans-serif';
    c.textAlign='center'; c.fillText(s,x,y);
  }
  function screw(x,y,r) {
    c.save(); c.translate(x,y);
    arc(r-1,4,'#abb8bf');
    arc(r/2,r,black);
    arc(r*0.46,r*0.32,'#95a2ab');
    c.restore();
  }
  rect(0,0,2048,2048,'#8596a2');
  c.translate(1024,1024);
  c.rotate(-Math.PI/6);
  arc(681,376,'#788995');
  arc(963,202,black);
  arc(1010,12,'#b3c2ca');
  arc(880,24,'#41505b');
  arc(493,12,'#273540');
  arc(481,4,'#c7d2d7');
  arc(504,4,'#a4b4bf');

  // Twelve replaceable wedge plates around the central turntable.
  repeat(12,i => {
    const a=PI/12;
    arc(683,359,i%2 ? '#82929d' : '#8999a3',PI/2-a,PI/2+a);
    c.save();
    c.rotate(a);
    rect(-4,499,9,370,black);
    rect(5,502,3,358,'#adb9c4');
    for (const x of [-23,23]) {
      screw(x,526,9);
      screw(x,841,9);
    }
    c.restore();
    if (i%3===0) {
      arc(928,68,'#ed6e0a',PI/2-a+0.023,PI/2+a-0.023);
      for (let k=0;k<3;k++) {
        const x= -142 + k*142;
        c.save(); c.translate(x,Math.sqrt(937**2-x*x)); c.rotate(-x/937);
        c.beginPath(); c.moveTo(-44,15); c.lineTo(0,-29); c.lineTo(44,15);
        c.lineTo(22,15); c.lineTo(0,-7); c.lineTo(-22,15); c.closePath();
        c.fillStyle=black; c.fill(); c.restore();
      }
      text(i===0 ? 'K I N E T I C A' : '0'+(i/3+1),0,754,i===0?48:68,black);
      rect(-48,778,96,7,orangePaint);
    } else {
      c.save();
      c.rotate(-a+0.022);
      for (let j=0;j<6;j++) {
        c.beginPath(); c.moveTo(-35,894); c.lineTo(2,894);
        c.lineTo(42,968); c.lineTo(5,968); c.closePath();
        c.fillStyle=orangePaint; c.fill(); c.rotate(0.078);
      }
      c.restore();
      arc(819,11,pale,PI/2-a+0.074,PI/2+a-0.074);
      rect(-4,790,8,56,pale);
    }
  });
  arc(617,6,pale);
  arc(630,2,'#ced4d8');
  repeat(120,i => {
    const w=i%10===0?9:i%5===0?5:3, length=i%10===0?52:i%5===0?34:16;
    rect(-w/2,634,w,length,i%10===0 ? black : pale);
  });
  repeat(48,() => screw(0,989,9));
  repeat(16,() => screw(0,456,8));
  repeat(4,() => {
    rect(-3,0,6,475,'#425361');
    rect(3,0,2,475,'#acbdc5');
    rect(-10,300,20,114,orangePaint);
    rect(-75,411,150,8,pale);
    arc(368,8,pale,PI/2-0.56,PI/2+0.56);
  });
  arc(244,5,'#c2cdd1');
  arc(102,6,'#465966');
  arc(92,5,pale);
  // Fine grit and shallow scratches break up large uninterrupted reflections.
  const image = c.getImageData(0,0,2048,2048), pixels = image.data;
  for (let i=0;i<pixels.length;i+=4) {
    const d = (random()-0.5)*27;
    pixels[i]+=d; pixels[i+1]+=d; pixels[i+2]+=d;
  }
  c.putImageData(image,0,0);
  for (let i=0;i<4400;i++) {
    c.save();
    c.translate(random()*2100-1050, random()*2100-1050);
    c.rotate(TAU*random());
    rect(0,0,1+random()*2,random()**3*60, i%2 ? '#101e2d30' : '#dee7ee44');
    c.restore();
  }
}

function deck(p) {
  p.disc(ink,2.93,0.28,-0.013,96);
  p.disc(steel,2.96,0.055,-0.1525,96,housing,2.88);
  p.disc(gun,3,0.056,0.124,96,housing,2.97);
  p.put(new T.CylinderGeometry(2.94,3,0.028,96,1,true),light,[0,0.166,0],bright);
  const paint = new T.MeshStandardMaterial({
    map:texture(2048,paintDeck), vertexColors:true, roughness:0.67, metalness:0.22
  });
  p.put(new T.CircleGeometry(2.94,96).rotateX(-PI/2),paint.map?0xffffff:steel,[0,0.18,0],paint);
  p.radial(24,i=>{
    p.box(gun,[0.675,0.182,0.046],[0,-0.018,2.933],0.014);
    if (i%3===0) {
      p.box(ink,[0.56,0.1,0.025],[0,-0.013,2.957],0.011);
      p.box(white,[0.46,0.034,0.016],[0,-0.012,2.977],0,led);
    } else {
      p.box(ink,[0.46,0.12,0.022],[0,-0.011,2.953]);
      for(let j=0;j<8;j++) p.box(steel,[0.019,0.118,0.024],[(j-3.5)*0.055,-0.011,2.969]);
    }
    for(const s of signs) p.box(i%3===0?light:orange,[0.046,0.182,0.052],[s*0.295,-0.018,2.95]);
  });
}

function base(p) {
  p.disc(gun,1.1,0.09,-0.315,64);
  p.disc(steel,0.9,0.1,-0.22,64,housing,1.01);
  p.disc(ink,0.84,0.12,-0.11,64);
  p.disc(orange,0.84,0.042,-0.074,64);
  p.disc(gun,0.53,0.14,0.02,64,housing,0.78);
  p.disc(steel,0.48,0.052,0.116,64,bright);
  p.ring(ink,0.404,0.032,0.15);
  p.put(new T.SphereGeometry(0.4,32,12,0,TAU,0,PI/2).scale(1,0.55,1),light,[0,0.14,0],bright);
  p.radial(12,() => {
    p.stud(0,-0.262,1.045,0.033);
    p.box(gun,[0.12,0.14,0.065],[0,-0.11,0.843],0.009);
  });
}

function crate(p) {
  p.box(copper,[0.826,0.84,0.826],[0,0,0],0.045);
  // Four recessed orange access doors, with lifting handles and a label.
  p.radial(4,i=>{
    p.box(orange,[0.73,0.709,0.056],[0,0,0.406],0.022);
    for (const s of signs) {
      p.box(gun,[0.74,0.047,0.045],[0,0.374*s,0.422]);
      p.box(copper,[0.056,0.58,0.015],[s*0.302,0,0.436]);
      p.box(orange,[0.028,0.515,0.01],[s*0.302,0,0.444]);
      p.box(white,[0.046,0.212,0.004],[s*0.225,-0.191,0.435]);
      p.box(ink,[0.065,0.096,0.02],[s*0.152,0.205,0.437]);
      p.box(gun,[0.2,0.14,0.2],[0.35,s*0.38,0.35],0.025);
      p.box(steel,[0.144,0.043,0.036],[0.322,s*0.38,0.426]);
    }
    p.box(gun,[0.291,0.061,0.026],[0,0.204,0.436],0.008);
    p.box(light,[0.24,0.023,0.009],[0,0.209,0.444]);
    p.box(ink,[0.102,0.636,0.102],[0.391,0,0.391],0.017);
    p.box(steel,[0.049,0.53,0.012],[0.399,0,0.444]);
    if (i%2===0) {
      p.plate(0,0.454,[0,-0.029,0.436]);
      for(let j=0;j<4;j++) p.box(copper,[0.24,0.014,0.012],[0,-0.142-j*0.03,0.436]);
    } else {
      for (const s of signs) {
        p.box(ink,[0.052,0.179,0.006],[s*0.089,-0.038,0.436]);
        for (const k of signs) {
          p.local([s*0.089+k*0.032,0.043,0.436],[0,0,-k*PI/4],()=>{
            p.box(ink,[0.042,0.115,0.006],[0,0,0]);
          });
        }
      }
      p.box(ink,[0.338,0.025,0.006],[0,-0.18,0.436]);
    }
  });
  for (const s of signs) {
    p.box(orange,[0.725,0.044,0.725],[0,0.42*s,0],0.018);
    for(let j=0; j<5; j++) p.box(copper,[0.532,0.014,0.032],[0,0.442*s,(j-2)*0.111]);
  }
}

function beam(p) {
  p.box(gun,[2.57,0.191,0.075],[0,0,0]);
  for (const s of signs) {
    p.box(light,[2.6,0.0365,0.34],[0,0.10325*s,0],0.008);
    p.box(orange,[0.14,0.205,0.331],[s*1.225,0,0],0.009);
    p.box(steel,[0.04,0.176,0.337],[s*1.279,0,0]);
    p.local([0,0,0],[0,s>0 ? 0 : PI,0],()=>{
      p.box(ink,[0.498,0.174,0.042],[0,0,0.103]);
      p.plate(1,0.474,[0,0,0.125]);
      for(let j=0; j<9; j++) p.stud((j-4)*0.3,0.1215,0.109,0.013);
      p.local([0,0,0],[PI,0,0],()=>{
        for(let j=0; j<9; j++) p.stud((j-4)*0.3,0.1215,0.109,0.013);
      });
    });
  }
  for (let j=-4; j<=4; j++) {
    if (j===0) continue;
    p.box(steel,[0.032,0.176,0.293],[j*0.277,0,0]);
    p.local([j*0.277-Math.sign(j)*0.138,0,0],[0,0,Math.sign(j)*(j%2 ? 0.965 : -0.965)],()=>{
      p.box(steel,[0.035,0.309,0.231],[0,0,0]);
    });
  }
}

function panel(p) {
  p.box(gun,[2,0.135,1.4],[0,0,0],0.026);
  for (const s of signs) {
    p.local([0,-0.00567*s,0],[s>0?0:PI,0,0],()=>{
      p.box(steel,[1.887,0.023,1.284],[0,0.0685,0],0.009);
      p.local([0,0.08,0],[-PI/2,0,0],()=>{
        p.plate(2,0.45,[0,-0.45,0.001]);
      });
      for (const side of signs) {
        p.box(gun,[0.026,0.008,1.26],[0.664*side,0.077,0]);
        p.box(light,[0.009,0.008,1.26],[0.683*side,0.077,0]);
        for(let i=0;i<5;i++) p.box(gun,[0.125,0.008,0.031],[0.795*side,0.077,(i-2)*0.075]);
        for (const end of signs) {
          p.box(orange,[0.185,0.016,0.14],[0.839*side,0.074,end*0.55],0.005);
          p.stud(0.838*side,0.08,0.55*end,0.021);
          p.stud(0.601*side,0.08,0.559*end,0.016);
          p.box(light,[0.225,0.005,0.015],[side*0.475,0.079,end*0.429]);
        }
      }
    });
  }
}

function pillar(p) {
  p.box(gun,[0.298,1.78,0.298],[0,0,0],0.017);
  for (const s of signs) {
    p.box(gun,[0.4,0.093,0.4],[0,0.8535*s,0],0.013);
    p.box(orange,[0.373,0.127,0.373],[0,0.746*s,0],0.015);
    p.box(ink,[0.363,0.045,0.363],[0,0.658*s,0],0.005);
  }
  p.radial(4,()=>{
    p.box(steel,[0.075,1.322,0.075],[0.136,0,0.136],0.006);
    p.box(light,[0.155,1.256,0.024],[0,0,0.153],0.008);
    p.box(gun,[0.077,0.957,0.011],[0,0,0.167]);
    p.local([0,0,0],[0,0,PI/2],()=> p.plate(3,0.45,[0,0,0.174]));
    for (const s of signs) {
      for(let j=0;j<3;j++) p.box(ink,[0.069,0.019,0.018],[0,(0.334+j*0.04)*s,0.17]);
      p.box(steel,[0.195,0.055,0.013],[0,0.582*s,0.169]);
    }
  });
}

function wheel(p) {
  // Cross section revolved about local Y and then mounted on the X axle.
  const profile = [
    [0.291,-0.138],[0.314,-0.164],[0.385,-0.17],[0.431,-0.166],[0.475,-0.14],
    [0.5,-0.105],[0.505,-0.077],[0.505,0.077],[0.5,0.105],[0.475,0.14],
    [0.431,0.166],[0.385,0.17],[0.314,0.164],[0.291,0.138]
  ];
  p.local([0,0,0],[0,0,-PI/2],()=>{
    p.put(new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),48),rubber,[0,0,0],tyre);
    p.disc(gun,0.31,0.301,0,48);
    p.disc(ink,0.132,0.318,0);
    p.radial(36,()=>{
      for(const s of signs) {
        p.local([0,0.053*s,0.4977],[0,0,s*0.34],()=>{
          p.box(0x282f36,[0.048,0.097,0.04],[0,0,0],0,tyre);
        });
      }
    });
    for (const s of signs) {
      p.local([0,0,0],[s<0?PI:0,0,0],()=>{
        p.ring(gun,0.432,0.0045,0.166,tyre);
        p.ring(ink,0.353,0.0045,0.166,tyre);
        p.ring(light,0.295,0.015,0.147);
        p.ring(orange,0.267,0.009,0.151);
        p.disc(steel,0.143,0.021,0.155);
        p.disc(orange,0.076,0.006,0.166,10);
        p.disc(gun,0.045,0.004,0.168,6);
        p.radial(6, i=>{
          p.box(steel,[0.07,0.016,0.125],[0,0.157,0.203]);
          p.stud(0,0.165,0.113,0.012);
          if (i===0) p.box(white,[0.058,0.003,0.073],[0,0.166,0.201]);
        });
      });
    }
  });
}

function gyro(p) {
  for (const s of signs) {
    p.box(gun,[0.616,0.084,0.616],[0,s*0.26,0],0.019);
    p.disc(steel,0.221,0.023,s*0.22,40);
    p.disc(ink,0.097,0.054,s*0.201);
  }
  p.radial(4,()=>{
    p.box(steel,[0.076,0.565,0.076],[0.252,0,0.252],0.014);
    p.box(orange,[0.083,0.317,0.083],[0.252,0,0.252],0.011);
    p.box(ink,[0.052,0.24,0.015],[0.252,0,0.295]);
    p.box(white,[0.016,0.176,0.011],[0.252,0,0.303],0,led);
    p.plate(4,0.265,[0,-0.26,0.31]);
    p.box(white,[0.252,0.014,0.007],[0,0.267,0.306],0,led);
    p.stud(0.252,0.301,0.252,0.018);
  });
  p.disc(ink,0.195,0.015,0.297,40);
  p.ring(white,0.143,0.007,0.303,led);
  p.disc(steel,0.113,0.017,0.298,32);
  p.disc(steel,0.195,0.011,-0.3045,40);
  p.put(new T.SphereGeometry(0.105,18,12),white,[0,0,0],led);
  const rotor = new Parts();
  rotor.local([0,0,0],[0.83,0,0.28],()=>{
    rotor.ring(orange,0.236,0.023,0);
    rotor.ring(light,0.216,0.009,0,bright);
    for (const s of signs) rotor.box(gun,[0.048,0.047,0.079],[0,0,s*0.204],0.008);
    rotor.local([0,0,0],[0,0,PI/2],()=>{
      rotor.ring(light,0.171,0.019,0,bright);
      rotor.ring(white,0.188,0.006,0,led);
      rotor.disc(steel,0.059,0.277,0,16,bright);
    });
  });
  return rotor.finish('rotor');
}

function motor(p) {
  p.box(gun,[.6,.062,.6],[0,-.549,0],.014);
  for(const s of signs){
    p.box(steel,[.43,.235,.09],[0,-.407,s*.155],.01);
    p.box(orange,[.35,.034,.095],[0,-.442,s*.155],.004);
    for (const k of signs)p.stud(.24*s,-.506,.24*k,.032);
  }
  p.box(orange,[0.426,0.061,0.6],[0,-0.2695,0],0.014);
  for (const s of signs) {
    p.box(gun,[0.08,0.139,0.334],[s*0.15,-0.209,0],0.009);
    p.box(steel,[0.219,0.057,0.082],[0,0.259,s*0.091],0.006);
    p.local([0,0,0],[0,s<0?PI:0,0],()=>{
      p.box(gun,[0.277,0.106,0.044],[0,0,0.252],0.01);
      p.plate(5,0.25,[0,0,0.275]);
      p.box(white,[0.076,0.012,0.006],[0,0.043,0.274],0,led);
    });
  }
  p.box(orange,[0.275,0.099,0.227],[0,0.25,0],0.018);
  p.local([0,0,0],[0,0,-PI/2],()=>{
    p.disc(gun,0.206,0.408,0,40);
    p.radial(20,()=> p.box(steel,[0.019,0.291,0.05],[0,0,0.226]));
    for (const s of signs) {
      p.local([0,0,0],[s<0?PI:0,0,0],()=>{
        p.disc(orange,0.254,0.086,0.178,40);
        p.disc(gun,0.232,0.024,0.23,40);
        p.ring(light,0.195,0.009,0.242,bright);
        p.disc(steel,0.108,0.036,0.242,32);
        p.radial(8,()=> p.stud(0,0.245,0.159,0.016));
      });
    }
  });
  const rotor = new Parts();
  rotor.local([0,0,0],[0,0,-PI/2],()=>{
    rotor.disc(light,0.067,0.6,0,12,bright);
    for(const s of signs) rotor.box(orange,[0.028,0.037,0.026],[0,0.281*s,0.068]);
  });
  return rotor.finish('rotor');
}

const builders = {deck,base,crate,panel,beam,pillar,wheel,gyro,motor};
/** Returns a fresh hierarchy sharing immutable geometry, textures and materials. */
export function makeModel(type) {
  if (!Object.hasOwn(builders,type)) throw new RangeError('Unknown model: '+type);
  if (!templates.has(type)) {
    const p = new Parts();
    const rotor = builders[type](p);
    const model = p.finish(type);
    if (rotor) model.add(rotor);
    templates.set(type,model);
  }
  return templates.get(type).clone();
}

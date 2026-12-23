import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {racks,rackTravel} from './mechanics.js';
import {createEffects} from './robotEffects.js';

// Model units are metres. Each group is pivoted at its upper joint, in the
// same coordinate frame as the corresponding body in the ragdoll.
export function buildModel() {
  const shell = 0xe7ebeb, trim = 0x929fa5, safety = 0xff630d;
  const steel = 0x63707b, black = 0x161e26, dark = 0x2e3944, chrome = 0xb5c4c9;
  const finish = [
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.39, metalness: 0.19 }),
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.64 }),
    new T.MeshBasicMaterial({ color: 0x5dfff8 })
  ];
  const root = new T.Group(), parts = [];
  root.name = 'K-01';
  const geometry = new Map();
  const moving=[];
  const brass=0xf5b548, copper=0xd67a36;
  function pivot(name, parent, x, y, z, size, offset, mass, limits) {
    const node = new T.Group();
    node.position.set(x, y, z);
    node.name = name;
    parent.add(node);
    parts.push({ node, anchor: node.position.clone(), size, offset, mass, limits });
    geometry.set(node, [[], [], []]);
    return node;
  }
  function add(node, shape, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const finishId = color === null ? 2 : [steel, black, dark, chrome,brass,copper].includes(color) ? 1 : 0;
    if (finishId !== 2) {
      const tint = new T.Color(color);
      const colors = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < colors.length; i += 3) tint.toArray(colors, i);
      g.setAttribute('color', new T.BufferAttribute(colors, 3));
    }
    geometry.get(node)[finishId].push(g);
  }
  function box(node, color, x, y, z, w, h, d, r = 0, ...rotation) {
    const g = r ? new RoundedBoxGeometry(w, h, d, r >= .046 ? 2 : 1, r) : new T.BoxGeometry(w, h, d);
    add(node, g, color, x, y, z, ...rotation);
  }
  function cyl(node, color, x, y, z, r, h, axis = 'y', segments = 16) {
    add(node, new T.CylinderGeometry(r, r, h, segments), color, x, y, z,
      axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? Math.PI / 2 : 0);
  }
  // Separate enamel panels expose the frame underneath when their bolts shear.
  function panel(node,normal){
    const cover=new T.Object3D();
    geometry.set(cover,[[],[],[]]);
    node.add(cover);
    const part=parts.find(p=>p.node===node);
    part.cover=cover;
    part.outward=new T.Vector3(...normal).normalize();
    return cover;
  }
  function hinge(node, side, r, w) {
    const x = side * w * .5;
    cyl(node, dark, 0, 0, 0, r, w, 'x');
    // Narrow retaining bands, leaving room for the articulated guards.
    for(const n of [-1,1]){
      cyl(node,black,n*w*.388,0,0,r+.003,.022,'x');
      cyl(node,steel,n*w*.388,0,0,r+.004,.008,'x');
    }
    cyl(node, steel, x, 0, 0, r * .8, .018, 'x');
    cyl(node, black, x + side * .01, 0, 0, r * .59, .014, 'x');
    cyl(node, chrome, x + side * .017, 0, 0, r * .35, .012, 'x', 6);
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      cyl(node,i===0?safety:chrome,x+side*.012,r*.698*Math.sin(a),r*.698*Math.cos(a),r*.056,.015,'x',6);
    }
  }
  // The barrel and the guide belong to the parent. The toothed pinion
  // turns with the child. Only the piston carriage and coil change length.
  function rack(node,s,x){
    const spec=racks[node.name], {span,radius:r,sign}=spec;
    const base=node.parent, y=node.position.y, z=-sign*r;
    const link=parts.find(p=>p.node===node);
    const rail=x*s, outer=rail+s*.016, rod=rail+s*.006;
    const flex=new T.Object3D(),coil=new T.Object3D();
    for(const obj of [flex,coil]){
      base.add(obj);geometry.set(obj,[[],[],[]]);
    }
    const cap=y+span*.71,seat=y+span*.26;
    box(base,dark,rail*.86,y+span*.8,z,.076,.087,.089,.012);
    cyl(base,chrome,rail,y+span*.79,z,.033,span*.33);
    cyl(base,dark,rail,y+span*.805,z,.035,span*.22);
    for(const d of [.7,.89])cyl(base,safety,rail,y+span*d,z,.036,.014);
    cyl(base,chrome,rod,(cap+seat)/2,z,.014,cap-seat);
    cyl(base,steel,rail,y+.042,z,.023,.079);
    cyl(base,black,rail,y+.085,z,.027,.014);
    cyl(flex,chrome,rod,-.067,z,.013,.142);
    cyl(flex,black,rod,0,z,.037,.023);
    cyl(flex,brass,rod,.011,z,.034,.008);
    const helix=[];
    for(let i=0;i<=98;i++){
      const a=i*Math.PI/7;
      helix.push(new T.Vector3(.026*Math.sin(a),.12*i/98,.026*Math.cos(a)));
    }
    add(coil,new T.TubeGeometry(new T.CatmullRomCurve3(helix),98,.0055,6,false),brass,0,0,0);
    coil.position.set(rod,cap,z);
    // Outer drive wheel and contrasting register mark.
    cyl(node,steel,rail,0,0,r,.024,'x',24);
    for(let i=0;i<14;i++){
      const a=i*Math.PI/7;
      box(node,chrome,rail,r*Math.cos(a),r*Math.sin(a),.019,.011,.011,0,a);
    }
    cyl(node,black,outer,0,0,r*.78,.014,'x');
    cyl(node,brass,outer+s*.008,0,0,r*.48,.009,'x',6);
    cyl(node,dark,outer+s*.014,0,0,r*.26,.006,'x',6);
    box(node,safety,outer+s*.009,r*.58,0,.01,r*.34,.009);
    moving.push(()=>{
      flex.visible=coil.visible=!!link.joint;
      const displacement=rackTravel(node.quaternion,spec);
      flex.position.y=seat+displacement;
      coil.position.y=flex.position.y+.014;
      coil.scale.y=Math.max(.08,(cap-coil.position.y)/.12);
    });
  }
  // Four three-link fingers and an opposing two-link thumb share one draw
  // call per hand. Picking any segment still resolves to the forearm body.
  function gripper(fore, s) {
    const fingers = new T.Object3D();
    fingers.position.y = -.462;
    fore.add(fingers);
    geometry.set(fingers, [[], [], []]);
    cyl(fingers, black, 0, 0, 0, .018, .035, 'z', 10);
    cyl(fingers, chrome, 0, 0, 0, .009, .037, 'z', 8);
    box(fingers, steel, 0, -.024, 0, .033, .035, .032, .005);
    box(fingers, black, -s * .016, -.026, 0, .012, .032, .031, .004);
    box(fingers, safety, s * .017, -.018, 0, .005, .008, .028);
    const pieces = geometry.get(fingers).flat();
    geometry.delete(fingers);
    const links = new T.InstancedMesh(mergeGeometries(pieces), finish[1], 14);
    pieces.forEach(g => g.dispose());
    links.castShadow = links.receiveShadow = true;
    links.instanceMatrix.setUsage(T.DynamicDrawUsage);
    links.boundingSphere = new T.Sphere(new T.Vector3(), .19);
    fingers.add(links);

    const frame = new T.Matrix4(), step = new T.Matrix4(), scale = new T.Vector3();
    const lengths = [.80, .97, 1, .91];
    let index, previous;
    // Scale only the mesh, never the frame inherited by the next knuckle.
    function segment(length, curl, width = 1) {
      frame.multiply(step.makeRotationZ(-s * curl));
      links.setMatrixAt(index++, step.copy(frame).scale(scale.set(width, length / .042, width)));
      frame.multiply(step.makeTranslation(0, -length, 0));
    }
    fingers.setGrip = value => {
      const grip = T.MathUtils.clamp(value, 0, 1);
      if (grip === previous) return;
      previous = grip;
      index = 0;
      for (let i = 0; i < 4; i++) {
        const n = lengths[i], spread = i - 1.5;
        const curl = grip + (.15 - i * .10) * grip * (1 - grip);
        frame.makeTranslation(s * .006, -.004, spread * .043);
        frame.multiply(step.makeRotationX(-spread * .062 * (1 - grip)));
        segment(.043 * n, .055 + .505 * curl);
        segment(.035 * n, .08 + .86 * curl);
        segment(.027 * n, .08 + .68 * curl);
      }
      // Roll the thumb across the palm as the knuckles close.
      frame.makeTranslation(-s * .046, .056, .073);
      frame.multiply(step.makeRotationX(-.42 + grip * 1.14));
      segment(.053, .65 + .49 * grip, 1.27);
      segment(.044, -.32 - .57 * grip, 1.15);
      links.instanceMatrix.needsUpdate = true;
      links.boundingBox = null;
    };
    fingers.setGrip(0);
    return fingers;
  }
  // Housing profiles in millimetres. Each horizontal section specifies
  // height, full width, front and rear Z, chamfer, and optional lateral shift.
  function housing(node, color, ...sections) {
    const rings = sections.map(([y,w,f,b,r,x=0])=>{
      const l=x-w/2, h=x+w/2;
      return [[l+r,y,f],[h-r,y,f],[h,y,f-r],[h,y,b+r],
        [h-r,y,b],[l+r,y,b],[l,y,b+r],[l,y,f-r]];
    });
    const pos=[];
    for(let i=1;i<rings.length;i++){
      const lo=rings[i-1],hi=rings[i];
      for(let a=0;a<8;a++){
        const b=(a+1)%8;
        pos.push(...lo[a],...lo[b],...hi[a],...hi[a],...lo[b],...hi[b]);
      }
    }
    const base=rings[0],top=rings.at(-1);
    for(let i=1;i<7;i++) pos.push(...base[0],...base[i+1],...base[i],...top[0],...top[i],...top[i+1]);
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new T.BufferAttribute(new Float32Array(pos.length/3*2),2));
    g.computeVertexNormals();
    add(node,g.scale(.001,.001,.001),color,0,0,0);
  }
  // Bevelled shield in the XY plane. Front surface at z, mirrored by side.
  function shield(node,color,side,z,depth,points,edge=3) {
    const outline=new T.Shape(points.map(([x,y])=>new T.Vector2(side*x,y)));
    const shape=new T.ExtrudeGeometry(outline,{depth:depth-2*edge,bevelEnabled:edge>0,
      bevelSize:edge,bevelThickness:edge,bevelSegments:1});
    add(node,shape.scale(.001,.001,.001),color,0,0,(z-depth+edge)*.001);
  }
  function badge(node,x,y,z,scale=1) {
    // Split K stencil echoes the hangar insignia.
    for(const points of [[[-29,-22],[-13,22],[-3,22],[-19,-22]],
      [[-13,-22],[-5,1],[14,22],[29,22],[7,0],[20,-22],[5,-22],[-2,-8],[-7,-22]]])
      shield(node,shell,1,z,2,points.map(([u,v])=>[x+u*scale,y+v*scale]),0);
  }
  const pelvis = pivot('Таз', root, 0, 0, 0, [.45, .22, .30], [0, .04, 0], 11);
  housing(pelvis,dark,[-55,345,99,-111,48],[18,459,149,-151,60],[121,455,138,-144,59],[149,381,107,-112,47]);
  cyl(pelvis,steel,0,.151,0,.146,.032);
  const buckle=panel(pelvis,[0,0,1]);
  shield(buckle,shell,1,170,76,[[-143,92],[143,92],[129,37],[74,-40],[-74,-40],[-129,37]],7);
  shield(buckle,black,1,175,10,[[-86,75],[86,75],[55,17],[-55,17]]);
  box(buckle,steel,0,.046,.179,.088,.034,.01);
  box(buckle,safety,0,.046,.186,.062,.015,.006);
  box(pelvis,steel,0,.036,-.142,.25,.105,.055,.019);
  box(pelvis,black,0,.036,-.171,.18,.056,.012);
  for(let j=-2;j<=2;j++)box(pelvis,safety,.028*j,.036,-.179,.013,.041,.005,0,0,0,-.38);
  const chest = pivot('Корпус', pelvis, 0, .155, 0, [.575, .536, .498], [0, .313, -.033], 26, [-.35, .67]);
  cyl(chest,black,0,.078,0,.136,.208);
  for(let i=0;i<4;i++){
    const y=20+i*44,w=244+i*22;
    housing(chest,i===3?dark:steel,[y,w,142,-108,53],[y+18,w+12,158,-122,56],[y+32,w+8,149,-116,54]);
  }
  housing(chest,dark,[161,344,126,-104,56],[245,457,173,-153,62],
    [431,573,183,-177,76],[527,560,144,-149,68],[573,350,112,-113,53]);
  // Rear service pack, with a louvred heat exchanger and twin supply lines.
  housing(chest,black,[121,262,-137,-216,29],[204,389,-85,-260,44],
    [496,388,-116,-259,37],[565,313,-99,-210,36]);
  housing(chest,steel,[179,262,-202,-249,20],[235,318,-201,-279,24],
    [471,318,-201,-279,24],[522,266,-201,-249,20]);
  box(chest,black,0,.35,-.28,.258,.225,.022,.01);
  for(let i=0;i<7;i++)box(chest,steel,0,.26+i*.03,-.292,.228,.012,.034,0,.36);
  box(chest,null,0,.508,-.266,.138,.014,.014);
  for(let j=-1;j<=1;j++){
    cyl(chest,steel,.052*j,.174,-.237,.021,.022,'z',10);
    cyl(chest,j===0?safety:black,.052*j,.174,-.25,.014,.009,'z',8);
  }
  // The illuminated hub stays attached to the frame when the breastplate breaks off.
  housing(chest,steel,[205,258,188,108,32],[322,436,205,98,36],[488,484,186,101,32]);
  cyl(chest,black,0,.415,.194,.112,.065,'z',12);
  cyl(chest,steel,0,.415,.226,.094,.023,'z',32);
  cyl(chest,black,0,.415,.239,.081,.013,'z',32);
  cyl(chest,null,0,.415,.246,.066,.007,'z',32);
  cyl(chest,dark,0,.415,.25,.052,.009,'z',24);
  cyl(chest,black,0,.415,.255,.041,.008,'z',12);
  badge(chest,0,415,260,1.08);
  const breast=panel(chest,[0,.14,1]);
  shield(breast,trim,1,176,77,[[-260,527],[-166,567],[166,567],[260,527],[207,492],[-207,492]]);
  for(const s of [-1,1]){
    const hose=[new T.Vector3(s*.207,.219,-.115),new T.Vector3(s*.257,.272,-.183),
      new T.Vector3(s*.259,.466,-.175),new T.Vector3(s*.19,.539,-.184)];
    add(chest,new T.TubeGeometry(new T.CatmullRomCurve3(hose),16,.017,8,false),black,0,0,0);
    for(const y of [.29,.435])cyl(chest,brass,s*.258,y,-.18,.024,.021,'y',8);
    housing(chest,safety,[215,52,-159,-219,12,s*195],[252,72,-130,-262,19,s*197],
      [495,72,-134,-262,19,s*197],[536,48,-141,-222,15,s*184]);
    for(const y of [.284,.443])cyl(chest,black,s*.197,y,-.264,.011,.01,'z',6);
    box(chest,shell,s*.2,.36,-.263,.043,.071,.008);
    box(chest,dark,s*.2,.36,-.269,.029,.035,.006);
    cyl(chest,chrome,s*.162,.119,-.027,.028,.243);
    cyl(chest,dark,s*.162,.13,-.027,.047,.132);
    cyl(chest,safety,s*.162,.079,-.027,.048,.02);
    // Separate floating ribs expose the gaps between the shell and the frame.
    shield(chest,shell,s,216,94,[[53,209],[96,202],[189,223],[217,265],[116,242],[81,246]],5);
    shield(chest,trim,s,221,90,[[76,265],[111,257],[228,286],[249,331],[112,311]],5);
    shield(chest,black,s,226,61,[[102,327],[249,361],[278,418],[120,400]],5);
    for(let i=0;i<5;i++)box(chest,steel,s*(.133+i*.027),.362+i*.006,.227,.013,.041,.012,0,0,0,-s*.35);
    shield(breast,shell,s,232,133,[[18,538],[172,564],[260,548],[307,501],
      [283,443],[114,411],[96,465],[65,498],[18,510]],8);
    shield(breast,safety,s,235,32,[[117,413],[282,445],[272,423],[115,393]],2);
    shield(breast,trim,s,237,10,[[214,549],[257,541],[292,503],[276,474],[263,475]],2);
    for(const [x,y] of [[85,524],[269,494]])cyl(breast,dark,s*x*.001,y*.001,.235,.009,.015,'z',6);
  }
  for(let i=0;i<3;i++)box(breast,dark,-.132-i*.031,.484+i*.005,.233,.018,.056,.006,0,0,0,-.46);
  // Raised 01 fleet number.
  shield(breast,dark,1,235,5,[[127,458],[119,466],[119,507],[127,515],[154,515],[162,507],[162,466],[154,458]],0);
  box(breast,shell,.1405,.4865,.236,.018,.035,.004);
  shield(breast,dark,1,235,5,[[174,496],[174,506],[187,515],[199,515],[199,458],[186,458],[186,503]],0);
  shield(chest,safety,1,219,66,[[-59,294],[59,294],[43,206],[-43,206]],5);
  for(const s of [-1,1])box(chest,black,s*.019,.25,.219,.013,.055,.009);
  cyl(chest,black,0,.582,0,.134,.048);
  cyl(chest,chrome,0,.62,0,.086,.083);
  cyl(chest,dark,0,.621,0,.097,.012);
  const head = pivot('Голова', chest, 0, .647, 0, [.38, .344, .4], [0, .16, .022], 6, [-.46, .63]);
  box(head, dark, 0, .141, .016, .314, .304, .32, .052);
  const helmet=panel(head,[0,1,.1]);
  // K-01's rounded helmet sits over a separate, recessed optical cassette.
  box(helmet,shell,0,.26,.013,.35,.155,.368,.052);
  box(helmet,trim,0,.31,-.02,.105,.061,.282,.018);
  box(helmet,safety,0,.339,-.003,.038,.006,.229);
  box(helmet,trim,0,.224,.178,.317,.025,.058,.011);
  box(head,steel,0,.147,-.142,.226,.103,.042,.018);
  box(head,black,0,.148,-.164,.184,.068,.022,.01);
  for(let i=0;i<6;i++)box(head,steel,-.067+.027*i,.148,-.177,.008,.041,.01);
  box(head,black,0,.164,.136,.351,.129,.163,.036);
  box(head,steel,0,.168,.206,.307,.095,.028,.013);
  box(head,black,0,.168,.213,.294,.083,.023,.011);
  box(head,null,0,.169,.225,.129,.011,.005);
  box(head,shell,0,.055,.139,.211,.09,.08,.019,-.19);
  for(let i=-2;i<=2;i++)box(head,black,i*.026,.049,.18,.012,.037,.01,0,-.19);
  for(const s of [-1,1]){
    const x=s*.092;
    cyl(head,steel,x,.169,.223,.037,.012,'z',24);
    cyl(head,black,x,.169,.23,.031,.007,'z',24);
    cyl(head,null,x,.169,.234,.023,.004,'z',24);
    cyl(head,dark,x,.169,.236,.014,.004,'z');
    cyl(head,null,x-.003,.173,.238,.006,.003,'z');
    box(head,steel,s*.043,.079,.185,.049,.009,.006);
    cyl(head,steel,s*.085,.054,.18,.006,.01,'z',6);
    box(helmet,safety,s*.121,.265,.196,.035,.014,.009,.003);
    box(helmet,dark,s*.171,.264,-.043,.014,.043,.12,.006);
    for(let i=0;i<4;i++)box(helmet,chrome,s*.179,.264,-.083+i*.026,.008,.029,.009,0,.25);
    cyl(head,black,s*.162,.156,.005,.089,.056,'x',24);
    cyl(head,steel,s*.188,.156,.005,.079,.014,'x',24);
    cyl(head,safety,s*.198,.156,.005,.069,.015,'x',24);
    cyl(head,dark,s*.205,.156,.005,.046,.014,'x',12);
    cyl(head,chrome,s*.214,.156,.005,.03,.008,'x',12);
    cyl(head,black,s*.218,.156,.005,.021,.006,'x');
    cyl(head,null,s*.222,.156,.005,.012,.004,'x');
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2+.785;
      cyl(head,black,s*.206,.156+.057*Math.cos(a),.005+.057*Math.sin(a),.006,.005,'x',6);
    }
  }
  const eye = new T.Object3D();
  eye.position.set(0, .17, .269);
  head.add(eye);
  const sides = [-1, 1].map(s => {
    const upper = pivot('Плечо', chest, s * .415, .46, 0, [.219, .434, .253], [0, -.117, 0], 4.8);
    hinge(upper, s, .11, .23);
    cyl(upper, black, 0, -.197, 0, .077, .266);
    const pad=panel(upper,[s,1,0]);
    housing(pad,black,[-68,184,121,-123,32,s*29],[-29,235,156,-155,44,s*23],[68,218,139,-141,36,s*11]);
    housing(pad,safety,[-34,246,163,-159,43,s*22],[63,255,164,-159,44,s*16],
      [125,238,126,-128,35,s*8],[147,156,88,-84,26,-s*5]);
    for(const n of [-1,1]){
      for(let j=0;j<3;j++)box(pad,black,s*(.064-j*.032),.019,n*.163,.016,.063,.008,0,0,0,-s*.4);
      cyl(pad,chrome,-s*.046,.018,n*.163,.01,.011,'z',6);
    }
    housing(upper,shell,[-164,48,59,-65,15,s*101],[-112,81,104,-103,21,s*111],
      [-43,86,125,-122,23,s*111],[16,73,93,-91,21,s*116]);
    cyl(upper,steel,s*.155,-.061,0,.056,.011,'x',12);
    cyl(upper,black,s*.162,-.061,0,.044,.009,'x',16);
    cyl(upper,chrome,s*.168,-.061,0,.028,.007,'x',6);
    box(upper,dark,s*.172,-.061,0,.006,.008,.036);
    cyl(upper, steel, 0, -.226, 0, .089, .124);
    cyl(upper, chrome, s * .072, -.252, -.068, .025, .213);
    box(upper, dark, 0, -.243, .077, .097, .182, .058, .015);
    for(let i=0;i<4;i++)box(upper,steel,0,-.196-i*.029,.106,.067,.011,.012,0,-.23);
    for(const y of [-.178,-.273])cyl(upper,black,0,y,0,.091,.012);
    cyl(upper,chrome,0,-.242,0,.09,.009);
    const fore = pivot('Предплечье', upper, 0, -.392, 0, [.193, .616, .22], [0, -.261, 0], 4.3, [-2.4, .02]);
    hinge(fore, s, .092, .19);
    cyl(fore, dark, 0, -.205, 0, .097, .255);
    const cuff=panel(fore,[s,.18,.5]);
    housing(cuff,shell,[-293,144,92,-61,32,s*17],[-256,174,113,-79,38,s*22],
      [-119,207,129,-91,42,s*24],[-68,150,108,-65,34,s*34]);
    shield(cuff,steel,s,135,45,[[14,-135],[40,-97],[70,-119],[67,-219],[42,-257],[18,-237]],4);
    shield(cuff,black,s,139,10,[[31,-146],[47,-126],[56,-137],[52,-209],[36,-226]],2);
    box(cuff,safety,s*.044,-.154,.14,.015,.033,.005);
    for(let i=0;i<3;i++)box(cuff,dark,s*(.126-i*.004),-.142-i*.028,.012,.014,.012,.106,0,.32,0,-s*.15);
    box(fore, steel, 0, -.181, -.082, .143, .198, .049, .019);
    for (let j = 0; j < 3; j++) box(fore, black, 0, -.146 - j * .038, -.108, .08, .016, .01);
    cyl(fore, safety, 0, -.302, 0, .101, .049);
    cyl(fore, black, 0, -.359, 0, .074, .076);
    box(fore, dark, 0, -.422, 0, .109, .098, .18, .018);
    box(fore, black, -s * .052, -.425, -.009, .023, .079, .145, .01);
    box(fore, shell, s * .052, -.423, 0, .032, .079, .16, .011);
    box(fore, safety, s * .069, -.437, 0, .006, .012, .12, .002);
    const fingers = gripper(fore, s);
    const thigh = pivot('Бедро', pelvis, s * .156, 0, 0, [.212, .459, .236], [0, -.193, 0], 8.4);
    hinge(thigh, s, .113, .211);
    housing(thigh,dark,[-374,150,84,-81,35],[-315,185,109,-101,42],
      [-138,191,113,-110,42],[-57,149,84,-80,32]);
    // Rear actuator bed and the keyed socket above each knee.
    housing(thigh,steel,[-277,112,-51,-117,21],[-226,144,-56,-132,25],[-114,149,-67,-122,21]);
    box(thigh,black,0,-.19,-.126,.083,.122,.016,.006,-.04);
    for(const n of [-1,1]){
      cyl(thigh,chrome,n*.043,-.277,-.108,.014,.186);
      cyl(thigh,black,n*.043,-.256,-.108,.021,.022);
      cyl(thigh,copper,n*.043,-.264,-.108,.022,.008);
      cyl(thigh,steel,n*.043,-.352,-.071,.029,.105,'z',10);
    }
    cyl(thigh,steel,0,-.181,-.137,.031,.013,'z',12);
    cyl(thigh,black,0,-.181,-.144,.022,.008,'z',6);
    box(thigh,safety,0,-.181,-.149,.021,.005,.006,0,0,0,-.64);
    const guard=panel(thigh,[s,.22,1]);
    housing(guard,shell,[-328,146,119,-32,31,s*4],[-281,192,145,-52,39,s*12],
      [-123,227,144,-64,42,s*22],[-86,193,118,-32,36,s*24]);
    shield(guard,safety,s,149,51,[[-67,-253],[54,-253],[87,-211],[86,-264],[52,-291],[-48,-291]],3);
    shield(guard,trim,s,149,24,[[-37,-140],[58,-140],[58,-151],[-37,-151]],1);
    for(let i=0;i<8;i++)box(guard,dark,s*(.037-i*.008),-.174,.145,i%3===0?.005:.003,.019,.005);
    for(const n of [-1,1])cyl(guard,dark,.017*s+n*.059,-.127,.143,.009,.012,'z',6);
    housing(guard,steel,[-277,25,53,-15,8,s*104],[-202,42,93,-33,12,s*119],
      [-124,40,67,-32,12,s*122]);
    for(let i=0;i<3;i++)box(guard,black,s*.14,-.158-i*.022,.022,.009,.01,.065,0,.3);
    cyl(thigh, chrome, s * .047, -.333, -.07, .033, .196);
    cyl(thigh, steel, -s * .051, -.299, -.066, .035, .237);
    const shin = pivot('Голень', thigh, 0, -.47, 0, [.222, .482, .26], [0, -.176, .015], 6.7, [-.03, 2.45]);
    hinge(shin, s, .118, .232);
    housing(shin,steel,[-93,109,134,42,26],[-23,181,156,46,36],[47,182,154,47,38],[81,121,112,43,24]);
    shield(shin,dark,1,162,20,[[-54,29],[54,29],[52,-9],[29,-45],[-29,-45],[-52,-9]],4);
    box(shin,safety,0,.012,.166,.076,.013,.008);
    cyl(shin,dark,0,-.229,0,.087,.358);
    const plate=panel(shin,[s*.3,.1,1]);
    housing(plate,shell,[-353,122,98,-12,28],[-303,154,126,-38,37],
      [-166,205,144,-50,42],[-101,193,131,-49,36],[-83,146,104,-15,29]);
    shield(plate,steel,1,148,65,[[-38,-128],[38,-128],[23,-286],[0,-323],[-23,-286]],4);
    shield(plate,black,1,152,14,[[-29,-144],[29,-144],[18,-260],[0,-278],[-18,-260]],2);
    for(let j=0;j<4;j++)box(plate,steel,0,-.163-j*.025,.154,.049-.004*j,.009,.009,0,.29);
    for(const n of [-1,1])cyl(plate,black,n*.067,-.124,.137,.008,.009,'z',6);
    cyl(shin, safety, 0, -.351, .004, .096, .042);
    for (const n of [-1, 1]) {
      cyl(shin, chrome, n * .062, -.248, -.081, .024, .349);
      cyl(shin, steel, n * .062, -.185, -.081, .036, .168);
      cyl(shin,black,n*.062,-.265,-.081,.038,.023);
      cyl(shin,copper,n*.062,-.267,-.081,.039,.008);
    }
    const foot = pivot('Стопа', shin, 0, -.47, 0, [.245, .179, .38], [0, -.075, .057], 3.8, [-1, .61]);
    hinge(foot, s, .09, .187);
    housing(foot,dark,[-124,221,222,-112,34],[-65,233,208,-122,41],[-13,184,110,-94,32]);
    box(foot,steel,0,-.074,-.119,.137,.049,.014,.005);
    box(foot,safety,0,-.074,-.127,.09,.014,.008);
    housing(foot,black,[-154,252,260,-131,35],[-114,260,264,-133,41],[-101,236,237,-126,38]);
    for(let i=0;i<7;i++){
      const z=-.098+i*.054;
      for(const n of [-1,1])box(foot,dark,n*.061,-.157,z,.112,.02,.034,0,0,n*.14);
      box(foot,steel,s*(i===0||i===6?.119:.129),-.133,z,.012,.021,.029,0,0,0,s*.14);
    }
    const boot=panel(foot,[0,.5,1]);
    housing(boot,shell,[-112,239,252,56,39],[-71,240,249,61,41],
      [-34,205,199,66,34],[-17,167,137,72,23]);
    box(boot,safety,0,-.089,.251,.129,.021,.008);
    for(let j=0;j<3;j++)box(boot,dark,0,-.02-j*.006,.124+j*.022,.105+j*.012,.013,.011,0,.25);
    rack(fore,s,.142);
    rack(shin,s,.149);
    rack(foot,s,.13);
    return { s, upper, fore, thigh, shin, foot, fingers };
  });
  const effects=createEffects(root,parts);
  // Two halves stay on their respective sides of the broken bearing.
  for(const p of parts.slice(1)){
    const stubs=[];
    for(const child of [true,false]){
      const stub=new T.Object3D();
      if(p.node.name==='Стопа')stub.scale.y=.62;
      geometry.set(stub,[[],[],[]]);
      (child?p.node:p.node.parent).add(stub);
      if(!child)stub.position.copy(p.anchor);
      const sign=(child?1:-1)*(p.offset[1]>0?-1:1);
      if(p.node.name==='Плечо')stub.rotation.z=Math.sign(p.anchor.x)*Math.PI/2;
      for(let j=-1;j<=1;j++){
        const x=j*.033, y=sign*(.155+.033*j);
        const start=new T.Vector3(x,sign*.028,0);
        const end=new T.Vector3(x+j*.024,y,.046*j);
        const mid=new T.Vector3(x-.03,sign*.092,.034);
        add(stub,new T.TubeGeometry(new T.CatmullRomCurve3([start,mid,end]),9,.011,7,false),
          j<0?black:j===0?0xcf4026:0x16888b,0,0,0);
        const tip=end.clone().sub(mid).normalize().multiplyScalar(.024).add(end);
        add(stub,new T.TubeGeometry(new T.LineCurve3(end,tip),2,.006,6,false),brass,0,0,0);
      }
      cyl(stub,black,0,0,0,.066,.059);
      cyl(stub,steel,0,sign*.031,0,.055,.013);
      cyl(stub,dark,0,sign*.042,0,.044,.014);
      stubs.push(stub);
    }
    moving.push(()=>{for(const stub of stubs)stub.visible=!p.joint});
  }
  // Bake mechanical details into at most three draw calls per link.
  for (const [node, groups] of geometry) groups.forEach((list, i) => {
    if (!list.length) return;
    const part=parts.find(p=>p.node===node||p.cover===node);
    const material=part?.cover===node&&i===0?finish[i].clone():finish[i];
    if(part?.cover===node&&i===0)part.paint=material;
    if(part&&i===2)part.lamps=material.clone();
    const mesh = new T.Mesh(mergeGeometries(list), i===2?part.lamps:material);
    // Three's raycaster also visits children of hidden release hardware.
    mesh.raycast=function(ray,hits){
      if(node.visible)T.Mesh.prototype.raycast.call(this,ray,hits);
    };
    mesh.castShadow = mesh.receiveShadow = i !== 2;
    node.add(mesh);
    list.forEach(g => g.dispose());
  });
  function dispose() {
    effects.dispose();
    parts.forEach(p=>{p.paint?.dispose();p.lamps?.dispose()});
    root.traverse(node => {
      if (node.isInstancedMesh) node.dispose();
      node.geometry?.dispose();
    });
    finish.forEach(m => m.dispose());
    root.removeFromParent();
  }
  function updateMechanics(){
    for(const p of parts)if(p.lamps){
      p.lamps.color.copy(finish[2].color);
      if(p.loose||p.health.strain>=1)p.lamps.color.setHex(0x1b2b30);
      else if(p.health.wear>.45&&finish[2].color.g>.5)p.lamps.color.setHex(0xff5e29);
    }
    for(const update of moving)update();
    effects.update();
  }
  return { root, pelvis, chest, head, sides, parts, eye, light: finish[2], dispose,updateMechanics,
    burst:effects.burst,clearEffects:effects.clear,stepEffects:effects.step };
}

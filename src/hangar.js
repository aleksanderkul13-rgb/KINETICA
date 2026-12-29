import * as T from 'three';

const pi = Math.PI;

function paint(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// Seeded aggregate grain. Two scales keep brushed metal and concrete distinct.
function grain(c, w, h) {
  let seed = 951;
  const noise = paint(256, 256, (n, size) => {
    const img = n.createImageData(size, size);
    for (let i = 0; i < img.data.length; i += 4) {
      seed = Math.imul(1664525, seed) + 1013904223 | 0;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = seed >>> 24;
      img.data[i + 3] = 255;
    }
    n.putImageData(img, 0, 0);
  });
  c.save();
  c.resetTransform();
  c.globalCompositeOperation = 'overlay';
  c.globalAlpha = 0.13;
  c.fillStyle = c.createPattern(noise.image, 'repeat');
  c.fillRect(0, 0, w, h);
  c.globalAlpha = 0.06;
  c.drawImage(noise.image, 0, 0, w, h);
  c.globalAlpha = 0.08;
  c.drawImage(noise.image, 0, 0, w, h * 5);
  c.restore();
  noise.dispose();
}

// Paint in world metres. Floor markings share one texture and one pickable mesh.
function floorMap(c, size) {
  const px = size / 28;
  c.scale(px, px);
  c.translate(14, 14);
  c.fillStyle = '#242d36';
  c.fillRect(-14, -14, 28, 28);
  for (let z = -14; z < 14; z += 2) {
    for (let x = -14; x < 14; x += 2) {
      const shade = Math.round(97 + 4 * Math.cos(8 * x + 7 * z));
      c.fillStyle = 'rgb(' + [shade, shade + 9, shade + 19] + ')';
      c.fillRect(x + 0.009, z + 0.009, 1.982, 1.982);
      c.lineWidth = 0.012;
      c.strokeStyle = '#89939c';
      c.strokeRect(x + 0.024, z + 0.024, 1.952, 1.952);
      for (const ox of [0.09, 1.91]) for (const oz of [0.09, 1.91]) {
        c.fillStyle = '#3d4752';
        c.beginPath();
        c.arc(x + ox, z + oz, 0.023, 0, 2 * pi);
        c.fill();
      }
    }
  }
  const light = '#d5dfdf', orange = '#ff862d';
  function ring(r, a, b, weight, tint) {
    c.beginPath();
    c.arc(0, 0, r, a, b);
    c.lineWidth = weight;
    c.strokeStyle = tint;
    c.stroke();
  }
  c.fillStyle = '#444f59';
  c.beginPath();
  c.arc(0, 0, 3.13, 0, 2 * pi);
  c.fill();
  ring(3.13, 0, pi * 2, 0.03, '#343c46');
  ring(3.35, 0, pi * 2, 0.028, light);
  for (let k = 0; k < 4; k++) {
    c.rotate(pi / 2);
    ring(3.46, 0.05, 0.38, 0.105, orange);
    ring(3.46, 1.19, 1.52, 0.105, orange);
    ring(3.46, 0.42, 1.15, 0.045, light);
    c.fillStyle = light;
    for (let j = 0; j < 36; j++) {
      c.save();
      c.rotate(j * pi / 72);
      c.fillRect(-0.012, -3.72, 0.024, j % 3 ? 0.066 : 0.14);
      c.restore();
    }
    c.fillRect(-0.018, -5.73, 0.036, 1.56);
    c.beginPath();
    c.moveTo(-0.12, -4.08);
    c.lineTo(0.12, -4.08);
    c.lineTo(0, -3.85);
    c.fill();
    for (const dir of [-1, 1]) {
      c.fillRect(dir * 4.65 - 0.031, -13.6, 0.062, 8.6);
      c.fillStyle = orange;
      c.fillRect(dir * 4.8 - 0.018, -13.6, 0.036, 8.6);
      c.fillRect(dir * 4.65 - 0.064, -4.71, 0.128, 0.82);
      c.fillStyle = light;
    }
    // Grating, service strip, floor measurements.
    c.fillStyle = '#394451';
    c.fillRect(-12, -11.9, 24, 0.44);
    c.fillStyle = '#182431';
    for (let i = 0; i < 300; i++) c.fillRect(-12 + i * 0.08, -11.84, 0.042, 0.32);
    c.fillStyle = '#c1cbd2';
    for (let i = -10; i <= 10; i++) {
      c.fillRect(i, -11.39, 0.04, i % 2 ? 0.1 : 0.24);
    }
    // Contact darkening under the catwalk and soft pools of light from the service lamps.
    const ao = c.createLinearGradient(0, -14, 0, -10.6);
    ao.addColorStop(0, '#0f1723ed');
    ao.addColorStop(0.48, '#0f192963');
    ao.addColorStop(1, '#0e172400');
    c.fillStyle = ao;
    c.fillRect(-14, -14, 28, 3.4);
    for (const x of [-10.2, -3.9, 3.9, 10.2]) {
      const shine = c.createRadialGradient(x, -13, 0, x, -13, 2.8);
      shine.addColorStop(0, '#b1e6ff55');
      shine.addColorStop(1, '#b1e6ff00');
      c.fillStyle = shine;
      c.fillRect(x - 3, -14, 6, 4);
    }
  }
  grain(c, size, size);
}

function sectionMap(id) {
  return paint(512, 512, (c, w) => {
    const fade = c.createLinearGradient(0, 0, 0, w);
    fade.addColorStop(0, '#26303d');
    fade.addColorStop(0.32, '#687582');
    fade.addColorStop(0.79, '#58616c');
    fade.addColorStop(1, '#252d37');
    c.fillStyle = fade;
    c.fillRect(0, 0, w, w);
    c.textAlign = 'center';
    c.fillStyle = '#e2e8e9';
    c.font = '900 317px Arial, sans-serif';
    c.fillText('0' + id, 249, 373, 421);
    c.fillStyle = '#ff8b38';
    c.fillRect(88, 98, 70, 19);
    c.fillStyle = '#ccdce3';
    c.font = 'bold 25px Arial, sans-serif';
    c.fillText('S E C T O R     /     K T', 282, 117);
    for (const x of [18, 494]) {
      for (const y of [26, 256, 484]) {
        c.fillStyle = '#283643';
        c.fillRect(x, y, 4, 4);
      }
    }
    grain(c, w, w);
  });
}

function windowMap(c, w, h) {
  const light = c.createLinearGradient(0, 0, 0, h);
  light.addColorStop(0, '#b8d5ef');
  light.addColorStop(0.46, '#effaff');
  light.addColorStop(0.82, '#a3c6de');
  light.addColorStop(1, '#43617c');
  c.fillStyle = light;
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#4661812b';
  for (let i = 0; i < 16; i++) c.fillRect(i * w / 16, 0, 3, h);
  grain(c, w, h);
}

function lightHangar(scene) {
  scene.background = new T.Color(0x7794ad);
  scene.fog = new T.Fog(0x7994ae, 7, 47);
  const hemi = new T.HemisphereLight(0xe4f3ff, 0x918579, .82);
  const rim = new T.DirectionalLight(0xc0e5ff, 1.02);
  rim.position.set(-5, 6, -8);
  const key = new T.DirectionalLight(0xfff4e3, 2.5);
  key.position.set(10, 12, -4);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -14, right: 14, bottom: -14, top: 14, near: 0.1, far: 39 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.018;
  key.shadow.bias = -0.00022;
  key.shadow.radius = 2;
  scene.add(hemi, rim, key);
  // Ночью свет из окон гаснет до сумерек, видно всё равно остаётся.
  const day = { hemi: new T.Color(0xe4f3ff), key: new T.Color(0xfff4e3), sky: new T.Color(0x7794ad), fog: new T.Color(0x7994ae) };
  const dark = { hemi: new T.Color(0x7f9ce0), key: new T.Color(0x9db8ff), sky: new T.Color(0x141f33), fog: new T.Color(0x1c2a42) };
  let shown = 1;
  return (light, sun) => {
    if (Math.abs(light - shown) < .002) return;
    shown = light;
    hemi.intensity = .56 + .26 * light; rim.intensity = .32 + .7 * light; key.intensity = .42 + 2.08 * light;
    hemi.color.lerpColors(dark.hemi, day.hemi, light); key.color.lerpColors(dark.key, day.key, light);
    scene.background.lerpColors(dark.sky, day.sky, light); scene.fog.color.lerpColors(dark.fog, day.fog, light);
    scene.environmentIntensity = .24 + .24 * light;
  };
}

export function createHangar(scene) {
  const dusk = lightHangar(scene);
  const floor = new T.Mesh(
    new T.PlaneGeometry(28, 28),
    new T.MeshStandardMaterial({ map: paint(2048, 2048, floorMap), color:0xb1b5b9, roughness: 0.69, metalness: 0.15 })
  );
  floor.rotation.x = -pi / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Batch all opaque static geometry by material and shape, independent of room side.
  const room = new T.Group();
  room.name = 'Hangar';
  const boxGeo = new T.BoxGeometry();
  const tubeGeo = new T.CylinderGeometry(0.5, 0.5, 1, 12);
  const batches = new Map();
  const transform = new T.Object3D();
  const side = new T.Matrix4();
  function instance(geometry, material, x, y, z, w, h, d, angle) {
    const id = material.id + '/' + geometry.id;
    if (!batches.has(id)) batches.set(id, { geometry, material, matrices: [] });
    transform.position.set(x, y, z);
    transform.scale.set(w, h, d);
    transform.rotation.z = angle || 0;
    transform.updateMatrix();
    batches.get(id).matrices.push(transform.matrix.clone().premultiply(side));
  }
  const box = (...args) => instance(boxGeo, ...args);
  const pipe = (mat, x, y, z, d, h, a) => instance(tubeGeo, mat, x, y, z, d, h, d, a);
  const metal = (color, roughness = 0.61, metalness = 0.46) =>
    new T.MeshStandardMaterial({ color, roughness, metalness });
  const glow = (color) => new T.MeshBasicMaterial({ color, toneMapped: false });
  const concrete = metal(0x596573, 0.9, 0.07);
  const steel = metal(0x374453);
  const deep = metal(0x1b2531);
  const black = metal(0x101822, 0.92, 0.1);
  const silver = metal(0x8c9daa, 0.42, 0.68);
  const amber = metal(0xff882f, 0.55, 0.23);
  const lamp = glow(0xecfcff), teal = glow(0x3ef6ef);
  const glass = new T.MeshBasicMaterial({ map: paint(128, 256, windowMap), toneMapped: false });

  function column(x) {
    box(deep, x, 5.5, -13.68, 0.54, 11, 0.64);
    for (const dx of [-0.29, 0.29]) box(steel, x + dx, 5.5, -13.39, 0.11, 11, 0.18);
    box(steel, x, 0.76, -13.46, 0.89, 1.52, 0.65);
    box(deep, x, 0.13, -13.46, 0.98, 0.26, 0.84);
    box(amber, x, 1.34, -13.12, 0.88, 0.16, 0.05);
    box(black, x, 2.58, -13.32, 0.26, 1.82, 0.17);
    box(lamp, x, 2.58, -13.225, 0.106, 1.48, 0.05);
  }

  function gantry() {
    box(black, 0, 3.96, -13.53, 27.6, 0.26, 1.07);
    box(steel, 0, 4, -12.98, 27.6, 0.2, 0.09);
    box(silver, 0, 4.08, -12.92, 27.6, 0.03, 0.05);
    for (let i = -13; i <= 13; i++) {
      box(deep, i, 4.53, -13.01, 0.055, 0.93, 0.064);
      if (i % 2 === 0) box(steel, i, 3.64, -13.55, 0.12, 0.48, 0.88);
    }
    box(amber, 0, 5, -13.02, 26.3, 0.067, 0.068);
    box(steel, 0, 4.55, -13.02, 26.3, 0.046, 0.054);
    for (const x of [-10.2, -3.9, 3.9, 10.2]) {
      box(deep, x, 3.81, -13.26, 2.55, 0.15, 0.41);
      box(lamp, x, 3.75, -13.26, 2.42, 0.082, 0.31);
    }
  }

  function door() {
    box(black, 0, 1.91, -13.77, 6.46, 3.82, 0.32);
    for (const dir of [-1, 1]) {
      box(steel, dir * 1.38, 1.65, -13.55, 2.71, 3.3, 0.09);
      box(deep, dir * 2.99, 1.75, -13.52, 0.37, 3.5, 0.43);
      box(silver, dir * 2.83, 1.75, -13.28, 0.067, 3.5, 0.054);
      box(amber, dir * 0.08, 1.65, -13.49, 0.06, 3.3, 0.02);
      for (let i = 0; i < 4; i++) {
        box(deep, dir * 1.43, 0.46 + i * 0.81, -13.5, 2.49, 0.74, 0.07);
        box(steel, dir * 1.43, 0.46 + i * 0.81, -13.46, 2.34, 0.61, 0.04);
      }
      box(black, dir * 0.88, 1.9, -13.38, 1.14, 0.3, 0.135);
      box(teal, dir * 0.88, 1.93, -13.303, 1.02, 0.047, 0.04);
      box(amber, dir * 3.04, 0.66, -13.29, 0.19, 1.32, 0.14);
    }
    box(steel, 0, 3.51, -13.5, 6.43, 0.38, 0.51);
    box(teal, 0, 3.49, -13.23, 1.13, 0.066, 0.07);
  }

  for (let i = 0; i < 4; i++) {
    side.makeRotationY(i * pi / 2);
    box(black, 0, 5.5, -14.1, 28, 11, 0.2);
    for (let n = -7; n < 7; n++) {
      const x = n * 2 + 1;
      box(concrete, x, 2, -13.97, 1.977, 3.9, 0.048);
      box(steel, x, 4.67, -13.97, 1.97, 1.28, 0.1);
      box(glass, x, 7.13, -13.94, 1.91, 3.47, 0.043);
      box(steel, x, 9.91, -13.96, 1.96, 2.07, 0.078);
      box(deep, x + 1, 7.09, -13.82, 0.116, 3.77, 0.24);
    }
    for (const y of [5.36, 7.39, 8.94]) box(deep, 0, y, -13.78, 28, 0.14, 0.28);
    box(deep, 0, 0.28, -13.86, 28, 0.56, 0.19);
    box(steel, 0, 0.61, -13.88, 28, 0.052, 0.16);
    for (const x of [-13.48, -7, -3.56, 3.56, 7, 13.48]) column(x);
    const panel = new T.MeshStandardMaterial({ map: sectionMap(i + 1), roughness: 0.82 });
    box(panel, -10.22, 1.99, -13.826, 3.62, 3.61, 0.17);
    box(amber, -12.4, 2.04, -13.81, 0.42, 3.59, 0.19);
    for (const x of [-5.3, 5.3]) {
      box(deep, x, 2.05, -13.84, 2.83, 3.49, 0.22);
      box(black, x, 2.29, -13.66, 2.48, 1.86, 0.15);
      for (let j = 0; j < 9; j++) box(steel, x, 1.48 + 0.2 * j, -13.53, 2.37, 0.103, 0.16);
      box(steel, x, 0.91, -13.63, 2.48, 0.67, 0.29);
      box(teal, x, 0.98, -13.47, 0.24, 0.06, 0.045);
    }
    // Utility pipes and clamps.
    box(steel, 10.22, 1.98, -13.91, 5.52, 3.8, 0.16);
    for (let j = 0; j < 4; j++) {
      const y = 0.78 + j * 0.45;
      pipe(j === 2 ? amber : silver, 10.22, y, -13.57, 0.26, 5.73, pi / 2);
      for (const x of [8.14, 10.22, 12.26]) pipe(deep, x, y, -13.57, 0.32, 0.12, pi / 2);
    }
    for (const x of [7.95, 10.22, 12.45]) {
      box(steel, x, 3.01, -13.59, 2.03, 0.82, 0.55);
      box(deep, x, 3.01, -13.28, 1.76, 0.54, 0.13);
    }
    door();
    gantry();
  }
  side.identity();
  box(steel, 0, 11.07, 0, 28, 0.14, 28);
  for (let j = -12; j <= 12; j += 4) {
    box(deep, 0, 10.45, j, 28, 0.76, 0.2);
    box(steel, 0, 10.07, j, 28, 0.13, 0.53);
    box(deep, j, 10.69, 0, 0.22, 0.54, 28);
    for (const x of [-9, -3, 3, 9]) {
      box(deep, x, 10.06, j, 3.96, 0.19, 0.71);
      box(lamp, x, 9.94, j, 3.63, 0.063, 0.48);
    }
  }
  for (const { geometry, material, matrices } of batches.values()) {
    const mesh = new T.InstancedMesh(geometry, material, matrices.length);
    matrices.forEach((m, n) => mesh.setMatrixAt(n, m));
    room.add(mesh);
  }
  scene.add(room);
  return { floor, dusk };
}

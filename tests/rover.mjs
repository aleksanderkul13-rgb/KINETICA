import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { V, Q, v, q, createWorld, addBody, makeLink, updateDrive } from '../src/physics.js';
import { buildRover } from '../src/rover.js';

await R.init();
const world = createWorld(), objects = [], links = [];
function spawn(type, pos, rot, options) {
  const obj = Object.assign(addBody(world, type, pos, rot, options.mass), options);
  objects.push(obj);
  return obj;
}
function connect(...args) {
  const link = makeLink(world, ...args);
  links.push(link);
  return link;
}
const { frame, left, right } = buildRover(spawn, connect, new V(3, 0, -4));
assert.equal(objects.length, 9);
assert.equal(links.length, 8);
assert.equal(links.filter(l => l.drive).length, 4);
assert.equal(frame.type, 'panel');
assert.equal(left.length, 2);
assert.equal(right.length, 2);
const b = frame.body;
function run(leftRPM, rightRPM, frames) {
  for (const motor of left) motor.rpm = leftRPM;
  for (const motor of right) motor.rpm = rightRPM;
  for (const link of links) if (link.drive) updateDrive(link);
  for (let i = 0; i < frames; i++) world.step();
  assert(Math.abs(b.translation().y - 1.18) < .04);
}
run(0, 0, 300);
assert(Math.abs(b.translation().z + 4) < .12);
run(75, 75, 120);
assert(b.translation().z > 0 && b.linvel().z > 3);
assert(Math.abs(b.translation().x - 3) < .1);
run(0, 0, 300);
assert(v(b.linvel()).length() < .08);
const turnBack = b.translation().z;
run(-75, -75, 120);
assert(b.translation().z < turnBack - 4 && b.linvel().z < -3);
run(0, 0, 300);
assert(v(b.linvel()).length() < .08);
run(-160, 160, 60);
run(0, 0, 180);
assert(new V(0, 0, 1).applyQuaternion(b.rotation()).x > .48);

// Recreate the turned vehicle with the same ordinary world-space transforms
// and joint positions used by a saved construction.
const next = createWorld();
const parts = new Map(objects.map(o => [o, addBody(next, o.type, v(o.body.translation()),
  q(o.body.rotation()), o.mass)]));
for (const link of links) {
  const { a, b, kind, axis } = link;
  const anchor = v(link.joints[0].anchor1()).applyQuaternion(a.body.rotation()).add(a.body.translation());
  const restored = makeLink(next, parts.get(a), parts.get(b), kind, anchor, axis);
  if (restored.drive) {
    restored.drive.rpm = 75;
    updateDrive(restored);
  }
}
const chassis = parts.get(frame).body;
const origin = v(chassis.translation());
const forward = new V(0, 0, 1).applyQuaternion(chassis.rotation());
for (let i = 0; i < 120; i++) next.step();
assert(v(chassis.translation()).sub(origin).dot(forward) > 4);
assert(Math.abs(chassis.translation().y - 1.18) < .04);
world.free();
next.free();
console.log('Rover OK: idle, forward, braking, reverse, differential turn, restored joints');

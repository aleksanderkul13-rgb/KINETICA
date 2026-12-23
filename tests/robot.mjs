import assert from 'node:assert/strict';
import R from '@dimforge/rapier3d-compat';
import { Scene, Box3 } from 'three';
import { createRobot } from '../src/robot.js';
import { V, Q, createWorld, dt, addBody, bearing, applyGyro, defaultSettings, tilt } from '../src/physics.js';

await R.init();
const scene = new Scene();
const world = createWorld();
const start = new V(0, .01, 0);
const robot = createRobot({ world, scene, position: start });
const pelvis = robot.body;
const handles = robot.bodies.map(b => b.handle);
const joints = [];
world.impulseJoints.forEach(j => joints.push(j));
assert.equal(handles.length,13);
assert.equal(joints.length,12);
assert(robot.bodies.every(b => b.isDynamic() && b.numColliders()===1));
const nodes=[];
robot.root.traverse(n=>{if(n.isGroup&&n!==robot.root)nodes.push(n)});
assert.equal(nodes.length,13);
function verifyLinks(){
  assert.deepEqual(robot.bodies.map(b=>b.handle),handles);
  assert(joints.every(j=>j.isValid()));
  for(const node of nodes){
    const b=robot.bodyFor(node);
    assert(node.getWorldPosition(new V()).distanceTo(b.translation())<.0001);
    assert(node.getWorldQuaternion(new Q()).angleTo(new Q().copy(b.rotation()).normalize())<.002);
  }
}
let table;
const settings = defaultSettings();
function run(frames, move, viewYaw) {
  const states = new Set();
  for (let i = 0; i < frames; i++) {
    if (table) applyGyro(table.body, settings);
    robot.step(dt, move, viewYaw);
    world.step();
    robot.sync();
    states.add(robot.state);
    assert(robot.eye.matrixWorld.elements.every(Number.isFinite));
    assert.equal(robot.body, pelvis);
    verifyLinks();
  }
  return states;
}

run(120);
assert(robot.feet().distanceTo(start) < .02);
assert.equal(robot.balance.contacts,2);
assert(Math.abs(robot.mass-99)<.001);
const bounds = new Box3().setFromObject(robot.root, true);
assert(Math.abs(bounds.min.y) < .01 && bounds.max.y > 2.2);
robot.push(new V(1, 0, 0), 2.5);
assert(run(90).has('Балансировка'));
assert(robot.feet().x > .25 && robot.feet().x < 1.5);
assert.equal(robot.state, 'Равновесие');
assert(robot.balance.steps>=1);
robot.push(new V(1, 0, 0), 5.2);
assert.equal(robot.bodies.length, 13);
assert.equal(world.impulseJoints.len(), 12);
assert(Math.abs(robot.bodies.reduce((sum, b) => sum + b.mass(), 0) - robot.mass) < .001);
const recovery = run(360);
assert(recovery.has('Падение') && recovery.has('Подъём'));
assert(!robot.fallen);
assert.equal(world.impulseJoints.len(), 12);

robot.setPower(false);
run(210);
assert(!robot.powered && robot.body.translation().y < .8);
assert(!robot.jump());
robot.setPower(true);
assert(run(180).has('Подъём'));
assert(robot.body.translation().y > 1);
robot.setPower(false);
run(8);
robot.reset(start, Math.PI / 2);
run(90, new V(0, 0, -1), Math.PI / 2);
assert(robot.powered && !robot.fallen);
assert(robot.feet().z < -2 && robot.balance.steps>=3);
assert(robot.eye.getWorldDirection(new V()).x > .93);

const base = addBody(world, 'base', new V(0, .36, 0), new Q(), 500, true);
table = addBody(world, 'deck', new V(0, .72, 0));
bearing(world, base, table);
robot.reset(new V(0, .91, 0));
run(180);
assert(tilt(table) < .5 && Math.abs(robot.feet().y - .9) < .015);
const crate = addBody(world, 'crate', new V(2, 1.36, 0));
settings.stabilizer = false;
run(200);
assert(tilt(table) > 10 && robot.state === 'Балансировка');
settings.stabilizer = true;
run(150);
assert(tilt(table) < 5 && !robot.fallen);
world.removeRigidBody(crate.body);
for (const angle of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
  robot.reset(new V(0, .92, 0));
  run(90);
  robot.push(new V(Math.sin(angle), .04, Math.cos(angle)), 5.2);
  assert(run(360).has('Подъём'));
  assert(!robot.fallen);
}
robot.reset(new V(0, .01, 4), Math.PI);
run(120);
assert(robot.jump(new V(0, 0, -1)));
assert(!robot.jump());
assert(run(30).has('В воздухе'));
assert(!robot.jump() && robot.feet().y > 1.15);
run(90);
assert(!robot.fallen && robot.feet().y > .6 && robot.feet().z < 2.5);
robot.setPower(false);
robot.dispose();
assert.equal(world.bodies.len(), 2);
assert.equal(scene.children.length, 0);
world.free();
console.log('K-01 OK: balance, impulse, ragdoll, power, reset, walking, deck, recovery, jump, disposal');

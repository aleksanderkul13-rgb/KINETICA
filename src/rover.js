import { V, Q } from './physics.js';

// Facing +Z, the driver's left is +X. Both axles point along +X, so the
// same positive rpm on both sides drives forward. No special vehicle bodies.
export function buildRover(spawn, connect, origin) {
  const at = (x, y, z) => new V(x, y, z).add(origin);
  const axle = .535, mount = axle + .58;
  const frame = spawn('panel', at(0, mount + .08, 0), new Q(), { mass: 28 });
  const left = [], right = [];
  for (const side of [1, -1]) {
    for (const z of [.57, -.57]) {
      // Invert the foot of the motor so that it bolts to the panel above.
      const upsideDown = new Q().setFromAxisAngle(new V(1, 0, 0), Math.PI);
      const motor = spawn('motor', at(side * .74, axle, z), upsideDown, {
        mass: 15, active: true, rpm: 0
      });
      const wheel = spawn('wheel', at(side * 1.21, axle, z), new Q(), { mass: 12 });
      connect(frame, motor, 'weld', at(side * .74, mount, z), 'x');
      connect(motor, wheel, 'hinge', at(side * 1.04, axle, z), 'x');
      (side > 0 ? left : right).push(motor);
    }
  }
  return { frame, left, right };
}

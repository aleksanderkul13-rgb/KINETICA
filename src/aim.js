// С какой скоростью отпустить деталь, чтобы она прилетела из from в to.
// fly: сколько секунд лететь. Чем больше, тем выше дуга.
export function throwSpeed(from,to,gravity,fly){
  const far=Math.hypot(to.x-from.x,to.z-from.z);
  fly??=.55+.08*far;
  return {
    x:(to.x-from.x)/fly,
    y:(to.y-from.y)/fly+gravity*fly/2,
    z:(to.z-from.z)/fly
  };
}

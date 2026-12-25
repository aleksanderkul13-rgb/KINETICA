// Ищет самую короткую цепочку действий от того, что есть, до цели.
export function makePlan(start,goal,actions,limit=5000){
  const key=s=>JSON.stringify(Object.entries(s).sort());
  const reached=s=>Object.keys(goal).every(k=>s[k]===goal[k]);
  const queue=[{state:start,steps:[]}],seen=new Set([key(start)]);
  while(queue.length&&limit-->0){
    const {state,steps}=queue.shift();
    if(reached(state))return steps;
    for(const a of actions){
      if(!a.can(state))continue;
      const next={...state,...a.then(state)},id=key(next);
      if(seen.has(id))continue;
      seen.add(id);
      queue.push({state:next,steps:[...steps,a.name]});
    }
  }
  return null; // до цели не дойти
}
export const cartGoal={motors:4,wheels:4};
export const cartActions=[
  {name:'взять плиту',can:s=>!s.frame,then:()=>({frame:true})},
  {name:'приварить мотор',can:s=>s.frame&&s.motors<4,
    then:s=>({motors:s.motors+1})},
  {name:'надеть колесо',can:s=>s.wheels<s.motors,
    then:s=>({wheels:s.wheels+1})}
];

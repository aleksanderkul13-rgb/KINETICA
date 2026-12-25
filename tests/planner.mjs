import assert from 'node:assert/strict';
import {makePlan,cartGoal,cartActions} from '../src/planner.js';
const all=makePlan({frame:false,motors:0,wheels:0},cartGoal,cartActions);
assert.equal(all.length,9);
// Роботу помешали: осталось 3 мотора и 2 колеса.
const rest=makePlan({frame:true,motors:3,wheels:2},cartGoal,cartActions);
assert.equal(rest.length,3);
console.log('Planner OK',rest);

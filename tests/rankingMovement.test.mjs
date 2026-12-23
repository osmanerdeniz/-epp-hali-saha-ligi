import test from 'node:test';
import assert from 'node:assert/strict';
import {rankMovement,scoreMovement} from '../src/rankingMovement.mjs';
test('rank direction follows previous positions, including ties and new entries',()=>{
 assert.deepEqual(rankMovement({p:4},'p',2),{direction:'up',distance:2});
 assert.deepEqual(rankMovement({p:2},'p',5),{direction:'down',distance:3});
 assert.deepEqual(rankMovement({p:2},'p',2),{direction:'same',distance:0});
 assert.equal(rankMovement({},'p',2).direction,'new');
 assert.equal(rankMovement(null,'p',2),null);
});
test('profile comparison uses the displayed 100-point scale and two decimals',()=>{
 assert.deepEqual(scoreMovement(7,7.25),{direction:'up',distance:2.5});
 assert.deepEqual(scoreMovement(8,7.95),{direction:'down',distance:0.5});
 assert.deepEqual(scoreMovement(7.25001,7.25002),{direction:'same',distance:0});
 assert.equal(scoreMovement(null,7),null);
 assert.equal(scoreMovement(7,undefined),null);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {activePlayers,activeRegularPlayers,activePlayerIds,onlyActiveRows} from '../src/activeRoster.mjs';

test('current cards, comparisons and standings exclude archived players',()=>{
 const players=[{id:'active',is_active:true,is_guest:false},{id:'guest',is_active:true,is_guest:true},{id:'archived',is_active:false,is_guest:false},{id:'unknown'}];
 assert.deepEqual(activePlayers(players).map(p=>p.id),['active','guest']);
 assert.deepEqual(activeRegularPlayers(players).map(p=>p.id),['active']);
 const rows=[{player_id:'archived',points:100},{player_id:'active',points:10},{player_id:'guest',points:5},{player_id:'unknown',points:50}];
 assert.deepEqual(onlyActiveRows(rows,activePlayerIds(players)).map(r=>r.player_id),['active','guest']);
 assert.deepEqual(onlyActiveRows(rows,new Set()),[]);
 assert.equal(rows.length,4);
});

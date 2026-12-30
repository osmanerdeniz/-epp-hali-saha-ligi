import {test} from 'node:test';
import assert from 'node:assert/strict';
import {canEditMatchFormation,formationRoster} from '../src/formationRules.mjs';
const members=[
  {player_id:'p1',team:'A',attendance_status:'attended'},
  {player_id:'p2',team:'B',attendance_status:'attended'},
  {player_id:'p3',team:'A',attendance_status:'excused'},
  {player_id:'p4',team:'A',attendance_status:'attended'},
  {player_id:'p5',team:'B',attendance_status:'pending'},
  {player_id:'p6',team:'B',attendance_status:'unexcused'}
];
test('only administrators can edit planned or completed formations',()=>{
  for(const status of ['planned','completed']){
    assert.equal(canEditMatchFormation(status,true),true);
    assert.equal(canEditMatchFormation(status,false),false);
  }
  assert.equal(canEditMatchFormation('cancelled',true),false);
  assert.equal(canEditMatchFormation('unknown',true),false);
});
test('completed formations preserve teams and contain only attended players in roster order',()=>{
  assert.deepEqual(formationRoster('completed',members),{A:['p1','p4'],B:['p2']});
  assert.deepEqual(formationRoster('planned',members),{A:['p1','p3','p4'],B:['p2','p5','p6']});
  assert.deepEqual(formationRoster('cancelled',members),{A:[],B:[]});
  assert.deepEqual(formationRoster('completed',null),{A:[],B:[]});
});

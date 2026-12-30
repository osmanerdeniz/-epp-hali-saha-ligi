import test from 'node:test';
import assert from 'node:assert/strict';
import {selectMatchBestPlayers,formatBestScore} from '../src/matchBestPlayers.mjs';
import {rowSizes} from '../src/formationRules.mjs';

const fixture=(n=8,shape=null)=>{
 const a=Array.from({length:n},(_,i)=>'A'+i),b=Array.from({length:n},(_,i)=>'B'+i);
 const ids=[...a,...b];
 return {members:ids.map(id=>({player_id:id,team:id[0],attendance_status:'attended'})),formation:{team_a:a,team_b:b,formation_a:shape,formation_b:shape},people:ids.map(id=>({id,first_name:id,last_name:'Test',is_guest:false})),scores:new Map(ids.map(id=>[id,{score:60,count:3}]))};
};
test('eight-player saved formation chooses one top score per outfield role from both teams; goalkeeper excluded',()=>{
 const data=fixture();
 data.scores.set('A0',{score:100,count:5});
 data.scores.set('A7',{score:87,count:3});
 data.scores.set('B4',{score:93,count:2});
 data.scores.set('A2',{score:92,count:4});
 const result=selectMatchBestPlayers(data);
 assert.equal(result.status,'ready');
 assert.deepEqual(result.categories.map(c=>c.winners.map(w=>w.player_id)),[['A7'],['B4'],['A2']]);
 assert.equal(formatBestScore(87),'8,7');
});
test('seven-player custom formation, ties, guests, missing scores and invalid values',()=>{
 const data=fixture(7,'1-2-2-2');
 assert.deepEqual(rowSizes(7,'1-2-2-2'),[1,2,2,2]);
 data.people.find(p=>p.id==='A6').is_guest=true;
 data.scores.set('A6',{score:100,count:4});
 data.scores.set('B6',{score:85,count:2});
 data.scores.set('A5',{score:85,count:3});
 data.scores.set('A3',{score:99,count:0});
 data.scores.set('B4',{score:94,count:1});
 for(const id of ['A1','A2','B1','B2'])data.scores.delete(id);
 const result=selectMatchBestPlayers(data);
 assert.deepEqual(result.categories.map(c=>c.winners.map(w=>w.player_id)),[['A5','B6'],['B4'],[]]);
});
test('invalid or missing saved roster never invents positional awards; absent players not counted',()=>{
 const data=fixture();
 data.members[7].attendance_status='absent';
 assert.equal(selectMatchBestPlayers(data).status,'formation_missing');
 assert.equal(selectMatchBestPlayers({...fixture(),formation:null}).status,'formation_missing');
 const duplicate=fixture();duplicate.formation.team_b[0]='B1';
 assert.equal(selectMatchBestPlayers(duplicate).status,'formation_missing');
});

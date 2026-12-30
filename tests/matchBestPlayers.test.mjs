import test from 'node:test';
import assert from 'node:assert/strict';
import {selectMatchBestPlayers,formatBestScore,canPublishMatchBest,minimumBestEvaluations} from '../src/matchBestPlayers.mjs';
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
 data.scores.set('B4',{score:94,count:2});
 data.scores.set('B3',{score:100,count:1});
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

test('an untrusted single evaluation cannot win, two qualifies, and categories with no qualified candidates stay empty',()=>{
 const data=fixture();
 assert.equal(minimumBestEvaluations,2);
 data.scores.set('A7',{score:100,count:1});
 data.scores.set('B7',{score:82,count:2});
 for(const id of ['A4','A5','A6','B4','B5','B6'])data.scores.set(id,{score:100,count:1});
 const result=selectMatchBestPlayers(data);
 assert.deepEqual(result.categories[0].winners.map(w=>w.player_id),['B7']);
 assert.deepEqual(result.categories[1].winners,[]);
});
test('best awards publish only when the server marks the same match MVP election visible and closed',()=>{
 assert.equal(canPublishMatchBest(null),false);
 assert.equal(canPublishMatchBest({visible:true,closed:false}),false);
 assert.equal(canPublishMatchBest({visible:false,closed:true}),false);
 assert.equal(canPublishMatchBest({visible:true,closed:true,closed_reason:'clinched'}),true);
 assert.equal(canPublishMatchBest({visible:true,closed:true,closed_reason:'deadline'}),true);
 assert.equal(canPublishMatchBest({visible:true,closed:true,closed_reason:'all_voted'}),true);
});

test('a server-approved trusted single evaluation can win; client score alone cannot qualify',()=>{
 const data=fixture();
 data.scores.set('A7',{score:96,count:1,trustedSingle:true});
 data.scores.set('B7',{score:100,count:1,trustedSingle:false});
 assert.deepEqual(selectMatchBestPlayers(data).categories[0].winners.map(w=>w.player_id),['A7']);
});

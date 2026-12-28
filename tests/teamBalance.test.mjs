import test from 'node:test';
import assert from 'node:assert/strict';
import { balanceTeams, buildBalanceProfiles, teamBalanceSummary } from '../src/teamBalance.mjs';

const names = n => Array.from({length:n},(_,i)=>({id:'p'+String(i).padStart(2,'0')}));
const profilesOf = (players, role = 'DF') => Object.fromEntries(players.map((p,i)=>[p.id,{id:p.id,role,overall:5+i%4,rolePower:5+i%4,rented:false}]));
const partition = draft => ['A','B'].map(t=>Object.keys(draft).filter(id=>draft[id]===t).sort().join(',')).sort().join('|');
const allCriteria = value => Object.fromEntries(['saves','positioning','ball_control','passing','defending','effort','teamwork','stamina','speed','dribbling','shooting','attack'].map(key=>[key,value]));

test('declared position takes priority; unselected position uses best current position score; rented keeper stays KL',()=>{
  const players=[{id:'pref'},{id:'auto'},{id:'rented',rented_keeper_slot:1},{id:'new'}];
  const current={...allCriteria(3),shooting:10,attack:10,speed:9,dribbling:9,overall:7.2};
  const profiles=buildBalanceProfiles(players,{
    skills:[{player_id:'pref',is_ready:true,average_rating:6},{player_id:'auto',is_ready:true,average_rating:6},{player_id:'new',is_ready:false,average_rating:8}],
    categories:[],progress:['pref','auto'].map(player_id=>({player_id,initial_scores:allCriteria(5),current_scores:current})),
    preferences:[{player_id:'pref',position:'DF'},{player_id:'new',position:'OS'}]
  });
  assert.equal(profiles.pref.role,'DF');
  assert.equal(profiles.auto.role,'FV');
  assert.equal(profiles.auto.overall,7.2);
  assert.equal(profiles.rented.role,'KL');
  assert.equal(profiles.rented.overall,null);
  assert.equal(profiles.new.role,'OS');
  assert.equal(profiles.new.overall,null);
});

test('16 accepted participants including two hired keepers become 8v8 with one keeper per team and close strength',()=>{
  const players=names(16), profiles=profilesOf(players);
  for(let i=0;i<2;i++)Object.assign(profiles[players[i].id],{role:'KL',rented:true,overall:null,rolePower:null});
  for(let i=2;i<16;i++)profiles[players[i].id].role=['DF','OS','FV'][(i-2)%3];
  const draft=balanceTeams(players,[],profiles);
  const summary=teamBalanceSummary(draft,profiles);
  assert.equal(Object.keys(draft).length,16);
  assert.equal(summary.A.count,8);
  assert.equal(summary.B.count,8);
  assert.notEqual(draft.p00,draft.p01);
  assert.ok(Math.abs(summary.A.average-summary.B.average)<0.6);
  assert.equal(summary.A.estimated,1);
  assert.equal(summary.B.estimated,1);
});

test('repeat creates different membership, not a mere team-name swap, and keeps the goalkeeper and size balance',()=>{
  const players=names(14), profiles=profilesOf(players);
  for(let i=0;i<2;i++)Object.assign(profiles[players[i].id],{role:'KL',rented:true,overall:null,rolePower:null});
  const history=[];
  for(let i=0;i<5;i++) {
    const draft=balanceTeams(players,[],profiles,history);
    assert.ok(history.every(old=>partition(old)!==partition(draft)));
    assert.notEqual(draft.p00,draft.p01);
    assert.equal(Object.values(draft).filter(t=>t==='A').length,7);
    history.push(draft);
  }
});

test('existing non-poll and attendance-locked players stay assigned, odd total differs by one',()=>{
  const players=names(6), profiles=profilesOf(players);
  const original=[{player_id:'legacy',team:'A',attendance_status:'pending'},{player_id:'p00',team:'B',attendance_status:'attended'}];
  const draft=balanceTeams(players,original,profiles);
  assert.equal(draft.legacy,'A');assert.equal(draft.p00,'B');
  assert.equal(Object.keys(draft).length,7);
  assert.equal(Math.abs(Object.values(draft).filter(t=>t==='A').length-Object.values(draft).filter(t=>t==='B').length),1);
});

test('no scores: split by count and role, no invented strength displayed',()=>{
  const players=names(4), profiles={p00:{id:'p00',role:'KL',rented:true},p01:{id:'p01',role:'KL',rented:true}};
  // normalize absent score fields in callers' profile shape
  for(const p of Object.values(profiles)){p.overall=null;p.rolePower=null;}
  const draft=balanceTeams(players,[],profiles);
  const summary=teamBalanceSummary(draft,profiles);
  assert.notEqual(draft.p00,draft.p01);
  assert.equal(summary.A.average,null);
  assert.equal(summary.B.average,null);
  assert.equal(summary.A.count,2);
});
test('single feasible partition is retained, cannot form two teams with all locked on one side',()=>{
  const players=names(2), profiles=profilesOf(players);
  const first=balanceTeams(players,[],profiles);
  const again=balanceTeams(players,[],profiles,[first]);
  assert.equal(partition(first),partition(again));
  assert.throws(()=>balanceTeams(players,players.map(p=>({player_id:p.id,team:'A',attendance_status:'attended'})),profiles),/Kilitli/);
});
test('large roster uses bounded allocation, preserves all players and equal team sizes',()=>{
  const players=names(32), profiles=profilesOf(players);
  const draft=balanceTeams(players,[],profiles);
  assert.equal(Object.keys(draft).length,32);
  assert.equal(Object.values(draft).filter(t=>t==='A').length,16);
});

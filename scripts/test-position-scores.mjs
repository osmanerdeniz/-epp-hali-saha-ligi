import assert from 'node:assert/strict';
import {test} from 'node:test';
import {positionFactors,getPositions,getPositionProgress} from '../src/positionScores.js';
const keys=['passing','shooting','effort','defending','teamwork','speed','ball_control','dribbling','stamina','positioning','attack','saves'];
const all=v=>Object.fromEntries(keys.map(k=>[k,v]));
const byCode=rows=>Object.fromEntries(rows.map(r=>[r.code,r.fit]));
const close=(actual,expected)=>assert(Math.abs(actual-expected)<1e-9,`${actual} != ${expected}`);

test('new factors, balanced total and all four preference codes',()=>{
 const expected={
  DF:{DF:1.2,FV:.85,OS:.95,KL:1},FV:{DF:.85,FV:1.2,OS:.95,KL:1},
  OS:{DF:.9,FV:.9,OS:1.2,KL:1},KL:{DF:14/15,FV:14/15,OS:14/15,KL:1.2}
 };
 for(const [preferred,factors] of Object.entries(expected)){
  close(Object.values(positionFactors[preferred]).reduce((a,b)=>a+b,0),4);
  const result=byCode(getPositions(all(5),preferred));
  for(const [code,factor] of Object.entries(factors))close(result[code],5*factor);
 }
 for(const v of Object.values(byCode(getPositions(all(5),null))))close(v,5);
});
test('historical baseline and post-match criteria independently derived with no mutation',()=>{
 const initial=Object.freeze({...all(6),overall:6});
 const current=Object.freeze({...all(7),overall:7});
 const result=getPositionProgress(initial,current,'DF');
 close(byCode(result.initial).DF,7.2);
 close(byCode(result.current).DF,8.4);
 assert.equal(initial.overall,6);
 assert.equal(current.overall,7);
 assert.equal(initial.passing,6);
 assert.equal(current.passing,7);
 const fallback=getPositionProgress(initial,null,'DF');
 assert.deepEqual(fallback.initial,fallback.current);
});
test('incomplete criteria remain absent and not-ready players produce no positions',()=>{
 const missing={...all(7),saves:null};
 assert(!getPositions(missing,'KL').some(r=>r.code==='KL'));
 assert.deepEqual(getPositionProgress(all(7),all(7),'DF',false),{initial:[],current:[]});
});
test('cap 100 and raw weighted tie breaks preserved',()=>{
 const result=getPositions(all(10),'DF');
 assert(result.every(r=>r.fit<=10));
 assert.equal(result[0].code,'DF');
 assert.equal(result[0].fit,10);
 assert.equal(result[0].weightedFit,12);
});

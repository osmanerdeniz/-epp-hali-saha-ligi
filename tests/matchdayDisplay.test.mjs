import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectMatchdayDisplay} from '../src/matchdayDisplay.mjs';

const next={id:'next'},last={id:'last'},now=Date.parse('2026-12-21T15:00:00Z');
const poll={id:'poll',status:'open',opens_at:'2026-12-21T09:00:00Z'};
const members=Array.from({length:14},(_,i)=>({player_id:'p'+i,team:i<7?'A':'B'}));
const accepted=members.map(({player_id})=>({player_id}));
const roster={id:'next',pollId:'poll',members,third:accepted};
const select=overrides=>selectMatchdayDisplay({next,last,poll,now,...overrides});

test('first render never shows previous result while the new match roster is loading',()=>{
 assert.equal(select({roster:null}),'pending');
 assert.equal(select({roster}),'promo');
});
test('initial roster error and stale roster from another match or poll never show an old result',()=>{
 assert.equal(select({roster:{id:'next',pollId:'poll',error:'network'}}),'pending');
 assert.equal(select({roster:{...roster,id:'other'}}),'pending');
 assert.equal(select({roster:{...roster,pollId:'old'}}),'pending');
});
test('a confirmed incomplete roster keeps the previous result until the promo is ready',()=>{
 assert.equal(select({roster:{...roster,members:members.slice(0,9)}}),'result');
 assert.equal(select({roster:{...roster,third:accepted.slice(0,9)}}),'result');
 assert.equal(select({roster}),'promo');
});
test('matches without a linked poll can publish when both teams are ready',()=>{
 assert.equal(select({poll:undefined,roster:{...roster,pollId:null,third:undefined}}),'promo');
});
test('a confirmed unopened poll does not publish a promo',()=>{
 assert.equal(select({poll:{...poll,opens_at:'2026-12-22T09:00:00Z'},roster}),'result');
});
test('if no upcoming match exists the latest result is shown normally',()=>{
 assert.equal(select({next:undefined,roster:undefined}),'result');
 assert.equal(select({next:undefined,last:undefined,roster:undefined}),'empty');
});
test('without a past match confirmed incomplete teams show the upcoming match placeholder',()=>{
 assert.equal(select({last:undefined,roster:{...roster,members:[]}}),'upcoming');
});

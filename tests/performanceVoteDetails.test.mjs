import test from 'node:test';
import assert from 'node:assert/strict';
import {skillCategories} from '../src/skillCategories.js';
import {performanceVoteScore,averageScore} from '../src/performanceVoteDetails.mjs';
test('average excludes optional saves, as season performance does',()=>{
 const vote=Object.fromEntries(skillCategories.map(c=>[c.key,c.key==='saves'?10:8]));
 assert.equal(performanceVoteScore(vote),8);
 vote.saves=null;
 assert.equal(performanceVoteScore(vote),8);
});
test('legacy rows use stored general vote and empty records remain missing',()=>{
 assert.equal(performanceVoteScore({rating:'7.25',passing:8}),7.25);
 assert.equal(performanceVoteScore({rating:null}),null);
 assert.equal(averageScore([{passing:8},{passing:null},{passing:6}],v=>v.passing),7);
 assert.equal(averageScore([],v=>v.passing),null);
});

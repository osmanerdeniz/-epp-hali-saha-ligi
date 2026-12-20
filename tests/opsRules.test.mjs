import test from 'node:test';
import assert from 'node:assert/strict';
import {ratingConfidence,playerActions,seasonLeaders,idealTeam} from '../src/opsRules.js';
test('confidence target does not alter rating values',()=>{assert.equal(ratingConfidence(0).label,'Henüz değerlendirme yok');assert.equal(ratingConfidence(14).label,'Ön değerlendirme');assert.equal(ratingConfidence(15).label,'Yeterli örnek');assert.equal(ratingConfidence(-2).count,0);});
test('only true incomplete tasks are displayed',()=>{assert.deepEqual(playerActions({poll:true,rating:false,mvp:null,push:1,profile:true}).map(t=>t[0]),['poll','profile']);assert.deepEqual(playerActions(null),[]);});
test('leaders retain ties and exclude missing zero values',()=>{assert.deepEqual(seasonLeaders([{name:'A',goals:2},{name:'B',goals:2},{name:'C',goals:0},{name:'D'}],'goals').map(p=>p.name),['A','B']);assert.deepEqual(seasonLeaders([{goals:0}],'goals'),[]);});
test('ideal lineup respects positions, evidence and capacity',()=>{const rows=[{name:'A',position:'KL',played:1,average:8,votes:3},{name:'B',position:'KL',played:1,average:9,votes:2},{name:'C',position:'DF',played:1,average:9,votes:0},{name:'D',position:'DF',played:1,average:8,votes:2},{name:'E',position:'DF',played:0,average:10,votes:2}];const team=idealTeam(rows);assert.equal(team[0].players[0].name,'B');assert.deepEqual(team[1].players.map(p=>p.name),['D']);assert.equal(team[2].players.length,0);});

test('onboarding task routes to evaluation only while an eligible vote is pending',()=>{assert.deepEqual(playerActions({new_initial:true}).map(t=>[t[0],t[2]]),[['new_initial','Değerlendirme']]);assert.deepEqual(playerActions({new_initial:false}),[]);});

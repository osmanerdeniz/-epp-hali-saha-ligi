import test from 'node:test';
import assert from 'node:assert/strict';
import {elapsedUsage} from '../src/usageTime.mjs';
const timestamp='2026-12-21T12:00:00Z',start=Date.parse(timestamp);
test('compact Turkish elapsed time',()=>{
 assert.equal(elapsedUsage(timestamp,start+89*60000),'1sa29dk');
 assert.equal(elapsedUsage(timestamp,start+29*60000),'29dk');
 assert.equal(elapsedUsage(timestamp,start+51*3600000),'2g3sa');
 assert.equal(elapsedUsage(timestamp,start+60*60000),'1sa');
 assert.equal(elapsedUsage(timestamp,start+1440*60000),'1g');
 assert.equal(elapsedUsage(timestamp,start+59000),'<1dk');
 assert.equal(elapsedUsage(timestamp,start-1000),'<1dk');
 assert.equal(elapsedUsage(null,start),null);
 assert.equal(elapsedUsage('invalid',start),null);
});

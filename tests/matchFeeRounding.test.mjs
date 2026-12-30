import {test} from 'node:test';
import assert from 'node:assert/strict';
import {roundMatchFee} from '../src/matchFeeRounding.mjs';

test('match fee rounds up to 25 TL increments, keeping exact multiples', () => {
  for (const [amount, expected] of [[0,0],[625,625],[626,650],[650,650],[650.01,675],[652,675],[675,675],[675.01,700],[699,700]]) {
    assert.equal(roundMatchFee(amount * 14, 14), expected, String(amount));
  }
  assert.equal(roundMatchFee(9100.01,14),675);
  assert.equal(roundMatchFee(9100.000000000002,14),650);
  assert.equal(roundMatchFee(9100,0),null);
});

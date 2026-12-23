import test from 'node:test';
import assert from 'node:assert/strict';
import {validateTeamGoalTotals} from '../src/matchScoreValidation.mjs';
const p = (goals, ownGoals = 0, assists = 0) => ({goals, ownGoals, assists});
test('own goals are credited to the opposing score', () => {
  assert.doesNotThrow(() => validateTeamGoalTotals([p(1, 1)], [p(1)], 1, 2));
  assert.doesNotThrow(() => validateTeamGoalTotals([p(0)], [p(0, 1)], 1, 0));
  assert.throws(() => validateTeamGoalTotals([p(1, 1)], [p(1)], 1, 1), /takım skorunu aşamaz/);
  assert.throws(() => validateTeamGoalTotals([p(1)], [p(1, 1)], 1, 1), /takım skorunu aşamaz/);
});
test('own goals cannot be counted as an assisted goal', () => {
  assert.throws(() => validateTeamGoalTotals([p(0, 0, 1)], [p(0, 1)], 1, 0), /Asist toplamı/);
  assert.doesNotThrow(() => validateTeamGoalTotals([p(1, 0, 1)], [p(0, 1)], 2, 0));
});
test('legacy and partially entered scorers still work', () => {
  assert.doesNotThrow(() => validateTeamGoalTotals([{goals:2, assists:1}], [p(1)], 3, 2));
  assert.doesNotThrow(() => validateTeamGoalTotals([p(0)], [p(0)], 0, 0));
});

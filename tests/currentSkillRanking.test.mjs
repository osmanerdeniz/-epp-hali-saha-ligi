import test from 'node:test';
import assert from 'node:assert/strict';
import {currentSkillRating} from '../src/currentSkillRanking.mjs';

test('current overall changes initial order and preserves eligibility and stars', () => {
  const a = {player_id: 'a', average_rating: 8, is_ready: true, vote_count: 17, rating_group: 2};
  const b = {player_id: 'b', average_rating: 7.9, is_ready: true, vote_count: 18, rating_group: 3};
  const rows = [currentSkillRating(a, {current_scores: {overall: 7.84}}), currentSkillRating(b, {current_scores: {overall: 8.15}})];
  assert.deepEqual(rows.sort((a,b) => b.average_rating-a.average_rating).map(r => r.player_id), ['b','a']);
  assert.deepEqual(rows[1], {...a, average_rating: 7.84});
});
test('missing current score uses profile-card fallback without changing readiness', () => {
  const ready = {average_rating: 7.25, is_ready: true};
  const pending = {average_rating: null, is_ready: false};
  assert.equal(currentSkillRating(ready, {current_scores: {overall: null}, initial_scores: {overall: 7.2}}).average_rating, 7.2);
  assert.equal(currentSkillRating(ready, undefined).average_rating, 7.25);
  assert.deepEqual(currentSkillRating(pending, undefined), pending);
});

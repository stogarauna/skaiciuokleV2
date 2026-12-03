import {test} from 'node:test';
import assert from 'node:assert/strict';
import {beamReactions, type BeamLoad} from '../src/lib/beam-reactions.ts';

function close(actual: number[], expected: number[]) {
 assert.equal(actual.length, expected.length);
 actual.forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 1e-9, `${v} ≠ ${expected[i]}`));
}

test('two supports balance independent patch and point loads including eccentric overhangs', () => {
 const loads = [{start: 0, end: 4, kg: 80}, {start: 10, end: 10, kg: 20}];
 // Taking moments about x=1 gives R_right = (80×1 + 20×9)/6.
 close(beamReactions(12, [1, 7], loads), [100 - 260 / 6, 260 / 6]);
 close(beamReactions(10, [2, 6], [{start: 10, end: 10, kg: 12}]), [-12, 24]);
});

test('continuous beam special cases reproduce analytical support moments', () => {
 close(beamReactions(6, [0, 3, 6], [{start: 0, end: 6, kg: 160}]), [30, 100, 30]);
 // Unequal spans 2 and 4 under q=10 give interior moment −15.
 close(beamReactions(6, [0, 2, 6], [{start: 0, end: 6, kg: 60}]), [2.5, 41.25, 16.25]);
 // Spans 3 and 5, overhangs 1 and 3; support moments −5, −8.75, −45.
 close(beamReactions(12, [1, 4, 9], [{start: 0, end: 12, kg: 120}]), [23.75, 34, 62.25]);
 // Only the first metre carries q=16. The middle support moment is −1.75.
 close(beamReactions(4, [0, 2, 4], [{start: 0, end: 1, kg: 16}]), [11.125, 5.75, -.875]);
});

test('loads at supports remain on those supports', () => {
 const xs = [0, 1, 4.1, 5.9, 8];
 close(beamReactions(8, xs, xs.map((x, i) => ({start: x, end: x, kg: 10 * i}))), [0, 10, 20, 30, 40]);
 close(beamReactions(8, xs, []), [0, 0, 0, 0, 0]);
});

test('reactions conserve forces and moments, are invariant to subdivisions and reverse with the drawing', () => {
 const width = 15, supports = [.5, 2, 4, 5.5, 8.5, 11, 12.75, 14];
 const loads: BeamLoad[] = [
  {start: 0, end: width, kg: 105}, {start: .25, end: 8.75, kg: 340},
  {start: 11.1, end: 11.1, kg: 2}, {start: 3, end: 4.5, kg: 15}
 ];
 const reactions = beamReactions(width, supports, loads);
 close([reactions.reduce((sum, r) => sum + r, 0)], [462]);
 close([reactions.reduce((sum, r, i) => sum + r * supports[i], 0)],
       [loads.reduce((sum, p) => sum + p.kg * (p.start + p.end) / 2, 0)]);
 close(beamReactions(width, supports, [
  loads[0], {start: .25, end: 4.25, kg: 160}, {start: 4.25, end: 8.75, kg: 180}, ...loads.slice(2)
 ]), reactions);
 close(beamReactions(width, supports.map(x => width - x).reverse(),
  loads.map(p => ({start: width - p.end, end: width - p.start, kg: p.kg}))), [...reactions].reverse());
});

test('rejects invalid geometry and masses', () => {
 for (const xs of [[1], [1, 1], [3, 2], [-1, 2], [1, 9], [1, NaN], [2, 2 + Number.EPSILON], [0,1,2,3,4,5,6,7,8]]) {
  assert.throws(() => beamReactions(8, xs, []));
 }
 for (const [start, end, kg] of [[-1, 1, 2], [2, 1, 1], [5, 9, 2], [1, 2, -1], [1, 2, NaN], [NaN, 1, 5]]) {
  assert.throws(() => beamReactions(8, [1, 7], [{start, end, kg}]));
 }
 assert.throws(() => beamReactions(Infinity, [0, 1], []));
 assert.throws(() => beamReactions(10, [0, 10], [{start: 9, end: 10, kg: Number.MAX_VALUE}]));
});

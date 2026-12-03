import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeScreen} from '../src/lib/project.ts';
import {catalogWeights, defaultMounting} from '../src/lib/mounting.ts';
import {requiresHalfFramePosition, slingLayout, slingPointLoads} from '../src/lib/sling-loads.ts';

function wall(cols: number) {
 const base = makeScreen({name: 'Panel', widthM: .5, heightM: .5, resX: 100, resY: 100,
  power: null, weightKg: 8, frame1Kg: 6, frameHalfKg: 2});
 return {...base, cols, rows: 2, mounting: defaultMounting()};
}
const weights = {...catalogWeights(), sling2: 2, shackle: 1};

test('14m screen has 28 pickup point loads at the quarter-metre inset and half-metre pitch', () => {
 const screen = wall(28);
 const {positions, issue} = slingLayout(screen, 1.5, 18);
 assert.equal(issue, undefined);
 assert.deepEqual(positions, Array.from({length: 28}, (_, i) => 1.75 + i * .5));
 const loads = slingPointLoads(screen, weights, positions);
 assert.deepEqual(loads, positions.map(x => ({start: x, end: x, kg: 22})));
 assert.equal(requiresHalfFramePosition(screen), false);
});

test('tests real sling positions against both truss ends independently of screen overhang', () => {
 const screen = wall(2);
 const outside = slingLayout(screen, -.286, .464 - .036);
 assert.ok(outside.issue?.includes('S1 – 36 mm už santvaros pradžios'));
 assert.ok(outside.issue?.includes('S2 – 36 mm už santvaros pabaigos'));
 assert.ok(outside.positions[0] < 0 && outside.positions[1] > .428);
 assert.deepEqual(slingLayout(screen, -.25, .5), {positions: [0, .5]});
 assert.ok(slingLayout(screen, -.2500001, .5).issue);
 assert.deepEqual(slingLayout(screen, -.25 - Number.EPSILON, .5), {positions: [0, .5]});
});

test('single frame of either length requires only the actual frame mass', () => {
 const half = wall(1), full = wall(2);
 half.mounting.frame1Kg = null;
 full.mounting.frameHalfKg = null;
 assert.deepEqual(slingPointLoads(half, weights, [.25]), [{start: .25, end: .25, kg: 21}]);
 const fullLoads = slingPointLoads(full, weights, [.25, .75]);
 assert.deepEqual(fullLoads.map(p => p.kg), [22, 22]);
 assert.equal(requiresHalfFramePosition(half), false);
 assert.equal(requiresHalfFramePosition(full), false);
});

test('mixed frame lengths use the selected half-frame pickup and never assume its side', () => {
 const screen = wall(5);
 const {positions} = slingLayout(screen, 0, 2.5);
 assert.equal(requiresHalfFramePosition(screen), true);
 assert.throws(() => slingPointLoads(screen, weights, positions), /0,5 m rėmo vietą/);
 for (const after of [0, 1, 2]) {
  screen.mounting.halfFrameAfter = after;
  const loads = slingPointLoads(screen, weights, positions);
  assert.deepEqual(loads.map(x => x.kg), positions.map((_, i) => i === after * 2 ? 21 : 22));
 }
 for (const invalid of [-1, .5, 3]) {
  screen.mounting.halfFrameAfter = invalid;
  assert.throws(() => slingPointLoads(screen, weights, positions), /0,5 m rėmo vietą/);
 }
 delete screen.mounting.halfFrameAfter;
 screen.mounting.frameHalfKg = 3;
 assert.equal(requiresHalfFramePosition(screen), false);
 assert.deepEqual(slingPointLoads(screen, weights, positions).map(p => p.kg), [22, 22, 22, 22, 22]);
});

test('P2 XR always uses one half-frame per pickup and honours the selected sling', () => {
 const screen = wall(3);
 screen.panel.name = 'P2 XR';
 screen.mounting.frame1Kg = null;
 screen.mounting.slingLength = 3;
 const {positions} = slingLayout(screen, .25, 2);
 assert.equal(requiresHalfFramePosition(screen), false);
 assert.deepEqual(slingPointLoads(screen, {...weights, sling3: 5}, positions),
  positions.map(x => ({start: x, end: x, kg: 24})));
});

test('a compatible wide panel contributes its full catalogue mass spread across two pickups', () => {
 const screen = wall(4);
 screen.rows = 1;
 screen.mixed = {large: {...screen.panel, name: 'Wide', widthM: 1, resX: 200, weightKg: 16}, anchors: ['0,0']};
 const {positions} = slingLayout(screen, 0, 2);
 assert.deepEqual(slingPointLoads(screen, weights, positions).map(p => p.kg), [14, 14, 14, 14]);
});

test('missing inputs cannot silently suppress an active mass or invent a pickup', () => {
 const screen = wall(2);
 assert.throws(() => slingPointLoads(screen, {...weights, shackle: null}, [.25, .75]), /šekelis/);
 assert.throws(() => slingPointLoads(screen, {...weights, sling2: Infinity}, [.25, .75]), /stropas/);
 assert.throws(() => slingPointLoads(screen, weights, [.25, NaN]), /Stropų vietos/);
 assert.throws(() => slingPointLoads(screen, weights, [.25]), /Stropų vietos/);
 screen.panel.weightKg = null;
 assert.throws(() => slingPointLoads(screen, weights, [.25, .75]), /panelės/);
 assert.ok(slingLayout(screen, NaN, 1).issue);
 screen.panel.widthM = .4;
 assert.ok(slingLayout(screen, 0, 1).issue);
});

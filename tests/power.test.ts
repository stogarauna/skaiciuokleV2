import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeScreen, parseProject} from '../src/lib/project.ts';
import {defaultPowerSettings, powerPlan, powerPlanIssue} from '../src/lib/power.ts';

const panel = {name: 'P4', widthM: 0.5, heightM: 0.5, resX: 104, resY: 104, weightKg: 8, power: 150};

const horizontalSettings = {direction:'rows',edge:'left',limitW:3600} as const;

test('new power circuits run down the leftmost column and progress across the screen', () => {
 const screen = {...makeScreen(panel),cols:8,rows:12};
 assert.deepEqual(defaultPowerSettings,{direction:'columns',edge:'left',limitW:3600});
 const plan = powerPlan(screen);
 assert.deepEqual(plan.ports.map(port=>port.cells[0]), [0,2,4,6].map(c=>({c,r:0})));
 assert.deepEqual(plan.ports[0].cells.slice(0,12),Array.from({length:12},(_,r)=>({c:0,r})));
 const fromRight = powerPlan(screen,{...defaultPowerSettings,edge:'right'});
 assert.deepEqual(fromRight.ports.map(port=>port.cells[0]), [7,5,3,1].map(c=>({c,r:0})));
});

test('adjacent full lines share a rectangular circuit when their combined load fits', () => {
 const screen = {...makeScreen(panel), cols: 23, rows: 4};
 const horizontal = powerPlan(screen,horizontalSettings);
 assert.equal(horizontal.totalWatts, 13_800);
 assert.deepEqual(horizontal.ports.map(port => [port.columns, port.rows, port.watts, port.remaining]), Array.from({length: 4}, () => [23, 1, 3450, 150]));
 assert.deepEqual(horizontal.ports.map(port => port.cells[0]), [0, 1, 2, 3].map(r => ({c: 0, r})));
 const vertical = powerPlan(screen, {...defaultPowerSettings, direction: 'columns', edge: 'bottom'});
 assert.deepEqual(vertical.ports.map(port => [port.columns, port.rows]), [[6, 4], [6, 4], [6, 4], [5, 4]]);
 assert.ok(vertical.ports.every(port => port.cells[0].r === 3));
 const compact = powerPlan({...screen, cols: 12},horizontalSettings);
 assert.deepEqual(compact.ports.map(port => [port.columns, port.rows, port.watts]), [[12, 2, 3600], [12, 2, 3600]]);
 assert.deepEqual(compact.ports[0].cells.slice(11, 13), [{c: 11, r: 0}, {c: 11, r: 1}]);
});

test('a line over the watt limit is split evenly with an independent feed for each segment', () => {
 const screen = {...makeScreen(panel), cols: 25, rows: 4};
 const plan = powerPlan(screen, {...horizontalSettings, edge: 'right'});
 assert.equal(powerPlanIssue(plan), null);
 assert.equal(plan.splitLines, 4);
 assert.deepEqual(plan.ports.slice(0, 2).map(port => [port.cells[0].c, port.columns, port.watts]),
  [[24, 13, 1950], [11, 12, 1800]]);
 assert.equal(plan.ports.length, 8);
 assert.equal(powerPlan(screen, {...horizontalSettings, limitW: 4000}).ports.length, 4);
 const longer = powerPlan({...screen, cols: 50, rows: 1},horizontalSettings);
 assert.deepEqual(longer.ports.map(port => port.cells.length), [17, 17, 16]);
 assert.equal(new Set(plan.ports.flatMap(port => port.cells.map(({c, r}) => `${c},${r}`))).size, 100);
 assert.ok(plan.ports.every(port => port.watts <= 3600));
});

test('missing panels split straight lines, and aligned runs can share one feed', () => {
 const screen = {...makeScreen(panel), cols: 7, rows: 4, removed: ['0,0', '0,1', '3,0', '3,1', '6,3']};
 const plan = powerPlan(screen, {...horizontalSettings, limitW: 900});
 assert.deepEqual(plan.ports.slice(0, 2).map(port => [port.cells[0], port.columns, port.rows]),
  [[{c:1,r:0},2,2], [{c:4,r:0},3,2]]);
 for (const [direction, edge] of [['rows','left'], ['rows','right'], ['columns','top'], ['columns','bottom'], ['columns','left'], ['columns','right']] as const) {
  const plan = powerPlan(screen, {direction, edge, limitW: 900});
  assert.equal(powerPlanIssue(plan), null);
  assert.equal(plan.totalWatts, 23 * 150);
  assert.deepEqual(plan.ports.flatMap(port => port.cells.map(({c,r}) => `${c},${r}`)).sort(),
   plan.cells.map(({c,r}) => `${c},${r}`).sort());
  for (const port of plan.ports) {
   assert.ok(port.watts <= 900);
   for (let i = 1; i < port.cells.length; i++) {
    const a = port.cells[i-1], b = port.cells[i];
    assert.equal(Math.max(Math.abs(a.c-b.c), Math.abs(a.r-b.r)), 1);
   }
  }
 }
 assert.match(powerPlanIssue(powerPlan({...screen, panel: {...screen.panel, power:null}}))!, /Nenurodyta panelės galia/);
});

test('staggered lines share a circuit through diagonal panel connections within the watt limit', () => {
 const screen = {...makeScreen(panel), cols: 4, rows: 3, removed: ['3,0', '0,1', '0,2', '3,2']};
 const plan = powerPlan(screen, {...horizontalSettings, limitW: 1200});
 assert.deepEqual(plan.ports.map(port => port.cells), [[
  {c:0,r:0}, {c:1,r:0}, {c:2,r:0},
  {c:3,r:1}, {c:2,r:1}, {c:1,r:1},
  {c:1,r:2}, {c:2,r:2}
 ]]);
 assert.equal(plan.ports[0].watts, 1200);
 assert.equal(powerPlan(screen, {...horizontalSettings, limitW: 750}).ports.length, 2);
 const transposed = {...screen, cols: 3, rows: 4, removed: screen.removed.map(key => key.split(',').reverse().join(','))};
 const vertical = powerPlan(transposed, {direction:'columns', edge:'top', limitW:1200});
 assert.deepEqual(vertical.ports[0].cells, plan.ports[0].cells.map(({c,r}) => ({c:r,r:c})));
});

const layherRowWidths = [1, 3, 5, 7, 10, 12, 14, 17, 19, 21, 24];

for (const shrinking of [false, true]) {
 test(`LEFT LAYHER circuits continue through ${shrinking ? 'shrinking' : 'growing'} rows and columns`, () => {
  const widths = shrinking ? [...layherRowWidths].reverse() : layherRowWidths;
  for (const mirrored of [false, true]) {
   for (const vertical of [false, true]) {
    const position = (c: number, r: number) => {
     const x = mirrored ? 23 - c : c;
     return vertical ? {c: r, r: x} : {c: x, r};
    };
    const active: string[] = [];
    const removed: string[] = [];
    for (const [row, width] of widths.entries()) {
     for (let col = 0; col < 24; col++) {
      const {c, r} = position(col, row);
      (col < 24 - width ? removed : active).push(`${c},${r}`);
     }
    }
    const screen = {...makeScreen(panel), cols: vertical ? widths.length : 24, rows: vertical ? 24 : widths.length, removed};
    const direction = vertical ? 'columns' : 'rows';
    for (const startAtLowIndex of [false, true]) {
     const edge = vertical ? (startAtLowIndex ? 'top' : 'bottom') : (startAtLowIndex ? 'left' : 'right');
     const plan = powerPlan(screen, {direction, edge, limitW: 3600});
     assert.equal(powerPlanIssue(plan), null);
     assert.equal(plan.totalWatts, 19_950);
     assert.equal(plan.ports.length, Math.ceil(active.length / 24), `${direction} from ${edge}`);
     assert.deepEqual(plan.ports[0].cells[0], position(startAtLowIndex !== mirrored ? 24 - widths[0] : 23, 0));
     assert.deepEqual(plan.ports.flatMap(port => port.cells.map(({c,r}) => `${c},${r}`)).sort(), active.sort());
     for (const port of plan.ports) {
      assert.equal(port.watts, port.cells.length * panel.power);
      assert.ok(port.watts <= 3600);
      for (let i = 1; i < port.cells.length; i++) {
       const a = port.cells[i - 1], b = port.cells[i];
       assert.equal(Math.abs(a.c - b.c) + Math.abs(a.r - b.r), 1, `non-adjacent cabinets in M${port.number}`);
      }
     }
    }
   }
  }
 });
}

test('a circuit can traverse four-cabinet steps from either side without jumping empty slots', () => {
 const widths = [12, 8, 4];
 const removed = widths.flatMap((width, r) => Array.from({length: 12 - width}, (_, c) => `${c},${r}`));
 const screen = {...makeScreen(panel), cols: 12, rows: 3, removed};
 for (const edge of ['left','right'] as const) {
  const plan = powerPlan(screen, {...horizontalSettings, edge});
  assert.equal(plan.ports.length, 1);
  const [circuit] = plan.ports;
  assert.equal(circuit.watts, 3600);
  assert.deepEqual(circuit.cells[0], {c: edge === 'left' ? 0 : 11, r: 0});
  const routed = circuit.cells.map(({c,r}) => `${c},${r}`);
  assert.deepEqual(routed.sort(), plan.cells.map(({c,r}) => `${c},${r}`).sort());
  for (let i = 1; i < circuit.cells.length; i++) {
   const a = circuit.cells[i - 1], b = circuit.cells[i];
   assert.equal(Math.abs(a.c - b.c) + Math.abs(a.r - b.r), 1);
  }
 }
});

test('unused capacity continues into the adjacent row even when two outlets are still needed', () => {
 for (const shortRow of [0, 1]) {
  const removed = [0, 1, 2, 3].map(c => `${c},${shortRow}`);
  const screen = {...makeScreen(panel), cols: 7, rows: 2, removed};
  const plan = powerPlan(screen, {...horizontalSettings, edge: 'right', limitW: 7 * panel.power});
  assert.equal(plan.ports.length, 2);
  assert.equal(plan.ports[0].rows, 2);
  assert.deepEqual(plan.ports[0].cells[0], {c: 6, r: 0});
 }
});

test('a feed cannot cross an empty row between stepped sections', () => {
 const removed = ['0,0', '1,0', '0,1', '0,3', '0,4', '1,4'];
 for (let c = 0; c < 5; c++) removed.push(`${c},2`);
 const screen = {...makeScreen(panel), cols: 5, rows: 5, removed};
 const plan = powerPlan(screen, {...horizontalSettings, edge: 'right'});
 assert.equal(plan.totalWatts, 14 * panel.power);
 assert.ok(plan.ports.some(port => port.cells.some(cell => cell.r < 2)));
 assert.ok(plan.ports.some(port => port.cells.some(cell => cell.r > 2)));
 for (const port of plan.ports) {
  assert.ok(port.cells.every(cell => cell.r < 2) || port.cells.every(cell => cell.r > 2));
 }
});

test('power routing settings round-trip independently of signal settings', () => {
 const screen = makeScreen(panel);
 const project = {version: 1 as const, name: 'Bandymas', screens: [screen]};
 assert.equal(parseProject(project).screens[0].powerRouting, undefined);
 screen.powerRouting = {limitW: 3000, direction: 'columns', edge: 'top'};
 assert.deepEqual(parseProject(JSON.parse(JSON.stringify(project))).screens[0].powerRouting, screen.powerRouting);
 screen.powerRouting = {...defaultPowerSettings};
 assert.deepEqual(parseProject(project).screens[0].powerRouting, defaultPowerSettings);
 screen.powerRouting = {limitW:3000,direction:'rows',edge:'top'};
 assert.throws(() => parseProject(project), /maitinimo komutacijos/);
});

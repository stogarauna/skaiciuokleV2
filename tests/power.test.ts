import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeScreen, parseProject} from '../src/lib/project.ts';
import {defaultPowerSettings, powerPlan, powerPlanIssue, screenPower, type PowerSettings} from '../src/lib/power.ts';

const panel = {name: 'P4', widthM: 0.5, heightM: 0.5, resX: 104, resY: 104, weightKg: 8, power: 150};

test('screen load counts active mixed cabinets once across OUTs and preserves missing ratings', () => {
 const large={...panel,widthM:1,resX:208,power:290};
 const screen={...makeScreen(panel),cols:4,rows:2,removed:['3,1'],
  mixed:{large,anchors:['0,0','0,1']},
  pixelMap:{split:{axis:'manual' as const,regions:[{x:0,y:0,width:2,height:2},{x:2,y:0,width:2,height:2}],
   positions:[{output:1,x:0,y:0},{output:2,x:0,y:0,suggested:true}]}}};
 assert.equal(screenPower(screen).totalWatts,2*290+3*150);
 assert.equal(screenPower(screen).totalWatts,powerPlan(screen).totalWatts);
 for(const power of [null,0]){
  assert.equal(screenPower({...screen,panel:{...panel,power}}).totalWatts,null);
  assert.equal(screenPower({...screen,mixed:{...screen.mixed,large:{...large,power}}}).totalWatts,null);
 }
 assert.equal(screenPower({...makeScreen(panel),rows:1,cols:1,removed:['0,0']}).totalWatts,0);
});

const horizontalSettings = {direction:'rows',edge:'left',limitW:3600} as const;

function assertUniformFeedEdges(plan: ReturnType<typeof powerPlan>, settings: PowerSettings) {
 const seenLines = new Set<number>();
 const horizontal = settings.direction === 'rows';
 const line = (cell: {c: number, r: number}) => horizontal ? cell.r : cell.c;
 const position = (cell: {c: number, r: number}) => horizontal ? cell.c : cell.r;
 const fromEnd = horizontal ? settings.edge === 'right' : settings.edge === 'bottom';
 const key = ({c,r}: {c: number, r: number}) => `${c},${r}`;
 const extents = (lane: number) => plan.cells.filter(cell => line(cell) === lane).map(position);
 assert.equal(powerPlanIssue(plan), null);
 assert.deepEqual(plan.ports.flatMap(port => port.cells.map(key)).sort(), plan.cells.map(key).sort());
 for (const port of plan.ports) {
  const start = port.cells[0];
  const lane = line(start);
  assert.ok(!seenLines.has(lane), `M${port.number} repeats feed line ${lane}`);
  seenLines.add(lane);
  const positions = extents(lane);
  assert.equal(position(start), fromEnd ? Math.max(...positions) : Math.min(...positions),
   `M${port.number} starts inside its ${settings.direction === 'rows' ? 'row' : 'column'}`);
  assert.equal(port.watts, port.cells.length * panel.power);
  assert.ok(port.watts <= settings.limitW);
  for (let i = 1; i < port.cells.length; i++) {
   const a = port.cells[i - 1], b = port.cells[i];
   if (Math.max(Math.abs(a.c-b.c), Math.abs(a.r-b.r)) === 1) continue;
   assert.equal(Math.abs(line(a)-line(b)), 1, 'a cable must turn into the next occupied row or column');
   const from = extents(line(a)), to = extents(line(b));
   assert.ok([Math.min,Math.max].some(end => position(a) === end(...from) && position(b) === end(...to)),
    'a long turn must link the two outside ends on the same side');
   const step = Math.sign(position(b)-position(a));
   const bridge = Array.from({length:Math.abs(position(b)-position(a))+1}, (_, n) => position(a)+step*n);
   assert.ok(bridge.every(v => from.includes(v)) || bridge.every(v => to.includes(v)),
    'the projecting run must reach the other end without crossing a cutout');
  }
 }
}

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

test('overlong rows and columns divide at the middle from both outside ends', () => {
 for (const direction of ['rows','columns'] as const) {
  const horizontal = direction === 'rows';
  const edges = horizontal ? ['left','right'] as const : ['left','right','top','bottom'] as const;
  for (const edge of edges) {
   for (const length of [24,25,30,48,49]) {
    const screen = {...makeScreen(panel), cols: horizontal ? length : 4, rows: horizontal ? 4 : length};
    const settings = {direction, edge, limitW: 3600};
    const plan = powerPlan(screen, settings);
    if (length === 24) {
     assertUniformFeedEdges(plan, settings);
     assert.equal(plan.ports.length, 4);
     continue;
    }
    if (length === 49) {
     assert.ok(powerPlanIssue(plan));
     assert.deepEqual(plan.ports, []);
     assert.equal(plan.unassigned, 4 * length);
     continue;
    }
    assert.equal(powerPlanIssue(plan), null);
    assert.equal(plan.splitLines, 4);
    assert.equal(plan.ports.length, 8);
    const secondEndFirst = horizontal ? edge === 'right' : edge === 'bottom';
    for (let i = 0; i < 4; i++) {
     const lane = !horizontal && edge === 'right' ? 3 - i : i;
     for (let half = 0; half < 2; half++) {
      const port = plan.ports[i * 2 + half];
      const count = half ? Math.floor(length / 2) : Math.ceil(length / 2);
      const reverse = half ? !secondEndFirst : secondEndFirst;
      assert.deepEqual(port.cells, Array.from({length: count}, (_, n) => {
       const depth = reverse ? length - 1 - n : n;
       return horizontal ? {c:depth,r:lane} : {c:lane,r:depth};
      }));
      assert.equal(port.watts, count * panel.power);
      assert.ok(port.watts <= settings.limitW);
     }
    }
   }
  }
 }
});

test('a short neighboring line can supply the far end of an overlong line', () => {
 for (const vertical of [false, true]) {
  for (const mirrored of [false, true]) {
   const key = (c: number, r: number) => {
    const x = mirrored ? 4 - c : c;
    return vertical ? `${r},${x}` : `${x},${r}`;
   };
   const screen = {...makeScreen(panel), cols: vertical ? 2 : 5, rows: vertical ? 5 : 2,
    removed: [0, 1, 2, 3].map(c => key(c, 0))};
   const settings: PowerSettings = {
    direction: vertical ? 'columns' : 'rows',
    edge: vertical ? (mirrored ? 'bottom' : 'top') : (mirrored ? 'right' : 'left'),
    limitW: 4 * panel.power
   };
   const plan = powerPlan(screen, settings);
   assertUniformFeedEdges(plan, settings);
   assert.equal(plan.ports.length, 2);
   assert.equal(plan.totalWatts, 6 * panel.power);
  }
 }
});

test('a gap inside a single line does not expose an additional feed position', () => {
 for (const vertical of [false, true]) {
  const screen = {...makeScreen(panel), cols: vertical ? 1 : 5, rows: vertical ? 5 : 1,
   removed: [vertical ? '0,2' : '2,0']};
  for (const edge of (vertical ? ['top', 'bottom'] as const : ['left', 'right'] as const)) {
   const plan = powerPlan(screen, {direction: vertical ? 'columns' : 'rows', edge, limitW: 3600});
   assert.equal(plan.totalWatts, 4 * panel.power);
   assert.ok(powerPlanIssue(plan));
   assert.deepEqual(plan.ports, []);
  }
 }
});

test('an adjacent row can reach cabinets beyond a gap without starting another feed in that row', () => {
 const screen = {...makeScreen(panel), cols: 5, rows: 2, removed: ['1,0']};
 const plan = powerPlan(screen, horizontalSettings);
 assertUniformFeedEdges(plan, horizontalSettings);
 assert.equal(plan.totalWatts, 9 * panel.power);
 assert.ok(plan.ports.some(port => port.rows === 2));
 for (const port of plan.ports) {
  for (let i = 1; i < port.cells.length; i++) {
   const a = port.cells[i-1], b = port.cells[i];
   assert.equal(Math.max(Math.abs(a.c-b.c), Math.abs(a.r-b.r)), 1);
  }
 }
 assert.match(powerPlanIssue(powerPlan({...screen, panel: {...screen.panel, power:null}}))!, /Nenurodyta panelės galia/);
});

test('a connected three-row wall with a hole can reserve an edge for the next circuit', () => {
 for (const vertical of [false, true]) {
  // Occupied rows are [0,2], [0,1,2], [0]. The top middle slot is empty.
  const holes = [[1,0], [1,2], [2,2]];
  const removed = holes.map(([c,r]) => vertical ? `${r},${c}` : `${c},${r}`);
  const screen = {...makeScreen(panel), cols: 3, rows: 3, removed};
  const settings: PowerSettings = {
   direction: vertical ? 'columns' : 'rows', edge: vertical ? 'top' : 'left', limitW: 4 * panel.power
  };
  const plan = powerPlan(screen, settings);
  assertUniformFeedEdges(plan, settings);
  assert.equal(plan.totalWatts, 6 * panel.power);
 }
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
    const edges = vertical ? ['top','bottom','left','right'] as const : ['left','right'] as const;
    for (const edge of edges) {
     const startAtLowIndex = vertical ? edge !== 'bottom' : edge === 'left';
     const settings = {direction, edge, limitW: 3600} as const;
     const plan = powerPlan(screen, settings);
     assertUniformFeedEdges(plan, settings);
     assert.equal(plan.totalWatts, 19_950);
     assert.ok(plan.ports.length < widths.length, `expected circuits to continue between ${direction} from ${edge}`);
     const firstLine = vertical && edge === 'right' ? widths.length - 1 : 0;
     const firstCell = startAtLowIndex !== mirrored ? 24 - widths[firstLine] : 23;
     assert.deepEqual(plan.ports[0].cells[0], position(firstCell, firstLine));
     assert.deepEqual(plan.ports.flatMap(port => port.cells.map(({c,r}) => `${c},${r}`)).sort(), active.sort());
    }
   }
  }
 });
}

test('a circuit links a four-cabinet step directly between the outside ends of the rows', () => {
 const widths = [12, 8, 4];
 const removed = widths.flatMap((width, r) => Array.from({length: 12 - width}, (_, c) => `${c},${r}`));
 const screen = {...makeScreen(panel), cols: 12, rows: 3, removed};
 for (const edge of ['left','right'] as const) {
  const settings = {...horizontalSettings, edge};
  const plan = powerPlan(screen, settings);
  assertUniformFeedEdges(plan,settings);
  assert.equal(plan.ports.length, 1);
  const [circuit] = plan.ports;
  assert.equal(circuit.watts, 3600);
  assert.deepEqual(circuit.cells[0], {c: edge === 'left' ? 0 : 11, r: 0});
  const routed = circuit.cells.map(({c,r}) => `${c},${r}`);
  assert.deepEqual(routed.sort(), plan.cells.map(({c,r}) => `${c},${r}`).sort());
  assert.ok(circuit.cells.some((p,i) => i > 0 && Math.abs(circuit.cells[i - 1].c - p.c) === 4));
 }
});

test('complete lines link in a snake over two- and three-panel setbacks on either axis', () => {
 for (const vertical of [false,true]) {
  for (const reverse of [false,true]) {
   const slot = (i: number, lane: number) => {
    const depth = reverse ? 7-i : i;
    return vertical ? {c:lane,r:depth} : {c:depth,r:lane};
   };
   for (const widths of [[8,6,3],[5,8,6]]) {
    const removed = widths.flatMap((width,r) => Array.from({length:8-width},(_,i) => {
     const {c,r:row} = slot(width+i,r); return `${c},${row}`;
    }));
    const screen = {...makeScreen(panel), cols:vertical?3:8, rows:vertical?8:3, removed};
    const settings:PowerSettings = {direction:vertical?'columns':'rows',
     edge:vertical?(reverse?'bottom':'top'):(reverse?'right':'left'), limitW:3600};
    const plan = powerPlan(screen, settings);
    assertUniformFeedEdges(plan, settings);
    assert.equal(plan.ports.length, 1);
    assert.deepEqual(plan.ports[0].cells, widths.flatMap((w,r) =>
     Array.from({length:w},(_,i) => slot(r % 2 ? w-1-i : i, r))));
   }
  }
 }
});

test('offset rows on disconnected sections do not link through the empty space between them', () => {
 const screen = {...makeScreen(panel),cols:8,rows:2,removed:['2,0','3,0','4,0','5,0','6,0','7,0','0,1','1,1','2,1','3,1']};
 const plan = powerPlan(screen,horizontalSettings);
 assertUniformFeedEdges(plan,horizontalSettings);
 assert.deepEqual(plan.ports.map(port=>port.rows),[1,1]);
});

test('a stepped pair of rows needing two feeds starts both on separate outside ends', () => {
 for (const shortRow of [0, 1]) {
  const removed = [0, 1, 2, 3].map(c => `${c},${shortRow}`);
  const screen = {...makeScreen(panel), cols: 7, rows: 2, removed};
  const settings = {...horizontalSettings, edge: 'right', limitW: 7 * panel.power} as const;
  const plan = powerPlan(screen, settings);
  assertUniformFeedEdges(plan, settings);
  assert.equal(plan.ports.length, 2);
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

import {manualPowerRouteState, validManualPowerRoutes} from './manual-power.ts';
import {searchEdgeCircuits} from './power-edge-search.ts';
import {powerEntryTracks, powerNeighbors} from './power-edges.ts';
import type {Screen} from './project.ts';
import {cabinetPositions} from './mixed-panels.ts';
import {routeBounds, type Cell} from './signal.ts';

export interface PowerSettings {
 limitW: number;
 direction: 'rows' | 'columns';
 edge: 'left' | 'right' | 'top' | 'bottom';
 routeMode?: 'manual';
 manualRoutes?: Cell[][];
}

export const defaultPowerSettings: Readonly<PowerSettings> = {limitW: 3600, direction: 'columns', edge: 'left'};

export function validPowerLimit(value: unknown): value is number {
 return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function validatePowerSettings(value: unknown): value is PowerSettings {
 if (!value || typeof value !== 'object') return false;
 const {limitW, direction, edge, routeMode, manualRoutes} = value as PowerSettings;
 return validPowerLimit(limitW) && (routeMode === undefined || routeMode === 'manual')
  && (manualRoutes === undefined || validManualPowerRoutes(manualRoutes)) && (
  (direction === 'rows' && (edge === 'left' || edge === 'right'))
  || (direction === 'columns' && ['left','right','top','bottom'].includes(edge))
 );
}

function contiguousLines(cells: Cell[], byRows: boolean, reverse: boolean, track: (cell: Cell) => number) {
 const depth = ({c, r}: Cell) => byRows ? c : r;
 const sorted = [...cells].sort((a, b) => track(a) - track(b) || (depth(a) - depth(b)) * (reverse ? -1 : 1));
 const lines: Cell[][] = [];
 for (const cell of sorted) {
  const line = lines.at(-1);
  const previous = line?.at(-1);
  const adjacent=previous && (byRows
   ? reverse ? cell.c+(cell.span??1)===previous.c : previous.c+(previous.span??1)===cell.c
   : Math.abs(cell.r-previous.r)===1);
  if (line && previous && track(cell) === track(previous) && adjacent) {
   line.push(cell);
  } else {
   lines.push([cell]);
  }
 }
 return lines;
}

function horizontalGap(a: Cell, b: Cell) {
 return Math.max(0, a.c - b.c - (b.span ?? 1) + 1, b.c - a.c - (a.span ?? 1) + 1);
}

// A cable may link the two outside ends of neighboring, overlapping runs
// even when a stepped edge puts those ends several cabinets apart.
function steppedLinks(cells: Cell[], byRows: boolean) {
 const lanes: Cell[][] = [];
 for (const cell of cells) {
  for (let x = cell.c; x < cell.c + (cell.span ?? 1); x++) {
   const lane = byRows ? cell.r : x, depth = byRows ? x : cell.r;
   (lanes[lane] ??= [])[depth] = cell;
  }
 }
 const edges = lanes.map(slots => {
  const low = slots.findIndex(Boolean), high = slots.length - 1;
  let lowEnd = low, highStart = high;
  while (slots[lowEnd + 1]) lowEnd++;
  while (slots[highStart - 1]) highStart--;
  return [
   {cell: slots[low], min: low, max: lowEnd},
   {cell: slots[high], min: highStart, max: high}
  ];
 });
 const links = new Map<Cell, Set<Cell>>();
 function link(a: Cell, b: Cell) {
  if (!links.has(a)) links.set(a, new Set());
  links.get(a)!.add(b);
 }
 for (let lane = 1; lane < edges.length; lane++) {
  const previous = edges[lane - 1], next = edges[lane];
  if (!previous || !next) continue;
  for (const side of [0, 1]) {
   const a = previous[side], b = next[side];
   if (a.min > b.max || b.min > a.max) continue;
   const across = horizontalGap(a.cell, b.cell), down = Math.abs(a.cell.r - b.cell.r);
   if (byRows ? across > 1 : across === 1 && down > 1) {
    link(a.cell, b.cell);
    link(b.cell, a.cell);
   }
  }
 }
 return links;
}

// Keep cabinets whole. Prefer the middle boundary and give the entry side
// the extra cabinet on an odd line, provided both circuits fit.
function halfLineCut(line: Cell[], total: number, limit: number, watts: (cell: Cell) => number) {
 if (total <= limit || total > 2 * limit) return 0;
 let firstLoad = 0, cut = 0;
 const middle = Math.ceil(line.length / 2);
 for (let i = 1; i < line.length; i++) {
  firstLoad += watts(line[i - 1]);
  if (firstLoad > limit) break;
  if (total - firstLoad <= limit && (!cut || Math.abs(i - middle) < Math.abs(cut - middle))) cut = i;
 }
 return cut;
}

// A short neighboring circuit can feed a half from its outside end. Try
// the far half first so the preferred edge stays available for its own feed.
function joinHalves(ports: Cell[][], halves: Cell[][], cells: Cell[], limit: number, watts: (cell: Cell) => number,
 track: (cell: Cell) => number, links: Map<Cell, Set<Cell>>) {
 const load = (route: Cell[]) => route.reduce((sum, cell) => sum + watts(cell), 0);
 const ends = new Map(ports.map(route => [route.at(-1)!, route]));
 const neighbors = ends.size ? powerNeighbors(cells, true) : new Map<Cell, Cell[]>();
 const independent = new Set(halves);
 for (let i = 0; i < halves.length; i += 2) {
  for (const half of [halves[i + 1], halves[i]]) {
   const start = half[0];
   for (const end of [...(neighbors.get(start) ?? []), ...(links.get(start) ?? [])]) {
    const route = ends.get(end);
    if (!route || track(start) === track(end) || load(route) + load(half) > limit) continue;
    route.push(...half);
    ends.delete(end);
    independent.delete(half);
    break;
   }
  }
 }
 return [...ports, ...independent].sort((a,b) => track(a[0]) - track(b[0]));
}

function powerCircuits(lines: Cell[][], limit: number, byRows: boolean, watts:(cell:Cell)=>number,
 track:(cell:Cell)=>number, links: Map<Cell, Set<Cell>>) {
 const ports: Cell[][] = [];
 const lineWatts=new Map(lines.map(line=>[line,line.reduce((sum,c)=>sum+watts(c),0)]));
 const byTrack = new Map<number, Set<Cell[]>>();
 for (const line of lines) {
  const index = track(line[0]);
  if (!byTrack.has(index)) byTrack.set(index, new Set());
  byTrack.get(index)!.add(line);
 }
 let splitLines = 0;

 for (const line of lines) {
  if (!byTrack.get(track(line[0]))?.delete(line)) continue;
  let used = lineWatts.get(line)!;
  if (used > limit) {
   splitLines++;
   continue;
  }
  const cells = [...line];
  let backwards = false;
  while (used < limit) {
   const tail = cells.at(-1)!;
   const options=[...(byTrack.get(track(tail)+1)??[])];
   if(!byRows&&tail.span===2)options.push(...(byTrack.get(track(tail)+2)??[]));
   let best: {line: Cell[]; backwards: boolean; score: number} | undefined;
   for (const next of options) {
    if (used + lineWatts.get(next)! > limit) continue;
    for (const reverse of [!backwards, backwards]) {
     const start = reverse ? next.at(-1)! : next[0];
     const offset = byRows ? horizontalGap(start,tail) : Math.abs(start.r-tail.r);
     if (offset > 1 && !links.get(tail)?.has(start)) continue;
     // Prefer a straight transition, then preserve the alternating direction.
     const score = offset * 2 + Number(reverse === backwards);
     if (!best || score < best.score) best = {line: next, backwards: reverse, score};
    }
   }
   if (!best) break;
   byTrack.get(track(best.line[0]))?.delete(best.line);
   used+=lineWatts.get(best.line)!;
   backwards = best.backwards;
   cells.push(...(backwards ? [...best.line].reverse() : best.line));
  }
  ports.push(cells);
 }
 return {ports, splitLines};
}

// Partition one physically continuous walk. A segment may run in either
// direction, so an entry at either end can feed it. The two sliding minima
// find the least number of circuits in linear time within the watt limit.
function cutAtEntries(walk: Cell[], entries: Map<Cell, number[]>, limit: number, watts: (cell: Cell) => number) {
 const cost = [0], previous: number[] = [], load = [0];
 const starts: number[] = [], edgeStarts: number[] = [];
 let head = 0, edgeHead = 0;
 function add(queue: number[], first: number, index: number) {
  while (queue.length > first && cost[queue.at(-1)!] > cost[index]) queue.pop();
  queue.push(index);
 }
 for (let end = 1; end <= walk.length; end++) {
  const i = end - 1;
  load.push(load[i] + watts(walk[i]));
  if (Number.isFinite(cost[i])) {
   add(starts, head, i);
   if (entries.has(walk[i])) add(edgeStarts, edgeHead, i);
  }
  while (head < starts.length && load[end] - load[starts[head]] > limit) head++;
  while (edgeHead < edgeStarts.length && load[end] - load[edgeStarts[edgeHead]] > limit) edgeHead++;
  const start = entries.has(walk[i]) ? starts[head] : edgeStarts[edgeHead];
  previous[end] = start;
  cost[end] = start === undefined ? Infinity : cost[start] + 1;
 }
 if (!Number.isFinite(cost[walk.length])) return null;
 const routes: Cell[][] = [];
 for (let end = walk.length; end > 0; end = previous[end]) {
  const route = walk.slice(previous[end], end);
  routes.push(entries.has(route[0]) ? route : route.reverse());
 }
 return routes.reverse();
}

// Pack successive whole tracks into bands. In a tapered band the usable
// entry can be on its last (shortest) line, so try starts at both ends.
function packEdgeBands(lines: Cell[][], entries: Map<Cell, number[]>, neighbors: Map<Cell, Cell[]>,
 limit: number, watts: (cell: Cell) => number) {
 const counts = new Array<number>(lines.length + 1).fill(Infinity);
 const previous: {start: number; route: Cell[]}[] = [];
 counts[0] = 0;
 let attempts = 30000;
 function bandPath(band: Cell[]) {
  const remaining = new Set(band);
  const options = new Map(band.map(cell => [cell, neighbors.get(cell)!.filter(next => remaining.has(next))]));
  const tips = band.filter(cell => options.get(cell)!.length === 1);
  if (tips.length > 2) return null;
  const seeds = (tips.length === 2 ? tips : band).filter(cell => entries.has(cell));
  seeds.sort((a,b) => options.get(a)!.length - options.get(b)!.length);
  const path: Cell[] = [];
  let visits = Math.min(300, attempts);
  function visit(cell: Cell): boolean {
   if (visits-- <= 0) return false;
   attempts--;
   path.push(cell);
   remaining.delete(cell);
   if (!remaining.size) return true;
   const next = options.get(cell)!.filter(c => remaining.has(c));
   const exits = (c: Cell) => options.get(c)!.reduce((sum,n) => sum + Number(remaining.has(n)), 0);
   next.sort((a,b) => exits(a) - exits(b));
   for (const n of next) if (visit(n)) return true;
   path.pop();
   remaining.add(cell);
   return false;
  }
  for (const seed of seeds) if (visit(seed)) return path;
  return null;
 }
 for (let start = 0; start < lines.length; start++) {
  if (!Number.isFinite(counts[start])) continue;
  let sum = 0;
  const band: Cell[] = [];
  for (let end = start; end < lines.length; end++) {
   const line = lines[end];
   sum += line.reduce((load, c) => load + watts(c), 0);
   if (sum > limit) break;
   band.push(...line);
   if (counts[start] + 1 >= counts[end + 1]) continue;
   // Large bands are handled by the linear-time sweeps below.
   if (end > start && (band.length > 96 || attempts <= 0)) break;
   const route = end === start ? (entries.has(line[0]) ? line : null) : bandPath(band);
   if (!route) continue;
   counts[end + 1] = counts[start] + 1;
   previous[end + 1] = {start, route};
  }
 }
 if (!Number.isFinite(counts[lines.length])) return null;
 const routes: Cell[][] = [];
 for (let end = lines.length; end > 0; end = previous[end].start) routes.push(previous[end].route);
 return routes.reverse();
}

function edgeCircuits(lines: Cell[][], limit: number, byRows: boolean, watts: (cell: Cell) => number,
 track: (cell: Cell) => number, entries: Map<Cell, number[]>, baseline: Cell[][] | null, total: number,
 links: Map<Cell, Set<Cell>>) {
 const ordered = lines.flat();
 if (!ordered.length || total > entries.size * limit) return null;
 const rank = new Map(ordered.map((cell, index) => [cell, index]));
 function connectedNeighbors(corners = false) {
  const neighbors = powerNeighbors(ordered, corners);
  for (const [cell, targets] of links) {
   const adjacent = neighbors.get(cell);
   if (adjacent) for (const target of targets) if (neighbors.has(target)) adjacent.push(target);
  }
  return neighbors;
 }
 const neighbors = connectedNeighbors();
 const minimum = Math.ceil(total / limit);
 const offAxis = (a: Cell, b: Cell) => byRows ? a.r !== b.r : a.r === b.r;
 let best = baseline;
 const crossesTracks = (routes: Cell[][]) => routes.some(route => route.some(cell => track(cell) !== track(route[0])));
 let crosses = best ? crossesTracks(best) : false;
 if (best?.length === minimum && (crosses || total === best.length * limit)) return best;
 function consider(walks: Cell[][]) {
  const routes: Cell[][] = [];
  for (const walk of walks) {
   const pieces = cutAtEntries(walk, entries, limit, watts);
   if (!pieces) return;
   routes.push(...pieces);
  }
  const crossing = crossesTracks(routes);
  if (!best || routes.length < best.length || (routes.length === best.length && !crosses && crossing)) {
   best = routes.sort((a,b) => rank.get(a[0])! - rank.get(b[0])!);
   crosses = crossing;
  }
 }
 // Entire occupied rows/columns give a reliable first plan even if the
 // opposite ends of successive steps are too far apart for a direct turn.
 consider(lines);
 const bands = packEdgeBands(lines, entries, neighbors, limit, watts);
 if (bands) consider(bands);
 // Walk shared cabinet edges, including both slots of a wide cabinet. Try
 // both sweep directions because the longer end of a step may be on either
 // side. Always partition a complete walk before accepting any of its cuts.
 for (const sweep of ['forward', 'backward', 'reverse-depth', 'reverse-both'] as const) {
  const reverseOrder = sweep === 'backward' || sweep === 'reverse-both';
  const reverseDepth = sweep === 'reverse-depth' || sweep === 'reverse-both';
  const order = [...ordered].sort((a,b) => (track(a) - track(b)) * (reverseOrder ? -1 : 1)
   || (rank.get(a)! - rank.get(b)!) * (reverseDepth ? -1 : 1));
  for (const mode of ['snake', 'straight', 'across', 'reverse-snake'] as const) {
   if (best?.length === minimum && crosses && best[0][0] === ordered[0]) return best;
   const remaining = new Set(order);
   const walks: Cell[][] = [];
   const degree = (cell: Cell) => neighbors.get(cell)!.reduce((n,c) => n + Number(remaining.has(c)), 0);
   for (const start of order) {
    if (!remaining.has(start)) continue;
    const walk: Cell[] = [];
    let cell: Cell | undefined = start;
    while (cell) {
     walk.push(cell);
     remaining.delete(cell);
     let next: Cell | undefined;
     for (const option of neighbors.get(cell)!) {
      if (!remaining.has(option)) continue;
      if (next) {
       const exits = degree(option) - degree(next);
       const step = Number(offAxis(cell,option)) - Number(offAxis(cell,next));
       const lane = track(option) - track(next);
       const flip = (track(option) % 2 === 1 && mode === 'snake') || (track(option) % 2 === 0 && mode === 'reverse-snake');
       const along = (rank.get(option)! - rank.get(next)!) * (flip ? -1 : 1);
       const score = (mode === 'across' ? -step || exits : exits || step) || (lane || along) * (reverseOrder ? -1 : 1);
       if (score >= 0) continue;
      }
      next = option;
     }
     cell = next;
    }
    walks.push(walk);
   }
   consider(walks);
  }
 }
 if (best || ordered.length > 16) return best;
 return searchEdgeCircuits(ordered, neighbors, entries, limit, watts)
  ?? searchEdgeCircuits(ordered, connectedNeighbors(true), entries, limit, watts);
}

// The map needs the same cabinet load as the power view without planning circuits.
export function screenPower(screen: Screen) {
 const cabinets=cabinetPositions(screen);
 const powers=cabinets.map(p=>p.panel.power);
 const missingPower=powers.some(w=>w===null||w<=0);
 const panelWatts = screen.panel.power && screen.panel.power>0 ? screen.panel.power:null;
 const totalWatts=missingPower || (!screen.mixed && panelWatts===null) ? null : powers.reduce<number>((sum,w)=>sum+w!,0);
 return {cabinets,powers,missingPower,panelWatts,totalWatts};
}

export function powerPlan(screen: Screen, settings = screen.powerRouting ?? defaultPowerSettings) {
 const {cabinets,powers,missingPower,panelWatts,totalWatts}=screenPower(screen);
 const cells:Cell[]=cabinets.map(({c,r,span})=>span===2?{c,r,span}:{c,r});
 // A fixed cabinet count is only meaningful on a homogeneous screen.
 const panelsPerCircuit = panelWatts===null?0:Math.floor(settings.limitW/panelWatts);
 const overLimit=powers.some(w=>w!==null&&w>settings.limitW);
 const byPosition=new Map(cells.map((cell,i)=>[cell.r * screen.cols + cell.c,powers[i]!]));
 const watts=(cell:Cell)=>byPosition.get(cell.r * screen.cols + cell.c)!;
 const byRows = settings.direction === 'rows';
 const reverse = byRows ? settings.edge === 'right' : settings.edge === 'bottom';
 // Number vertical circuits from the selected side, including the width of mixed cabinets.
 const track = ({c,r,span=1}:Cell) => byRows ? r : settings.edge === 'right' ? screen.cols-c-span : c;
 const manual = settings.routeMode === 'manual' ? manualPowerRouteState(screen, settings) : null;
 const lines = !manual && !missingPower && !overLimit ? contiguousLines(cells,byRows,reverse,track) : [];
 const links = lines.length && (screen.removed.length || screen.mixed) ? steppedLinks(cells,byRows) : new Map<Cell, Set<Cell>>();
 const entries = powerEntryTracks(cells, settings);
 const opposite = powerEntryTracks(cells, {...settings, edge: byRows ? (reverse ? 'left' : 'right') : (reverse ? 'top' : 'bottom')});
 const remainingLines: Cell[][] = [], halves: Cell[][] = [];
 for (const line of lines) {
  const total = line.reduce((sum, cell) => sum + watts(cell), 0);
  const cut = entries.has(line[0]) && opposite.has(line.at(-1)!) ? halfLineCut(line, total, settings.limitW, watts) : 0;
  if (cut) {
   halves.push(line.slice(0, cut), line.slice(cut).reverse());
  } else {
   remainingLines.push(line);
  }
 }
 function routeRemaining(runs: Cell[][]) {
  const whole = powerCircuits(runs,settings.limitW,byRows,watts,track,links);
  const straight = !whole.splitLines && whole.ports.every(route => entries.has(route[0])) ? whole.ports : null;
  if (!runs.length || (straight && !screen.removed.length && !screen.mixed)) return straight;
  const ordered = runs.flat();
  const availableEntries = new Map(ordered.filter(cell => entries.has(cell)).map(cell => [cell, entries.get(cell)!]));
  const total = ordered.reduce((sum,cell) => sum + watts(cell), 0);
  return edgeCircuits(runs, settings.limitW, byRows, watts, track, availableEntries, straight, total, links);
 }
 let ports = manual ? manual.routes : routeRemaining(remainingLines);
 let splitLines = 0;
 if (halves.length) {
  if (ports) {
   splitLines = halves.length / 2;
   ports = joinHalves(ports, halves, cells, settings.limitW, watts, track, links);
  } else {
   // A cutout may only be reachable through a neighboring long line.
   ports = routeRemaining(lines);
  }
 }
 const routingIssue = manual ? manual.routingIssue : ports === null
  ? 'Automatiškai sujungti visų panelių nuo atskirų linijų kraštų nepavyko. Pakeiskite grandinių kryptį, pradžios pusę arba pasirinkite „Ranka“.'
  : null;
 return {
  cells,panelWatts,panelsPerCircuit,splitLines,
  unassigned:manual?.unassigned ?? (missingPower || overLimit || !ports ? cells.length : 0),
  routingIssue,totalWatts,missingPower,overLimit,
  ports: (ports ?? []).map((cells,index)=>{
   const {columns,rows}=routeBounds(cells);
   const load=cells.reduce((sum,cell)=>sum+watts(cell),0);
   return {number:manual?.numbers[index] ?? index+1,cells,columns,rows,watts:load,remaining:Math.max(0,settings.limitW-load)};
  })
 };
}

export function powerPlanIssue(plan: ReturnType<typeof powerPlan>) {
 if (!plan.cells.length) return 'Aktyvių panelių nėra.';
 if (plan.missingPower) return 'Nenurodyta panelės galia. Įrašykite ją panelių kataloge.';
 if (plan.overLimit) return 'Grandinės W riba mažesnė už vienos panelės galią.';
 return plan.routingIssue;
}

import type {Screen} from './project.ts';
import {cabinetPositions} from './mixed-panels.ts';
import {routeBounds, type Cell} from './signal.ts';

export interface PowerSettings {
 limitW: number;
 direction: 'rows' | 'columns';
 edge: 'left' | 'right' | 'top' | 'bottom';
}

export const defaultPowerSettings: Readonly<PowerSettings> = {limitW: 3600, direction: 'columns', edge: 'left'};

export function validPowerLimit(value: unknown): value is number {
 return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function validatePowerSettings(value: unknown): value is PowerSettings {
 if (!value || typeof value !== 'object') return false;
 const {limitW, direction, edge} = value as PowerSettings;
 return validPowerLimit(limitW) && (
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

// Bisect overlong lines into the minimum number of consecutive, similarly
// loaded chains. Each indivisible cabinet must fit the circuit on its own.
function splitPowerLine(line:Cell[],limit:number,watts:(cell:Cell)=>number) {
 const prefix=[0];
 for(const cell of line)prefix.push(prefix[prefix.length-1]+watts(cell));
 const nominal=watts(line[0]);
 if(line.every(cell=>watts(cell)===nominal)){
  const pieces:Cell[][]=[];
  const count=Math.ceil(line.length/Math.floor(limit/nominal));
  let start=0;
  for(let i=0;i<count;i++){
   const size=Math.ceil((line.length-start)/(count-i));
   pieces.push(line.slice(start,start+size));start+=size;
  }
  return pieces;
 }
 const n=line.length,minPieces=new Array<number>(n+1).fill(0);
 for(let i=n-1;i>=0;i--){
  let end=i+1;
  while(end<n && prefix[end+1]-prefix[i]<=limit)end++;
  minPieces[i]=1+minPieces[end];
 }
 const pieces:Cell[][]=[];
 for(let i=0;i<n;){
  const remaining=minPieces[i]-1;
  const target=(prefix[n]-prefix[i])/(remaining+1);
  let best=i+1,score=Infinity;
  for(let j=i+1;j<=n && prefix[j]-prefix[i]<=limit;j++){
   if(minPieces[j]>remaining || n-j<remaining)continue;
   const distance=Math.abs(prefix[j]-prefix[i]-target);
   if(distance<=score){score=distance;best=j;}
  }
  pieces.push(line.slice(i,best));i=best;
 }
 return pieces;
}

function powerCircuits(lines: Cell[][], limit: number, byRows: boolean, watts:(cell:Cell)=>number, track:(cell:Cell)=>number) {
 const ports: Cell[][] = [];
 const alongGap=(a:Cell,b:Cell)=>byRows
  ? Math.max(0,a.c-b.c-(b.span??1)+1,b.c-a.c-(a.span??1)+1)
  : Math.abs(a.r-b.r);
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
   ports.push(...splitPowerLine(line,limit,watts));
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
     const offset = alongGap(start,tail);
     if (offset > 1) continue;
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

// Follow touching cabinet edges through stepped rows or columns. Choosing a
// neighbour with few exits first avoids leaving isolated tips behind the route.
function irregularCircuits(lines: Cell[][], limit: number, byRows: boolean, watts: (cell: Cell) => number, track: (cell: Cell) => number) {
 const ordered = lines.flat();
 const rank = new Map(ordered.map((cell, index) => [cell, index]));
 const slots = new Map<string, Cell>();
 for (const cell of ordered) {
  for (let x = cell.c; x < cell.c + (cell.span ?? 1); x++) slots.set(x + ',' + cell.r, cell);
 }
 const neighbors = new Map<Cell, Cell[]>();
 for (const cell of ordered) {
  const {c, r, span = 1} = cell;
  const adjacent = new Set<Cell>();
  function visit(x: number, y: number) {
   const other = slots.get(x + ',' + y);
   if (other) adjacent.add(other);
  }
  visit(c - 1, r);
  visit(c + span, r);
  for (let x = c; x < c + span; x++) {
   visit(x, r - 1);
   visit(x, r + 1);
  }
  neighbors.set(cell, [...adjacent]);
 }
 const offAxis = (a: Cell, b: Cell) => byRows ? a.r !== b.r : a.r === b.r;
 const tracks: Cell[][] = [];
 for (const cell of ordered) {
  const lane = tracks.at(-1);
  if (lane && track(lane[0]) === track(cell)) lane.push(cell);
  else tracks.push([cell]);
 }

 // Changing the tie direction on alternating tracks lets a route turn back
 // into the wider side of a step. Keep the user's first cabinet on every try.
 function walk(mode: 'continuous' | 'snake' | 'reverse-snake' | 'across') {
  const remaining = new Set(ordered);
  const circuits: Cell[][] = [];
  let crossings = 0;
  const degree = (cell: Cell) => neighbors.get(cell)!.reduce((n, next) => n + Number(remaining.has(next)), 0);
  function reversedTrack(cell: Cell) {
   const odd = (track(cell) - track(ordered[0])) % 2 === 1;
   return (mode === 'snake' && odd) || (mode === 'reverse-snake' && !odd);
  }
  function order(a: Cell, b: Cell) {
   return track(a) - track(b) || (rank.get(a)! - rank.get(b)!) * (reversedTrack(a) ? -1 : 1);
  }
  function nextStart(seeds: Cell[]) {
   if (!circuits.length) return ordered[0];
   let best: Cell | undefined;
   let exits = Infinity;
   for (const seed of seeds) {
    if (!remaining.has(seed)) continue;
    const count = degree(seed);
    if (count < exits) { best = seed; exits = count; }
   }
   return best;
  }
  for (const lane of tracks) {
   // Follow the snake edge when reseeding, or feed from the configured side.
   const seeds = mode === 'snake' && reversedTrack(lane[0]) ? [...lane].reverse() : lane;
   for (let start = nextStart(seeds); start; start = nextStart(seeds)) {
    let circuit: Cell[] = [];
    let load = 0;
    let cell: Cell | undefined = start;
    while (cell) {
     circuit.push(cell);
     load += watts(cell);
     remaining.delete(cell);
     let best: Cell | undefined;
     for (const next of neighbors.get(cell)!) {
      if (!remaining.has(next) || (mode !== 'continuous' && load + watts(next) > limit)) continue;
      if (best) {
       const exits = degree(next) - degree(best);
       const step = Number(offAxis(cell,next)) - Number(offAxis(cell,best));
       const priority = mode === 'across' ? (-step || exits) : (exits || step);
       if (priority > 0 || (priority === 0 && order(next,best) >= 0)) continue;
      }
      best = next;
     }
     // The continuous walk cuts a full feed in place; the other candidates
     // start the next feed at an unfinished lane after reaching the W limit.
     if (best && load + watts(best) > limit) {
      circuits.push(circuit);
      circuit = [];
      load = 0;
     } else if (best && offAxis(cell,best)) {
      crossings++;
     }
     cell = best;
    }
    circuits.push(circuit);
   }
  }
  return {circuits,crossings};
 }

 let best = walk('continuous');
 const minimum = Math.ceil(ordered.reduce((load, cell) => load + watts(cell), 0) / limit);
 for (const mode of ['snake','reverse-snake','across'] as const) {
  if (mode === 'across' && best.circuits.length === minimum) break;
  const next = walk(mode);
  if (next.circuits.length < best.circuits.length ||
      (next.circuits.length === best.circuits.length && next.crossings < best.crossings)) best = next;
 }
 return best.circuits;
}

export function powerPlan(screen: Screen, settings = screen.powerRouting ?? defaultPowerSettings) {
 const cabinets=cabinetPositions(screen);
 const cells:Cell[]=cabinets.map(({c,r,span})=>span===2?{c,r,span}:{c,r});
 const powers=cabinets.map(p=>p.panel.power);
 const missingPower=powers.some(w=>w===null||w<=0);
 // A fixed cabinet count is only meaningful on a homogeneous screen.
 const panelWatts = screen.panel.power && screen.panel.power>0 ? screen.panel.power:null;
 const panelsPerCircuit = panelWatts===null?0:Math.floor(settings.limitW/panelWatts);
 const overLimit=powers.some(w=>w!==null&&w>settings.limitW);
 const totalWatts=missingPower || (!screen.mixed && panelWatts===null) ? null : powers.reduce<number>((sum,w)=>sum+w!,0);
 const byPosition=new Map(cells.map((cell,i)=>[cell,powers[i]!]));
 const watts=(cell:Cell)=>byPosition.get(cell)!;
 const byRows = settings.direction === 'rows';
 const reverse = byRows ? settings.edge === 'right' : settings.edge === 'bottom';
 // Number vertical circuits from the selected side, including the width of mixed cabinets.
 const track = ({c,r,span=1}:Cell) => byRows ? r : settings.edge === 'right' ? screen.cols-c-span : c;
 const lines = !missingPower && !overLimit ? contiguousLines(cells,byRows,reverse,track) : [];
 const wholeLines = powerCircuits(lines,settings.limitW,byRows,watts,track);
 let ports = wholeLines.ports;
 if (screen.removed.length && ports.length > 1 && totalWatts !== null) {
  const {columns, rows} = routeBounds(cells);
  const occupied = cells.reduce((count, cell) => count + (cell.span ?? 1), 0);
  const crossesTracks = (route: Cell[]) => route.some(cell => track(cell) !== track(route[0]));
  const separateLines = !ports.some(crossesTracks) && totalWatts < ports.length * settings.limitW;
  if (occupied < columns * rows && (ports.length > Math.ceil(totalWatts / settings.limitW) || separateLines)) {
   const routed = irregularCircuits(lines, settings.limitW, byRows, watts, track);
   if (routed.length < ports.length || (routed.length === ports.length && separateLines && routed.some(crossesTracks))) {
    ports = routed;
   }
  }
 }
 return {
  cells,panelWatts,panelsPerCircuit,splitLines:wholeLines.splitLines,totalWatts,missingPower,overLimit,
  ports: ports.map((cells,index)=>{
   const {columns,rows}=routeBounds(cells);
   const load=cells.reduce((sum,cell)=>sum+watts(cell),0);
   return {number:index+1,cells,columns,rows,watts:load,remaining:Math.max(0,settings.limitW-load)};
  })
 };
}

export function powerPlanIssue(plan: ReturnType<typeof powerPlan>) {
 if (!plan.cells.length) return 'Aktyvių panelių nėra.';
 if (plan.missingPower) return 'Nenurodyta panelės galia. Įrašykite ją panelių kataloge.';
 if (plan.overLimit) return 'Grandinės W riba mažesnė už vienos panelės galią.';
 return null;
}

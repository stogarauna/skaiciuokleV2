import {stats, type Screen} from './project.ts';
import {cabinetPositions} from './mixed-panels.ts';
import {bestBlocks,portWidths,verticalEntry} from './signal-blocks.ts';

// 1 Gb/s at 93.6% utilisation. This table's 10/12-bit mode uses 16 bits per channel.
const signalModes = [
 {id: '60-8', hz: 60, depth: '8', channelBits: 8},
 {id: '50-8', hz: 50, depth: '8', channelBits: 8},
 {id: '30-8', hz: 30, depth: '8', channelBits: 8},
 {id: '50-10-12', hz: 50, depth: '10 / 12', channelBits: 16},
 {id: '60-10-12', hz: 60, depth: '10 / 12', channelBits: 16},
 {id: '30-10-12', hz: 30, depth: '10 / 12', channelBits: 16}
] as const;

export const signalPresets = signalModes.map(mode => ({
 id: mode.id,
 label: `${mode.depth} bitų · ${mode.hz} Hz`,
 capacity: Math.floor(936_000_000 / (mode.hz * 3 * mode.channelBits))
}));

const entryEdges = ['bottom', 'top', 'left', 'right'] as const;
export type SignalEntryEdge = typeof entryEdges[number];

export type SignalPartPositions = Record<string, {x: number; y: number}>;

export interface SignalOutputSettings {
 width: number;
 height: number;
 partsAcross?: number;
 positions?: SignalPartPositions;
}

export const defaultSignalOutput: Readonly<SignalOutputSettings> = {width: 3840, height: 2160};

export interface SignalSettings {
 portCapacity: number;
 preset?: typeof signalModes[number]['id'];
 direction: 'rows' | 'columns';
 entryEdge?: SignalEntryEdge;
 maxTracksPerPort?: number;
 output?: SignalOutputSettings;
 routeMode?: 'manual';
 manualRoutes?: Record<string, Cell[][]>;
 corner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
}

export const defaultSignalSettings: Readonly<SignalSettings> = {
 portCapacity: signalPresets[0].capacity,
 preset: signalPresets[0].id,
 direction: 'columns',
 corner: 'top-left'
};

export function validPortCapacity(value: unknown): value is number {
 return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function validSignalTrackLimit(value: unknown): value is number {
 return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 100;
}

function validPartPositions(value: unknown): boolean {
 if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
 return Object.entries(value).every(([key, point]) =>
  /^\d+,\d+,\d+,\d+$/.test(key) && point && typeof point === 'object'
  && Number.isFinite(point.x) && Number.isFinite(point.y)
  && Math.abs(point.x) <= 10000 && Math.abs(point.y) <= 10000
 );
}

export function validateSignalSettings(value: unknown): value is SignalSettings {
 if (!value || typeof value !== 'object') return false;
 const {portCapacity, preset, direction, entryEdge, corner, maxTracksPerPort, output, routeMode, manualRoutes} = value as SignalSettings;
 return validPortCapacity(portCapacity)
  && (preset === undefined || signalPresets.some(mode => mode.id === preset && mode.capacity === portCapacity))
  && (entryEdge === undefined || entryEdges.includes(entryEdge))
  && (maxTracksPerPort === undefined || validSignalTrackLimit(maxTracksPerPort))
  && (routeMode === undefined || routeMode === 'manual')
  && (manualRoutes === undefined || validManualRoutes(manualRoutes))
  && (output === undefined || (output !== null && typeof output === 'object'
   && validPortCapacity(output.width) && validPortCapacity(output.height)
   && (output.partsAcross === undefined || validSignalTrackLimit(output.partsAcross))
   && (output.positions === undefined || validPartPositions(output.positions))))
  && (direction === 'rows' || direction === 'columns')
  && ['top-left', 'top-right', 'bottom-left', 'bottom-right'].includes(corner)
  && (entryEdge === undefined || corner.split('-').includes(entryEdge));
}

export type BlockRoutingSettings = Pick<SignalSettings, 'direction' | 'entryEdge' | 'corner' | 'maxTracksPerPort'>;

export function signalEntryEdge(settings: BlockRoutingSettings): SignalEntryEdge {
 return settings.entryEdge ?? (settings.corner.startsWith('bottom') ? 'bottom' : 'top');
}

// Coordinates are grid slots; a wide physical cabinet occupies two slots.
export type Cell = {c:number; r:number; span?:number};

export function routeCells(screen: Screen): Cell[] {
 if (!screen.mixed) return stats(screen).cells;
 return cabinetPositions(screen).map(({c,r,span}) => ({c,r,span}));
}

export function cellCenterX(cell:Cell) {
 return cell.c + (cell.span ?? 1) / 2;
}

function activeSlots(cells:Cell[]) {
 return cells.reduce((sum, cell) => sum + (cell.span ?? 1), 0);
}

function validManualRoutes(value: unknown): boolean {
 if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
 let total = 0;
 return Object.entries(value).every(([key, routes]) => {
  if (!/^\d{1,3},\d{1,3},\d{1,3},\d{1,3}$/.test(key) || !Array.isArray(routes) || routes.length > 5000) return false;
  const seen = new Set<string>();
  return routes.every(route => Array.isArray(route) && route.length > 0 && route.every(cell => {
   if (!cell || ![cell.c, cell.r].every(value => Number.isInteger(value) && value >= 0 && value < 100)) return false;
   const id = cellKey(cell);
   if (seen.has(id) || ++total > 100_000) return false;
   seen.add(id);
   return true;
  }));
 });
}

function cellKey({c, r}: Cell) {
 return `${c},${r}`;
}

export function signalPartKey(part: {column: number; row: number; screen: Pick<Screen, 'cols' | 'rows'>}) {
 return `${part.column},${part.row},${part.screen.cols},${part.screen.rows}`;
}

export function routeBounds(cells: Cell[]) {
 let {c: left, r: top} = cells[0];
 let right = left;
 let bottom = top;
 for (const {c, r, span = 1} of cells) {
  left = Math.min(left, c);
  right = Math.max(right, c + span - 1);
  top = Math.min(top, r);
  bottom = Math.max(bottom, r);
 }
 return {left, top, columns: right - left + 1, rows: bottom - top + 1};
}

function footprint(cells: Cell[]) {
 const {columns, rows} = routeBounds(cells);
 return columns * rows;
}

export interface PanelRoute {
 number: number;
 cells: Cell[];
 columns: number;
 rows: number;
 manualIndex?: number;
}

export interface RouteMap {
 cells: Cell[];
 ports: PanelRoute[];
}

export function unassignedCells(plan: RouteMap) {
 const assigned = new Set(plan.ports.flatMap(port => port.cells.map(cellKey)));
 return plan.cells.filter(cell => !assigned.has(cellKey(cell)));
}

function routingAxes(settings: BlockRoutingSettings) {
 const edge = signalEntryEdge(settings);
 const sideEntry = edge === 'left' || edge === 'right';
 const fromBottom = sideEntry ? settings.corner.startsWith('bottom') : edge === 'bottom';
 const fromRight = sideEntry ? edge === 'right' : settings.corner.endsWith('right');
 return {sideEntry, fromBottom, fromRight};
}

function snake(left: number, top: number, columns: number, rows: number, settings: BlockRoutingSettings): Cell[] {
 const {fromBottom, fromRight} = routingAxes(settings);
 const byRows = settings.direction === 'rows';
 const laneLength = byRows ? columns : rows;
 return Array.from({length: columns * rows}, (_, index) => {
  const lane = Math.floor(index / laneLength);
  const step = index % laneLength;
  const offset = lane % 2 ? laneLength - 1 - step : step;
  const x = byRows ? offset : lane;
  const y = byRows ? lane : offset;
  return {c: left + (fromRight ? columns - 1 - x : x), r: top + (fromBottom ? rows - 1 - y : y)};
 });
}

export function rectangularRoutes(screen: Screen, settings: BlockRoutingSettings, panelsPerPort: number) {
 const {cells, left, top} = stats(screen);
 const ports: PanelRoute[] = [];
 const result:{ports:PanelRoute[];cells:Cell[];issue:'gap'|'depth'|null} = {ports, cells, issue:null};
 if (!panelsPerPort || !cells.length) return result;

 const right = Math.max(...cells.map(cell => cell.c));
 const bottom = Math.max(...cells.map(cell => cell.r));
 const edge = signalEntryEdge(settings);
 const sideEntry = edge === 'left' || edge === 'right';
 const reverse = sideEntry ? settings.corner.startsWith('bottom') : settings.corner.endsWith('right');
 const trackCount = sideEntry ? bottom - top + 1 : right - left + 1;
 const tracks = Array.from({length: trackCount}, () => ({length: 0, depth: 0}));

 // A rectangle touching the entry edge must include every panel between
 // that edge and its furthest panel. Adjacent tracks of equal depth can share it.
 for (const {c, r} of cells) {
  const index = sideEntry ? r - top : c - left;
  const track = tracks[reverse ? trackCount - 1 - index : index];
  const depth = edge === 'bottom' ? bottom - r : edge === 'top' ? r - top : edge === 'right' ? right - c : c - left;
  track.length++;
  track.depth = Math.max(track.depth, depth + 1);
 }

 if (tracks.some(track => track.length !== track.depth)) return {...result, issue: 'gap' as const};
 if (tracks.some(track => track.depth > panelsPerPort)) return {...result, issue: 'depth' as const};

 for (let start = 0; start < trackCount;) {
  const {depth} = tracks[start];
  if (!depth) {
   start++;
   continue;
  }
  let end = start + 1;
  while (end < trackCount && tracks[end].depth === depth) end++;
  const capacityTracks = Math.floor(panelsPerPort / depth);
  const maxTracks = Math.min(capacityTracks, settings.maxTracksPerPort ?? capacityTracks);
  const widths=portWidths(end-start,maxTracks,depth>1?verticalEntry(settings):undefined);
  for (const width of widths) {
   const offset = reverse ? trackCount - start - width : start;
   const columns = sideEntry ? depth : width;
   const rows = sideEntry ? width : depth;
   const blockLeft = sideEntry ? (edge === 'right' ? right - depth + 1 : left) : left + offset;
   const blockTop = sideEntry ? top + offset : (edge === 'bottom' ? bottom - depth + 1 : top);
   ports.push({
    number: ports.length + 1, columns, rows,
    cells: snake(blockLeft, blockTop, columns, rows, settings)
   });
   start += width;
  }
 }

 return result;
}

function groupPanels(panels: Cell[], coordinate: (cell: Cell) => number, compare: (a: Cell, b: Cell) => number) {
 const groups = new Map<number, Cell[]>();
 for (const panel of [...panels].sort(compare)) {
  const key = coordinate(panel);
  const group = groups.get(key);
  if (group) group.push(panel);
  else groups.set(key, [panel]);
 }
 return [...groups.values()];
}

export function snakePanelBlock(cells: Cell[], settings: BlockRoutingSettings): Cell[] {
 const {fromBottom, fromRight} = routingAxes(settings);
 const compareX = (a: Cell, b: Cell) => (a.c - b.c) * (fromRight ? -1 : 1);
 const compareY = (a: Cell, b: Cell) => (a.r - b.r) * (fromBottom ? -1 : 1);
 const byRows = settings.direction === 'rows';
 const lane = byRows ? (cell: Cell) => cell.r : (cell: Cell) => cell.c;
 const byLane = byRows ? compareY : compareX;
 const alongLane = byRows ? compareX : compareY;
 const lanes = groupPanels(cells, lane, (a, b) => byLane(a, b) || alongLane(a, b));
 return lanes.flatMap((panels, index) => index % 2 ? panels.reverse() : panels);
}

export function fitPortRoute(path: Cell[], existing: Cell[], panelsPerPort: number): Cell[] {
 const bounds = existing.length ? routeBounds(existing) : undefined;
 let left = bounds?.left ?? Infinity;
 let top = bounds?.top ?? Infinity;
 let right = bounds ? bounds.left + bounds.columns - 1 : -Infinity;
 let bottom = bounds ? bounds.top + bounds.rows - 1 : -Infinity;
 let count = 0;
 for (const {c, r, span = 1} of path) {
  left = Math.min(left, c);
  top = Math.min(top, r);
  right = Math.max(right, c + span - 1);
  bottom = Math.max(bottom, r);
  if ((right - left + 1) * (bottom - top + 1) > panelsPerPort) break;
  count++;
 }
 return path.slice(0, count);
}

function irregularRoutes(cells: Cell[], settings: BlockRoutingSettings, panelsPerPort: number): PanelRoute[] {
 const {sideEntry, fromBottom, fromRight} = routingAxes(settings);
 const compareX = (a: Cell, b: Cell) => (a.c - b.c) * (fromRight ? -1 : 1);
 const compareY = (a: Cell, b: Cell) => (a.r - b.r) * (fromBottom ? -1 : 1);
 const track = sideEntry ? (cell: Cell) => cell.r : (cell: Cell) => cell.c;
 const byTrack = sideEntry ? compareY : compareX;
 const byDepth = sideEntry ? compareX : compareY;
 const ports: PanelRoute[] = [];
 const tracks = groupPanels(cells, track, (a, b) => byTrack(a, b) || byDepth(a, b));
 let block: Cell[] = [];
 let trackCount = 0;

 function addPort(group: Cell[]) {
  // The snake only visits occupied panels. A cable may cross an empty cell
  // or connect offset ends of neighbouring lanes.
  ports.push({number: ports.length + 1, cells: snakePanelBlock(group, settings), ...routeBounds(group)});
 }

 // With missing or mixed cabinets the final panel may be below the top
 // row even for an even-width block. Score the actual end of the last lane.
 if(verticalEntry(settings)){
  const bounds=tracks.map(routeBounds);
  const top=Math.min(...bounds.map(b=>b.top));
  let left=0,right=0,first=0,last=0;
  const best=bestBlocks(tracks.length,(start,end)=>{
   const b=bounds[end-1];
   if(end===start+1){left=b.left;right=b.left+b.columns;first=b.top;last=b.top+b.rows;}
   else{
    left=Math.min(left,b.left);right=Math.max(right,b.left+b.columns);
    first=Math.min(first,b.top);last=Math.max(last,b.top+b.rows);
   }
   if((right-left)*(last-first)>panelsPerPort || end-start>(settings.maxTracksPerPort??Infinity))return;
   const lane=tracks[end-1];
   return lane[(end-start)%2?lane.length-1:0].r===top;
  });
  if(best){
   let start=0;
   for(const width of best.widths){
    addPort(tracks.slice(start,start+width).flat());
    start+=width;
   }
   return ports;
  }
 }

 for (const panels of tracks) {
  if (block.length && (footprint([...block, ...panels]) > panelsPerPort || trackCount === settings.maxTracksPerPort)) {
   addPort(block);
   block = [];
   trackCount = 0;
  }
  if (footprint(panels) > panelsPerPort) {
   let start = 0;
   while (start < panels.length) {
    const piece = fitPortRoute(panels.slice(start), [], panelsPerPort);
    if (!piece.length) throw Error('Į portą netelpa viena panelė.');
    addPort(piece);
    start += piece.length;
   }
  } else {
   block.push(...panels);
   trackCount++;
  }
 }
 if (block.length) addPort(block);
 return ports;
}

function manualPlan(screen: Screen, routes: Cell[][]) {
 const cells = routeCells(screen);
 const unassigned = new Map(cells.map(cell => [cellKey(cell),cell]));
 const ports: PanelRoute[] = [];
 for (const [manualIndex, route] of routes.entries()) {
  const active:Cell[] = [];
  for (const saved of route) {
   const key=cellKey(saved), current=unassigned.get(key);
   if (current) { active.push(current); unassigned.delete(key); }
  }
  if (active.length) ports.push({number: ports.length + 1, cells: active, manualIndex, ...routeBounds(active)});
 }
 return {cells, ports, issue: null};
}

export function signalPlan(screen: Screen, settings = screen.signal ?? defaultSignalSettings,
 partKey = signalPartKey({column: 0, row: 0, screen})) {
 const panelPixels = screen.panel.resX * screen.panel.resY;
 const panelsPerPort = Math.floor(settings.portCapacity / panelPixels);
 const manual = settings.routeMode === 'manual';
 const mixedCells = screen.mixed && !manual ? routeCells(screen) : null;
 const tooWide = mixedCells?.some(cell => (cell.span ?? 1) > panelsPerPort);
 const rectangular = manual
  ? manualPlan(screen, settings.manualRoutes?.[partKey] ?? [])
  : mixedCells ? {cells:mixedCells, ports:tooWide?[]:irregularRoutes(mixedCells,settings,panelsPerPort),
     issue:tooWide?'cabinet' as const:null}
  : rectangularRoutes(screen, settings, panelsPerPort);
 let routes = rectangular;
 if (!manual && !mixedCells && panelsPerPort && rectangular.cells.length && screen.removed.length) {
  if (footprint(rectangular.cells) !== rectangular.cells.length) {
   const ports = irregularRoutes(rectangular.cells, settings, panelsPerPort);
   if (rectangular.issue || ports.length < rectangular.ports.length ||
    (ports.length===rectangular.ports.length && topBackupCount(ports)>topBackupCount(rectangular.ports)))
    routes = {...rectangular, ports, issue: null};
  }
 }
 return {
  ...routes, panelPixels, panelsPerPort, pixels: activeSlots(routes.cells) * panelPixels,
  ports: routes.ports.map(port => {
   const pixels = port.columns * port.rows * panelPixels;
   return {...port, pixels, activePixels: activeSlots(port.cells) * panelPixels, remaining: settings.portCapacity - pixels};
  })
 };
}

export function topBackupCount(ports:PanelRoute[]){
 return ports.filter(port=>port.cells.at(-1)?.r===0).length;
}

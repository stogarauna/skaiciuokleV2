import {cabinetPositions} from './mixed-panels.ts';
import {powerEntryTracks, powerNeighbors} from './power-edges.ts';
import type {PowerSettings} from './power.ts';
import type {Screen} from './project.ts';
import type {Cell} from './signal.ts';

const key = (c: number, r: number) => `${c},${r}`;

export function validManualPowerRoutes(value: unknown): value is Cell[][] {
 if (!Array.isArray(value) || value.length > 5000) return false;
 const seen = new Set<string>();
 for (const route of value) {
  if (!Array.isArray(route) || !route.length || route.length > 5000 - seen.size) return false;
  for (const cell of route) {
   if (!cell || ![cell.c, cell.r].every(n => Number.isInteger(n) && n >= 0 && n < 100)
    || (cell.span !== undefined && cell.span !== 1 && cell.span !== 2)) return false;
   const id = key(cell.c, cell.r);
   if (seen.has(id)) return false;
   seen.add(id);
  }
 }
 return true;
}

function manualDrawing(screen: Screen, settings: PowerSettings) {
 const cabinets = cabinetPositions(screen);
 const cells: Cell[] = cabinets.map(({c, r, span}) => span === 1 ? {c, r} : {c, r, span});
 const bySlot = new Map<string, Cell>();
 const watts = new Map<Cell, number | null>();
 for (const [index, cell] of cells.entries()) {
  watts.set(cell, cabinets[index].panel.power);
  for (let x = cell.c; x < cell.c + (cell.span ?? 1); x++) bySlot.set(key(x, cell.r), cell);
 }
 const neighbors = powerNeighbors(cells, true);
 const entries = powerEntryTracks(cells, settings);
 const assigned = new Set<Cell>();
 const starts = new Set<number>();
 const routes: Cell[][] = [];
 const loads: number[] = [];

 // A temporarily invalid saved circuit remains editable under its original M number.
 const saved = settings.manualRoutes ?? [];
 const owners = new Map<Cell, number>();
 for (const [index, route] of saved.entries()) {
  for (const {c,r} of route) {
   const cell = bySlot.get(key(c,r));
   if (cell) owners.set(cell, index);
  }
 }
 function append(index: number, selection: Cell[], restoring = false) {
  const added: Cell[] = [];
  let issue: string | null = null;
  if (!Number.isInteger(index) || index < 0 || index > routes.length) {
   return {cells: added, issue: 'Pasirinkite esamą grandinę arba pradėkite naują.'};
  }
  const route = routes[index] ?? [];
  let load = loads[index] ?? 0;
  for (const point of selection) {
   const cell = bySlot.get(key(point.c, point.r));
   if (!cell) { issue = 'Šioje vietoje aktyvios panelės nėra.'; break; }
   if (assigned.has(cell)) { issue = 'Ši panelė jau prijungta.'; break; }
   const owner = owners.get(cell);
   if (!restoring && owner !== undefined && owner !== index) {
    issue = `Panelė išsaugota M${owner + 1} grandinėje. Pirmiausia perbraižykite arba pašalinkite tą grandinę.`; break;
   }
   if (!route.length && !entries.get(cell)?.some(track => !starts.has(track))) {
    issue = settings.direction === 'rows'
     ? 'Grandinę pradėkite atskiros eilės pasirinktame krašte.'
     : 'Grandinę pradėkite atskiro stulpelio pasirinktame krašte.';
    break;
   }
   const previous = route.at(-1);
   if (previous && !neighbors.get(previous)?.includes(cell)) {
    issue = 'Tęskite nuo paskutinės panelės į gretimą, besiliečiančią kraštu arba kampu.'; break;
   }
   const power = watts.get(cell);
   if (!power || power < 0) { issue = 'Nenurodyta panelės galia.'; break; }
   if (load + power > settings.limitW) { issue = 'Ši panelė viršytų grandinės W ribą.'; break; }
   if (!route.length) {
    starts.add(entries.get(cell)!.find(track => !starts.has(track))!);
    routes[index] = route;
   }
   route.push(cell);
   assigned.add(cell);
   load += power;
   loads[index] = load;
   added.push(cell);
  }
  return {cells: added, issue};
 }

 // Replay saved paths against the live cabinet geometry and rating. A break leaves
 // the rest of that circuit unassigned; later circuits can still be valid.
 let firstIssue: string | null = null;
 for (const [index, route] of saved.entries()) {
  routes.push([]);
  const {issue} = append(index, route, true);
  if (issue && !firstIssue) firstIssue = `Išsaugota M${index + 1} grandinė pasikeitė. ${issue}`;
 }
 const unassigned = cells.length - assigned.size;
 const incomplete = unassigned ? `Neprijungtų panelių skaičius: ${unassigned}.` : '';
 const numbers = routes.flatMap((route, i) => route.length ? [i + 1] : []);
 return {append, routes: routes.filter(route => route.length), numbers, unassigned, routingIssue: [firstIssue, incomplete].filter(Boolean).join(' ') || null};
}

export function manualPowerRouteState(screen: Screen, settings: PowerSettings) {
 const {routes, numbers, unassigned, routingIssue} = manualDrawing(screen, settings);
 return {routes, numbers, unassigned, routingIssue};
}

export function previewManualPowerRoute(screen: Screen, settings: PowerSettings, index: number, selection: Cell[]) {
 return manualDrawing(screen, settings).append(index, selection);
}

export function replaceManualPowerRoute(settings: PowerSettings, index: number, route: Cell[]): Cell[][] {
 const saved = [...settings.manualRoutes ?? []];
 if (route.length) saved[index] = route;
 else saved.splice(index, 1);
 return saved;
}

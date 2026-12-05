import type {Cell} from './signal.ts';

// The normal sweeps handle large walls. For small cutouts, a valid plan can
// require ending one feed early so another can turn into an isolated tip.
export function searchEdgeCircuits(cells: Cell[], neighbors: Map<Cell, Cell[]>, entries: Map<Cell, number[]>,
 limit: number, watts: (cell: Cell) => number): Cell[][] | null {
 if (!cells.length || cells.length > 16 || !entries.size) return null;
 const index = new Map(cells.map((cell, i) => [cell, i]));
 const adjacent = cells.map(cell => neighbors.get(cell)!.map(next => index.get(next)!));
 const loads = cells.map(watts);
 const walk: number[] = [];
 const routes = new Map<number, number[]>();
 const visited = new Set<number>();
 const maxWalkStates = 24000;
 function extend(last: number, mask: number, load: number) {
  const state = mask * cells.length + last;
  if (visited.has(state) || visited.size >= maxWalkStates) return;
  visited.add(state);
  walk.push(last);
  if (!routes.has(mask)) routes.set(mask, [...walk]);
  for (const next of adjacent[last]) {
   const bit = 1 << next;
   if (!(mask & bit) && load + loads[next] <= limit) extend(next, mask | bit, load + loads[next]);
  }
  walk.pop();
 }
 for (const start of entries.keys()) {
  const i = index.get(start)!;
  if (loads[i] <= limit) extend(i, 1 << i, loads[i]);
 }
 // Disjoint candidates necessarily use distinct entry tracks. Each track
 // has one outermost physical cabinet, including both slots of wide panels.
 const covering: number[][] = cells.map(() => []);
 const candidates = [...routes.entries()].sort((a,b) => b[1].length - a[1].length);
 for (const [mask, path] of candidates) {
  for (const i of path) covering[i].push(mask);
 }
 const priority = cells.map((_,i) => i).sort((a,b) => covering[a].length - covering[b].length);
 const failed = new Set<number>();
 const selected: number[] = [];
 let checks = 0;
 const maxChoices = 100000;
 function cover(remaining: number): boolean {
  if (!remaining) return true;
  if (failed.has(remaining) || checks >= maxChoices) return false;
  const next = priority.find(i => remaining & (1 << i))!;
  for (const candidate of covering[next]) {
   if (++checks > maxChoices) break;
   if ((remaining & candidate) !== candidate) continue;
   selected.push(candidate);
   if (cover(remaining ^ candidate)) return true;
   selected.pop();
  }
  failed.add(remaining);
  return false;
 }
 if (!cover((1 << cells.length) - 1)) return null;
 return selected.map(mask => routes.get(mask)!.map(i => cells[i]))
  .sort((a,b) => index.get(a[0])! - index.get(b[0])!);
}

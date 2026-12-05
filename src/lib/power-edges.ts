import type {PowerSettings} from './power.ts';
import type {Cell} from './signal.ts';

// Only the first occupied cabinet as seen from the chosen side owns that
// track's entry. A wide cabinet may own two columns, but is still one inlet.
export function powerEntryTracks(cells: Cell[], settings: PowerSettings): Map<Cell, number[]> {
 const byRows = settings.direction === 'rows';
 const high = byRows ? settings.edge === 'right' : settings.edge === 'bottom';
 const entries = new Map<number, Cell>();
 for (const cell of cells) {
  const first = byRows ? cell.r : cell.c;
  const count = byRows ? 1 : cell.span ?? 1;
  for (let lane = first; lane < first + count; lane++) {
   const other = entries.get(lane);
   const depth = byRows ? cell.c : cell.r;
   const previous = other && (byRows ? other.c : other.r);
   if (previous === undefined || (high ? depth > previous : depth < previous)) entries.set(lane, cell);
  }
 }
 const tracks = new Map<Cell, number[]>();
 for (const [lane, cell] of entries) {
  const lanes = tracks.get(cell);
  if (lanes) lanes.push(lane);
  else tracks.set(cell, [lane]);
 }
 return tracks;
}

export function powerNeighbors(cells: Cell[], includeCorners = false): Map<Cell, Cell[]> {
 const slots = new Map<string, Cell>();
 for (const cell of cells) {
  for (let x = cell.c; x < cell.c + (cell.span ?? 1); x++) slots.set(x + ',' + cell.r, cell);
 }
 const neighbors = new Map<Cell, Cell[]>();
 for (const cell of cells) {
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
  if (includeCorners) {
   for (const x of [c - 1, c + span]) { visit(x, r - 1); visit(x, r + 1); }
  }
  neighbors.set(cell, [...adjacent]);
 }
 return neighbors;
}

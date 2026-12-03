/** Total mass over [start, end] in metres. Equal endpoints denote a point load. */
export type BeamLoad = { start: number; end: number; kg: number };

/**
 * Vertical static reactions (kg equivalent) of a straight, continuous beam with
 * constant EI, free ends and level, rigid supports. Negative values indicate
 * that the assumed support would need to push downward.
 */
export function beamReactions(width: number, supports: readonly number[], loads: readonly BeamLoad[]): number[] {
 const count = supports.length;
 const last = count - 1;
 if (!Number.isFinite(width) || width <= 0 || count < 2 || count > 8 ||
     supports.some((x, i) => !Number.isFinite(x) || x < 0 || x > width ||
       (i > 0 && x - supports[i - 1] <= 64 * Number.EPSILON * width))) {
  throw Error('Netinkamos santvaros arba jos atramų koordinatės.');
 }
 const spans = supports.slice(1).map((x, i) => x - supports[i]);
 const reactions = Array<number>(count).fill(0);
 const moments = Array<number>(count).fill(0);
 const rhs = Array<number>(count).fill(0);
 let total = 0, firstMoment = 0;

 function addPiece(start: number, end: number, kg: number) {
  const centre = start + (end - start) / 2;
  const right = supports.findIndex(x => x >= centre);
  if (right >= 0 && centre === supports[right]) {
   reactions[right] += kg;
  } else if (right === 0 || right === -1) {
   const i = right === 0 ? 0 : last;
   reactions[i] += kg;
   moments[i] -= kg * Math.abs(supports[i] - centre);
  } else {
   const left = right - 1, h = spans[left];
   const a = (centre - supports[left]) / h, b = (supports[right] - centre) / h;
   reactions[left] += kg * b;
   reactions[right] += kg * a;
   // Three-moment equation. The two first moments of the simple-span
   // moment diagram have cubic point-load influence functions. Integrate
   // them exactly over this piece; its half-length is zero for a point.
   const half = (end - start) / (2 * h);
   rhs[left] -= kg * h * h * b * (a * (1 + b) - half * half);
   rhs[right] -= kg * h * h * a * (b * (1 + a) - half * half);
  }
 }

 for (const {start, end, kg} of loads) {
  if (![start, end, kg].every(Number.isFinite) || start < 0 || end < start || end > width || kg < 0) {
   throw Error('Netinkama apkrovos vieta, ilgis arba masė.');
  }
  total += kg;
  firstMoment += kg * (start + (end - start) / 2);
  if (start === end) {
   addPiece(start, end, kg);
  } else {
   const cuts = [...supports.filter(x => x > start && x < end), end];
   let from = start;
   for (const to of cuts) {
    addPiece(from, to, kg * ((to - from) / (end - start)));
    from = to;
   }
  }
 }

 // Solve Clapeyron's tridiagonal system for the interior support moments.
 // Each exterior support moment is already fixed by its loaded overhang.
 if (count > 2) {
  const diagonal = spans.map((h, i) => i === 0 ? 0 : 2 * (spans[i - 1] + h));
  rhs[1] -= spans[0] * moments[0];
  for (let i = 2; i < last; i++) {
   const factor = spans[i - 1] / diagonal[i - 1];
   diagonal[i] -= factor * spans[i - 1];
   rhs[i] -= factor * rhs[i - 1];
  }
  for (let i = last - 1; i > 0; i--) {
   moments[i] = (rhs[i] - spans[i] * moments[i + 1]) / diagonal[i];
  }
 }
 for (let i = 0; i < last; i++) {
  const shear = (moments[i + 1] - moments[i]) / spans[i];
  reactions[i] += shear;
  reactions[i + 1] -= shear;
 }
 const forceError = Math.abs(reactions.reduce((sum, r) => sum + r, 0) - total);
 const momentError = Math.abs(reactions.reduce((sum, r, i) => sum + r * supports[i], 0) - firstMoment);
 if (![total, firstMoment, forceError, momentError].every(Number.isFinite) ||
     forceError > 1e-9 * total || momentError / width > 1e-9 * total) {
  throw Error('Nepavyko patvirtinti santvaros jėgų ir momentų pusiausvyros.');
 }
 return reactions;
}

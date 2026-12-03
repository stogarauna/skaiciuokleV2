import type {BeamLoad} from './beam-reactions.ts';
import {defaultMounting, hangingFrameWeight, hangingPlan, selectedSlingLength, type EquipmentWeights} from './mounting.ts';
import {stats, type Screen} from './project.ts';

const mmFormat = new Intl.NumberFormat('lt-LT', {maximumFractionDigits: 2});

/** The lower local-X screen edge and all coordinates are measured from the same truss end. */
export function slingLayout(screen: Screen, start: number, beamWidth: number): {positions: number[]; issue?: string} {
 const plan = hangingPlan(screen);
 if (!plan.supported || plan.attachments < 1) {
  return {positions: [], issue: 'Stropų vietoms nustatyti reikia teigiamo, iš 0,5 m besidalijančio ekrano pločio.'};
 }
 if (!Number.isFinite(start) || !Number.isFinite(beamWidth) || beamWidth <= 0) {
  return {positions: [], issue: 'Patikrinkite ekrano pradžios koordinatę ir santvaros ilgį.'};
 }
 const tolerance = 32 * Number.EPSILON * Math.max(1, Math.abs(start), beamWidth, plan.width);
 const positions: number[] = [], outside: string[] = [];
 for (let i = 0; i < plan.attachments; i++) {
  let x = start + .25 + i * .5;
  if (Math.abs(x) <= tolerance) x = 0;
  else if (Math.abs(x - beamWidth) <= tolerance) x = beamWidth;
  positions.push(x);
  if (x < 0 || x > beamWidth) {
   const mm = 1000 * (x < 0 ? -x : x - beamWidth);
   const amount = mm < .01 ? '<0,01' : mmFormat.format(mm);
   outside.push(`S${i + 1} – ${amount} mm už santvaros ${x < 0 ? 'pradžios' : 'pabaigos'}`);
  }
 }
 return outside.length ? {positions, issue: 'Vertikalių stropų vietos už santvaros ribų. ' + outside.join(', ') + '. Patikslinkite tvirtinimo vietą ant santvaros.'} : {positions};
}

function knownMass(kg: number | null, name: string): number {
 if (kg === null || !Number.isFinite(kg) || kg < 0) throw Error('Patikrinkite masę (' + name + ').');
 return kg;
}

const differentShares = (a: number, b: number) => Math.abs(a - b) > 16 * Number.EPSILON * Math.max(a, b);

export function requiresHalfFramePosition(screen: Screen): boolean {
 const plan = hangingPlan(screen);
 if (plan.fullFrames === 0 || plan.halfFrames !== 1) return false;
 const full = hangingFrameWeight(screen, 1), half = hangingFrameWeight(screen, .5);
 return full !== null && half !== null && differentShares(full / 2, half);
}

/** Caller verifies the hanging screen has equal panel mass across its width and continuous columns. */
export function slingPointLoads(screen: Screen, weights: EquipmentWeights, positions: readonly number[]): BeamLoad[] {
 const plan = hangingPlan(screen);
 if (!plan.supported || positions.length === 0 || positions.length !== plan.attachments ||
     positions.some((x, i) => !Number.isFinite(x) || (i > 0 && x <= positions[i - 1]))) {
  throw Error('Stropų vietos neatitinka ekrano pakabinimo rėmų.');
 }
 const mounting = screen.mounting ?? defaultMounting();
 const panels = knownMass(stats(screen).weight, 'panelės');
 const sling = knownMass(weights[`sling${selectedSlingLength(mounting)}`], 'stropas');
 const shackle = knownMass(weights.shackle, 'šekelis');
 const fullShare = plan.fullFrames ? knownMass(hangingFrameWeight(screen, 1), '1 m rėmas') / 2 : 0;
 const halfShare = plan.halfFrames ? knownMass(hangingFrameWeight(screen, .5), '0,5 m rėmas') : 0;
 const halfAfter = mounting.halfFrameAfter;
 const mixedFrames = plan.fullFrames > 0 && plan.halfFrames === 1;
 if (mixedFrames && differentShares(halfShare, fullShare) &&
     (halfAfter === undefined || !Number.isInteger(halfAfter) || halfAfter < 0 || halfAfter > plan.fullFrames)) {
  throw Error('Pasirinkite 0,5 m rėmo vietą skaičiuojant nuo ekrano pradžios.');
 }
 const common = panels / positions.length + sling + shackle;
 return positions.map((x, i) => {
  const usesHalf = plan.fullFrames === 0 || (mixedFrames && halfAfter !== undefined && i === 2 * halfAfter);
  const kg = knownMass(common + (usesHalf ? halfShare : fullShare), 'apkrova stropui');
  return {start: x, end: x, kg};
 });
}

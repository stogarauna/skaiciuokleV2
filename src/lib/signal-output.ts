import {automaticRegions,balancedRegions,signalRegions,regionKey,stripColumnLimit} from './panel-divisions.ts';
import type {Screen} from './project.ts';
import type {Box, MapPosition} from './map-layout.ts';
import {cabinetPositions} from './mixed-panels.ts';
import {defaultSignalSettings, signalPartKey, signalPlan} from './signal.ts';

export interface SignalOutputPart {
 number: number;
 column: number;
 row: number;
 width: number;
 height: number;
 screen: Screen;
 plan: ReturnType<typeof signalPlan>;
 destination?: MapPosition;
}

export function signalOutputs(screen: Screen, settings = screen.signal ?? defaultSignalSettings) {
 const parts: SignalOutputPart[] = [];
 const {resX, resY} = screen.panel;
 const split=screen.pixelMap?.split;
 if(split?.axis==='manual'){
  return {parts:planRegions(screen,settings,split.regions,split.positions),issue:null,minAcross:1};
 }
 const output = settings.output;
 if(split && !output && !settings.manualRoutes){
  const regions=split.positions?balancedRegions(screen,split.count,split.axis):automaticRegions(screen,split.count,split.axis);
  if(regions.length)return {parts:planRegions(screen,settings,regions,split.positions),issue:null,minAcross:1};
 }
 if (!output) {
  parts.push({
   number: 1, column: 0, row: 0, width: screen.cols * resX, height: screen.rows * resY,
   screen, plan: signalPlan(screen, settings)
  });
  return {parts, issue: null, minAcross: 1};
 }

 const {regions,issue,minAcross}=signalRegions(screen,settings,output);
 const positions=regions.map(region=>screen.pixelMap?.outByRegion?.[regionKey(region)]);
 return {parts:planRegions(screen,settings,regions,positions),issue,minAcross};
}

function planRegions(screen:Screen,settings:typeof defaultSignalSettings,regions:Box[],destinations?:(MapPosition|undefined)[]) {
 const {resX,resY,widthM,heightM}=screen.panel;
 const removed = new Set(screen.removed);
 const wide = new Set(screen.mixed?.anchors);
 const parts:SignalOutputPart[]=[];
 let portOffset = 0;
 for(const [index,{x:column,y:row,width,height}] of regions.entries()){
  const removedInPart: string[] = [], wideInPart:string[]=[];
  for (let r = 0; r < height; r++) {
   for (let c = 0; c < width; c++) {
    const key=`${column+c},${row+r}`;
    if (removed.has(key)) removedInPart.push(`${c},${r}`);
    if (wide.has(key)) wideInPart.push(`${c},${r}`);
   }
  }
  const part: Screen = {
   ...screen, cols: width, rows: height, removed: removedInPart,
   x: screen.x + column * widthM, y: screen.y + row * heightM, signal: settings
  };
  if(screen.mixed)part.mixed={large:screen.mixed.large,anchors:wideInPart};
  const limit=width<screen.cols?stripColumnLimit(screen,settings,height):undefined;
  const routing=limit && limit<width?{...settings,maxTracksPerPort:limit}:settings;
  const plan = signalPlan(part, routing, signalPartKey({column, row, screen: part}));
  const ports = plan.ports.map(port => ({...port, number: port.number + portOffset}));
  portOffset += ports.length;
  // Signal routing uses the address only. The preview state belongs to Pixel Map.
  const dest=destinations?.[index];
  parts.push({
   number: index + 1, column, row, width: width * resX, height: height * resY,
   screen: part, plan: {...plan, ports}, ...(dest?{destination:{output:dest.output,x:dest.x,y:dest.y}}:{})
  });
 }
 return parts;
}

type NumberingScreen = Pick<Screen,'cols'> & Partial<Screen>;
const numberingCache = new WeakMap<Screen, {layout:Screen['mixed']; removed:string[]; cols:number; rows:number; numbers:Map<string,number>}>();
export function physicalPanelNumber(screen: NumberingScreen, part: Pick<SignalOutputPart, 'column' | 'row'>, cell: {c: number; r: number}) {
 const r=part.row+cell.r,c=part.column+cell.c;
 if(screen.mixed){
  const original=screen as Screen;
  let cached=numberingCache.get(original);
  if(!cached||cached.layout!==original.mixed||cached.removed!==original.removed||cached.cols!==original.cols||cached.rows!==original.rows){
   const numbers=new Map(cabinetPositions(original).map(p=>[`${p.c},${p.r}`,p.number]));
   cached={layout:original.mixed,removed:original.removed,cols:original.cols,rows:original.rows,numbers};numberingCache.set(original,cached);
  }
  const number=cached.numbers.get(`${c},${r}`);
  if(number!==undefined)return number;
 }
 return r*screen.cols+c+1;
}

export function signalLineSummary(output: ReturnType<typeof signalOutputs>) {
 let count = 0;
 let unassigned = 0;
 let overloaded = false;
 for (const {plan} of output.parts) {
  count += plan.ports.length;
  unassigned += plan.cells.length;
  for (const port of plan.ports) {
   unassigned -= port.cells.length;
   overloaded ||= port.remaining < 0;
  }
 }
 return {count, backup: count, total: count * 2, unassigned, complete: !output.issue && unassigned === 0 && !overloaded};
}

import type {Screen} from './project.ts';
import {powerPlanIssue} from './power.ts';
import {outletsPerPhase,phaseNames,type StageboxPlan} from './stagebox.ts';
import {signalLineSummary,signalOutputs} from './signal-output.ts';

type SignalLines=ReturnType<typeof signalLineSummary>;

// Count the routes in the actual plans. Linked stageboxes share an inlet,
// whereas identical circuits on separate screens use independent feeds.
export function connectionSummary(
 distribution:StageboxPlan,
 linesFor:(screen:Screen,index:number)=>SignalLines=screen=>signalLineSummary(signalOutputs(screen))
){
 const byScreen=new Map<string,{feeds:number;boxes:number}>();
 for(const feed of distribution.feeds){
  const counts=byScreen.get(feed.screenId)??{feeds:0,boxes:0};
  counts.feeds++;
  counts.boxes+=feed.boxCount;
  byScreen.set(feed.screenId,counts);
 }
 const rows=distribution.screenPlans.map(({screen,plan},index)=>({
  screen, circuits:plan.ports.length,
  ...(byScreen.get(screen.id)??{feeds:0,boxes:0}),
  powerIssue:plan.cells.length?powerPlanIssue(plan):null,
  lines:linesFor(screen,index)
 }));
 const circuits=rows.reduce((sum,row)=>sum+row.circuits,0);
 const outlets=distribution.boxCount*phaseNames.length*outletsPerPhase;
 const main=rows.reduce((sum,row)=>sum+row.lines.count,0);
 const backup=rows.reduce((sum,row)=>sum+row.lines.backup,0);
 return {
  rows,circuits,feeds:distribution.feeds.length,boxes:distribution.boxCount,
  outlets,freeOutlets:outlets-circuits,powerIncomplete:distribution.incomplete,
  main,backup,utp:main+backup,signalIncomplete:rows.some(row=>!row.lines.complete)
 };
}

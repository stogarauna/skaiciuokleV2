import type {jsPDF} from 'jspdf';
import {appendRoutingSheet,type RoutingWall} from './pdf-routing.ts';
import type {Screen} from './project.ts';
import {cabinetCounts} from './mixed-panels.ts';
import {physicalPanelNumber, signalLineSummary, type signalOutputs} from './signal-output.ts';
import {routeCells, type signalPlan} from './signal.ts';

type SignalPlan = ReturnType<typeof signalPlan>;
const format = (value: number) => new Intl.NumberFormat('lt-LT').format(value).replace(/\u00a0/g,' ');

function unavailable(plan: SignalPlan) {
 if (!plan.cells.length) return 'Aktyvių panelių nėra.';
 if (!plan.issue && plan.panelsPerPort) return 'Panelės dar neprijungtos.';
 if (plan.issue === 'cabinet') return 'Bent vienos panelės raiška viršija porto pikselių ribą.';
 if (!plan.panelsPerPort) return `Vienai panelei reikia bent ${format(plan.panelPixels)} px.`;
 return 'Porto pikselių limito neužtenka pilnai eilei arba stulpeliui.';
}

export function appendSignalSheet(doc:jsPDF, screens:Screen[], outputs:ReturnType<typeof signalOutputs>[]) {
 let main=0,incomplete=false;
 const walls:RoutingWall[]=screens.map((screen,index)=>{
  const output=outputs[index], lines=signalLineSummary(output);
  main+=lines.count;
  incomplete ||= !lines.complete;
  const entries:string[]=[],notes:string[]=[];
  if(output.issue)notes.push(output.issue);
  for(const part of output.parts){
   const partName=screen.signal?.output||part.destination?`Dalis ${part.number} · `:'';
   const position=part.destination;
   const address=position?` · OUT ${position.output} · X ${position.x}, Y ${position.y}`:'';
   if(partName)notes.push(`${partName}${part.width} × ${part.height} px${address}`);
   for(const port of part.plan.ports){
    const start=physicalPanelNumber(screen,part,port.cells[0]);
    const backup=physicalPanelNumber(screen,part,port.cells.at(-1)!);
    entries.push(`${partName}P${port.number} / ${start} / ${backup} / ${format(port.cells.length)}${port.remaining<0?' · Viršytas limitas':''}`);
   }
   const assigned=part.plan.ports.reduce((count,port)=>count+port.cells.length,0);
   if(!part.plan.ports.length)notes.push(partName+unavailable(part.plan));
   else if(assigned<part.plan.cells.length)notes.push(`${partName}Neprijungta ${format(part.plan.cells.length-assigned)} panelių`);
  }
  if(screen.mixed)notes.push(cabinetCounts(screen).map(({panel,count})=>`${panel.name} · ${count} vnt.`).join('     '));
  return {screen,entries,notes,
   parts:output.parts.length?output.parts.map(part=>({column:part.column,row:part.row,plan:part.plan,numbering:part}))
    :[{column:0,row:0,plan:{cells:routeCells(screen),ports:[]}}],
   summary: output.issue?'Nepilna':`${lines.count} + ${lines.backup} = ${lines.total}${lines.complete?'':' · nepilna'}`
  };
 });
 appendRoutingSheet(doc,walls,'P','Signalo komutacija',
  `UTP linijos: ${main} pagr. + ${main} atsarg. = ${main*2}${incomplete?' · nepilna':''}`,
  'UTP · pagr. + atsarg.', 'Portas / pagrindinė panelė / backup panelė / panelių kiekis');
}

import type {jsPDF} from 'jspdf';
import {appendRoutingSheet,type RoutingWall} from './pdf-routing.ts';
import {physicalPanelNumber} from './signal-output.ts';
import {powerPlanIssue} from './power.ts';
import {stageboxOutlet, stageboxPowerSettings, type StageboxPlan} from './stagebox.ts';

const number=new Intl.NumberFormat('lt-LT',{maximumFractionDigits:2});
const watts=(value:number)=>number.format(value).replace(/\u00a0/g,' ')+' W';

export function appendPowerSheet(doc:jsPDF,distribution:StageboxPlan) {
 let circuits=0;
 const walls:RoutingWall[]=distribution.screenPlans.map(({screen,plan})=>{
  const assignments=distribution.assignments.get(screen.id);
  const issue=powerPlanIssue(plan);
  circuits+=plan.ports.length;
  const entries=plan.ports.map(port=>{
   const start=physicalPanelNumber(screen,{row:0,column:0},port.cells[0]);
   const outlet=assignments?.get(port.number);
   return `M${port.number} / ${start} / ${watts(port.watts)}${outlet?' / '+stageboxOutlet(outlet):''}`;
  });
  return {screen,parts:[{column:0,row:0,plan}],entries,notes:issue?[issue]:[],
   summary:`${issue && !plan.ports.length ? '—' : plan.ports.length} / ${watts(stageboxPowerSettings(screen).limitW)}`};
 });
 appendRoutingSheet(doc,walls,'M','Maitinimo komutacija',
  `Iš viso grandinių: ${circuits}${distribution.incomplete?' · nepilna':''}`,
  'Grandinių kiekis / riba', 'Grandinė / įėjimo panelė / apkrova / išvadas');
}

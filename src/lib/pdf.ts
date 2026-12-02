import {supportLoads,supportScopeNote} from './support-loads.ts';
import {riggingColumns,riggingRows,trussStockRows,type ReportTruss} from './rigging-summary.ts';
import {configuredTruss,mountingSummary,trussSourceLabels} from './mounting.ts';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { stats, type Project } from './project.ts';
import {outletsPerPhase,phaseLimitW,phaseNames,stageboxPlan} from './stagebox.ts';
import {signalOutputs,signalLineSummary} from './signal-output.ts';
import {appendSignalSheet} from './pdf-signal.ts';
import {drawScreenOverview} from './pdf-overview.ts';
import {drawPdfVideoProjektaiLogo} from './videoprojektai-logo.ts';
import {appendPowerSheet} from './pdf-power.ts';
const f=(n:number,d=2)=>new Intl.NumberFormat('lt-LT',{maximumFractionDigits:d}).format(n).replace(/\u00a0/g,' ');
function drawOverviewSection(doc:jsPDF,screens:Project['screens'],outputs:ReturnType<typeof signalOutputs>[],top:number) {
 if(!screens.length)return top;
 const rows=screens.map((screen,index)=>{
  const {pxW,pxH,n}=stats(screen),parts=outputs[index].parts;
  const partNames=parts.length>4?`Dalys 1–${parts.length}`:parts.map(part=>'Dalis '+part.number).join(' · ');
  const name=screen.name.trim()||'Ekranas';
  return [String(index+1),parts.length>1?name+'\n'+partNames:name,
   `${f(screen.cols*screen.panel.widthM)} × ${f(screen.rows*screen.panel.heightM)}`,`${pxW} × ${pxH}`,String(n)];
 });
 const fontSize=8.5,sideNameWidth=40;
 doc.setFontSize(fontSize);
 const nameLines=rows.reduce((total,row)=>total+doc.splitTextToSize(row[1],sideNameWidth-3).length,0);
 // Keep a compact key beside the drawing. Larger keys run full-width below it and paginate normally.
 const sideBySide=rows.length<=18 && nameLines<=23;
 const chartWidth=sideBySide?138:273;
 const chartHeight=sideBySide?Math.min(105,Math.max(64,8+rows.length*6.35)):70;
 doc.setFontSize(10);doc.setTextColor(36,67,79);doc.text('Ekranų išdėstymas',12,top+2);
 const chartTop=top+5;
 doc.setDrawColor(214,223,231);doc.setFillColor(247,250,252);doc.setLineWidth(.2);
 doc.rect(12,chartTop,chartWidth,chartHeight,'FD');
 drawScreenOverview(doc,screens,outputs,{x:14,y:chartTop+2,width:chartWidth-4,height:chartHeight-4});
 const tableX=sideBySide?154:12;
 autoTable(doc,{
  startY:sideBySide?chartTop:chartTop+chartHeight+4,
  margin:{top:12,left:tableX,right:12,bottom:14},
  head:[['Nr.','Ekranas','Dydis, m','Raiška, px','Panelės, vnt.']],body:rows,
  rowPageBreak:'avoid',styles:{font:'OpenSans',fontStyle:'normal',fontSize,cellPadding:1.3, valign:'middle'},
  headStyles:{fillColor:[35,65,72]},alternateRowStyles:{fillColor:[244,247,248]},
  columnStyles:{0:{cellWidth:9,halign:'center'},1:{cellWidth:sideBySide?sideNameWidth:'auto'},4:{cellWidth:21,halign:'right'}}
 });
 const end=(doc as unknown as {lastAutoTable:{finalY:number}}).lastAutoTable.finalY;
 return sideBySide?Math.max(chartTop+chartHeight,end)+4:end+4;
}
export function createProjectPDF(project:Project,fontBase64:string,date=new Date(),trusses:ReadonlyMap<string,ReportTruss>=new Map()):jsPDF {
 const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4',compress:true});
 doc.addFileToVFS('OpenSans.ttf',fontBase64);doc.addFont('OpenSans.ttf','OpenSans','normal');doc.setFont('OpenSans');
 doc.setProperties({title:project.name,subject:'LED ekranų brėžinys ir suvestinė',creator:'LED Studija'});
 const logoWidth=43,logoX=285-logoWidth;
 drawPdfVideoProjektaiLogo(doc,logoX,8,logoWidth);
 const title=project.name.trim()||'LED projektas',titleWidth=logoX-12-8;
 doc.setFontSize(17);
 let titleLines:string[]=doc.splitTextToSize(title,titleWidth);
 if(titleLines.length>2){
  doc.setFontSize(13);
  titleLines=doc.splitTextToSize(title,titleWidth);
 }
 if(titleLines.length>4)titleLines=[...titleLines.slice(0,3),titleLines[3].slice(0,-1)+'…'];
 doc.text(titleLines,12,15);
 const top=15+titleLines.length*6;
 doc.setFontSize(9);doc.setTextColor(85,100,115);doc.text(`LED ekranų suvestinė · ${date.toLocaleDateString('lt-LT',{timeZone:'Europe/Vilnius'})}`,12,top);
 const screens=project.screens;
 const outputPlans=screens.map(screen=>signalOutputs(screen));
 const distribution=stageboxPlan(screens);
 let equipmentY=drawOverviewSection(doc,screens,outputPlans,top+6);
 const equipment=new Map<string,{name:string;quantity:number;unit:string}>();
 const mountingIssues:string[][]=[];
 const hangingScreens=screens.filter(screen=>screen.mounting?.mode!=='standing');
 for(const screen of screens){
  const summary=mountingSummary(screen,project.equipmentWeights,trusses.get(screen.id)??configuredTruss(screen,!!project.drawings?.vwxModels?.length));
  for(const line of summary.lines){
   if(line.unit==='m')continue; // Physical VWX segments are counted once across screens below.
   let name=line.name;
   // Cabinets and hanging frames must be picked by their compatible model.
   if(name==='LED panelės'||name.startsWith('Pakabinimo rėmai')){
    const model=screen.mixed&&name==='Pakabinimo rėmai 1 m'?screen.mixed.large:screen.panel;
    name+=` · ${model.name}`;
   }
   const key=name+'\0'+line.unit;
   equipment.set(key,{name,quantity:(equipment.get(key)?.quantity??0)+line.quantity,unit:line.unit});
  }
  for(const issue of summary.issues)mountingIssues.push([`${screen.name} · ${issue}`,'']);
 }
 const quantityRows=Array.from(equipment.values(),item=>[item.name,`${f(item.quantity)} ${item.unit}`]);
 quantityRows.push(...trussStockRows(project,trusses));
 const signalLines=outputPlans.map(signalLineSummary);
 const signalCount=signalLines.reduce((sum,lines)=>sum+lines.count,0);
 const signalIncomplete=signalLines.some(lines=>!lines.complete);
 const powerCount=distribution.screenPlans.reduce((sum,{plan})=>sum+plan.ports.length,0);
 quantityRows.push(
  ['UTP linijos (pagrindinės + atsarginės)',`${f(signalCount,0)} + ${f(signalCount,0)} = ${f(signalCount*2,0)}${signalIncomplete?' · nepilna':''}`],
  ['Maitinimo grandinės',`${f(powerCount,0)} vnt.`],
  ['Nepriklausomi 32 A įvadai',`${f(distribution.feeds.length,0)} vnt.`],
  ['Stagebox',`${f(distribution.boxCount,0)} vnt.`]
 );
 const routingIncomplete=signalIncomplete||distribution.incomplete;
 if(routingIncomplete)quantityRows.push(['Komutacija nepilna. Žr. ekranų brėžinius.','']);
 if(hangingScreens.length){
  autoTable(doc,{
   startY:equipmentY,head:[riggingColumns],body:riggingRows(project,trusses),
   margin:{top:12,left:12,right:12,bottom:14},rowPageBreak:'avoid',
   styles:{font:'OpenSans',fontStyle:'normal',fontSize:8,cellPadding:1.5},
   headStyles:{fillColor:[35,65,72]},columnStyles:{5:{cellWidth:52}}
  });
  equipmentY=(doc as unknown as {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+4;
 }
 autoTable(doc,{
  startY:equipmentY,head:[['Reikalinga įranga ir jungtys','Kiekis']],body:[...quantityRows,...mountingIssues],
  margin:{top:12,left:12,right:12,bottom:14},
  styles:{font:'OpenSans',fontStyle:'normal',fontSize:9,cellPadding:1.25},
  headStyles:{fillColor:[35,65,72]},columnStyles:{1:{halign:'right',cellWidth:42}},
  rowPageBreak:'avoid'
 });
 let rigY=(doc as unknown as {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+6;
 for(const screen of hangingScreens){
  const truss=trusses.get(screen.id)??configuredTruss(screen,!!project.drawings?.vwxModels?.length);
  const summary=mountingSummary(screen,project.equipmentWeights,truss);
  const load=supportLoads(screen,project.equipmentWeights,truss);
  doc.setFont('OpenSans');doc.setFontSize(7);
  const notes=doc.splitTextToSize([...load.issues,'Modelis: tiesi vienodo standumo santvara, tolygi apkrova, vienodo aukščio taškai vienodais tarpais.',supportScopeNote].join(' '),273) as string[];
  const title=doc.splitTextToSize(`${screen.name} · Kabinimo suvestinė`,273).slice(0,2) as string[];
  const topOffset=title.length*5;
  const noteOffset=load.ready?28:6;
  const blockHeight=topOffset+noteOffset+notes.length*3.5;
  if(rigY+blockHeight>194){doc.addPage();rigY=14;}
  doc.setTextColor(36,67,79);doc.setFontSize(11);doc.text(title,12,rigY);
  const diagramY=rigY+topOffset;
  doc.setFontSize(8);
  const beam=summary.lines.find(line=>line.unit==='m');
  const beamKg=beam&&beam.kg!==null?' · '+f(beam.quantity*beam.kg)+' kg':'';
  doc.text(`${beam?.name??'Santvara'}: ${truss.metres===null?'nenustatyta':f(truss.metres,3)+' m'}${beamKg} · ${trussSourceLabels[truss.source]} · Bendras svoris: ${truss.source==='bounds'?'≈ ':''}${f(summary.total)} kg${summary.incomplete?' (nepilna suma)':''}`,12,diagramY);
  if(load.ready){
   doc.setDrawColor(80,130,140);doc.setLineWidth(1);doc.line(30,diagramY+17,267,diagramY+17);
   for(const [index,point] of load.points.entries()){
    const x=load.width>0?30+237*point.x/load.width:30+237*index/(load.count-1);
    doc.setLineWidth(.4);doc.line(x,diagramY+14,x,diagramY+17);
    doc.text(point.name,x,diagramY+8,{align:'center'});
    doc.text(point.kg===null?'—':f(point.kg)+' kg',x,diagramY+13,{align:'center'});
    doc.text(f(point.x)+' m',x,diagramY+22,{align:'center'});
   }
  }
  doc.setFontSize(7);doc.setTextColor(80,95,105);doc.text(notes,12,diagramY+noteOffset);
  rigY+=blockHeight+7;
 }
 if(distribution.feeds.length||distribution.incomplete){
  let headingY=rigY;
  if(headingY+28+13*distribution.feeds.length>194){
   doc.addPage();
   headingY=16;
  }
  doc.setFont('OpenSans');doc.setFontSize(15);doc.setTextColor(36,67,79);
  doc.text('Projekto maitinimo paskirstymas',12,headingY);
  doc.setFontSize(9);
  doc.text('6 išvadai dėžėje · 3,6 kW išvadui · 7,2 kW fazei · 21,6 kW vienam 32 A įvadui',12,headingY+7);
  doc.text('Kiekvienas ekranas turi atskirus įvadus. Sujungti stagebox dalijasi savo įvado rezervu.',12,headingY+12);
  if(distribution.incomplete)doc.text('Paskirstymas nepilnas. Žr. ekranų maitinimo schemas.',12,headingY+17);
  autoTable(doc,{
   startY:headingY+(distribution.incomplete?22:17),
   head:[['Ekranas','32 A įvadas','Stagebox','L1 apkrova / rezervas','L2 apkrova / rezervas','L3 apkrova / rezervas','Bendra apkrova']],
   body:distribution.feeds.map(feed=>[
    screens.find(screen=>screen.id===feed.screenId)?.name??'',String(feed.number),`${feed.boxCount===1?'1':`${feed.boxCount} sujungti`}\n${feed.phases.reduce((sum,phase)=>sum+phase.outlets,0)} iš ${feed.boxCount*outletsPerPhase*phaseNames.length} išv.`,
    ...feed.phases.map(phase=>phase.outlets
     ? `${f(phase.watts/1000,3)} / ${f((phaseLimitW-phase.watts)/1000,3)} kW\n${phase.outlets} iš ${feed.boxCount*outletsPerPhase} išv.`
     : 'Fazė laisva'),
    f(feed.phases.reduce((total,phase)=>total+phase.watts,0)/1000,3)+' kW'
   ]),
   margin:{top:12,left:12,right:12,bottom:14},
   styles:{font:'OpenSans',fontStyle:'normal',fontSize:9,cellPadding:2},
   headStyles:{fillColor:[35,65,72]},rowPageBreak:'avoid'
  });
 }
 appendSignalSheet(doc,screens,outputPlans);
 appendPowerSheet(doc,distribution);
 const count=doc.getNumberOfPages();
 for(let i=1;i<=count;i++){doc.setPage(i);doc.setFont('OpenSans');doc.setFontSize(7);doc.setTextColor(90,105,115);doc.text('LED Studija',12,201);doc.text(`${i} / ${count}`,285,201,{align:'right'});}
 return doc;
}
export function pdfFilename(name:string){return (name.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').slice(0,90)||'LED-projektas')+'-suvestine.pdf';}

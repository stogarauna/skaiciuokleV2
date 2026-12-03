import {supportLoads,supportScopeNote} from './support-loads.ts';
import {reportSections,type ReportSelection,type ReportSection} from './report-sections.ts';
import {riggingColumns,riggingRows,trussStockRows,type ReportTruss} from './rigging-summary.ts';
import {configuredTruss,mountingSummary,trussSourceLabels} from './mounting.ts';
import { jsPDF } from 'jspdf';
import autoTable,{type RowInput} from 'jspdf-autotable';
import { stats, type Project } from './project.ts';
import {cabinetCounts} from './mixed-panels.ts';
import {outletsPerPhase,phaseLimitW,phaseNames,stageboxPlan,type StageboxPlan} from './stagebox.ts';
import {signalOutputs,signalLineSummary} from './signal-output.ts';
import {appendSignalSheet} from './pdf-signal.ts';
import {drawScreenOverview} from './pdf-overview.ts';
import {drawPdfVideoProjektaiLogo} from './videoprojektai-logo.ts';
import {exportMark,projectCopyright,reportDateVersion} from './export-mark.ts';
import {appendPowerSheet} from './pdf-power.ts';
const f=(n:number,d=2)=>new Intl.NumberFormat('lt-LT',{maximumFractionDigits:d}).format(n).replace(/\u00a0/g,' ');
function drawOverviewSection(doc:jsPDF,screens:Project['screens'],outputs:ReturnType<typeof signalOutputs>[],top:number) {
 if(!screens.length)return top;
 const rows=screens.map((screen,index)=>{
  const {width,height,pxW,pxH,n,cells}=stats(screen),parts=outputs[index].parts;
  const partNames=parts.length>4?`Dalys 1–${parts.length}`:parts.map(part=>'Dalis '+part.number).join(' · ');
  const name=screen.name.trim()||'Ekranas';
  const models=screen.mixed && n
   ? cabinetCounts(screen,cells.length).map(({panel})=>panel.name).join('\n')
   : screen.panel.name;
  return [String(index+1),parts.length>1?name+'\n'+partNames:name,models.trim()||'—',
   `${f(width)} × ${f(height)}`,`${pxW} × ${pxH}`,String(n)];
 });
 const fontSize=8.5,padding=1.1;
 const sideWidths=[8,32,30,21,23,21];
 doc.setFontSize(fontSize);
 const lineCount=rows.reduce((total,row)=>total+Math.max(...row.map((value,i)=>
  doc.splitTextToSize(value,sideWidths[i]-2*padding).length)),0);
 // Keep a compact key beside the drawing. Larger keys run full-width below it and paginate normally.
 const sideBySide=rows.length<=18 && lineCount<=23;
 const chartWidth=sideBySide?273-4-sideWidths.reduce((sum,w)=>sum+w,0):273;
 const keyHeight=(lineCount+1)*doc.getLineHeight()/doc.internal.scaleFactor+(rows.length+1)*2*padding;
 const chartHeight=sideBySide?Math.min(105,Math.max(64,keyHeight)):70;
 doc.setFontSize(10);doc.setTextColor(36,67,79);doc.text('Ekranų išdėstymas',12,top+2);
 const chartTop=top+5;
 doc.setDrawColor(214,223,231);doc.setFillColor(247,250,252);doc.setLineWidth(.2);
 doc.rect(12,chartTop,chartWidth,chartHeight,'FD');
 drawScreenOverview(doc,screens,outputs,{x:14,y:chartTop+2,width:chartWidth-4,height:chartHeight-4});
 const tableX=sideBySide?12+chartWidth+4:12;
 autoTable(doc,{
  startY:sideBySide?chartTop:chartTop+chartHeight+4,
  margin:{top:12,left:tableX,right:12,bottom:14},
  head:[['Nr.','Ekranas','Panelės modelis','Dydis, m','Raiška, px','Panelės, vnt.']],body:rows,
  rowPageBreak:'avoid',styles:{font:'OpenSans',fontStyle:'normal',fontSize,cellPadding:padding,valign:'middle'},
  headStyles:{fillColor:[35,65,72]},alternateRowStyles:{fillColor:[244,247,248]},
  columnStyles:{
   ...(sideBySide?Object.fromEntries(sideWidths.map((cellWidth,i)=>[i,{cellWidth}])):{}),
   0:{cellWidth:sideWidths[0],halign:'center'},5:{cellWidth:sideWidths[5],halign:'right'}
  }
 });
 const end=(doc as unknown as {lastAutoTable:{finalY:number}}).lastAutoTable.finalY;
 return sideBySide?Math.max(chartTop+chartHeight,end)+4:end+4;
}
function drawEquipment(doc:jsPDF,project:Project,trusses:ReadonlyMap<string,ReportTruss>,outputPlans:ReturnType<typeof signalOutputs>[],
 distribution:StageboxPlan,equipmentY:number,sections:ReadonlySet<ReportSection>) {
 const equipment=new Map<string,{name:string;quantity:number;unit:string}>();
 const numbered=sections.has('overview');
 const mountingIssues=new Map<string,string[]>();
 for(const [index,screen] of project.screens.entries()){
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
  for(const issue of summary.issues){
   if(!mountingIssues.has(issue))mountingIssues.set(issue,[]);
   mountingIssues.get(issue)!.push(numbered?String(index+1):screen.name);
  }
 }
 const hardware=Array.from(equipment.values(),item=>[item.name,`${f(item.quantity)} ${item.unit}`]);
 const infrastructure=trussStockRows(project,trusses);
 const signalLines=outputPlans.map(signalLineSummary);
 const signalCount=signalLines.reduce((sum,lines)=>sum+lines.count,0);
 const signalIncomplete=signalLines.some(lines=>!lines.complete);
 const powerCount=distribution.screenPlans.reduce((sum,{plan})=>sum+plan.ports.length,0);
 infrastructure.push(
  ['UTP linijos (pagrindinės + atsarginės)',`${f(signalCount,0)} + ${f(signalCount,0)} = ${f(signalCount*2,0)}${signalIncomplete?' · nepilna':''}`],
  ['Maitinimo grandinės',`${f(powerCount,0)} vnt.`],
  ['Nepriklausomi 32 A įvadai',`${f(distribution.feeds.length,0)} vnt.`],
  ['Stagebox',`${f(distribution.boxCount,0)} vnt.`]
 );
 const head=numbered?['Panelės ir kabinimo įranga','Iš viso','Santvaros, jungtys ir maitinimas','Iš viso']:['Reikalinga įranga ir jungtys','Kiekis'];
 const body:RowInput[]=numbered
  ? Array.from({length:Math.max(hardware.length,infrastructure.length)},(_,i)=>[...(hardware[i]??['','']),...(infrastructure[i]??['',''])])
  : [...hardware,...infrastructure];
 const notes=Array.from(mountingIssues,([issue,screens])=>
  `${numbered?'Nr. ':''}${screens.join(', ')} · ${issue}`);
 if(signalIncomplete||distribution.incomplete){
  const drawingsIncluded=(!signalIncomplete||sections.has('signalDrawing'))&&(!distribution.incomplete||sections.has('powerDrawing'));
  notes.unshift(drawingsIncluded?'Komutacija nepilna. Žr. ekranų brėžinius.':'Komutacija nepilna.');
 }
 for(const note of notes)body.push([{content:note,colSpan:head.length}]);
 autoTable(doc,{
  startY:equipmentY,head:[head],body,
  margin:{top:12,left:12,right:12,bottom:14},
  styles:{font:'OpenSans',fontStyle:'normal',fontSize:numbered?8.5:9,cellPadding:numbered?1:1.25},
  headStyles:{fillColor:[35,65,72]},columnStyles:numbered
   ? {0:{cellWidth:100},1:{cellWidth:25,halign:'right'},3:{cellWidth:38,halign:'right'}}
   : {1:{halign:'right',cellWidth:42}},
  rowPageBreak:'avoid'
 });
 return (doc as unknown as {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+6;
}

function finishReport(doc:jsPDF,firstPage:boolean,dateVersion:string) {
 // Tables can span more than one physical page even within a single selected section.
 if(firstPage)for(let page=doc.getNumberOfPages();page>1;page--)doc.deletePage(page);
 const count=doc.getNumberOfPages();
 for(let i=1;i<=count;i++){
  doc.setPage(i);doc.setFont('OpenSans');doc.setFontSize(7);doc.setTextColor(90,105,115);
  if(i>1)doc.text(dateVersion,12,8);
  doc.text(`LED Studija · ${projectCopyright}`,12,201);doc.text(`${i} / ${count}`,285,201,{align:'right'});
 }
 return doc;
}

function emptySection(doc:jsPDF,label:string,y:number){
 if(y>189){doc.addPage();y=15;}
 doc.setFont('OpenSans');doc.setFontSize(9);doc.setTextColor(60,75,88);doc.text(label,12,y);
 return y+8;
}

export function createProjectPDF(project:Project,fontBase64:string,date=new Date(),trusses:ReadonlyMap<string,ReportTruss>=new Map(),selection:ReportSelection='all'):jsPDF {
 const firstPage=selection==='firstPage';
 const enabled=reportSections.filter(section=>typeof selection==='string'||selection.includes(section.id));
 const sections=new Set<ReportSection>(enabled.map(section=>section.id));
 if(!sections.size)throw Error('Pasirinkite bent vieną suvestinės dalį.');
 const custom=sections.size<reportSections.length;
 const hasSummary=sections.has('overview')||sections.has('equipment')||sections.has('mounting')||sections.has('powerDistribution');
 const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4',compress:true});
 doc.addFileToVFS('OpenSans.ttf',fontBase64);doc.addFont('OpenSans.ttf','OpenSans','normal');doc.setFont('OpenSans');
 const dateVersion=reportDateVersion(date,project);
 doc.setProperties({title:project.name,subject:`LED ekranų brėžinys ir suvestinė · ${exportMark(project)}`,creator:'LED Studija'});
 let summaryY=12;
 if(hasSummary){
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
  doc.setFontSize(9);doc.setTextColor(85,100,115);doc.text(`LED ekranų suvestinė · ${dateVersion}`,12,top);
  summaryY=top+6;
 }
 const screens=project.screens;
 const needSignal=sections.has('overview')||sections.has('signalDrawing')||sections.has('equipment');
 const outputPlans=needSignal?screens.map(screen=>signalOutputs(screen)):[];
 if(sections.has('overview')){
  summaryY=drawOverviewSection(doc,screens,outputPlans,summaryY);
  if(firstPage && doc.getNumberOfPages()>1)return finishReport(doc,true,dateVersion);
 }
 const hangingScreens=screens.filter(screen=>screen.mounting?.mode!=='standing');
 if(sections.has('mounting') && hangingScreens.length){
  const numbered=sections.has('overview');
  const columns=numbered?['Ekranų Nr. (kiekiai vienam ekranui)',...riggingColumns.slice(2)]:riggingColumns;
  autoTable(doc,{
   startY:summaryY,head:[columns],body:riggingRows(project,trusses,numbered),
   margin:{top:12,left:12,right:12,bottom:14},rowPageBreak:'avoid',
   styles:{font:'OpenSans',fontStyle:'normal',fontSize:8,cellPadding:1.5},
   headStyles:{fillColor:[35,65,72]},columnStyles:{[numbered?4:5]:{cellWidth:52}}
  });
  summaryY=(doc as unknown as {lastAutoTable:{finalY:number}}).lastAutoTable.finalY+4;
  if(firstPage && doc.getNumberOfPages()>1)return finishReport(doc,true,dateVersion);
 }else if(custom && sections.has('mounting')){
  summaryY=emptySection(doc,'Kabinimo suvestinė · projekte nėra kabinamų ekranų.',summaryY);
 }
 const needPower=sections.has('equipment')||sections.has('powerDistribution')||sections.has('powerDrawing');
 const distribution=needPower?stageboxPlan(screens):undefined;
 if(sections.has('equipment') && distribution){
  summaryY=drawEquipment(doc,project,trusses,outputPlans,distribution,summaryY,sections);
  if(firstPage && doc.getNumberOfPages()>1)return finishReport(doc,true,dateVersion);
 }
 let rigY=summaryY;
 for(const screen of (sections.has('mounting')?hangingScreens:[])){
  const truss=trusses.get(screen.id)??configuredTruss(screen,!!project.drawings?.vwxModels?.length);
  const summary=mountingSummary(screen,project.equipmentWeights,truss);
  const load=supportLoads(screen,project.equipmentWeights,truss);
  doc.setFont('OpenSans');doc.setFontSize(7);
  const scenario=load.manualSimulation?screen.mounting?.manualSimulation:undefined;
  const showPositions=load.points.length>0&&load.width>0&&(load.ready||load.source==='vwx'||
   (!!scenario&&load.points.every(point=>Number.isFinite(point.x)&&point.x>=0&&point.x<=load.width)));
  const screenPosition=scenario?`Rankinis modeliavimas. Ekrano pradžia ${f(scenario.screenStart,3)} m nuo santvaros pradžios.`:'';
  const source=load.source==='vwx'
   ? (showPositions?'Taškų padėtys pagal VWX brėžinį.':'Taškų šaltinis – VWX brėžinys.')+(load.ready?'':' Taškų apkrovos nenustatytos.')
   : (scenario?screenPosition:'Taškų padėtys pagal vienodų tarpų nustatymus.');
  const notes=doc.splitTextToSize([source,...load.issues,load.modelNote,supportScopeNote].join(' '),273) as string[];
  doc.setFontSize(11);
  const title=doc.splitTextToSize(`${screen.name} · Kabinimo suvestinė`,273).slice(0,2) as string[];
  const topOffset=title.length*5;
  doc.setFontSize(8);
  const slotWidth=273/Math.max(1,load.points.length);
  const labels=showPositions?load.points.map(point=>doc.splitTextToSize(point.name,slotWidth-2) as string[]):[];
  const labelHeight=Math.max(1,...labels.map(lines=>lines.length))*3.5;
  const noteOffset=showPositions?34+labelHeight:6;
  const blockHeight=topOffset+noteOffset+notes.length*3.5;
  if(rigY+blockHeight>194){
   if(firstPage)return finishReport(doc,true,dateVersion);
   doc.addPage();rigY=14;
  }
  doc.setTextColor(36,67,79);doc.setFontSize(11);doc.text(title,12,rigY);
  const diagramY=rigY+topOffset;
  doc.setFontSize(8);
  const beam=summary.lines.find(line=>line.unit==='m');
  const beamKg=beam&&beam.kg!==null?' · '+f(beam.quantity*beam.kg)+' kg':'';
  doc.text(`${beam?.name??'Santvara'}: ${truss.metres===null?'nenustatyta':f(truss.metres,3)+' m'}${beamKg} · ${trussSourceLabels[truss.source]} · Bendras svoris: ${truss.source==='bounds'?'≈ ':''}${f(summary.total)} kg${summary.incomplete?' (nepilna suma)':''}`,12,diagramY);
  if(showPositions){
   const beamY=diagramY+26+labelHeight;
   doc.setDrawColor(80,130,140);doc.setLineWidth(1);doc.line(12,beamY,285,beamY);
   for(const [index,point] of load.points.entries()){
    const x=12+273*point.x/load.width,labelX=12+slotWidth*(index+.5);
    doc.text(labels[index],labelX,diagramY+7,{align:'center'});
    if(load.ready&&point.kg!==null)doc.text(f(point.kg)+' kg',labelX,diagramY+8+labelHeight,{align:'center'});
    doc.text(f(point.x,3)+' m',labelX,diagramY+12+labelHeight,{align:'center'});
    doc.setLineWidth(.3);doc.line(labelX,diagramY+14+labelHeight,x,beamY-3);
    doc.line(x,beamY-3,x,beamY);doc.circle(x,beamY,.7,'F');
   }
   doc.text('0 m',12,beamY+4);doc.text(f(load.width,3)+' m',285,beamY+4,{align:'right'});
  }
  doc.setFontSize(7);doc.setTextColor(80,95,105);doc.text(notes,12,diagramY+noteOffset);
  rigY+=blockHeight+7;
 }
 if(sections.has('powerDistribution') && distribution && (distribution.feeds.length||distribution.incomplete)){
  let headingY=rigY;
  const hasEarlierContent=sections.has('overview')||sections.has('mounting')||sections.has('equipment');
  if(hasEarlierContent && headingY+28+13*distribution.feeds.length>194){
   if(firstPage)return finishReport(doc,true,dateVersion);
   doc.addPage();
   headingY=16;
  }
  doc.setFont('OpenSans');doc.setFontSize(15);doc.setTextColor(36,67,79);
  doc.text('Projekto maitinimo paskirstymas',12,headingY);
  doc.setFontSize(9);
  doc.text('6 išvadai dėžėje · 3,6 kW išvadui · 7,2 kW fazei · 21,6 kW vienam 32 A įvadui',12,headingY+7);
  doc.text('Kiekvienas ekranas turi atskirus įvadus. Sujungti stagebox dalijasi savo įvado rezervu.',12,headingY+12);
  if(distribution.incomplete)doc.text(sections.has('powerDrawing')?'Paskirstymas nepilnas. Žr. ekranų maitinimo schemas.':'Paskirstymas nepilnas.',12,headingY+17);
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
 }else if(custom && sections.has('powerDistribution')){
  emptySection(doc,'Maitinimo paskirstymas · projekte nėra maitinimo grandinių.',rigY);
 }
 if(!firstPage){
  if(sections.has('signalDrawing'))appendSignalSheet(doc,screens,outputPlans);
  if(sections.has('powerDrawing') && distribution)appendPowerSheet(doc,distribution);
  if(!hasSummary){
   // Routing sheets normally start on a fresh page after the cover and tables.
   if(doc.getNumberOfPages()>1)doc.deletePage(1);
   doc.setPage(1);doc.setFont('OpenSans');doc.setFontSize(8);doc.setTextColor(60,75,88);
   const name=project.name.trim()||'LED projektas';
   const nameWidth=doc.getTextWidth(name);
   doc.setFontSize(7);
   const headerRight=252;
   doc.text(dateVersion,headerRight,8,{align:'right'});
   const availableNameWidth=headerRight-doc.getTextWidth(dateVersion)-6-12;
   doc.setFontSize(Math.min(8,8*availableNameWidth/Math.max(nameWidth,1)));doc.text(name,12,8);
   drawPdfVideoProjektaiLogo(doc,258,3,27);
   if(!screens.length)emptySection(doc,'Komutacijos brėžiniai · projekte nėra ekranų.',22);
  }
 }
 return finishReport(doc,firstPage,dateVersion);
}
export function pdfFilename(name:string,selection:ReportSelection='all'){
 const projectName=name.trim().replace(/[<>:"/\\|?*\u0000-\u001f]/g,'-').slice(0,90)||'LED-projektas';
 const suffix=selection==='firstPage'?'pirmas-lapas':selection==='all'?'suvestine':'suvestine-pasirinktos-dalys';
 return projectName+'-'+suffix+'.pdf';
}

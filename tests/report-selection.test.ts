import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {createProjectPDF,pdfFilename} from '../src/lib/pdf.ts';
import {makeScreen,type Project} from '../src/lib/project.ts';
import {newMounting} from '../src/lib/mounting.ts';
import {newRig} from '../src/lib/rigs.ts';
import {reportSections,type ReportSection,type ReportSelection} from '../src/lib/report-sections.ts';

const font=readFileSync(new URL('../static/fonts/OpenSans-Latin.base64',import.meta.url),'utf8');
const panel={name:'P4',resX:104,resY:104,widthM:.5,heightM:.5,power:160,weightKg:8};
const date=new Date('2026-12-02T12:00:00Z');
function project(count:number):Project {
 return {version:1,name:'LED scenos planas',screens:Array.from({length:count},(_,i)=>makeScreen(panel,i))};
}
async function pages(project:Project,selection?:ReportSelection){
 const report=createProjectPDF(project,font,date,new Map(),selection);
 const task=getDocument({data:new Uint8Array(report.output('arraybuffer')),useSystemFonts:true});
 try{
  const pdf=await task.promise;
  const contents:string[][]=[];
  for(let i=1;i<=pdf.numPages;i++){
   const page=await pdf.getPage(i),content=await page.getTextContent();
   contents.push(content.items.flatMap(item=>'str' in item && item.str.trim()?[item.str.trim()]:[]));
  }
  return contents;
 }finally{await task.destroy();}
}
test('first page exports the full report cover, including tables reaching it, and renumbers the footer',async()=>{
 for(const count of [1,11]){
  const example=project(count);
  const full=await pages(example),first=await pages(example,'firstPage');
  assert.ok(full.length>1);
  assert.equal(first.length,1);
  assert.equal(first[0].at(-1),'1 / 1');
  assert.equal(full[0].at(-1),'1 / '+full.length);
  assert.deepEqual(first[0].slice(0,-1),full[0].slice(0,-1));
 }
});
test('download names distinguish report modes and an empty selection cannot export',()=>{
 assert.equal(pdfFilename('M/1'),'M-1-suvestine.pdf');
 assert.equal(pdfFilename('M/1','firstPage'),'M-1-pirmas-lapas.pdf');
 assert.equal(pdfFilename('M/1',['overview']),'M-1-suvestine-pasirinktos-dalys.pdf');
 assert.throws(()=>createProjectPDF(project(1),font,date,new Map(),[]),/bent vieną/);
});
test('each exported sheet shows the dated revision once in its header and the copyright in its footer',async()=>{
 const example={...project(4),revision:'2.4 – Šiauliai (žiemos rep.)'};
 const revision='Projekto versija '+example.revision;
 const mark='© Video Projektai · '+revision;
 for(const selection of ['all','firstPage',['powerDrawing']] as const){
  const report=createProjectPDF(example,font,date,new Map(),selection);
  const task=getDocument({data:new Uint8Array(report.output('arraybuffer')),useSystemFonts:true});
  try{
   const pdf=await task.promise;
   const {info}=await pdf.getMetadata();
   assert.ok((info as {Subject:string}).Subject.includes(mark));
   for(let number=1;number<=pdf.numPages;number++){
    const page=await pdf.getPage(number);
    const items=(await page.getTextContent()).items.filter(item=>'str' in item);
    const headers=items.filter(item=>item.str.includes(revision));
    assert.equal(headers.length,1);
    const header=headers[0];
    assert.ok(header.str.includes('2026-12-02 · '+revision));
    assert.ok(header.transform[5]>page.view[3]-70);
    const footer=items.find(item=>item.str.includes('© Video Projektai'));
    const counter=items.find(item=>item.str===`${number} / ${pdf.numPages}`);
    assert.ok(footer && counter);
    assert.ok(footer.transform[5]<45);
    assert.ok(!footer.str.includes(revision));
    assert.equal(footer.transform[5],counter.transform[5]);
    assert.ok(footer.transform[4]+footer.width<counter.transform[4]-8);
   }
  }finally{await task.destroy();}
 }
});
test('the overview identifies the installed models beside each screen and uses its occupied dimensions',async()=>{
 const example=project(1);
 const screen=example.screens[0];
 screen.name='Šoninis';
 screen.cols=4;screen.rows=1;screen.removed=['3,0'];
 const wide={...panel,name:'P4 plati',widthM:1,resX:208};
 const overview=async()=>(await pages(example,['overview'])).flat().join(' ');
 assert.match(await overview(),/Šoninis P4 1,5 × 0,5 312 × 104 3/);
 screen.mixed={large:wide,anchors:['0,0']};
 assert.match(await overview(),/Šoninis P4 P4 plati 1,5 × 0,5 312 × 104 2/);
 screen.removed=['2,0','3,0'];
 assert.match(await overview(),/Šoninis P4 plati 1 × 0,5 208 × 104 1/);
});
test('equipment totals distinguish screen circuits, linked stageboxes, independent feeds and UTP backups',async()=>{
 const example=project(2);
 Object.assign(example.screens[0],{cols:7,rows:10,powerRouting:{limitW:1600,direction:'columns',edge:'left'}});
 Object.assign(example.screens[1],{cols:1,rows:1});
 const text=(await pages(example,['equipment'])).flat().join(' ');
 assert.match(text,/UTP linijos \(pagrindinės \+ atsarginės\) 3 \+ 3 = 6/);
 assert.match(text,/Maitinimo grandinės 8 vnt\./);
 assert.match(text,/Nepriklausomi 32 A įvadai 2 vnt\./);
 assert.match(text,/Stagebox 3 vnt\./);
});
test('equipment notes list all affected screen numbers once when a numbered overview is present',async()=>{
 const example=project(2);
 for(const screen of example.screens)screen.vwxSource={layerId:'rig',wallIds:[]};
 const text=(await pages(example,['overview','equipment'])).flat().join(' ');
 assert.match(text,/Nr\. 1, 2 · Nenustatytas VWX santvaros ilgis/);
 assert.equal(text.match(/Nenustatytas VWX santvaros ilgis/g)?.length,1);
});
test('a rig-only sheet counts previously excluded equipment without supplier columns or screen wiring',async()=>{
 const example=project(0);
 const rig={...newRig([]),length:12,motors:4,name:'Scenos tiltas',installMotors:false,
  supply:{motors:false,kit:false,truss:false,screens:false}};
 example.rigs=[rig];
 const result=await pages(example,['equipment']);
 assert.equal(result.length,1);
 const text=result.flat().join(' ');
 assert.match(text,/Riggingo suvestinė/);
 assert.match(text,/Scenos tiltas Global Truss F45 12 m apie 180 kg 4 2 × 2 m \+ 3 šek\. —/);
 assert.doesNotMatch(text,/Motorus montuoja|Kitų įranga|Tiekia kiti|Vežamės mes/);
 assert.match(text,/Motorai, vnt\. 4 — 4 Stropai 2 m, vnt\. 8 — 8 Šekeliai, vnt\. 12 — 12 Global Truss F45, m 12 — 12/);
 assert.doesNotMatch(text,/UTP linijos|Stagebox|Maitinimo grandinės|Ekranų išdėstymas/);
});
test('a rig with no motor count or length asks for both values without fabricating equipment',async()=>{
 const example=project(0);
 example.rigs=[newRig([])];
 const text=(await pages(example,['equipment'])).flat().join(' ');
 assert.match(text,/T1 Global Truss F45 Tikslinti — Tikslinti/);
 assert.doesNotMatch(text,/Motorai, vnt\.|Šekeliai, vnt\.|Stropai 2 m, vnt\./);
});
test('two screens sharing a rig have one shared inventory and no single-screen load diagram',async()=>{
 const example=project(2);
 const rig={...newRig([]),length:12,motors:4};
 example.rigs=[rig];
 for(const screen of example.screens)screen.mounting={...newMounting(),source:'manual',rigId:rig.id};
 for(const selection of [['mounting'],['equipment','mounting'],'firstPage'] as const){
  const text=(await pages(example,selection)).flat().join(' ');
  assert.equal(text.match(/Šekeliai, vnt\./g)?.length,1);
  assert.match(text,/Šekeliai, vnt\. 12 16 28/);
  assert.match(text,/Riggingui Ekranams Iš viso/);
  assert.doesNotMatch(text,/Kitų įranga|Tiekia kiti|Vežamės mes/);
  assert.doesNotMatch(text,/taškų apkrov|vienodo standumo santvara|vienodais tarpais/i);
 }
});
test('mounting sheets keep point counts and weights without the equal-spacing model',async()=>{
 const example=project(1);
 const screen=example.screens[0];
 screen.panel.frame1Kg=2;
 screen.mounting={...newMounting(),source:'manual',manualTrussM:4,customSlingM:1,supportCount:3};
 assert.doesNotMatch(reportSections.map(s=>s.label).join(' '),/tiekimas|taškų apkrov/i);
 for(const choice of [['mounting'],'firstPage','all'] as const){
  const text=(await pages(example,choice)).flat().join(' ');
  assert.match(text,/Pakabinimo taškai/);
  assert.match(text,/Svoris su santvara/);
  assert.match(text,/apie 60 kg apie 401,6 kg/);
  assert.doesNotMatch(text,/taškų apkrov|vienodo standumo|vienodais tarpais|statinės apkrovos|Tiekia kiti|Vežamės mes/i);
 }
});
test('a project with no power circuits can still export the power distribution section',async()=>{
 const text=(await pages(project(0),['powerDistribution'])).flat().join(' ');
 assert.match(text,/projekte nėra maitinimo grandinių/);
});
test('custom reports contain the chosen sections and have consecutive page numbers',async()=>{
 const example=project(1);
 const headings:Record<ReportSection,string>={
  overview:'Ekranų išdėstymas',equipment:'Reikalinga įranga ir jungtys',
  mounting:'Kabinimo suvestinė',powerDistribution:'Projekto maitinimo paskirstymas',
  signalDrawing:'Signalo komutacija',powerDrawing:'Maitinimo komutacija'
 };
 const singles=Object.keys(headings).map(id=>[id as ReportSection]);
 for(const selected of [...singles,['equipment','signalDrawing','powerDrawing'] as ReportSection[]]){
  const result=await pages(example,selected),text=result.flat().join(' ');
  for(const [id,heading] of Object.entries(headings)){
   assert.equal(text.includes(heading),selected.includes(id as ReportSection),selected.join(',')+' / '+heading);
  }
  for(const [i,page] of result.entries()){
   assert.equal(page.at(-1),(i+1)+' / '+result.length);
   assert.ok(page.length>3,'no empty cover or trailing page');
  }
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {jsPDF} from 'jspdf';
import {appendSignalSheet} from '../src/lib/pdf-signal.ts';
import {appendPowerSheet} from '../src/lib/pdf-power.ts';
import {drawScreenOverview} from '../src/lib/pdf-overview.ts';
import {signalOutputs} from '../src/lib/signal-output.ts';
import {stageboxPlan} from '../src/lib/stagebox.ts';
import {defaultSignalSettings} from '../src/lib/signal.ts';
import {makeScreen, type Panel} from '../src/lib/project.ts';

const panel:Panel={name:'P4',resX:104,resY:104,widthM:0.5,heightM:0.5,power:150,weightKg:8};
function report() {
 const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4'});
 doc.addFileToVFS('OpenSans.ttf',readFileSync(new URL('../static/fonts/OpenSans-Latin.base64',import.meta.url),'utf8'));
 doc.addFont('OpenSans.ttf','OpenSans','normal');
 return doc;
}

test('five screens share one signal drawing and one power drawing even with overlapping positions',()=>{
 const doc=report();
 const screens=Array.from({length:5},(_,i)=>({...makeScreen(panel,i),x:0,y:0,cols:4,rows:16}));
 appendSignalSheet(doc,screens,screens.map(s=>signalOutputs(s)));
 assert.equal(doc.getNumberOfPages(),2);
 appendPowerSheet(doc,stageboxPlan(screens));
 assert.equal(doc.getNumberOfPages(),3);
});

test('a split output shares the drawing with a screen whose output cannot fit a panel',()=>{
 const screens=[makeScreen(panel),makeScreen(panel,1)];
 screens[0].signal={...defaultSignalSettings,output:{width:416,height:520}};
 screens[1].signal={...defaultSignalSettings,output:{width:64,height:64}};
 const outputs=screens.map(s=>signalOutputs(s));
 assert.equal(outputs[0].parts.length,2);
 assert.ok(outputs[1].issue);
 const doc=report();
 appendSignalSheet(doc,screens,outputs);
 assert.equal(doc.getNumberOfPages(),2);
});

test('an empty project adds no routing sheets',()=>{
 const doc=report();
 appendSignalSheet(doc,[],[]);
 appendPowerSheet(doc,stageboxPlan([]));
 assert.equal(doc.getNumberOfPages(),1);
});

test('the signal sheet identifies both ends of a port on the original screen',()=>{
 const doc=report(),labels:string[]=[];
 const screen={...makeScreen({...panel,resX:256,resY:64,widthM:1}),cols:61,rows:8,
  signal:{...defaultSignalSettings,output:{width:4096,height:2160}}};
 const text=doc.text.bind(doc);
 doc.text=(value,x,y,options,transform)=>{
  labels.push(String(value));return text(value,x,y,options,transform);
 };
 appendSignalSheet(doc,[screen],[signalOutputs(screen)]);
 const printed=labels.join(' ');
 assert.match(printed,/Dalis 4 · P13 \/ 49 \/ 52 \/ 32/);
 assert.match(printed,/Dalis 4 · P16 \/ 61 \/ 488 \/ 8/);
});

test('every screen on a crowded cover has its own external label, drawn above the leaders',()=>{
 const doc=report(),box={x:12,y:32,width:135,height:65};
 const screens=Array.from({length:50},(_,i)=>({...makeScreen(panel,i),x:i%10,y:Math.floor(i/10),cols:2,rows:2}));
 const labels:{text:string;x:number;y:number}[]=[];
 const text=doc.text.bind(doc),line=doc.line.bind(doc);
 doc.text=(value,x,y,options,transform)=>{
  labels.push({text:String(value),x,y});
  return text(value,x,y,options,transform);
 };
 doc.line=(...args)=>{
  assert.equal(labels.length,0,'no route or leader strokes across previously painted labels');
  return line(...args);
 };
 drawScreenOverview(doc,screens,screens.map(screen=>signalOutputs(screen)),box);
 assert.deepEqual(labels.map(label=>Number(label.text)).sort((a,b)=>a-b),screens.map((_,i)=>i+1));
 for(const [i,p] of labels.entries()){
  assert.ok(p.x>box.x && p.x<box.x+box.width && p.y>box.y && p.y<box.y+box.height);
  assert.ok(Math.min(p.x-box.x,box.x+box.width-p.x,p.y-box.y,box.y+box.height-p.y)<6);
  assert.ok(labels.slice(0,i).every(q=>Math.hypot(q.x-p.x,q.y-p.y)>4.5));
 }
});

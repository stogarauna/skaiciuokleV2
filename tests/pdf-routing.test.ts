import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {jsPDF} from 'jspdf';
import {appendSignalSheet} from '../src/lib/pdf-signal.ts';
import {appendPowerSheet} from '../src/lib/pdf-power.ts';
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

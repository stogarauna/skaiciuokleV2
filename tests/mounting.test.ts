import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeScreen,parseProject,type Screen} from '../src/lib/project.ts';
import {defaultMounting,emptyWeights,mountingSummary,frameWeight,catalogWeights,hangingPlan,resolveEquipmentWeights,type Mounting} from '../src/lib/mounting.ts';
import {supportLoads} from '../src/lib/support-loads.ts';
const make=(cols:number):Screen & {mounting:Mounting}=>({...makeScreen({name:'P2 YESTECH',resX:192,resY:192,widthM:.5,heightM:.5,power:145,weightKg:6.7}),cols,mounting:{...defaultMounting(),mode:'hanging' as const,truss:'truss30',slingLength:1}});
test('3m and 3.5m screens follow confirmed hanging rules',()=>{
 const a=make(6),b=make(7);
 assert.deepEqual(hangingPlan(a),{width:3,fullFrames:3,halfFrames:0,attachments:6,supported:true});
 assert.deepEqual(hangingPlan(b),{width:3.5,fullFrames:3,halfFrames:1,attachments:7,supported:true});
 const summary=mountingSummary(b);
 assert.equal(summary.incomplete,false);
 // 35 panels, 3.5m truss, 7 shackles, 7 one-metre slings, 3 full frames and a half frame.
 assert.ok(Math.abs(summary.total-(35*6.7+3.5*3.3+7*.6+7*1.1+3*4.2+2.2))<1e-8);
});
test('width, sling selection and frame weights update derived totals; legacy quantities do not override rules',()=>{
 const s=make(7);
 s.mounting={...s.mounting,length:90,frames:90,shackles:90,slingLength:2};
 let summary=mountingSummary(s);
 assert.equal(summary.lines.find(l=>l.name==='Stropai 2 m')?.quantity,7);
 assert.equal(summary.lines.find(l=>l.name==='Prolyte H30V')?.quantity,3.5);
 s.cols=8;
 assert.equal(hangingPlan(s).attachments,8);
 s.mounting.slingLength=3;
 assert.equal(mountingSummary(s).incomplete,true);
 assert.equal(mountingSummary(s,{...catalogWeights(),sling3:2.5}).incomplete,false);
 s.mounting.frame1Kg=null;
 assert.equal(mountingSummary(s,{...catalogWeights(),sling3:2.5}).incomplete,true);
 s.mounting.mode='standing';
 assert.equal(mountingSummary(s).total,40*6.7);
});
test('an existing 8.5 m P2 XR screen hangs on seventeen half-metre frames',()=>{
 const screen=make(17);
 screen.rows=12;
 screen.panel={...screen.panel,name:'P2 XR',weightKg:6.3,frame1Kg:null,frameHalfKg:3.8};
 screen.mounting={...screen.mounting,truss:'trussF45',supportCount:4,supportOffset:1};
 const project=parseProject(JSON.parse(JSON.stringify({version:1,name:'Laukas',screens:[screen]})));
 const saved=project.screens[0];
 assert.deepEqual(hangingPlan(saved),{width:8.5,fullFrames:0,halfFrames:17,attachments:17,supported:true});
 const load=supportLoads(saved);
 assert.equal(load.ready,true);
 assert.ok(Math.abs(load.total!-1499.57)<1e-8);
 assert.ok(load.points.every(point=>point.kg!==null));
});
test('mounting and equipment validation, snapshots and old JSON compatibility',()=>{
 const s=make(6),p={version:1,name:'Test',screens:[s],equipmentWeights:catalogWeights()};
 assert.deepEqual(parseProject(JSON.parse(JSON.stringify(p))),p);
 for(const mounting of [{...s.mounting,slingLength:4},{...s.mounting,frame1Kg:-1},{...s.mounting,frameHalfKg:'2'},{...s.mounting,frames:-1}])assert.throws(()=>parseProject({...p,screens:[{...s,mounting}]}));
 for(const invalid of [-1,NaN,Infinity,'3'])assert.throws(()=>parseProject({...p,equipmentWeights:{...catalogWeights(),trussF45:invalid}}));
 assert.equal(mountingSummary(s,emptyWeights()).incomplete,true);
 assert.equal(frameWeight('P2 YESTECH',.5),2.2);
 assert.equal(frameWeight('P2 YESTECH',1),4.2);
 assert.equal(frameWeight('Custom',1),null);
});
test('an existing project uses catalog weights for previously missing equipment only',()=>{
 const screen=make(7);
 screen.mounting.slingLength=3;
 const saved={...catalogWeights(),sling1:0,shackle:0.55};
 const current={...catalogWeights(),sling3:2.5};
 const effective=resolveEquipmentWeights(saved,current);
 assert.equal(effective.sling3,2.5);
 assert.equal(effective.sling1,0);
 assert.equal(effective.shackle,0.55);
 assert.equal(saved.sling3,null);
 assert.match(supportLoads(screen,effective).issues.join(' '),/0,5 m rėmo vietą/);
 screen.mounting.halfFrameAfter=3;
 assert.equal(supportLoads(screen,effective).ready,true);
});
test('irregular and curved screens use unfolded active width; unsupported frame lengths stay incomplete',()=>{
 const s=make(7);s.curvature={angleDeg:5};
 assert.equal(hangingPlan(s).width,3.5);
 s.removed=Array.from({length:s.rows},(_,r)=>`0,${r}`);
 assert.equal(hangingPlan(s).width,3);
 s.panel.widthM=.6;
 assert.equal(hangingPlan(s).supported,false);
 assert.equal(mountingSummary(s).incomplete,true);
 assert.ok(mountingSummary(s).issues.length);
});
test('mixed bill of materials uses actual weights and the frame for each width',()=>{
 const s=make(3);
 s.rows=1;
 s.panel={...s.panel,name:'Transparent(500x500)',frameHalfKg:2.7,frame1Kg:null,weightKg:4.6};
 const large={...s.panel,name:'Transparent(1000x500)',widthM:1,resX:384,frame1Kg:5.5,frameHalfKg:null,weightKg:6.5};
 s.mixed={large,anchors:['1,0']};
 const summary=mountingSummary(s);
 const cabinets=summary.lines.filter(line=>line.name.startsWith('LED panelės'));
 assert.deepEqual(cabinets.map(line=>[line.quantity,line.kg]),[[1,4.6],[1,6.5]]);
 assert.equal(summary.lines.find(line=>line.name==='Pakabinimo rėmai 1 m')?.kg,5.5);
 assert.equal(summary.lines.find(line=>line.name==='Pakabinimo rėmai 0,5 m')?.kg,2.7);
 assert.equal(summary.incomplete,false);
 assert.equal(supportLoads(s).ready,false);
 assert.match(supportLoads(s).issues.join(' '),/netolygiai/);
});

test('new defaults and legacy choices use their respective equipment rates',()=>{
 const s=make(7),fresh={...s,mounting:undefined},defaults=defaultMounting();
 assert.deepEqual([defaults.mode,defaults.truss,defaults.slingLength],['hanging','trussF45',2]);
 const rows=mountingSummary(fresh).lines;
 assert.equal(rows.find(l=>l.name==='Global Truss F45')?.quantity,3.5);
 assert.equal(rows.find(l=>l.name==='Stropai 2 m')?.quantity,7);
 delete s.mounting.slingLength;
 assert.equal(mountingSummary(s).lines.find(l=>l.name==='Stropai 1 m')?.quantity,7);
 s.mounting.mode='standing';
 assert.equal(mountingSummary(s).lines.length,1);
});
test('manual measured truss length survives save, changes only the truss weight and can be cleared',()=>{
 const s=make(7);
 s.mounting={...defaultMounting(),manualTrussM:4};
 const saved=parseProject(JSON.parse(JSON.stringify({version:1,name:'X',screens:[s]}))).screens[0];
 const summary=mountingSummary(saved);
 assert.equal(summary.lines.find(l=>l.unit==='m')?.quantity,4);
 assert.equal(summary.lines.find(l=>l.name==='Stropai 2 m')?.quantity,7);
 assert.equal(supportLoads(saved).ready,false);
 delete s.mounting.manualTrussM;
 assert.ok(Math.abs(summary.total-mountingSummary(s).total-0.5*14.22)<1e-8);
 for(const manualTrussM of [0,NaN,-1,Infinity])assert.throws(()=>parseProject({version:1,name:'X',screens:[{...s,mounting:{...s.mounting,manualTrussM}}]}));
});

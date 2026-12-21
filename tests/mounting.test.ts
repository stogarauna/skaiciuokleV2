import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeScreen,parseProject,type Screen} from '../src/lib/project.ts';
import {configuredTruss,defaultMounting,emptyWeights,mountingInfo,mountingSummary,frameWeight,catalogWeights,hangingPlan,resolveEquipmentWeights,trussModelKey,withManualTruss,type Mounting} from '../src/lib/mounting.ts';
import {withMountSource,restoreMountSources} from '../src/lib/drawing-mount.ts';
import {emptyDrawings} from '../src/lib/drawing-project.ts';
import {linkedTruss,newRig} from '../src/lib/rigs.ts';
import {supportLoads} from '../src/lib/support-loads.ts';
const make=(cols:number):Screen & {mounting:Mounting}=>({...makeScreen({name:'P2 YESTECH',resX:192,resY:192,widthM:.5,heightM:.5,power:145,weightKg:6.7}),cols,mounting:{...defaultMounting(),mode:'hanging' as const,truss:'truss30',slingLength:1}});
test('all straight trusses use their own kg/m, keep the length and round-trip through JSON',()=>{
 const s=make(8);
 s.mounting={...s.mounting,source:'manual',manualTrussM:6.5,customTruss:'ABC',customTrussKg:9,supportCount:3};
 assert.equal(withManualTruss(s.mounting,'ABC').customTrussKg,9);
 for(const [name,key,rate] of [
  ['Prolyte H30V','truss30',6.3],['Prolyte X30V','trussX30V',5.1],['Prolyte H40V','trussH40V',6.9],
  ['Global Truss F34','trussF34',6],['Global Truss F34P','trussF34P',7],
  ['Global Truss F44','trussF44',6.5],['Global Truss F44P','trussF44P',7.5],['Global Truss F45','trussF45',15]
 ] as const){
  s.mounting=withManualTruss(s.mounting,name);
  const saved=parseProject(JSON.parse(JSON.stringify({version:1,name:'Test',screens:[s]}))).screens[0];
  assert.equal(saved.mounting?.truss,key);
  assert.equal(saved.mounting?.customTruss,undefined);
  assert.equal(saved.mounting?.customTrussKg,undefined);
  assert.equal(saved.mounting?.supportCount,3);
  assert.equal(configuredTruss(saved).metres,6.5);
  const summary=mountingSummary(saved),beam=summary.lines.find(l=>l.group==='trusses')!;
  assert.equal(beam.name,name);
  assert.equal(beam.kg,rate);
  assert.equal(beam.quantity*beam.kg!,6.5*rate);
  assert.equal(summary.incomplete,false);
  assert.equal(summary.weightNotice,undefined);
  const adjusted=mountingSummary(saved,{...catalogWeights(),[key]:8});
  assert.ok(Math.abs(adjusted.total-summary.total-6.5*(8-rate))<1e-8);
  assert.ok(mountingSummary(saved,emptyWeights()).issues.includes('Šios santvaros svoris nenurodytas.'));
 }
 s.mounting=withManualTruss(s.mounting,'ABC');
 assert.equal(mountingSummary(s).lines.find(l=>l.group==='trusses')?.kg,null);
});
test('old project snapshots fill missing trusses, without replacing positive catalogue or manual rates',()=>{
 const s=make(8);
 s.mounting={...s.mounting,source:'manual',customTruss:'Global Truss F44P'};
 const old={truss30:3.3,trussF45:14.22,shackle:.6,sling1:1.1,sling2:1.8,sling3:null};
 const saved=parseProject({version:1,name:'Test',screens:[s],equipmentWeights:old});
 const weights=resolveEquipmentWeights(saved.equipmentWeights,{...old,trussF34:0,trussF44P:7.7});
 assert.equal(weights.trussF34,6);
 assert.equal(weights.trussF34P,7);
 assert.equal(mountingSummary(saved.screens[0],weights).lines.find(l=>l.group==='trusses')?.kg,7.7);
 s.mounting.customTrussKg=9;
 assert.equal(mountingSummary(s,weights).lines.find(l=>l.group==='trusses')?.kg,9);
 for(const [model,rate] of [['Prolyte H30V',3.3],['Global Truss F45',14.22]] as const){
  s.mounting=withManualTruss(s.mounting,model);
  const summary=mountingSummary(s,weights);
  assert.equal(summary.lines.find(l=>l.group==='trusses')?.kg,rate);
  assert.ok(summary.weightNotice?.includes(model));
 }
 assert.throws(()=>parseProject({...saved,equipmentWeights:{...old,trussF44P:-1}}));
});
test('straight codes match exactly without borrowing a rate for a corner, curved or mixed run',()=>{
 assert.equal(trussModelKey('Prolyte H40V-200'),'trussH40V');
 assert.equal(trussModelKey('Prolyte X30V L300'),'trussX30V');
 assert.equal(trussModelKey('Global Truss F44300P-B'),'trussF44P');
 assert.equal(trussModelKey('F34P-200 Straight'),'trussF34P');
 for(const name of ['F44P R10-15-24-B Curved','Global Truss F34 C21','F44 / F34P','Custom F45'])
  assert.equal(trussModelKey(name),null);
});
test('3m and 3.5m screens follow confirmed hanging rules',()=>{
 const a=make(6),b=make(7);
 assert.deepEqual(hangingPlan(a),{width:3,fullFrames:3,halfFrames:0,attachments:6,supported:true,slingCount:6,shackleCount:6});
 assert.deepEqual(hangingPlan(b),{width:3.5,fullFrames:3,halfFrames:1,attachments:7,supported:true,slingCount:7,shackleCount:7});
 const summary=mountingSummary(b);
 assert.equal(summary.incomplete,false);
 // 35 panels, 3.5m truss, 7 shackles, 7 one-metre slings, 3 full frames and a half frame.
 assert.ok(Math.abs(summary.total-(35*6.7+3.5*6.3+7*.6+7*1.1+3*4.2+2.2))<1e-8);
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
 assert.deepEqual(hangingPlan(saved),{width:8.5,fullFrames:0,halfFrames:17,attachments:17,supported:true,slingCount:17,shackleCount:17});
 const load=supportLoads(saved);
 assert.equal(load.ready,true);
 assert.ok(Math.abs(load.total!-1506.2)<1e-8);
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

test('legacy screens without recorded mounting and saved choices retain their equipment rates',()=>{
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
test('new screen slings start at 1 m and use catalogue weight, saved and legacy choices survive reopening',()=>{
 const previous={...make(8),mounting:undefined};
 const fresh=withMountSource(previous,'manual');
 const summary=mountingSummary(fresh);
 const line=summary.lines.find(l=>l.group==='slings');
 assert.equal(mountingInfo(fresh,configuredTruss(fresh)).sling,1);
 assert.equal(line?.quantity,8);
 assert.equal(line?.kg,catalogWeights().sling1);
 assert.equal(summary.incomplete,false);
 for(const choice of [{slingLength:2},{customSlingM:.5},{customSlingM:1.5}]){
  const edited={...fresh,mounting:{...fresh.mounting,...choice}};
  const [saved]=parseProject(JSON.parse(JSON.stringify({version:1,name:'Test',screens:[edited]}))).screens;
  assert.equal(mountingInfo(saved,configuredTruss(saved)).sling,choice.customSlingM??choice.slingLength);
 }
 const restored=restoreMountSources({version:1,name:'Test',screens:[previous],drawings:{...emptyDrawings(),vwxModels:[{name:'T',hash:'H'}]}});
 assert.equal(mountingInfo(restored.screens[0],configuredTruss(restored.screens[0])).sling,2);
});
test('one screen shackle follows each sling across source and width changes, even with a legacy override',()=>{
 const s=make(8);
 s.mounting={...s.mounting,source:'manual',slingCount:3,shackleCount:5};
 const project={version:1,name:'Test',screens:[s]};
 const saved=parseProject(JSON.parse(JSON.stringify(project))).screens[0];
 assert.equal(saved.mounting?.shackleCount,5);
 const t=configuredTruss(saved);
 const manual=mountingSummary(saved);
 const drawing=withMountSource(saved,'drawing','H');
 const auto=mountingSummary(drawing,undefined,{...t,drawing:mountingInfo(saved,t)});
 for(const sum of [manual,auto]){
  assert.equal(sum.lines.find(l=>l.group==='slings')?.quantity,3);
  assert.equal(sum.lines.find(l=>l.group==='shackles')?.quantity,3);
  assert.equal(sum.lines.find(l=>l.group==='frames')?.quantity,4);
  assert.ok(Math.abs(sum.total-(40*6.7+4*6.3+3*.6+3*1.1+4*4.2))<1e-8);
 }
 s.cols=12;
 assert.equal(hangingPlan(s).attachments,12);
 assert.equal(hangingPlan(s).slingCount,3);
 assert.equal(hangingPlan(s).shackleCount,3);
 assert.equal(hangingPlan(s).fullFrames,6);
 delete s.mounting.slingCount;
 assert.equal(hangingPlan(s).slingCount,12);
 s.mounting.shackleCount=0;
 assert.equal(mountingSummary(s).lines.find(l=>l.group==='shackles')?.quantity,12);
 s.mounting.slingCount=0;
 assert.equal(mountingSummary(s).lines.some(l=>l.group==='shackles'),false);
 for(const key of ['shackleCount','slingCount'])for(const n of [-1,1.2,10001,NaN,null,'3'])
  assert.throws(()=>parseProject({...project,screens:[{...s,mounting:{...s.mounting,[key]:n}}]}));
});
test('a project truss overrides independent dimensions and never uses an unrelated weight or individual load estimate',()=>{
 const r={...newRig([]),length:4,model:'Prolyte H30V'};
 const s=make(8);
 s.mounting={...s.mounting,source:'manual',rigId:r.id,manualTrussM:7,customTruss:'Other',customTrussKg:10};
 const t=linkedTruss(s,configuredTruss(s),[r]);
 assert.equal(mountingInfo(s,t).trussName,r.model);
 assert.equal(mountingInfo(s,t).run,r.name);
 assert.equal(t.metres,4);
 assert.equal(mountingSummary(s,undefined,t).lines.find(l=>l.group==='trusses')?.kg,6.3);
 assert.deepEqual(supportLoads(s,undefined,t).points,[]);
 assert.equal(supportLoads(s,undefined,t).peak,null);
 const other=linkedTruss(s,configuredTruss(s),[{...r,model:'F44P'}]);
 assert.equal(mountingSummary(s,undefined,other).lines.find(l=>l.group==='trusses')?.kg,7.5);
 const mixed=linkedTruss(s,configuredTruss(s),[{...r,model:'Global Truss F45 / F44P'}]);
 assert.equal(mountingSummary(s,undefined,mixed).lines.find(l=>l.group==='trusses')?.kg,null);
 const linked=withMountSource(s,'drawing','H');
 const unknown=linkedTruss(linked,configuredTruss(linked),[r]);
 assert.equal(mountingInfo(linked,unknown).mode,'hanging');
 const floor={...unknown,drawing:{...unknown.drawing!,mode:'standing' as const}};
 assert.equal(mountingInfo(linked,floor).mode,'standing');
});
test('drawing sling mass follows only the recorded length, apart from manual weights',()=>{
 const s=make(8);
 s.mounting={...s.mounting,source:'manual',customSlingM:.5,customSlingKg:.3};
 const base=mountingInfo(s,configuredTruss(s));
 const linked=withMountSource(s,'drawing','H');
 linked.mounting!.drawingSlingWeight={metres:.5,kg:.4};
 const saved=parseProject(JSON.parse(JSON.stringify({version:1,name:'T',screens:[linked]}))).screens[0];
 const kg=(s:Screen,sling:number)=>mountingSummary(s,undefined,{source:'vwx',metres:4,drawing:{...base,sling}}).lines.find(l=>l.group==='slings')?.kg;
 assert.equal(kg(saved,.5),.4);
 assert.equal(kg(saved,.6),null);
 assert.equal(kg(saved,2),catalogWeights().sling2);
 assert.equal(kg(withMountSource(saved,'manual'),.5),.3);
 assert.equal(kg(withMountSource(saved,'drawing','other'),.5),null);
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
 assert.ok(Math.abs(summary.total-mountingSummary(s).total-0.5*15)<1e-8);
 for(const manualTrussM of [0,NaN,-1,Infinity])assert.throws(()=>parseProject({version:1,name:'X',screens:[{...s,mounting:{...s.mounting,manualTrussM}}]}));
});

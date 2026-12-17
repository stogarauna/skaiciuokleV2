import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeScreen,parseProject,type Project,type Screen} from '../src/lib/project.ts';
import {defaultRigSettings,newRig,linkedTruss,type RigOrigin} from '../src/lib/rigs.ts';
import {catalogWeights,newMounting} from '../src/lib/mounting.ts';
import {rigInventory} from '../src/lib/rigging-inventory.ts';
import {mountingRows,projectHangingWeight,projectTrusses,riggingRows,trussStockRows} from '../src/lib/rigging-summary.ts';
import {mountingDrawingReader} from '../src/lib/vwx-mounting.ts';
import {supportLoads} from '../src/lib/support-loads.ts';

const rig={...newRig([]),length:12,motors:4};
const excluded={motors:false,kit:false,truss:false,screens:false};
function make(id:string):Screen{
 const screen=makeScreen({name:'P4',widthM:.5,heightM:.5,weightKg:4,power:150,resX:104,resY:104});
 return {...screen,id,name:id,rows:6,mounting:{...newMounting(),source:'manual',rigId:rig.id}};
}
const left=make('Kairė'),right=make('Dešinė');
right.mounting!.customSlingM=2;
const project:Project={name:'Projektas',screens:[left,right],version:1,rigs:[rig]};
const read=mountingDrawingReader(async()=>{throw Error('offline');});
const origin:RigOrigin={name:'VP',layer:'LED',model:'Global Truss F45',length:12,motors:2,hash:'vwx',segmentIds:['a','b'],pointIds:['1','2'],estimated:false};

test('every catalogue model counts once when two screens share a truss',async()=>{
 for(const [model,rate] of [['H30V',6.3],['X30V',5.1],['H40V',6.9],['F34',6],['F34P',7],['F44',6.5],['F44P',7.5],['F45',15]] as const){
  const p={...project,rigs:[{...rig,model}]};
  const trusses=await projectTrusses(p,read);
  const result=projectHangingWeight(p,catalogWeights(),trusses);
  assert.equal(result.groups.trusses,rig.length*rate);
  assert.equal(result.missing.has('trusses'),false);
 }
});
test('one shared truss and motor kit count once and all legacy exclusions are ignored',async()=>{
 const legacy={...project,rigs:[{...rig,supply:excluded,installMotors:false}]};
 const p=parseProject(legacy);
 assert.ok(!('supply' in p.rigs![0]));
 assert.ok(!('installMotors' in p.rigs![0]));
 assert.ok(!('installMotors' in newRig([])));
 assert.equal(legacy.rigs[0].installMotors,false);
 assert.deepEqual(legacy.rigs[0].supply,excluded);
 const trusses=await projectTrusses(p,read);
 const {rows,warnings}=rigInventory(p,trusses);
 assert.deepEqual(warnings,[]);
 assert.deepEqual(rows.map(r=>[r.name,r.rigging,r.screens,r.total]),[
  ['Motorai',4,0,4],['Stropai 2 m',8,8,16],['Šekeliai',12,16,28],
  ['Global Truss F45',12,0,12],['Stropai 0,5 m',0,8,8],['Pakabinimo rėmai 1 m · P4',0,8,8]
 ]);
 assert.deepEqual(rigInventory(legacy,await projectTrusses(legacy,read)).rows,rows);
 const restored=parseProject(JSON.parse(JSON.stringify(p)));
 assert.deepEqual(rigInventory(restored,await projectTrusses(restored,read)),{rows,warnings});
 assert.deepEqual(trussStockRows(p,trusses),[['Global Truss F45','12 m']]);
 const weights=catalogWeights();
 assert.equal(projectHangingWeight(p,weights,trusses).groups.trusses,12*weights.trussF45!);
 assert.equal(supportLoads(left,weights,trusses.get(left.id)).peak,null);
 assert.deepEqual(rigInventory({...p,rigs:[rig]},trusses).rows,rows);
});
test('Standing screens do not consume hanging hardware. Zero and custom counts are separate from frame quantities',async()=>{
 const p=structuredClone(project);
 p.screens[0].mounting!.mode='standing';
 Object.assign(p.screens[1].mounting!,{slingCount:0,shackleCount:5});
 const trusses=await projectTrusses(p,read);
 const rows=rigInventory(p,trusses).rows;
 assert.equal(rows.find(r=>r.name==='Šekeliai')?.total,12);
 assert.equal(rows.find(r=>r.name==='Šekeliai')?.screens,0);
 assert.equal(rows.find(r=>r.name==='Stropai 2 m')?.total,8);
 assert.equal(rows.find(r=>r.name.includes('rėmai'))?.total,4);
 assert.equal(rows.some(r=>r.name==='Stropai 0,5 m'),false);
 assert.deepEqual(riggingRows(p,trusses).map(r=>r.slice(3,5)),[['0 × 2 m','0 vnt.']]);
});
test('the unified screen table, inventory, weight and PDF agree when lengths or quantities change',async()=>{
 const p=structuredClone(project);
 const a=p.screens[0];
 a.cols=7;
 p.rigs![0].length=14;
 Object.assign(a.mounting!,{customSlingM:1.5,slingCount:6,shackleCount:9});
 const trusses=await projectTrusses(p,read);
 const [row]=mountingRows(p.screens,trusses);
 assert.equal(row.truss.metres,14);
 assert.equal(row.info.sling,1.5);
 assert.deepEqual([row.plan.shackleCount,row.plan.fullFrames,row.plan.halfFrames],[6,3,1]);
 const {rows}=rigInventory(p,trusses);
 assert.deepEqual(rows.find(r=>r.name==='Šekeliai'),{name:'Šekeliai',unit:'vnt.',rigging:12,screens:14,total:26});
 assert.equal(rows.find(r=>r.name.includes('rėmai 1 m'))?.total,7);
 assert.equal(rows.find(r=>r.name.includes('rėmai 0,5 m'))?.total,1);
 assert.ok(Math.abs(projectHangingWeight(p,catalogWeights(),trusses).groups.shackles-14*.6)<1e-8);
 assert.deepEqual(riggingRows(p,trusses)[0].slice(2,5),['3 × 1 m + 1 × 0,5 m','6 × 1,5 m','6 vnt.']);
 delete a.mounting!.slingCount;
 assert.equal(mountingRows(p.screens,trusses)[0].plan.shackleCount,7);
 assert.equal(rigInventory(p,trusses).rows.find(r=>r.name==='Šekeliai')?.screens,15);
});
test('an unsupported width does not invent a frame count or reuse a legacy shackle count',async()=>{
 const p=structuredClone(project);
 const s=p.screens[0];
 s.panel.widthM=.6;
 s.mounting!.shackleCount=88;
 const trusses=await projectTrusses(p,read);
 assert.deepEqual(riggingRows(p,trusses)[0].slice(2,5),['Tikslinti','Tikslinti','Tikslinti']);
 assert.equal(rigInventory(p,trusses).rows.find(r=>r.name==='Šekeliai')?.screens,8);
 assert.equal(mountingRows(p.screens,trusses)[0].plan.supported,false);
});
test('a missing sling length leaves automatic screen quantities visible on the report',async()=>{
 const p=structuredClone(project);
 const screen=p.screens[0];
 screen.mounting!.source='drawing';
 const trusses=await projectTrusses(p,read);
 assert.deepEqual(riggingRows(p,trusses)[0].slice(2,5),['4 × 1 m','8 vnt. (ilgį tikslinti)','8 vnt.']);
});
test('rig-only projects keep the entire custom motor kit and truss, without implicit motors',()=>{
 const one={...rig,slingsPerMotor:1,shacklesPerMotor:2};
 const p=parseProject({...project,screens:[],rigs:[one]});
 const result=rigInventory(p,new Map());
 assert.deepEqual(result.rows.map(r=>[r.rigging,r.screens,r.total]),[[4,0,4],[4,0,4],[8,0,8],[12,0,12]]);
 const empty=rigInventory({...p,rigs:[newRig([])]},new Map());
 assert.equal(empty.rows.length,0);
 assert.ok(empty.warnings.length>=2);
});
test('VWX links require a matching source and the whole selected set, and two runs cannot claim the same physical part',()=>{
 const s=make('VP');
 s.mounting={...newMounting(),source:'drawing'};
 const r=newRig([],origin);
 const t={source:'vwx' as const,metres:4};
 assert.equal(linkedTruss(s,t,[r],'vwx',['a']).shared?.id,r.id);
 assert.equal(linkedTruss(s,t,[r],'vwx',['a','c']).shared,undefined);
 assert.equal(linkedTruss(s,t,[r],'vwx2',['a']).shared,undefined);
 assert.equal(linkedTruss(s,t,[r],'vwx',[]).shared,undefined);
 assert.throws(()=>parseProject({...project,screens:[],rigs:[r,newRig([r],origin)]}));
 const second=newRig([r],{...origin,segmentIds:['z'],pointIds:['2','3']});
 const {rows,warnings}=rigInventory({...project,screens:[],rigs:[r,second]},new Map());
 assert.equal(rows.find(r=>r.name==='Motorai')?.total,3);
 assert.ok(warnings.some(w=>w.includes('Pasikartojantis')));
 const other=newRig([r],{...origin,hash:'other'});
 assert.equal(rigInventory({...project,screens:[],rigs:[r,other]},new Map()).rows.find(r=>r.name==='Motorai')?.total,4);
});
test('Malformed and dangling rig records fail import, historical files are unchanged',()=>{
 for(const bad of [{motors:-1},{motors:1.5},{length:0},{slingsPerMotor:-1},{shacklesPerMotor:1.2},{slingLength:0},{id:''},{origin:null}]){
  assert.throws(()=>parseProject({...project,rigs:[{...rig,...bad}]}));
 }
 assert.throws(()=>parseProject({...project,rigs:[]}));
 assert.throws(()=>parseProject({...project,rigs:[rig,rig]}));
 const old={...project,rigs:undefined,screens:[{...left,mounting:undefined}]};
 assert.deepEqual(parseProject(old),old);
});

test('independent screens keep motor settings but discard old supplier checkboxes',async()=>{
 const s=make('Rankinis');
 const rigging={...defaultRigSettings(),motors:3,slingsPerMotor:1,shacklesPerMotor:2,
  supply:excluded,installMotors:false};
 s.mounting={...newMounting(),source:'manual',manualTrussM:6,supportCount:5,rigging};
 const p=parseProject(JSON.parse(JSON.stringify({...project,screens:[s],rigs:undefined})));
 const report=await projectTrusses(p,read);
 const {rows,warnings}=rigInventory(p,report);
 assert.deepEqual(warnings,[]);
 assert.ok(!('supply' in p.screens[0].mounting!.rigging!));
 assert.ok(!('installMotors' in p.screens[0].mounting!.rigging!));
 assert.ok(!('supply' in defaultRigSettings()));
 assert.equal(rows.find(r=>r.name==='Motorai')?.total,3);
 assert.equal(rows.find(r=>r.name==='Stropai 2 m')?.total,3);
 assert.equal(rows.find(r=>r.name==='Global Truss F45')?.total,6);
 assert.equal(rows.find(r=>r.name.includes('rėmai'))?.total,4);
 assert.deepEqual(rows.find(r=>r.name==='Šekeliai'),{name:'Šekeliai',unit:'vnt.',rigging:6,screens:8,total:14});
 p.screens[0].mounting!.rigging!.motors=0;
 assert.equal(rigInventory(p,report).rows.find(r=>r.name==='Šekeliai')?.total,8);
 p.screens[0].mounting!.mode='standing';
 assert.deepEqual(rigInventory(p,await projectTrusses(p,read)).rows,[]);
 for(const bad of [{motors:-1},{motors:1.5},{slingsPerMotor:-1},{shacklesPerMotor:1.2},{slingLength:0}]){
  assert.throws(()=>parseProject({...p,screens:[{...s,mounting:{...s.mounting,rigging:{...rigging,...bad}}}]}));
 }
});

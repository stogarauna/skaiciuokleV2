import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeScreen} from '../src/lib/project.ts';
import {defaultMounting} from '../src/lib/mounting.ts';
import {vwxMounting} from '../src/lib/vwx-mounting.ts';
import type {VwxDrawing} from '../src/lib/drawing-project.ts';
import type {VwxObject,VwxPanel,VwxScene,VwxVec3} from '../src/lib/vwx-types.ts';

const screen={...makeScreen({name:'LED',widthM:.5,heightM:.5,weightKg:3,power:100,resX:100,resY:100}),
 cols:6,rows:2,vwxSource:{layerId:'video',wallIds:['wall']}};
const xyz=(x:number,y:number,z:number):VwxVec3=>[x,y,z];

function rig(world=xyz){
 function truss(id:string,x:number,length:number,y=0,z=4000):VwxObject{
  const p=(i:number,j:number,k:number)=>world(x+i*length,y+(j-.5)*420,z+k*420);
  return {id,layerId:'rig',kind:'truss',name:'F45-'+length/10,position:p(0,0,0),
   corners:[p(0,0,0),p(1,0,0),p(1,0,1),p(0,0,1),p(0,1,0),p(1,1,0),p(1,1,1),p(0,1,1)]};
 }
 function panel(col:number,row:number):VwxPanel{
  const x=750+col*500,z=2900+row*500;
  return {id:'p'+col+row,model:'LED',wallId:'wall',layerId:'video',
   front:[world(x,0,z),world(x+500,0,z),world(x+500,0,z+500),world(x,0,z+500)],back:[]};
 }
 function hoist(id:string,x:number):VwxObject{
  return {id,layerId:'rig',kind:'hoist',name:'Video',position:world(x,0,4100)};
 }
 const [x,y]=world(1800,0,4100);
 const model:VwxDrawing={hash:'rig',name:'rig.vwx',settings:{
  hiddenClasses:[],hiddenLayers:[],hiddenObjects:[],hiddenKinds:[],measurements:[],
  rigPlanManualPoints:[{id:'manual',x,y}],rigPlanScreenAssignments:{outer:'main',inner:'main',manual:'main'}
 }};
 const scene:VwxScene={fileName:'rig',layers:[],objects:[truss('last',4000,1000),truss('first',0,2000),truss('mid',2000,2000),
  hoist('irrelevant',6500),hoist('outer',4700),hoist('inner',110)],
  panels:Array.from({length:12},(_,i)=>panel(i%6,Math.floor(i/6)))};
 const wall={...screen,id:'main'};
 return {scene,model,truss,hoist,wall,calculate:()=>vwxMounting(wall,model,scene).truss};
}
const near=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<.001,`Expected ${expected} m, got ${actual}`);

test('maps actual asymmetric positions, screen footprint, segment mass and global drawing labels',()=>{
 for(const angle of [0,Math.PI/4,Math.PI/2,Math.PI]){
  const cos=Math.cos(angle),sin=Math.sin(angle);
  const r=rig((x,y,z)=>[Math.round(52000+x*cos-y*sin),Math.round(-13000+x*sin+y*cos),z]);
  const result=r.calculate();
  assert.ok(result.beam,result.beamIssue);
  const b=result.beam,reverse=angle===Math.PI;
  near(b.width,5);
  near(b.screenStart,reverse?1.25:.75);near(b.screenEnd,reverse?4.25:3.75);
  const positions=reverse?[.3,3.2,4.89]:[.11,1.8,4.7];
  b.points.forEach((p,i)=>near(p.x,positions[i]));
  assert.deepEqual(b.points.map(p=>p.name),reverse?['T2','T4','T3']:['T3','T4','T2']);
  assert.deepEqual(b.segments.map(s=>s.metres),reverse?[1,2,2]:[2,2,1]);
 }
});

test('rejects unconfirmed, duplicate, missing and outlying support coordinates',()=>{
 const r=rig();
 r.model.settings!.rigPlanScreenAssignments={};
 assert.equal(r.calculate().beam,undefined);
 r.model.settings!.rigPlanScreenAssignments={outer:'main',inner:'main',manual:'main',missing:'main'};
 assert.match(r.calculate().beamIssue!,/nerasta/);
 delete r.model.settings!.rigPlanScreenAssignments.missing;
 r.model.settings!.rigPlanManualPoints![0].x=110;
 assert.match(r.calculate().beamIssue!,/atskirose/);
 r.model.settings!.rigPlanManualPoints![0].x=5700;
 assert.match(r.calculate().pointIssue!,/T4/);
 r.model.settings!.rigPlanManualPoints![0].x=1800;
 r.scene.objects.push(r.hoist('ambiguous',2400));
 assert.match(r.calculate().beamIssue!,/kitų taškų/);
 r.model.settings!.excludedRigPoints=['ambiguous'];
 assert.ok(r.calculate().beam);
});

test('rejects overlapping, disconnected, non-horizontal and parallel segment selections',()=>{
 for(const replacement of [
  (r:ReturnType<typeof rig>)=>r.truss('mid',1700,2000),
  (r:ReturnType<typeof rig>)=>r.truss('mid',2150,2000),
  (r:ReturnType<typeof rig>)=>r.truss('mid',2000,2000,120),
  (r:ReturnType<typeof rig>)=>r.truss('mid',2000,2000,0,4180)
 ]){
  const r=rig();r.scene.objects[2]=replacement(r);
  const wall={...r.wall,mounting:{...defaultMounting(),vwxTrusses:{rig:['first','mid','last']}}};
  assert.ok(vwxMounting(wall,r.model,r.scene).truss.beamIssue);
 }
 const r=rig();
 r.scene.objects.push(r.truss('extra',5000,500));
 const wall={...r.wall,mounting:{...defaultMounting(),vwxTrusses:{rig:['first','mid','last']}}};
 assert.match(vwxMounting(wall,r.model,r.scene).truss.beamIssue!,/papildomas/);
 const corner=rig();
 const rotated=rig((x,y,z)=>[5000-y,x,z]);
 corner.scene.objects.push(rotated.truss('return',0,2000));
 assert.match(corner.calculate().beamIssue!,/papildomas/);
});

test('refuses mismatched project widths and incomplete CAD panel rows',()=>{
 const r=rig();
 r.wall.cols=8;
 assert.match(r.calculate().beamIssue!,/plotį/);
 r.wall.cols=6;r.scene.panels.splice(2,1);
 assert.match(r.calculate().beamIssue!,/stačiakampį/);
});

test('preserves the signed wall footprint and actual beam positions for overhanging frames',()=>{
 for(const [cols,left] of [
  [6,-200],
  [6,-286.3],
  [6,2286.4],
  [11,-286.3]
 ] as const){
  const r=rig();
  r.wall.cols=cols;
  r.scene.panels=Array.from({length:2*cols},(_,i)=>{
   const original=r.scene.panels[Math.floor(i/cols)*6];
   const shift=left-750+(i%cols)*500;
   return {...original,id:'cad'+i,front:original.front.map(([x,y,z])=>xyz(x+shift,y,z))};
  });
  const {supportLayout,beam,beamIssue}=r.calculate();
  assert.equal(beamIssue,undefined);
  assert.ok(beam);
  assert.ok(supportLayout);
  assert.equal(supportLayout.width,5);
  assert.deepEqual(supportLayout.points.map(p=>[p.name,p.x]),[['T3',.11],['T4',1.8],['T2',4.7]]);
  assert.ok(Math.abs(beam.screenStart-left/1000)<1e-10);
  assert.ok(Math.abs(beam.screenEnd-(left/1000+cols*.5))<1e-10);
  assert.equal(beam.segments[0].start,0);
  assert.equal(beam.segments.at(-1)!.end,5);
 }
});

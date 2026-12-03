import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogWeights,defaultMounting} from '../src/lib/mounting.ts';
import {makeScreen} from '../src/lib/project.ts';
import {projectTrusses} from '../src/lib/rigging-summary.ts';
import {supportLoads} from '../src/lib/support-loads.ts';
import {mountingDrawingReader} from '../src/lib/vwx-mounting.ts';
import {emptyDrawings} from '../src/lib/drawing-project.ts';
import {defaultVwxView} from '../src/lib/vwx-view.ts';
import type {VwxObject,VwxScene} from '../src/lib/vwx-types.ts';

const wall={...makeScreen({name:'LED',widthM:.5,heightM:.5,weightKg:10,power:100,resX:100,resY:100}),
 id:'wall',cols:8,rows:1,vwxSource:{layerId:'video',wallIds:['W']},
 mounting:{...defaultMounting(),truss:'truss30' as const,frame1Kg:0,frameHalfKg:0,supportCount:7,supportOffset:1 as const}};
const weights={...catalogWeights(),truss30:10,shackle:0,sling2:0};
const truss=(x:number):VwxObject=>({id:'part'+x,name:'Truss 2 m',kind:'truss',layerId:'video',position:[x,0,1200],
 corners:[[x,0,1200],[x+2000,0,1200],[x+2000,0,1500],[x,0,1500],
  [x,300,1200],[x+2000,300,1200],[x+2000,300,1500],[x,300,1500]]});
const model={hash:'model',name:'rig.vwx',settings:{...defaultVwxView(),rigPlanScreenAssignments:{left:'wall',right:'wall'}}};
const drawings={...emptyDrawings(),vwxModels:[model]};
function scene(rightX:number):VwxScene{
 const objects=[truss(0),truss(2000),truss(4000)];
 for(const [id,x] of [['left',500],['right',rightX]] as const)
  objects.push({id,kind:'hoist',name:'Video',layerId:'video',position:[x,150,1450]});
 return {fileName:model.name,layers:[],objects,panels:Array.from({length:8},(_,i)=>{
  const x=1500+i*500;
  return {id:'panel'+i,wallId:'W',model:'LED',layerId:'video',front:[[x,0,1000],[x+500,0,1000],[x+500,0,500],[x,0,500]],back:[]};
 })};
}

test('report and mounting project reader use the wall footprint, nominal segment mass and real support positions',async()=>{
 for(const rightX of [4500,5000]){
  const trusses=await projectTrusses({screens:[wall],drawings},mountingDrawingReader(async()=>scene(rightX)));
  const result=supportLoads(wall,weights,trusses.get(wall.id));
  assert.equal(result.ready,true,result.issues.join(' '));
  assert.equal(result.source,'vwx');
  assert.equal(result.total,140);
  assert.deepEqual(result.points.map(p=>p.x),[.5,rightX/1000]);
  // 80 kg of screen centred at 3.5 m and 60 kg of truss centred at 3 m.
  const right=(80*3+60*2.5)/(rightX/1000-.5);
  assert.ok(Math.abs(result.points[1].kg!-right)<1e-9);
  assert.ok(Math.abs(result.points[0].kg!-(140-right))<1e-9);
 }
});
test('shared segments, missing drawing and unconfirmed supports never fall back to equal spacing',async()=>{
 const reader=mountingDrawingReader(async()=>scene(4500));
 const shared=await projectTrusses({screens:[wall,{...wall,id:'other'}],drawings},reader);
 const unassigned=await projectTrusses({screens:[wall],drawings:{...drawings,vwxModels:[{...model,settings:defaultVwxView()}]}},reader);
 const missing=await projectTrusses({screens:[wall],drawings},mountingDrawingReader(async()=>{throw Error('unavailable');}));
 for(const map of [shared,unassigned,missing]){
  const result=supportLoads(wall,weights,map.get(wall.id));
  assert.equal(result.source,'vwx');
  assert.equal(result.ready,false);
  assert.equal(result.peak,null);
  assert.ok(result.points.every(p=>p.kg===null));
 }
});

test('calculates an overhanging screen only when the vertical slings meet the truss',async()=>{
 for(const [leftMm,valid] of [[-200,true],[-250,true],[-286,false],[2286,false]] as const){
  const drawing=scene(4500);
  for(const panel of drawing.panels)for(const corner of panel.front)corner[0]+=leftMm-1500;
  const trusses=await projectTrusses({screens:[wall],drawings},mountingDrawingReader(async()=>drawing));
  const result=supportLoads(wall,weights,trusses.get(wall.id));
  assert.equal(result.ready,valid,result.issues.join(' '));
  assert.equal(result.slingPositions.length,8);
  assert.ok(Math.abs(result.slingPositions[0]-(leftMm/1000+.25))<1e-9);
  assert.deepEqual(result.points.map(p=>p.x),[.5,4.5]);
  if(!valid){
   assert.match(result.issues.join(' '),/36 mm/);
   assert.ok(result.points.every(p=>p.kg===null));
  }
 }
});

test('concentrated sling loads change three-hoist reactions even on a rectangular wall',()=>{
 const points=[0,2,4].map((x,i)=>({id:String(i),name:'T'+i,x}));
 const result=supportLoads(wall,{...weights,truss30:0},{metres:4,source:'vwx',beam:{
  width:4,screenStart:0,screenEnd:4,segments:[{start:0,end:4,metres:4}],points
 }});
 assert.equal(result.ready,true,result.issues.join(' '));
 assert.deepEqual(result.slingPositions,[.25,.75,1.25,1.75,2.25,2.75,3.25,3.75]);
 // Compatibility at the middle support for eight individual 10 kg forces on a 4 m beam.
 assert.deepEqual(result.points.map(p=>p.kg),[14.84375,50.3125,14.84375]);
});

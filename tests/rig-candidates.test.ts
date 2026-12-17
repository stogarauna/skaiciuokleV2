import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rigCandidates} from '../src/lib/rig-candidates.ts';
import {defaultVwxView} from '../src/lib/vwx-view.ts';
import type {VwxObject,VwxScene} from '../src/lib/vwx-types.ts';

const model={name:'Test.vwx',hash:'test'};
const scene=(objects:VwxObject[]):VwxScene=>({
 fileName:model.name,objects,panels:[],
 layers:[{id:'main',name:'VP LED'},{id:'revision',name:'Past'},{id:'other',name:'Lighting'}]
});
function span(id:string,x:number,layerId='main',y=0):VwxObject{
 return {kind:'truss',id,layerId,name:'F45-200',position:[x,y,1000],
  corners:[[x,y,1000],[x+2000,y,1000],[x+2000,y,1400],[x,y,1400],
   [x,y+400,1000],[x+2000,y+400,1000],[x+2000,y+400,1400],[x,y+400,1400]]};
}
function hoist(id:string,x:number,layerId='main',z=1200):VwxObject{
 return {kind:'hoist',id,name:id,layerId,position:[x,200,z]};
}
test('drawing-only rigging follows touching beams, prioritizes video and respects excluded points',()=>{
 const drawing=scene([span('lights',0,'other',4000),span('a',0),span('b',2008),span('c',4050),
  hoist('a1',350),hoist('b1',3200),hoist('wrong level',350,'main',5200),hoist('SUB2',3300),
  hoist('duplicate',355,'revision'),hoist('above joint',2004)]);
 const settings={...defaultVwxView(),excludedRigPoints:['a1'],rigPlanManualPoints:[{id:'label',x:200,y:200}]};
 const results=rigCandidates(drawing,{...model,settings});
 assert.equal(results.length,3);
 assert.deepEqual(results[0].segmentIds,['a','b']);
 assert.equal(results[0].length,4);
 assert.equal(results[0].model,'Global Truss F45');
 assert.equal(results[0].estimated,false);
 assert.deepEqual(results[0].pointIds,['b1']);
 assert.equal(results[0].motors,1);
 assert.equal(results[1].motors,null);
 assert.equal(results[2].video,false);
});
test('separate VWX positions stay separate and no motor is duplicated at the junction',()=>{
 const positioned=(o:VwxObject,id:string)=>({...o,rigPositionId:id,rigPositionName:'Truss '+id});
 const drawing=scene([positioned(span('a',0),'A'),positioned(span('b',2000),'B'),
  positioned(span('a2',8500),'A'),hoist('ambiguous',2000),hoist('single',9000)]);
 const result=rigCandidates(drawing,model);
 assert.deepEqual(result.map(c=>[c.name,c.segmentIds,c.pointIds]),[
  ['Truss A',['a','a2'],['single']],['Truss B',['b'],[]]
 ]);
});
test('ring parts use nominal arc length; revisions, layers and levels do not merge',()=>{
 const arc=(id:string,layer:string,z:number,code='Global Truss F44P R10-15-24-B Curved'):VwxObject=>({
  ...span(id,Number(id)*2000,layer),name:'T'+id,trussModel:code,position:[0,0,z]
 });
 const drawing=scene([...Array.from({length:24},(_,i)=>arc(String(i),'main',1000)),
  arc('25','main',3000),arc('26','revision',1000),arc('27','other',1000,'Unknown Curved'),
  arc('28','other',1000,'F44 R10-15-16 Curved'),hoist('motor1',25)]);
 const [ring,...others]=rigCandidates(drawing,model);
 assert.equal(ring.segmentIds.length,24);
 assert.equal(ring.length,62.832);
 assert.equal(ring.estimated,true);
 assert.equal(ring.motors,1);
 assert.equal(others.length,4);
 assert.equal(others.filter(r=>r.length===null).length,2);
});
test('an unlabelled truss over the LED wall ranks ahead of unrelated lighting',()=>{
 const drawing=scene([span('lights',0,'other',4000),span('above',0,'revision')]);
 drawing.panels.push({id:'p',model:'P4',wallId:'led',layerId:'revision',
  front:[[0,100,900],[1000,100,900],[1000,100,0],[0,100,0]],back:[]});
 const [run]=rigCandidates(drawing,model);
 assert.equal(run.video,true);
 assert.deepEqual(run.segmentIds,['above']);
});
test('coincident revisions keep their own motors and hidden layers stay hidden',()=>{
 const drawing=scene([span('old',0,'revision'),span('new',0),hoist('M1',300),hoist('M2',300,'revision')]);
 assert.deepEqual(rigCandidates(drawing,model).map(c=>c.pointIds),[['M1'],['M2']]);
 const settings={...defaultVwxView(),hiddenLayers:['revision']};
 assert.deepEqual(rigCandidates(drawing,{...model,settings}).map(c=>c.segmentIds),[['new']]);
});

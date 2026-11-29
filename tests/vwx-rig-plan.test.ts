import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dimensionLines,fitRigPlan,groupRigPlanMeasurements,projectRig,rigDistance,rigModelProjections,rigPlanGeometry,snapRigPoint,unprojectRig,validRigPlanMeasurements} from '../src/lib/vwx-rig-plan.ts';
import type {VwxScene} from '../src/lib/vwx-types.ts';

const scene:VwxScene={fileName:'plan.vwx',layers:[{id:'roof',name:'Roof'}],panels:[],objects:[
 {id:'h',kind:'hoist',name:'M1',layerId:'roof',position:[3000,45,8000]},
 {id:'r',kind:'context',name:'Roof axis',layerId:'roof',position:[5000,0,9000],vertices:[[0,0,9000],[10000,0,9000]]}
]};
test('top plan snaps to hoist centres, vertices and the nearest point along roof geometry',()=>{
 const g=rigPlanGeometry(scene);
 assert.deepEqual(snapRigPoint({x:3002,y:40},50,g),{x:3000,y:45});
 assert.deepEqual(snapRigPoint({x:2,y:5},10,g),{x:0,y:0});
 assert.deepEqual(snapRigPoint({x:4500,y:-3},10,g),{x:4500,y:0});
 assert.deepEqual(snapRigPoint({x:4500,y:20},10,g),{x:4500,y:20});
});
test('a crossing of projected roof lines snaps to the exact intersection',()=>{
 const crossing={...scene,objects:[...scene.objects,{...scene.objects[1],id:'perpendicular',vertices:[[6000,-2000,6000],[6000,2000,6000]] as [number,number,number][]}]};
 const g=rigPlanGeometry(crossing);
 assert.deepEqual(snapRigPoint({x:6003,y:2},9,g),{x:6000,y:0});
});
test('roof plan uses indexed native edges for rendering, fit and snap without joining disconnected members',()=>{
 const model:VwxScene={...scene,objects:[scene.objects[0]],roofGeometry:[{
  id:'steel',layerId:'roof',vertices:[[-4000,2300,8200],[2000,2300,8200],[7000,6900,9400],[7000,1700,9400],[0,1000,6500],[0,6000,6800]],edges:[[0,1],[2,3],[3,2],[4,5]]}]};
 const g=rigPlanGeometry(model);
 assert.equal(g.paths.roof,'M-4000,2300L2000,2300M7000,6900L7000,1700M0,1000L0,6000');
 assert.deepEqual(g.planFrame,[{x:-4000,y:45},{x:7000,y:6900}]);
 assert.deepEqual(g.focus,[{x:3000,y:45}]);
 assert.deepEqual(snapRigPoint({x:202,y:2303},10,g),{x:202,y:2300});
 assert.deepEqual(snapRigPoint({x:3,y:2302},10,g),{x:0,y:2300});
 const gap={x:4500,y:4600};assert.equal(snapRigPoint(gap,10,g),gap);
});
test('XY dimensions use native model units independently of zoom, pan and height',()=>{
 const m={from:{x:10000,y:-500},to:{x:13000,y:3500}};
 const a=fitRigPlan([m.from,m.to]),b={...a,cx:8100,scale:a.scale*50};
 for(const camera of [a,b]){
  const world=unprojectRig(projectRig(m.from,camera),camera);
  assert.ok(Math.hypot(world.x-m.from.x,world.y-m.from.y)<1e-9);
  for(const [axis,expected] of [['x',3000],['y',4000],['direct',5000]] as const){
   const dimension={...m,axis};
   assert.ok(validRigPlanMeasurements([dimension]));
   assert.equal(rigDistance(dimension),expected);
   const drawing=dimensionLines(dimension,camera,0);
   assert.ok(drawing?.extensions);
   assert.equal(Number(drawing.label.replace(/\D/g,'')),expected);
  }
 }
 assert.equal(validRigPlanMeasurements([{...m,axis:'z'}]),false);
 assert.equal(validRigPlanMeasurements([{from:{x:NaN,y:1},to:m.to}]),false);
});

test('measurement groups preserve chain identity and leave older independent segments separate',()=>{
 const a={x:0,y:0},b={x:500,y:0},c={x:500,y:1500};
 const measurements=[
  {from:a,to:b,chainId:'A'}, {from:a,to:b}, {from:b,to:c},
  {from:b,to:c,chainId:'A'}, {from:c,to:b,chainId:'B'}
 ];
 assert.ok(validRigPlanMeasurements(measurements));
 const groups=groupRigPlanMeasurements(measurements);
 assert.deepEqual(groups.map(g=>g.indices),[[0,3],[1],[2],[4]]);
 assert.deepEqual(groups.map(g=>g.chainId),['A',undefined,undefined,'B']);
 assert.deepEqual(groups[0].measurements,[measurements[0],measurements[3]]);
 assert.equal(validRigPlanMeasurements([{from:a,to:b,chainId:3}]),false);
 assert.equal(validRigPlanMeasurements([{from:a,to:b,chainId:' '}]),false);
});

test('saved 3D spans display visible XY dimensions, retain vertical pairs and skip identical plan spans',()=>{
 const b={...scene.objects[0],id:'b',name:'M2',position:[6000,4045,10000] as [number,number,number]};
 const c={...b,id:'c',name:'M3',position:[3000,45,12000] as [number,number,number]};
 const model={...scene,objects:[...scene.objects,b,c]};
 const pairs=[{from:'h',to:'b'},{from:'c',to:'h'},{from:'b',to:'h'},{from:'h',to:'hidden'}];
 const spans=rigModelProjections(model,pairs,[]);
 assert.deepEqual(spans.map(s=>[s.name,rigDistance(s)]),[['M1 – M2',5000],['M3 – M1',0]]);
 const reverse={from:spans[0].to,to:spans[0].from};
 assert.deepEqual(rigModelProjections(model,pairs,[reverse]),[spans[1]]);
 assert.deepEqual(rigModelProjections(model,pairs,[{...reverse,axis:'x'}]),spans);
 assert.deepEqual(rigModelProjections({...model,objects:[b,c]},pairs,[]),[]);
});

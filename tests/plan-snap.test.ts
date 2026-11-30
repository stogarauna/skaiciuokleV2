import test from 'node:test';
import assert from 'node:assert/strict';
import {centerSnap,type AxisSegment} from '../src/lib/plan-snap.ts';
import {vwxBeamGeometry} from '../src/lib/vwx-beam-axes.ts';
import {rasterBeamAxis} from '../src/lib/raster-beam-snap.ts';
import type {VwxScene} from '../src/lib/vwx-types.ts';

const horizontal:AxisSegment=[{x:0,y:0},{x:100,y:0}];
const diagonal:AxisSegment=[{x:0,y:0},{x:100,y:100}];

test('the nearest hanging centre has priority, including near beam crossings',()=>{
 const marks=[{x:4,y:3},{x:18,y:0}];
 assert.deepEqual(centerSnap({x:1,y:0},12,marks,[horizontal,diagonal]),{kind:'hoist',point:marks[0]});
 assert.deepEqual(centerSnap({x:16,y:1},12,marks,[horizontal]),{kind:'hoist',point:marks[1]});
 assert.equal(centerSnap({x:45,y:13},12,marks,[horizontal]),undefined);
});

test('project onto finite axes and capture real crossings',()=>{
 assert.deepEqual(centerSnap({x:4,y:2},3,[],[diagonal]),{kind:'beam',point:{x:3,y:3},axes:[diagonal]});
 assert.deepEqual(centerSnap({x:104,y:1},5,[],[horizontal]),{kind:'beam',point:{x:100,y:0},axes:[horizontal]});
 assert.deepEqual(centerSnap({x:3,y:1},5,[],[diagonal,horizontal]),{kind:'crossing',point:{x:0,y:0},axes:[horizontal,diagonal]});
 assert.equal(centerSnap({x:0,y:0},12,[],[[{x:0,y:0},{x:0,y:0}]]),undefined);
});

test('Shift intersects the beam with the locked axis and rejects off-axis centres',()=>{
 const origin={x:0,y:30};
 assert.deepEqual(centerSnap({x:32,y:33},5,[{x:32,y:32}],[diagonal],origin),{kind:'beam',point:{x:30,y:30},axes:[diagonal]});
 assert.equal(centerSnap({x:32,y:33},5,[{x:32,y:32}],[horizontal],origin),undefined);
});

test('separate VWX members keep distinct centrelines; isolated outlines have no invented axis',()=>{
 const scene:VwxScene={fileName:'Test',layers:[],objects:[],panels:[],roofGeometry:[{
  id:'roof',layerId:'roof',
  vertices:[[0,0,0],[2500,0,0],[2500,200,0],[0,200,0],[0,800,0],[2500,800,0],[2500,1000,0],[0,1000,0],
   [0,1500,0],[2500,1500,0],[0,1600,0],[2500,1600,0]],
  edges:[[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[8,9],[10,11]]
 }]};
 const {beamAxes:axes}=vwxBeamGeometry(scene);
 assert.equal(axes.length,2);
 assert.deepEqual(centerSnap({x:250,y:96},10,[],axes),{kind:'beam',point:{x:250,y:100},axes:[axes[0]]});
 assert.deepEqual(centerSnap({x:1225,y:904},10,[],axes),{kind:'beam',point:{x:1225,y:900},axes:[axes[1]]});
 assert.equal(centerSnap({x:250,y:1550},12,[],axes),undefined);
});

function raster(ink:(x:number,y:number)=>boolean){
 const width=140,height=100,data=new Uint8ClampedArray(width*height*4).fill(255);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)if(ink(x,y)){
  const i=(y*width+x)*4;
  data[i]=data[i+1]=data[i+2]=20;
 }
 return {x:0,y:0,width,height,data};
}

test('raster preview uses the centre of two strokes even for fractional cursor positions',()=>{
 const image=raster((_x,y)=>y===36||y===44);
 for(const y of [37.2,38.2,38.8,43.2]){
  const raw={x:64.2,y};
  const axis=rasterBeamAxis(image,raw,10);
  assert.ok(axis);
  const target=centerSnap(raw,10,[],[axis])!;
  assert.ok(Math.abs(target.point.y-40.5)<.55,JSON.stringify(target));
 }
 const sloped=raster((x,y)=>Math.abs(y-.5*x-4)<.65||Math.abs(y-.5*x-14)<.65);
 const raw={x:60.5,y:42},axis=rasterBeamAxis(sloped,raw,8);
 assert.ok(axis);
 const p=centerSnap(raw,8,[],[axis])!.point;
 assert.ok(Math.abs(p.y-.5*p.x-9.25)<.7);
});

test('at high zoom a half-pixel axis can still be selected within the cursor radius',()=>{
 const image=raster((_x,y)=>y===36||y===45);
 const raw={x:65,y:41.05},axis=rasterBeamAxis(image,raw,.20);
 assert.ok(axis);
 assert.ok(Math.abs(centerSnap(raw,.20,[],[axis])!.point.y-41)<.1);
});

test('an empty raster, a single line and short ticks offer no beam centre',()=>{
 for(const image of [raster(()=>false),raster((_x,y)=>y===40),raster((x,y)=>x>=56&&x<=66&&(y===35||y===45))]){
  assert.equal(rasterBeamAxis(image,{x:61,y:40},12),undefined);
 }
});

function jointScene(ends:{x:number;from:number;to:number;z?:number}[],angle=0):VwxScene{
 const roof:NonNullable<VwxScene['roofGeometry']>[number]={id:'roof',layerId:'roof',vertices:[],edges:[]};
 function rectangle(x0:number,y0:number,x1:number,y1:number,z:number){
  const first=roof.vertices.length;
  for(const [x,y] of [[x0,y0],[x1,y0],[x1,y1],[x0,y1]]){
   roof.vertices.push([x*Math.cos(angle)-y*Math.sin(angle),x*Math.sin(angle)+y*Math.cos(angle),z]);
  }
  for(let i=0;i<4;i++)roof.edges.push([first+i,first+(i+1)%4]);
 }
 rectangle(-2000,-100,2000,100,0);
 for(const end of ends)rectangle(end.x-80,end.from,end.x+80,end.to,end.z??0);
 return {fileName:'Roof joint',layers:[],objects:[],panels:[],roofGeometry:[roof]};
}

test('two capped ends stop 10 mm from opposite beam faces but snap to one reproducible centre',()=>{
 const {beamAxes,beamJunctions}=vwxBeamGeometry(jointScene([{x:0,from:110,to:1800},{x:.005,from:-1600,to:-110}]));
 assert.equal(beamJunctions.length,1);
 for(const raw of [{x:-46,y:-17},{x:30,y:8}]){
  assert.deepEqual(centerSnap(raw,16,[],beamAxes,undefined,beamJunctions),{kind:'crossing',point:{x:0,y:0},axes:beamJunctions[0].axes});
 }
 assert.deepEqual(centerSnap({x:1,y:0},16,[{x:2,y:3}],beamAxes,undefined,beamJunctions),{kind:'hoist',point:{x:2,y:3}});
 assert.notEqual(centerSnap({x:33,y:1},8,[],beamAxes,undefined,beamJunctions)?.kind,'crossing');
 assert.notEqual(centerSnap({x:2,y:9},16,[],beamAxes,{x:300,y:9},beamJunctions)?.kind,'crossing');
});

test('one-sided T joints also work in rotated roof plans',()=>{
 const angle=Math.PI/5;
 const {beamAxes,beamJunctions}=vwxBeamGeometry(jointScene([{x:600,from:110,to:2000}],angle));
 const expected={x:600*Math.cos(angle),y:600*Math.sin(angle)};
 const hit=centerSnap({x:expected.x+3,y:expected.y-1},5,[],beamAxes,undefined,beamJunctions);
 assert.equal(hit?.kind,'crossing');
 assert.ok(Math.hypot(hit!.point.x-expected.x,hit!.point.y-expected.y)<1e-8);
});

test('clear openings, extrapolation beyond both ends and disjoint elevations do not create joints',()=>{
 for(const scene of [
  jointScene([{x:0,from:180,to:1800},{x:0,from:-1800,to:-180}]),
  jointScene([{x:2250,from:110,to:1800}]),
  jointScene([{x:0,from:110,to:1800,z:1000}]),
  jointScene([])
 ])assert.deepEqual(vwxBeamGeometry(scene).beamJunctions,[]);
});

test('both beam axes stay selectable inside a capped joint and cross at its centre',()=>{
 const {beamAxes,beamJunctions}=vwxBeamGeometry(jointScene([{x:0,from:110,to:1800},{x:0,from:-1600,to:-110}]));
 for(const y of [-70,28,70]){
  const hit=centerSnap({x:1,y},12,[],beamAxes,undefined,beamJunctions);
  assert.equal(hit?.kind,'beam');assert.deepEqual(hit.point,{x:0,y});
 }
 const horizontalHit=centerSnap({x:40,y:1},12,[],beamAxes,undefined,beamJunctions);
 assert.equal(horizontalHit?.kind,'beam');assert.deepEqual(horizontalHit.point,{x:40,y:0});
 const raw={x:7,y:3};
 assert.equal(centerSnap(raw,12,[],beamAxes,undefined,beamJunctions)?.axes?.length,2);
 assert.deepEqual(centerSnap(raw,12,[],beamAxes,undefined,beamJunctions,'vertical')?.point,{x:0,y:3});
 const h=centerSnap(raw,12,[],beamAxes,undefined,beamJunctions,'horizontal');
 assert.ok(h&&Math.abs(h.point.x-7)<1e-8&&h.point.y===0);
 assert.equal(centerSnap({x:300,y:0},12,[],beamAxes,undefined,beamJunctions,'vertical'),undefined);
 const marks=[{x:6,y:3}];
 assert.equal(centerSnap(raw,12,marks,beamAxes,undefined,beamJunctions,'vertical')?.kind,'hoist');
});

test('a one-sided continuation stops at the joint and clear gaps stay free',()=>{
 const {beamAxes,beamJunctions}=vwxBeamGeometry(jointScene([{x:0,from:110,to:1600}]));
 assert.equal(centerSnap({x:0,y:-30},12,[],beamAxes,undefined,beamJunctions,'vertical'),undefined);
 const gap=vwxBeamGeometry(jointScene([{x:0,from:250,to:1800}]));
 assert.equal(centerSnap({x:0,y:70},12,[],gap.beamAxes,undefined,gap.beamJunctions,'vertical'),undefined);
});

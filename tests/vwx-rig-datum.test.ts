import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rigDatumDistances, selectRigDatumPoints, validVwxRigAxes, vwxRigDatumLayouts, type VwxRigAxis } from '../src/lib/vwx-rig-datum.ts';
import { projectRig } from '../src/lib/vwx-rig-plan.ts';

const vertical:VwxRigAxis={id:'beam-1',orientation:'vertical',position:-750.5};
const horizontal:VwxRigAxis={id:'beam-2',orientation:'horizontal',position:2400,lane:1500};
const marks=[
 {id:'T1',p:{x:-1000,y:2400}},{id:'T2',p:{x:0,y:1800}},
 {id:'T3',p:{x:0,y:1800}},{id:'T4',p:{x:1250,y:0}}
];

test('saved CAD axes accept native mm coordinates and independent optional lanes; reject ambiguous IDs',()=>{
 assert.equal(validVwxRigAxes([vertical,horizontal]),true);
 assert.equal(validVwxRigAxes([{...vertical,excludedIds:['T2']}]),true);
 assert.equal(validVwxRigAxes([vertical,vertical]),false);
 for(const patch of [{id:''},{position:NaN},{lane:Infinity},{excludedIds:['T2',3]},{orientation:'x'}])
  assert.equal(validVwxRigAxes([{...vertical,...patch}]),false);
});

test('visible-point selection uses stable IDs even when two hoists share XY and preserves hidden exclusions',()=>{
 const filtered={...vertical,excludedIds:['hidden','T2']};
 const selected=selectRigDatumPoints(filtered,[marks[0],marks[2]],false);
 assert.deepEqual(rigDatumDistances(selected,marks).map(row=>row.mark.id),['T4']);
 const restored=selectRigDatumPoints(selected,[marks[0],marks[2]],true);
 assert.deepEqual(restored.excludedIds,['hidden','T2']);
 assert.deepEqual(rigDatumDistances(restored,marks).map(row=>row.mark.id),['T1','T3','T4']);
});

test('axis distance, witness line position, rotation and integer rounding stay correct across zoom/pan',()=>{
 const axes=[vertical,horizontal];
 for(const camera of [{cx:-300,cy:1000,scale:.02},{cx:0,cy:1200,scale:.15}]){
  const [x,y]=vwxRigDatumLayouts(axes,marks,camera);
  assert.deepEqual(x.dimensions.map(d=>d.mm),[250,751,751,2001]);
  assert.deepEqual(y.dimensions.map(d=>d.mm),[0,600,600,2400]);
  assert.equal(x.axis?.x1,projectRig({x:vertical.position,y:0},camera).x);
  assert.equal(y.axis?.y1,projectRig({x:0,y:horizontal.position},camera).y);
  const p=projectRig(marks[1].p,camera);
  assert.equal(x.dimensions[1].lines[0].x1,p.x);
  assert.equal(x.dimensions[1].lines[0].y1,p.y);
  assert.equal(y.dimensions[1].label.angle,-90);
 }
});

test('a visible hoist can still be measured to a reference outside the zoomed viewport',()=>{
 const camera={cx:1250,cy:0,scale:2};
 const [x]=vwxRigDatumLayouts([vertical],marks,camera);
 assert.equal(x.axis,null);
 assert.deepEqual(x.dimensions.map(d=>d.mm),[2001]);
 assert.equal(rigDatumDistances(vertical,marks).length,4);
 assert.ok(x.dimensions[0].lines.every(l=>l.x1>=0&&l.x2>=0));
});

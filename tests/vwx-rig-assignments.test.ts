import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeScreen} from '../src/lib/project.ts';
import {defaultMounting} from '../src/lib/mounting.ts';
import {defaultVwxView,validVwxViewSettings} from '../src/lib/vwx-view.ts';
import {editRigAssignment,rigCountsByScreen,withDrawingSupportCount} from '../src/lib/vwx-rig-assignments.ts';

const at={x:-250,y:3200};
const hoists=[{id:'left'},{id:'right'}];

test('one screen per point with manual and imported assignments preserved independently',()=>{
 const blank=defaultVwxView();
 const assigned=editRigAssignment(blank,'left',at,'rear',false);
 const withManual=editRigAssignment(assigned,undefined,at,'rear',false);
 const manual=withManual.rigPlanManualPoints![0];
 assert.deepEqual(manual,{...at,id:manual.id});
 assert.equal(validVwxViewSettings(withManual),true);
 assert.equal(rigCountsByScreen(withManual,hoists).get('rear'),2);
 const moved=editRigAssignment(withManual,'left',at,'DJ',false);
 assert.deepEqual([...rigCountsByScreen(moved,hoists)].sort(),[['DJ',1],['rear',1]]);
 const detached=editRigAssignment(moved,'left',at,'DJ',false);
 assert.deepEqual(rigCountsByScreen(detached,hoists),new Map([['rear',1]]));
 const removed=editRigAssignment(detached,manual.id,at,'',true);
 assert.deepEqual(removed.rigPlanManualPoints,[]);
 assert.equal(removed.rigPlanScreenAssignments?.[manual.id],undefined);
 assert.ok(assigned.rigPlanScreenAssignments?.left);
});

test('excluding a known point or removing an object cannot inflate a mounting count',()=>{
 const assigned={...defaultVwxView(),rigPlanScreenAssignments:{left:'s',gone:'s'}};
 const removed=editRigAssignment(assigned,'left',at,'',true);
 assert.deepEqual(removed.excludedRigPoints,['left']);
 assert.equal(rigCountsByScreen(removed,hoists).size,0);
 const manual=editRigAssignment(assigned,undefined,at,'s',false).rigPlanManualPoints![0];
 assert.equal(rigCountsByScreen({...assigned,rigPlanManualPoints:[manual],excludedRigPoints:['left',manual.id],
  rigPlanScreenAssignments:{left:'s',[manual.id]:'s'}},hoists).size,0);
 assert.equal(editRigAssignment(removed,undefined,at,'',true),removed);
});

test('transferring a count preserves screen geometry and equipment choices, and enforces existing model limits',()=>{
 const original={...makeScreen({name:'LED',resX:100,resY:100,widthM:.5,heightM:.5,power:100,weightKg:5}),
  mounting:{...defaultMounting(),mode:'standing' as const,truss:'trussF45' as const,slingLength:3 as const,supportOffset:.5 as const}};
 const result=withDrawingSupportCount(original,8);
 assert.deepEqual(result,{...original,mounting:{...original.mounting,mode:'hanging',supportCount:8}});
 for(const count of [0,1,2.5,9,Infinity])assert.throws(()=>withDrawingSupportCount(original,count),/2–8/);
 assert.equal(original.mounting.mode,'standing');
});

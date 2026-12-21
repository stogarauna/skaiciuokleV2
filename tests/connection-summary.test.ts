import assert from 'node:assert/strict';
import {test} from 'node:test';
import {connectionSummary} from '../src/lib/connection-summary.ts';
import {makeScreen,type Screen} from '../src/lib/project.ts';
import {defaultPowerSettings} from '../src/lib/power.ts';
import {defaultSignalSettings} from '../src/lib/signal.ts';
import {stageboxPlan} from '../src/lib/stagebox.ts';

const panel={name:'P4',widthM:.5,heightM:.5,resX:100,resY:100,weightKg:8,power:150};
const summary=(...screens:Screen[])=>connectionSummary(stageboxPlan(screens));

test('independent feeds, linked boxes and screen inlets are distinct project totals',()=>{
 const main={...makeScreen(panel),cols:7,rows:10,powerRouting:{...defaultPowerSettings,limitW:1500}};
 const side={...makeScreen(panel,1),cols:1,rows:1};
 const counts=summary(main,side);
 assert.deepEqual(counts.rows.map(r=>[r.screen.id,r.circuits,r.feeds,r.boxes,r.lines.total]),[
  [main.id,7,1,2,4],[side.id,1,1,1,2]
 ]);
 assert.deepEqual([counts.circuits,counts.feeds,counts.boxes,counts.freeOutlets,counts.outlets],[8,2,3,10,18]);
 assert.deepEqual([counts.main,counts.backup,counts.utp],[3,3,6]);
 assert.equal(counts.powerIncomplete||counts.signalIncomplete,false);
});

test('each split uses its own signal lines even when the unsplit wall would need only one',()=>{
 const wall={...makeScreen(panel),cols:4,rows:2};
 const split={...wall,signal:{...defaultSignalSettings,output:{width:200,height:200}}};
 assert.equal(summary(wall).utp,2);
 const counts=summary(split);
 assert.deepEqual([counts.main,counts.backup,counts.utp],[2,2,4]);
 assert.equal(counts.signalIncomplete,false);
 assert.equal(counts.circuits,1);
});

test('unfinished manual routes keep only assigned connections and identify the affected screen',()=>{
 const route=[{c:0,r:0},{c:1,r:0}];
 const partial:Screen={...makeScreen(panel),cols:2,rows:2,
  powerRouting:{...defaultPowerSettings,routeMode:'manual',manualRoutes:[route]},
  signal:{...defaultSignalSettings,routeMode:'manual',manualRoutes:{'0,0,2,2':[route]}}};
 const counts=summary(partial,makeScreen(panel,1));
 assert.equal(counts.signalIncomplete,true);
 assert.equal(counts.powerIncomplete,true);
 assert.ok(counts.rows[0].powerIssue);
 assert.equal(counts.rows[0].lines.unassigned,2);
 assert.equal(counts.rows[0].circuits,1);
 assert.equal(counts.rows[1].powerIssue,null);
 assert.equal(counts.rows[1].lines.complete,true);
 assert.deepEqual([counts.circuits,counts.feeds,counts.boxes,counts.utp],[3,2,2,4]);
});

test('missing panel power and an impossible signal output flag only the affected totals',()=>{
 const unknown=summary(makeScreen({...panel,power:null}));
 assert.equal(unknown.powerIncomplete,true);
 assert.equal(unknown.signalIncomplete,false);
 assert.deepEqual([unknown.circuits,unknown.feeds,unknown.boxes,unknown.utp],[0,0,0,2]);
 const impossible=summary({...makeScreen(panel),signal:{...defaultSignalSettings,output:{width:50,height:50}}});
 assert.equal(impossible.signalIncomplete,true);
 assert.equal(impossible.powerIncomplete,false);
 assert.equal(impossible.utp,0);
});

test('an empty project or a screen with no active panels requires no connections',()=>{
 for(const counts of [summary(),summary({...makeScreen(panel),cols:1,rows:1,removed:['0,0']})]){
  assert.deepEqual([counts.circuits,counts.feeds,counts.boxes,counts.freeOutlets,counts.utp],[0,0,0,0,0]);
  assert.equal(counts.signalIncomplete||counts.powerIncomplete,false);
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {makeScreen,parseProject,type Screen} from '../src/lib/project.ts';
import {powerPlan,powerPlanIssue,type PowerSettings} from '../src/lib/power.ts';
import {manualPowerRouteState,previewManualPowerRoute,replaceManualPowerRoute} from '../src/lib/manual-power.ts';
import {enableMixed,mergeCabinets,splitCabinet} from '../src/lib/mixed-panels.ts';
import {stageboxPlan} from '../src/lib/stagebox.ts';
import type {Cell} from '../src/lib/signal.ts';

const small = {name:'Test 0.5m',widthM:0.5,heightM:0.5,resX:100,resY:100,weightKg:5,power:150,mixedFamily:'test'};
const large = {...small,name:'Test 1m',widthM:1,resX:200,power:250};
const cell = (c:number,r:number):Cell => ({c,r});
const manual:PowerSettings = {limitW:450,direction:'rows',edge:'left',routeMode:'manual'};
const wall:Screen = {...makeScreen(small),cols:3,rows:2};
const top = [cell(0,0),cell(1,0),cell(2,0)];
const bottom = [cell(0,1),cell(1,1),cell(2,1)];

test('manual circuits preserve their order, individual loads and stagebox assignments through project JSON',()=>{
 const settings = {...manual,manualRoutes:[bottom,top]};
 const project = {version:1,name:'Rankinis planas',screens:[{...wall,powerRouting:settings}]};
 const screen = parseProject(JSON.parse(JSON.stringify(project))).screens[0];
 assert.deepEqual(screen.powerRouting,settings);
 const distribution = stageboxPlan([screen]);
 const plan = distribution.screenPlans[0].plan;
 assert.equal(powerPlanIssue(plan),null);
 assert.deepEqual(plan.ports.map(port=>[port.number,port.cells,port.watts,port.remaining]),
  [[1,bottom,450,0],[2,top,450,0]]);
 assert.equal(distribution.incomplete,false);
 assert.deepEqual([...distribution.assignments.get(screen.id)!.keys()],[1,2]);
});

test('empty and partial drawings never synthesize connections or allocate unused outlets',()=>{
 for(const routes of [[],[[cell(0,1),cell(0,0)]]]){
  const settings = {...manual,manualRoutes:routes};
  const screen = {...wall,powerRouting:settings};
  const state = manualPowerRouteState(screen,settings);
  assert.equal(state.unassigned,routes.length ? 4 : 6);
  const distribution = stageboxPlan([screen]);
  const plan = distribution.screenPlans[0].plan;
  assert.deepEqual(plan.ports.map(port=>port.cells),routes);
  assert.equal(plan.totalWatts,900);
  assert.ok(powerPlanIssue(plan));
  assert.equal(distribution.incomplete,true);
  assert.equal(distribution.assignments.get(wall.id)?.size ?? 0,routes.length);
  assert.equal(distribution.feeds.flatMap(feed=>feed.phases).reduce((sum,phase)=>sum+phase.watts,0),routes.length ? 300 : 0);
  assert.equal(powerPlanIssue(powerPlan(screen,{...settings,routeMode:undefined})),null);
 }
});

test('append and block drawing restrict starts to the selected exterior, then require adjacent unassigned cabinets within the watt limit',()=>{
 const corner = [cell(0,0),cell(1,1)];
 assert.deepEqual(previewManualPowerRoute(wall,manual,0,corner).cells,corner);
 const sliced = {...wall,cols:5,removed:['1,0','2,0']};
 const blocked = [cell(3,0),cell(1,0),cell(4,1)];
 for(const first of blocked){
  const preview = previewManualPowerRoute(sliced,manual,0,[first]);
  assert.deepEqual(preview.cells,[]);
  assert.ok(preview.issue);
 }
 const selection = [cell(0,0),cell(0,1),cell(1,1),cell(2,1)];
 const prefix = previewManualPowerRoute(sliced,manual,0,selection);
 assert.deepEqual(prefix.cells,selection.slice(0,3));
 assert.ok(prefix.issue);
 const active = {...manual,manualRoutes:[[cell(0,0),cell(0,1)]]};
 for(const [index,hit] of [[0,cell(3,0)],[0,cell(0,0)],[1,cell(0,0)],[1,cell(0,1)]] as const){
  const preview = previewManualPowerRoute(sliced,active,index,[hit]);
  assert.deepEqual(preview.cells,[]);
  assert.ok(preview.issue);
 }
});

test('top and bottom entries follow the occupied extent of each column on stepped screens',()=>{
 const staggered = {...wall,rows:3,removed:['0,0','2,2']};
 for(const [edge,success,failure] of [
  ['top',cell(0,1),cell(0,2)],['bottom',cell(2,1),cell(2,0)]
 ] as const){
  const settings = {...manual,direction:'columns' as const,edge};
  assert.deepEqual(previewManualPowerRoute(staggered,settings,0,[success]).cells,[success]);
  assert.ok(previewManualPowerRoute(staggered,settings,0,[failure]).issue);
 }
});

test('geometry and capacity edits preserve only the connected, valid assigned prefixes in the computed drawing',()=>{
 const settings = {...manual,manualRoutes:[top,bottom]};
 const changed = powerPlan({...wall,removed:['1,0']},settings);
 assert.ok(powerPlanIssue(changed));
 assert.deepEqual(changed.ports.map(port=>port.cells),[[cell(0,0)],bottom]);
 const lower = powerPlan(wall,{...settings,limitW:300});
 assert.ok(powerPlanIssue(lower));
 assert.deepEqual(lower.ports.map(port=>[port.cells,port.watts]),[[top.slice(0,2),300],[bottom.slice(0,2),300]]);
 assert.deepEqual(settings.manualRoutes,[top,bottom]);
});

test('an invalidated feed keeps its saved cabinets and number while other circuits are edited',()=>{
 const screen = {...wall,rows:3,removed:['1,1','2,1']};
 const drafts = [[cell(0,0),cell(1,0)],[cell(0,1)],[cell(0,2)]];
 const settings = {...manual,edge:'right' as const,manualRoutes:drafts};
 const plan = powerPlan(screen,settings);
 assert.deepEqual(plan.ports.map(port=>port.number),[2]);
 assert.deepEqual(previewManualPowerRoute(screen,settings,1,[cell(0,0)]).cells,[]);
 const valid = previewManualPowerRoute(screen,settings,1,[cell(1,2)]);
 assert.deepEqual(valid.cells,[cell(1,2)]);
 const manualRoutes = replaceManualPowerRoute(settings,1,[...plan.ports[0].cells,...valid.cells]);
 assert.deepEqual(manualRoutes,[drafts[0],[cell(0,1),cell(1,2)],drafts[2]]);
 const distribution = stageboxPlan([{...screen,powerRouting:{...settings,manualRoutes}}]);
 assert.deepEqual([...distribution.assignments.get(screen.id)!.keys()],[2]);
 const restored = powerPlan(screen,{...settings,manualRoutes,edge:'left'});
 assert.deepEqual(restored.ports.map(port=>port.number),[1,2,3]);
 assert.deepEqual(restored.ports[2].cells,drafts[2]);
});

test('saved circuit maps reject malformed coordinates, duplicate ownership and invalid mode',()=>{
 for(const patch of [{manualRoutes:{a:top}},{manualRoutes:[[cell(-1,0)]]},
  {manualRoutes:[[cell(0,0)],[cell(0,0)]]},{routeMode:'unknown'}]){
  assert.throws(()=>parseProject({version:1,name:'X',screens:[{...wall,powerRouting:{...manual,...patch}}]}));
 }
});

test('mixed conversion follows physical cabinets, charges actual catalog watts and never merges cabinets owned by two circuits',()=>{
 const wideWall = {...wall,cols:2,rows:1,panel:large,
  powerRouting:{...manual,limitW:800,manualRoutes:[[cell(0,0),cell(1,0)]]}};
 const converted = enableMixed(wideWall,{small,large});
 const plan = powerPlan(converted);
 assert.equal(powerPlanIssue(plan),null);
 assert.deepEqual(plan.ports[0].cells,[{c:0,r:0,span:2},{c:2,r:0,span:2}]);
 assert.equal(plan.ports[0].watts,500);
 const split = powerPlan(splitCabinet(converted,2,0));
 assert.equal(powerPlanIssue(split),null);
 assert.equal(split.ports[0].watts,550);
 const fromRight = {...wideWall,powerRouting:{...wideWall.powerRouting,edge:'right' as const,
  manualRoutes:[[cell(1,0),cell(0,0)]]}};
 const rightSplit = powerPlan(splitCabinet(enableMixed(fromRight,{small,large}),2,0));
 assert.equal(powerPlanIssue(rightSplit),null);
 assert.deepEqual(rightSplit.ports[0].cells,[cell(3,0),cell(2,0),{c:0,r:0,span:2}]);
 const independent = {...wall,cols:2,rows:1,mixed:{large,anchors:[]},
  powerRouting:{...manual,direction:'columns' as const,edge:'top' as const,manualRoutes:[[cell(0,0)],[cell(1,0)]]}};
 assert.throws(()=>mergeCabinets(independent,0,0));
});

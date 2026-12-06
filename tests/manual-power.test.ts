import test from 'node:test';
import assert from 'node:assert/strict';
import {makeScreen,parseProject,type Screen} from '../src/lib/project.ts';
import {powerPlan,powerPlanIssue,type PowerSettings} from '../src/lib/power.ts';
import {manualPowerRouteState,previewManualPowerBlock,previewManualPowerRoute,replaceManualPowerRoute} from '../src/lib/manual-power.ts';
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

test('manual links follow the selected panels, including interior starts, gaps and distant blocks',()=>{
 const screen = {...wall,cols:7,rows:4,removed:['3,1','3,2']};
 const interior = cell(2,1);
 const distant = cell(6,3);
 const back = cell(0,0);
 const route = [interior,distant,back];
 for(const direction of ['rows','columns'] as const){
  const edges = direction === 'rows' ? ['left','right'] as const : ['top','bottom'] as const;
  for(const edge of edges){
   const settings = {...manual,direction,edge};
   const drawn = previewManualPowerRoute(screen,settings,0,route);
   assert.equal(drawn.issue,null);
   assert.deepEqual(drawn.cells,route);
   const next = {...settings,manualRoutes:[drawn.cells]};
   const sameRow = cell(5,1);
   assert.deepEqual(previewManualPowerRoute(screen,next,1,[sameRow]).cells,[sameRow]);
   const traced = powerPlan(screen,{...next,manualRoutes:[route,[sameRow]]});
   assert.deepEqual(traced.ports.map(port=>[port.number,port.cells,port.watts]),[[1,route,450],[2,[sameRow],150]]);
   assert.equal(traced.unassigned,22);
  }
 }
});

test('click rejects occupied and absent panels while a block skips occupied panels and stops at the watt limit',()=>{
 const screen = {...wall,cols:6,rows:3,removed:['2,1']};
 const start = cell(4,1);
 const other = cell(1,0);
 const existing = [cell(3,1),cell(0,2)];
 const settings = {...manual,manualRoutes:[[start],[other],existing]};
 for(const hit of [start,other,cell(2,1)]){
  const preview = previewManualPowerRoute(screen,settings,0,[hit]);
  assert.deepEqual(preview.cells,[]);
  assert.ok(preview.issue);
 }
 const free = [cell(5,2),cell(0,0),cell(5,0)];
 const block = previewManualPowerBlock(screen,settings,0,[other,free[0],start,existing[0],free[1],free[2]]);
 assert.deepEqual(block.cells,free.slice(0,2));
 assert.match(block.issue ?? '',/W/);
 assert.deepEqual(previewManualPowerBlock(screen,settings,0,[start,other]).cells,[]);
 assert.deepEqual(settings.manualRoutes,[[start],[other],existing]);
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
 const screen = {...wall,rows:3,removed:['0,0','0,2']};
 const drafts = [[cell(0,0),cell(1,0)],[cell(0,1)],[cell(0,2)]];
 const settings = {...manual,manualRoutes:drafts};
 const plan = powerPlan(screen,settings);
 assert.deepEqual(plan.ports.map(port=>port.number),[2]);
 const reserved = cell(1,0);
 assert.deepEqual(previewManualPowerRoute(screen,settings,1,[reserved]).cells,[]);
 const valid = previewManualPowerBlock(screen,settings,1,[reserved,cell(1,2)]);
 assert.deepEqual(valid.cells,[cell(1,2)]);
 const manualRoutes = replaceManualPowerRoute(settings,1,[...plan.ports[0].cells,...valid.cells]);
 assert.deepEqual(manualRoutes,[drafts[0],[cell(0,1),cell(1,2)],drafts[2]]);
 const distribution = stageboxPlan([{...screen,powerRouting:{...settings,manualRoutes}}]);
 assert.deepEqual([...distribution.assignments.get(screen.id)!.keys()],[2]);
 const restored = powerPlan({...screen,removed:[]},{...settings,manualRoutes});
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
 const interior = {...wideWall,cols:5,rows:3,powerRouting:{...manual,limitW:800,
  manualRoutes:[[cell(3,1),cell(0,0)]]}};
 const wide = enableMixed(interior,{small,large});
 assert.deepEqual(previewManualPowerRoute(wide,wide.powerRouting!,1,[cell(7,1)]).cells,[]);
 const interiorSplit = powerPlan(splitCabinet(wide,6,1));
 assert.deepEqual(interiorSplit.ports[0].cells,[cell(7,1),cell(6,1),{c:0,r:0,span:2}]);
 const independent = {...wall,cols:2,rows:1,mixed:{large,anchors:[]},
  powerRouting:{...manual,direction:'columns' as const,edge:'top' as const,manualRoutes:[[cell(0,0)],[cell(1,0)]]}};
 assert.throws(()=>mergeCabinets(independent,0,0));
});

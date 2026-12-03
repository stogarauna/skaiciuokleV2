import assert from 'node:assert/strict';
import {test} from 'node:test';
import {catalogWeights, configuredTruss, defaultManualSimulation, defaultMounting, mountingSummary} from '../src/lib/mounting.ts';
import {makeScreen, parseProject, type Project} from '../src/lib/project.ts';
import {projectTrusses} from '../src/lib/rigging-summary.ts';
import {supportLoads} from '../src/lib/support-loads.ts';
import {mountingDrawingReader} from '../src/lib/vwx-mounting.ts';

const panel = {name:'Manual', resX:100, resY:100, widthM:.5, heightM:.5, power:100, weightKg:10};
const weights = {...catalogWeights(), truss30:10, shackle:0, sling2:0};
const mounting = {...defaultMounting(), truss:'truss30' as const, frame1Kg:0, frameHalfKg:0};
const fixture = (length=6, screenStart=1.5, points=[.5, 4.5]) => ({
 ...makeScreen(panel), cols:4, rows:1,
 mounting:{...mounting, manualSimulation:{enabled:true, length, screenStart, points}}
});

test('free position mode seeds the existing length, point count and offset; old projects open unchanged', () => {
 const s = {...makeScreen(panel), cols:4, rows:1, mounting:{...mounting, manualTrussM:6, supportCount:3, supportOffset:1 as const}};
 const seed = defaultManualSimulation(s);
 assert.equal(seed.enabled,false);
 assert.equal(seed.length,6);
 assert.equal(seed.screenStart,2);
 assert.deepEqual(seed.points,[1,3,5]);
 const old = {version:1, name:'Old project', screens:[s]};
 const restored = parseProject(JSON.parse(JSON.stringify(old))).screens[0];
 assert.equal(restored.mounting?.manualSimulation,undefined);
 assert.equal(supportLoads(restored,weights).manualSimulation,false);
 const short = {...s, cols:1, mounting:{...s.mounting, manualTrussM:.5, supportCount:2}};
 assert.deepEqual(defaultManualSimulation(short).points,[0,.5]);
});

test('manual model persists per screen and feeds both the normal calculation and the report truss map', async () => {
 const wall = fixture();
 const second = fixture(5,0,[0,5]);
 const project:Project = {version:1, name:'Manual', screens:[wall,second], equipmentWeights:weights};
 const restored = parseProject(JSON.parse(JSON.stringify(project)));
 assert.deepEqual(restored.screens.map(s=>s.mounting?.manualSimulation),[wall.mounting.manualSimulation,second.mounting.manualSimulation]);
 const trusses = await projectTrusses(restored,mountingDrawingReader(async()=>{throw Error('unexpected VWX read');}));
 const truss = trusses.get(wall.id);
 assert.equal(configuredTruss(wall).metres,6);
 assert.equal(truss?.metres,6);
 assert.equal(trusses.get(second.id)?.metres,5);
 assert.equal(mountingSummary(wall,weights,truss).total,100);
 const result = supportLoads(wall,weights,truss);
 assert.equal(result.manualSimulation,true);
 assert.equal(result.ready,true,result.issues.join(' '));
 assert.deepEqual(result.points.map(p=>p.x),[.5,4.5]);
 assert.deepEqual(result.slingPositions,[1.75,2.25,2.75,3.25]);
 // 60 kg of truss is centred at 3 m, 40 kg of LED at 2.5 m.
 assert.deepEqual(result.points.map(p=>p.kg),[42.5,57.5]);
 assert.deepEqual(result,supportLoads(wall,weights));
});

test('moving the middle support changes the peak of a three-support simulation and preserves total force and moment', () => {
 const peaks:number[]=[];
 for(const middle of [1.5,2]){
  const wall = fixture(4,1,[0,middle,4]);
  const result = supportLoads(wall,weights);
  assert.equal(result.ready,true,result.issues.join(' '));
  assert.equal(result.total,80);
  assert.ok(Math.abs(result.points.reduce((sum,p)=>sum+p.kg!,0)-80)<1e-8);
  assert.ok(Math.abs(result.points.reduce((sum,p)=>sum+p.x*p.kg!,0)-160)<1e-8);
  peaks.push(result.peak!);
 }
 assert.ok(Math.abs(peaks[0]-peaks[1])>1);
});

test('invalid free-position geometry or unsupported wall setups suppress calculated kilograms', () => {
 const wall = fixture();
 for(const invalid of [
  fixture(6,1.5,[.5,.5]), fixture(6,1.5,[-.1,4.5]), fixture(6,1.5,[.5,6.1]), fixture(6,1.5,[4.5,.5]),
  {...wall,removed:['0,0']}, {...wall,mounting:{...wall.mounting,mode:'standing' as const}},
  {...wall,panel:{...panel,weightKg:null}}
 ]){
  const result = supportLoads(invalid,weights);
  assert.ok(result.issues.length);
  assert.equal(result.ready,false);
  assert.equal(result.total,null);
  assert.equal(result.peak,null);
  assert.ok(result.points.every(p=>p.kg===null));
 }
});

test('project import rejects malformed persisted simulation fields', () => {
 const wall=fixture();
 for(const patch of [{enabled:'yes'}, {length:0}, {screenStart:null}, {points:[1]}, {points:[1,'2']}]){
  const screen={...wall,mounting:{...wall.mounting,manualSimulation:{...wall.mounting.manualSimulation,...patch}}};
  assert.throws(()=>parseProject({version:1,name:'Invalid',screens:[screen]}));
 }
});

test('an overhanging LED edge is allowed until the vertical sling itself leaves the truss', () => {
 for(const [start,valid] of [[-.25,true],[-.251,false],[2.25,true],[2.251,false]] as const){
  const result = supportLoads(fixture(4,start,[0,4]),weights);
  assert.equal(result.ready,valid,result.issues.join(' '));
  assert.equal(result.slingPositions.length,4);
  if(!valid){
   assert.match(result.issues.join(' '),start<0?/S1\b/:/S4\b/);
   assert.ok(result.points.every(p=>p.kg===null));
  }
 }
});

test('turning simulation off restores legacy positions; an attached VWX drawing stays authoritative', () => {
 const wall = fixture();
 const off = {...wall,mounting:{...wall.mounting,manualSimulation:{...wall.mounting.manualSimulation,enabled:false}}};
 const legacy = supportLoads(off,weights);
 assert.equal(configuredTruss(off).metres,2);
 assert.equal(legacy.manualSimulation,false);
 assert.equal(legacy.ready,true,legacy.issues.join(' '));
 assert.deepEqual(legacy.points.map(p=>p.x),[.5,1.5]);
 const linked = {...wall,vwxSource:{layerId:'video',wallIds:['w']}};
 for(const truss of [configuredTruss(linked),configuredTruss(wall,true)]){
  const result = supportLoads(wall,weights,truss);
  assert.equal(result.manualSimulation,false);
  assert.equal(result.source,'vwx');
  assert.equal(result.ready,false);
  assert.equal(result.total,null);
 }
});

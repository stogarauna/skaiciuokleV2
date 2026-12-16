import assert from 'node:assert/strict';
import {test} from 'node:test';
import {makeScreen,parseProject,type Screen} from '../src/lib/project.ts';
import {cabinetPositions} from '../src/lib/mixed-panels.ts';
import {defaultSignalSettings} from '../src/lib/signal.ts';
import {signalOutputs,physicalPanelNumber} from '../src/lib/signal-output.ts';
import {changeMapSplit,defaultMap,outputLayout,outputIssues,validRegions,withMapPositions} from '../src/lib/map-layout.ts';
import {cutRegions,joinRoutes,placeRegions,shareSavedSplits,snapRegion,sourceRegions,stackStrips,stripPreset,wholeGrid} from '../src/lib/screen-parts.ts';

const panel={name:'P2',widthM:.5,heightM:.5,resX:192,resY:192,weightKg:9,power:180};
const center={x:2,y:1,width:4,height:3};
const reload=(screens:Screen[])=>parseProject(JSON.parse(JSON.stringify({version:1,name:'Test',screens}))).screens;

function assertShared(screen:Screen){
 const {parts,issue}=signalOutputs(screen);
 assert.equal(issue,null);
 const mapped=outputLayout([screen],defaultMap);
 assert.equal(parts.length,mapped.length);
 const numbers=parts.flatMap((part,i)=>{
  const {x,y,width,height,output,part:source}=mapped[i];
  assert.deepEqual(part.destination,{output,x,y});
  assert.equal(part.number,source!.index+1);
  assert.deepEqual([part.column*screen.panel.resX,part.row*screen.panel.resY,part.width,part.height],
   [source!.sourceX,source!.sourceY,width,height]);
  return part.plan.ports.flatMap(port=>port.cells.map(cell=>physicalPanelNumber(screen,part,cell)));
 });
 assert.deepEqual(numbers.sort((a,b)=>a-b),cabinetPositions(screen).map(c=>c.number));
}

test('a centre cut maps its four neighbours exactly once, including irregular edges',()=>{
 const screen={...makeScreen(panel),removed:['0,0','1,0','1,1','2,2']};
 const other=makeScreen(panel,1);
 const {regions,index}=cutRegions(screen,center);
 assert.equal(regions.length,5);
 assert.equal(index,2);
 const screens=placeRegions([screen,other],defaultMap,screen.id,regions);
 const items=outputLayout(screens,defaultMap);
 assert.deepEqual(items.map(p=>[p.output,p.x,p.y]),[
  [1,0,0],[1,0,192],[1,384,192],[1,1152,192],[1,0,768],[1,1536,0]
 ]);
 assertShared(screens[0]);
 assert.throws(()=>cutRegions(screen,{x:0,y:0,width:2,height:1}),/nėra panelių/);
 assert.throws(()=>cutRegions(screen,wholeGrid(screen)),/mažesnę/);
});

test('further cuts preserve moved fragments, other screens and exact OUT addresses after reopening',()=>{
 const screen=makeScreen(panel),other=makeScreen(panel,1);
 const {regions,index}=cutRegions(screen,center);
 const screens=placeRegions([screen,other],defaultMap,screen.id,regions);
 const items=outputLayout(screens,defaultMap);
 Object.assign(items[index],{output:2,x:333,y:222});
 const moved=withMapPositions(screens,items);
 const again=cutRegions(moved[0],{x:3,y:1,width:2,height:3});
 const updated=reload(placeRegions(moved,defaultMap,screen.id,again.regions));
 assert.deepEqual(signalOutputs(updated[0]).parts[again.index].destination,{output:2,x:525,y:222});
 assert.deepEqual(updated[1].pixelMap,moved[1].pixelMap);
 assert.deepEqual(outputIssues(outputLayout(updated,defaultMap),defaultMap),[]);
 assertShared(updated[0]);
});

test('the same path is broken into separate ports at cut boundaries without losing panel order',()=>{
 const screen=makeScreen(panel);
 screen.signal={...defaultSignalSettings,routeMode:'manual',
  manualRoutes:{'0,0,8,5':[[0,1,2,3,6].map(c=>({c,r:1}))]}};
 const [cut]=reload(placeRegions([screen],defaultMap,screen.id,cutRegions(screen,center).regions));
 const paths=(s:Screen)=>signalOutputs(s).parts.flatMap(part=>part.plan.ports.map(port=>
  [port.number,port.cells.map(cell=>physicalPanelNumber(s,part,cell))]));
 assert.deepEqual(paths(cut),[[1,[9,10]],[2,[11,12]],[3,[15]]]);
 const joined=joinRoutes(cut,changeMapSplit([cut],defaultMap,cut.id,1,'x')[0]);
 assert.deepEqual(paths(joined),paths(cut));
 assert.deepEqual(sourceRegions(joined),[wholeGrid(screen)]);
});

test('wide cabinets snap across staggered rows and invalid saved regions are rejected',()=>{
 const small={...panel,mixedFamily:'Test'};
 const screen={...makeScreen(small),mixed:{large:{...small,name:'Wide',widthM:1,resX:384},anchors:['1,0','2,1','4,1']}};
 const box={x:3,y:0,width:2,height:2};
 assert.deepEqual(snapRegion(screen,box),{x:1,y:0,width:5,height:2});
 const {regions}=cutRegions(screen,box);
 const [cut]=reload(placeRegions([screen],defaultMap,screen.id,regions));
 assertShared(cut);
 assert.equal(validRegions(screen,[{x:0,y:0,width:2,height:5},{x:2,y:0,width:6,height:5}]),false);
 const split=cut.pixelMap!.split!;
 assert.ok(split.axis==='manual');
 split.positions.pop();
 assert.throws(()=>reload([cut]),/Pixel Map/);
 assert.equal(validRegions(screen,regions.slice(1)),false);
 assert.equal(validRegions(screen,[...regions,regions[0]]),false);
});

test('a 61 × 8 screen can be cut into five pieces at native UHD width',()=>{
 let screen={...makeScreen({...panel,resX:256,resY:64}),cols:61,rows:8};
 for(const x of [0,15,30,45]){
  const {regions}=cutRegions(screen,{x,y:0,width:15,height:8});
  [screen]=placeRegions([screen],defaultMap,screen.id,regions);
 }
 const items=outputLayout([screen],defaultMap);
 assert.deepEqual(items.map(p=>p.width),[3840,3840,3840,3840,256]);
 assert.deepEqual(outputIssues(items,defaultMap),[]);
 assertShared(reload([screen])[0]);
});

test('existing whole-panel divisions can be reused, pixel-only cuts never split a signal cabinet',()=>{
 const screen=makeScreen(panel);
 screen.signal={...defaultSignalSettings,output:{width:960,height:1080}};
 assert.deepEqual(sourceRegions(screen).map(p=>p.width),[5,3]);
 const [shared]=placeRegions([screen],defaultMap,screen.id,sourceRegions(screen));
 assertShared(shared);
 assert.equal(shared.signal?.output,undefined);
 const [halves]=changeMapSplit([screen],defaultMap,screen.id,2,'x');
 assert.deepEqual(sourceRegions(halves).map(p=>p.width),[4,4]);
 const [thirds]=changeMapSplit([screen],defaultMap,screen.id,3,'x');
 assert.deepEqual(sourceRegions(thirds).map(p=>p.width),[3,3,2]);
});

const ring=()=>({...makeScreen({...panel,resX:256,resY:64}),cols:61,rows:8});

test('opening a previous four-slice map aligns its old independent signal split and keeps destination coordinates',()=>{
 const screen=ring();
 const positions=[1,2,3,4].map(output=>({output,x:0,y:output*100}));
 screen.pixelMap={split:{axis:'x',count:4,positions}};
 screen.signal={...defaultSignalSettings,output:{width:3840,height:2160}};
 const project=shareSavedSplits({version:1,name:'Ring',screens:reload([screen])});
 const [upgraded]=project.screens;
 const parts=signalOutputs(upgraded).parts;
 assert.deepEqual(parts.map(p=>p.screen.cols),[16,15,15,15]);
 assert.deepEqual(parts.map(p=>p.destination),positions);
 assertShared(upgraded);
 assert.equal(shareSavedSplits(project),project);
});

test('an automatic signal split can also be joined from the mapping controls',()=>{
 const screen=makeScreen(panel);
 screen.signal={...defaultSignalSettings,output:{width:4*192,height:5*192},routeMode:'manual',
  manualRoutes:{'4,0,4,5':[[{c:2,r:3},{c:3,r:3}]]}};
 const [whole]=changeMapSplit([screen],defaultMap,screen.id,1,'x');
 const joined=joinRoutes(screen,whole);
 assert.equal(outputLayout([joined],defaultMap).length,1);
 assert.deepEqual(signalOutputs(joined).parts[0].plan.ports[0].cells,[{c:6,r:3},{c:7,r:3}]);
});

test('Marijonas 360 uses identical even leading strips for quick, requested, automatic and stacked splits',()=>{
 const screen=ring();
 const project={version:1 as const,name:'Marijonas 360',screens:[screen]};
 const sizes=[16,16,16,13];
 const [quick]=changeMapSplit([screen],defaultMap,screen.id,4,'x');
 assert.deepEqual(sourceRegions(quick).map(p=>p.width),sizes);
 const large={width:4096,height:2160};
 const requested=signalOutputs(screen,{...defaultSignalSettings,output:{...large,partsAcross:4}});
 assert.deepEqual(requested.parts.map(p=>p.screen.cols),sizes);
 const automatic=signalOutputs(screen,{...defaultSignalSettings,output:large});
 assert.deepEqual(automatic.parts.map(p=>p.screen.cols),[16,16,16,13]);
 for(const {parts} of [signalOutputs(quick),automatic,requested]){
  assert.deepEqual(parts.map(p=>p.plan.ports.map(port=>port.cells.at(-1)!.r)),
   [[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,7]]);
 }
 const preset=stripPreset(project,screen)!;
 assert.ok(preset);
 const stacked=parseProject(JSON.parse(JSON.stringify(stackStrips(project,screen,preset))));
 const items=outputLayout(stacked.screens,stacked.pixelMap!);
 assert.deepEqual(items.map(p=>[p.output,p.x,p.y,p.width,p.height,p.part!.sourceX]),
  [[1,0,0,4096,512,0],[1,0,512,4096,512,4096],[1,0,1024,4096,512,8192],[1,0,1536,3328,512,12288]]);
 assert.deepEqual(outputIssues(items,stacked.pixelMap!),[]);
 assert.equal(stripPreset(stacked,stacked.screens[0]),undefined);
 assertShared(stacked.screens[0]);
 const ports=signalOutputs(stacked.screens[0]).parts.flatMap(p=>p.plan.ports);
 assert.equal(ports.length,16);
 assert.ok(ports.every(p=>p.remaining>=0));
 assert.equal(ports[3].pixels,524288);
 assert.equal(ports.filter(port=>port.cells.at(-1)!.r===0).length,15);
 assert.deepEqual(ports.slice(12).map(p=>[p.number,p.columns,p.rows]),[[13,4,8],[14,4,8],[15,4,8],[16,1,8]]);
});

test('moving an automatic 4096 strip keeps the signal and pixel map on the same panel boundaries',()=>{
 const screen={...ring(),signal:{...defaultSignalSettings,output:{width:4096,height:2160}}};
 const map={...defaultMap,width:4096};
 const items=outputLayout([screen],map);
 items[3].x=240;
 const [saved]=reload(withMapPositions([screen],items));
 assert.deepEqual(sourceRegions(saved).map(box=>box.width),[16,16,16,13]);
 assert.equal(signalOutputs(saved).parts[3].destination?.x,240);
 assertShared(saved);
});

test('50 Hz auto strips favour 15 upper backups over fewer ports without exceeding capacity',()=>{
 const screen={...ring(),signal:{...defaultSignalSettings,preset:'50-8' as const,portCapacity:780000}};
 const project={version:1 as const,name:'Marijonas 360',screens:[screen]};
 const preset=stripPreset(project,screen)!;
 assert.deepEqual(preset.regions.map(r=>r.width),[16,16,16,13]);
 const {parts}=signalOutputs(stackStrips(project,screen,preset).screens[0]);
 const ports=parts.flatMap(p=>p.plan.ports);
 assert.deepEqual(ports.map(p=>p.columns),[...Array(15).fill(4),1]);
 assert.deepEqual(ports.filter(p=>p.cells.at(-1)!.r!==0).map(p=>p.number),[16]);
 assert.ok(ports.every(p=>p.remaining>=0));
});

test('only an unchanged old stack is eligible for recalculation via the automatic button',()=>{
 const screen=ring();
 const positions=[0,512,1024,1536].map(y=>({output:1,x:0,y}));
 const regions=[0,16,31,46].map((x,i)=>({x,y:0,width:i===0?16:15,height:8}));
 screen.pixelMap={split:{axis:'manual',regions,positions}};
 const project={version:1 as const,name:'Existing',screens:[screen],pixelMap:{...defaultMap,width:4096,height:2048}};
 const preset=stripPreset(project,screen)!;
 assert.equal(preset.replacesBalancedStack,true);
 const fixed=stackStrips(project,screen,preset);
 assert.equal(fixed.pixelMap!.outputs![0].height,2048);
 assert.deepEqual(signalOutputs(fixed.screens[0]).parts.map(p=>p.destination),positions);
 assert.deepEqual(sourceRegions(fixed.screens[0]).map(b=>b.width),[16,16,16,13]);
 assert.equal(stripPreset(fixed,fixed.screens[0]),undefined);
 positions[3].x=16;
 assert.equal(stripPreset(project,screen)?.replacesBalancedStack,false);
 positions[3].x=0;
 screen.signal={...defaultSignalSettings,routeMode:'manual',manualRoutes:{'0,0,16,8':[[{c:0,r:0}]]}};
 assert.equal(stripPreset(project,screen),undefined);
});

test('at strict 3840 the last column uses the spare port without straddling outputs or exceeding its limit',()=>{
 const screen={...ring(),signal:{...defaultSignalSettings,output:{width:3840,height:2160}}};
 const parts=signalOutputs(screen).parts;
 assert.deepEqual(parts.map(p=>p.screen.cols),[15,15,15,12,4]);
 const ports=parts.flatMap(p=>p.plan.ports);
 assert.equal(ports.length,16);
 assert.equal(ports.at(-1)!.cells.length,32);
 assert.equal(ports.at(-1)!.pixels,524288);
 assert.ok(parts.every(p=>p.width<=3840));
 const items=outputLayout([screen],defaultMap);
 assert.deepEqual(outputIssues(items,defaultMap),[]);
 const [saved]=reload(withMapPositions([screen],items));
 assertShared(saved);
 for(const patch of [{maxTracksPerPort:3},{portCapacity:524287,preset:undefined}]){
  const limited=signalOutputs(screen,{...screen.signal,...patch}).parts;
  assert.equal(limited.at(-1)!.screen.cols,1);
  assert.ok(limited.flatMap(p=>p.plan.ports).every(p=>p.remaining>=0));
 }
});

test('putting a wide screen on one OUT leaves other screens and their dimensions alone',()=>{
 const screen=ring(),other=makeScreen(panel,1);
 other.pixelMap={position:{output:1,x:50,y:100}};
 const project={version:1 as const,name:'Test',screens:[screen,other],pixelMap:{...defaultMap,outputs:[{id:1,width:1920,height:1080}]}};
 const preset=stripPreset(project,screen)!;
 const result=stackStrips(project,screen,preset);
 assert.notEqual(preset.definition.id,1);
 assert.deepEqual(result.screens[1].pixelMap,other.pixelMap);
 assert.deepEqual(result.pixelMap?.outputs?.[0],project.pixelMap.outputs[0]);
 assert.deepEqual(outputIssues(outputLayout(result.screens,result.pixelMap!),result.pixelMap!),[]);
});

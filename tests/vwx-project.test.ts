import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {emptyDrawings,drawingSources,remapVwxMounting,upgradeVwxDrawing,validDrawings} from '../src/lib/drawing-project.ts';
import {openProjectFile,previousVwxDrawing,upgradesLegacyVwx} from '../src/lib/drawing-files.ts';
import {validVwxScene,type VwxScene,type VwxVec3} from '../src/lib/vwx-types.ts';
import {makeScreen,parseProject} from '../src/lib/project.ts';
import {defaultMounting} from '../src/lib/mounting.ts';
import {defaultVwxView} from '../src/lib/vwx-view.ts';

const scene={fileName:'Modelis.vwx',layers:[{id:'roof',name:'Stogas'}],panels:[],objects:[
 {id:'hoist-1',layerId:'roof',kind:'hoist',name:'M1',position:[0,0,5000]}
]};
const raw=JSON.stringify(scene);
const hash=createHash('sha256').update(raw).digest('hex');
const model={hash,name:scene.fileName};
const project={version:1,name:'3D',screens:[],drawings:{...emptyDrawings(),vwxModels:[model],activeVwx:hash}};
const body=(value:unknown)=>new Blob([JSON.stringify(value)]);

test('drawing editor and export sources restore independently in mixed projects',()=>{
 const drawings={...project.drawings,files:[{hash:'e'.repeat(64),name:'Arena.png'}],workspaceSource:'image',exportPlanSource:'vwx'};
 const restored=parseProject(JSON.parse(JSON.stringify({...project,drawings}))).drawings;
 assert.equal(restored?.workspaceSource,'image');
 assert.equal(restored?.exportPlanSource,'vwx');
 const older={...drawings,workspaceSource:undefined};
 assert.equal(validDrawings(older),true);
 assert.equal(validDrawings({...drawings,workspaceSource:'unknown'}),false);
});

test('project restore preserves per-drawing rig annotations and accepts older individual measurements',()=>{
 const manual={id:'manual-1',x:-123.5,y:0};
 const measurement={from:{x:0,y:0},to:{x:100,y:0}};
 const settings={...defaultVwxView(),
  rigPlanMeasurements:[measurement,{...measurement,chainId:'chain-1'}],
  rigPlanManualPoints:[manual],rigPlanScreenAssignments:{'hoist-1':'screen-1','manual-1':'screen-1'},
  rigPlanAxes:[{id:'axis-y',orientation:'vertical',position:-500,lane:375,excludedIds:['manual-1']}]
 };
 const drawings={...project.drawings,vwxModels:[{...model,settings}]};
 const screens=[{id:'screen-1',name:'DJ',cols:2,rows:2,x:0,y:0,removed:[],
  panel:{name:'P4',widthM:.5,heightM:.5,resX:104,resY:104,power:150,weightKg:8}}];
 const restored=parseProject(JSON.parse(JSON.stringify({...project,drawings,screens})));
 assert.deepEqual(restored.drawings?.vwxModels?.[0].settings,settings);
 for(const invalid of [
  {rigPlanManualPoints:[manual,manual]}, {rigPlanManualPoints:[{...manual,x:'01'}]},
  {rigPlanScreenAssignments:['screen-1']}, {rigPlanScreenAssignments:{'hoist-1':null}},
  {rigPlanAxes:[{id:'axis',position:2,orientation:'diagonal'}]}
 ]){
  assert.equal(validDrawings({...drawings,vwxModels:[{...model,settings:{...settings,...invalid}}]}),false);
 }
});

test('VWX drawings are referenced independently of raster scale and included in cache retention',()=>{
 assert.equal(validVwxScene(scene),true);
 assert.equal(validDrawings(project.drawings),true);
 assert.deepEqual(drawingSources(project.drawings),[model]);
 assert.equal(validDrawings({...project.drawings,activeVwx:'missing'}),false);
 assert.equal(validDrawings({...project.drawings,vwxModels:[model,model]}),false);
 assert.equal(validVwxScene({...scene,objects:[{...scene.objects[0],layerId:'absent'}]}),false);
 assert.equal(validVwxScene({...scene,objects:[scene.objects[0],scene.objects[0]]}),false);
});

test('opening rejects an absent/modified embedded model before writing device data',async()=>{
 await assert.rejects(openProjectFile(body(project)),/trūksta VWX/);
 await assert.rejects(openProjectFile(body({...project,drawingModels:{[hash]:raw+' '}})),/Sugadintas VWX/);
 assert.deepEqual((await openProjectFile(body({version:1,name:'Senas projektas',screens:[]}))).screens,[]);
});

test('reimport preserves every previous native placement before replacing legacy geometry',()=>{
 const front:VwxVec3[]=[[0,0,0],[500,0,0],[500,0,500],[0,0,500]];
 const previous:VwxScene={fileName:'Arena.vwx',layers:[{id:'roof',name:'Stogas'},{id:'stage',name:'Scena'}],
  objects:[{id:'11111111111141118211111111111111',layerId:'roof',kind:'hoist',name:'M1',position:[1,2,3]},
   {id:'vwx-42',layerId:'stage',kind:'context',name:'Sija',position:[0,0,0],vertices:[[0,0,0],[0,50,0]]}],
  panels:[{id:'22222222222242228222222222222222',wallId:'siena',layerId:'stage',model:'P4',
   front,back:front.map(([x,y,z])=>[x,y+75,z])}]};
 const current:VwxScene={...structuredClone(previous),classes:[{id:'lights',name:'Šviesos'}]};
 current.layers.push({id:'new',name:'Šviesa'});
 current.objects.push({id:'third',layerId:'new',kind:'context',name:'C',position:[0,0,0],classId:'lights'});
 assert.equal(upgradesLegacyVwx(previous,current),true);
 assert.equal(upgradesLegacyVwx(current,current),false);
 assert.equal(upgradesLegacyVwx(previous,{...current,fileName:'Scena.vwx'}),false);
 for(const change of [
  (s:VwxScene)=>{s.layers[0].name='Kitas stogas';},
  (s:VwxScene)=>{s.objects.splice(1,1);},
  (s:VwxScene)=>{s.objects[1].vertices![1][1]+=1;},
  (s:VwxScene)=>{s.objects[0].position[0]+=1;},
  (s:VwxScene)=>{s.objects[0].layerId='stage';},
  (s:VwxScene)=>{s.panels[0].wallId='kita siena';},
  (s:VwxScene)=>{s.panels[0].front[0][0]+=1;},
  (s:VwxScene)=>{s.panels[0].back[0][0]+=1;}
 ]){
  const revised=structuredClone(current);change(revised);
  assert.equal(upgradesLegacyVwx(previous,revised),false);
 }
 for(const id of ['vwx-42','00000000000000000000000000000000']){
  const boundsOnly:VwxScene={...previous,panels:[],objects:[{...previous.objects[1],id}]};
  assert.equal(upgradesLegacyVwx(boundsOnly,{...boundsOnly,classes:[]}),false);
 }
});

test('placed objects may inherit a class and source class only from the file class directory',()=>{
 const classes=[{id:'panel',name:'Panelės'},{id:'wall',name:'Ekranai'}];
 const item={...scene.objects[0],classId:'panel',sourceClassId:'wall'};
 assert.equal(validVwxScene({...scene,classes,objects:[item]}),true);
 assert.equal(validVwxScene({...scene,classes:[classes[0]],objects:[item]}),false);
 assert.equal(validVwxScene({...scene,classes:[classes[1]],objects:[item]}),false);
 assert.equal(validVwxScene({...scene,classes:[...classes,classes[0]],objects:[item]}),false);
});

test('re-reading the exact upload replaces an older class-aware scene and retains the chosen drawing',async()=>{
 const previous:VwxScene={fileName:'Koncertas.vwx',layers:[],classes:[],objects:[],panels:[]};
 const source={name:previous.fileName,hash:'new'};
 const hash=createHash('sha256').update(JSON.stringify(previous)).digest('hex');
 const original={name:source.name,hash};
 let scans=0;
 const read=async()=>{scans++;return previous;};
 assert.equal(await previousVwxDrawing([original],source,previous,read),original);
 assert.equal(await previousVwxDrawing([original],original,previous,read),undefined);
 assert.equal(await previousVwxDrawing([{...original,name:'Kitas.vwx'}],source,previous,read),undefined);
 assert.equal(scans,1);
 const failing=async()=>{throw Error('Unreadable with older parser');};
 assert.equal(await previousVwxDrawing([original],source,previous,failing),undefined);
 await assert.rejects(previousVwxDrawing([original],source,previous,async()=>{throw new DOMException('Stop','AbortError');}),{name:'AbortError'});
});

test('reimport checks each prior extraction only as needed and preserves settings on the matching revision',async()=>{
 const old:VwxScene={fileName:'Renginys.vwx',layers:[{id:'rig',name:'Rig'}],classes:[],objects:[],panels:[]};
 const revised:VwxScene={...old,layers:[{id:'rig',name:'Pakeista'}]};
 const source={name:old.fileName,hash:'current'};
 const settings={hiddenKinds:[],hiddenLayers:['roof'],hiddenObjects:[],measurements:[{from:'a',to:'b'}]};
 const cached=(s:VwxScene)=>({...source,hash:createHash('sha256').update(JSON.stringify(s)).digest('hex'),settings});
 const expected=cached(old),different=cached(revised);
 let fallbackReads=0;
 const fallback=async()=>{fallbackReads++;return old;};
 assert.equal(await previousVwxDrawing([different,expected],source,old,async()=>old,fallback),expected);
 assert.equal(fallbackReads,0);
 const unrelated=async()=>({...old,classes:[{id:'rig',name:'Rig'}]});
 assert.equal(await previousVwxDrawing([different,expected],source,old,unrelated,fallback),expected);
 assert.equal(fallbackReads,1);
 assert.equal(await previousVwxDrawing([different],source,old,unrelated,fallback),undefined);
 assert.equal(await previousVwxDrawing([expected],source,old,async()=>{throw Error('Missing records');},fallback),expected);
 await assert.rejects(previousVwxDrawing([expected],source,old,async()=>{throw new DOMException('Stop','AbortError');},fallback),{name:'AbortError'});
 assert.equal(fallbackReads,3);
});

test('adding roof geometry to a measured drawing upgrades it in place without another native parse',async()=>{
 const cachedScene:VwxScene={fileName:'Arena.vwx',layers:[{id:'roof',name:'Stogas'}],classes:[],panels:[],
  objects:[{id:'m1',layerId:'roof',name:'Keltuvas',kind:'hoist',position:[100,200,3000]}]};
 const current:VwxScene={...cachedScene,roofGeometry:[{id:'beam',layerId:'roof',vertices:[[0,0,6000],[100,0,6000]],edges:[[0,1]]}]};
 const settings={hiddenKinds:[],hiddenLayers:[],hiddenObjects:[],excludedRigPoints:['m1'],
  rigPlanMeasurements:[{from:{x:100,y:200},to:{x:100,y:0}}],measurements:[]};
 const ref=(s:VwxScene)=>({hash:createHash('sha256').update(JSON.stringify(s)).digest('hex'),name:s.fileName,settings});
 const cached=ref(cachedScene),source=ref(current);
 const differentGeometry=ref({...cachedScene,objects:[{...cachedScene.objects[0],position:[100,201,3000]}]});
 let scans=0;
 const fallback=async()=>{scans++;throw Error('No earlier reader');};
 assert.equal(await previousVwxDrawing([differentGeometry,cached],source,current,fallback),cached);
 assert.equal(scans,0);
 assert.equal(await previousVwxDrawing([differentGeometry],source,current,fallback),undefined);
 assert.equal(scans,1);
 const otherRoof=ref({...current,roofGeometry:[]});
 assert.equal(await previousVwxDrawing([otherRoof],source,current,fallback),undefined);
});

test('position truss upgrades match the exact previous extraction both with and without roof geometry',async()=>{
 const previous:VwxScene={fileName:'M1.vwx',layers:[{id:'video',name:'Video'}],classes:[],panels:[],
  objects:[{id:'old',layerId:'video',kind:'truss',name:'F34-200',position:[100,0,0]}],roofGeometry:[]};
 const current:VwxScene={...previous,objects:[...previous.objects,{...previous.objects[0],id:'nested',position:[200,0,0]}]};
 const file=(scene:VwxScene)=>({hash:createHash('sha256').update(JSON.stringify(scene)).digest('hex'),name:scene.fileName});
 const {roofGeometry,...noRoof}=previous;
 const changed:VwxScene={...previous,objects:[{...previous.objects[0],position:[0,100,0]}]};
 for(const old of [previous,noRoof]){
  const same=file(old),other=file(changed);
  assert.equal(await previousVwxDrawing([other,same],file(current),current,async()=>previous),same);
  assert.equal(await previousVwxDrawing([other],file(current),current,async()=>previous),undefined);
 }
});

test('a matched model upgrade preserves manual and empty segment selections, overrides and unrelated files',()=>{
 const screen=makeScreen({name:'P4',widthM:.5,heightM:.5,resX:104,resY:104,power:150,weightKg:8});
 const replacements=new Map([['old','new'],['empty','updatedEmpty']]);
 assert.equal(remapVwxMounting(screen,replacements),screen);
 const mounting={...defaultMounting(),vwxTrusses:{old:['segment'],empty:[],another:['keep']},
  vwxSegmentMetres:{old:{segment:1.5},another:{keep:1}}};
 const updated=remapVwxMounting({...screen,mounting},replacements);
 assert.deepEqual(updated.mounting?.vwxTrusses,{new:['segment'],updatedEmpty:[],another:['keep']});
 assert.deepEqual(updated.mounting?.vwxSegmentMetres,{new:{segment:1.5},another:{keep:1}});
 assert.deepEqual(mounting.vwxTrusses.old,['segment']);
 assert.equal(remapVwxMounting(updated,replacements),updated);
});

test('explicitly hidden positions become individually hidden segments on upgrade',()=>{
 const settings={...defaultVwxView(),hiddenObjects:['position','hoist']};
 const old={hash:'old',name:'M1.vwx',settings},source={hash:'new',name:'M1.vwx'};
 const parts=[{id:'one',rigPositionId:'position'},{id:'two',rigPositionId:'position'},{id:'three',rigPositionId:'other'}];
 assert.deepEqual(upgradeVwxDrawing(old,source,parts),{...source,settings:{...settings,hiddenObjects:['one','two','hoist']}});
 assert.deepEqual(settings.hiddenObjects,['position','hoist']);
});

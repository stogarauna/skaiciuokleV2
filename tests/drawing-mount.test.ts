import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeScreen,parseProject,type Screen} from '../src/lib/project.ts';
import {catalogWeights,configuredTruss,defaultMounting,mountingInfo,mountingSummary,validateMounting,withSupportCount} from '../src/lib/mounting.ts';
import {inferMount,mountScreen,restoreMountSources,slingLengths,trussIdentity,withMountSource} from '../src/lib/drawing-mount.ts';
import {emptyDrawings,remapVwxMounting} from '../src/lib/drawing-project.ts';
import {mountingDrawingReader,mountingPanelOwners,readMountView,vwxMounting} from '../src/lib/vwx-mounting.ts';
import {projectHangingWeight,projectTrusses,riggingRows,trussStockRows} from '../src/lib/rigging-summary.ts';
import {supportLoads} from '../src/lib/support-loads.ts';
import {rigInventory} from '../src/lib/rigging-inventory.ts';
import {defaultRigSettings,newRig} from '../src/lib/rigs.ts';
import {defaultVwxView} from '../src/lib/vwx-view.ts';
import {withDrawingSupportCount} from '../src/lib/vwx-rig-assignments.ts';
import type {VwxObject,VwxScene} from '../src/lib/vwx-types.ts';

const model={name:'Video.vwx',hash:'selected'};
const drawings={...emptyDrawings(),vwxModels:[model],activeVwx:model.hash};
const layerId='video';
const panel={name:'XV',widthM:1,heightM:.5,resX:256,resY:64,power:100,weightKg:6,frame1Kg:2};
const manual:Screen={...makeScreen(panel),cols:2,rows:2,id:'A',vwxSource:{layerId,wallIds:['w1','w2']},
 mounting:{...defaultMounting(),source:'manual',mode:'standing',manualTrussM:7,supportCount:3}};
const screen=withMountSource(manual,'drawing',model.hash);
const truss:VwxObject={id:'seg',name:'T1',trussModel:'Prolyte H30V-200',kind:'truss',layerId,rigPositionName:'VP 12',
 position:[0,0,1200],corners:[[0,0,1200],[2000,0,1200],[2000,0,1500],[0,0,1500],[0,300,1200],[2000,300,1200],[2000,300,1500],[0,300,1500]]};
const scene:VwxScene={fileName:model.name,layers:[{id:layerId,name:'Video'}],
 panels:['w1','w2'].map((wallId,i)=>({wallId,layerId,model:'XV',id:'p'+i,back:[],
 front:[[1000*i,0,1000],[1000*i+1000,0,1000],[1000*i+1000,0,0],[1000*i,0,0]]})),
 ledAccessories:['w1','w2'].map(wallId=>({wallId,layerId,name:'Frame 1 m + Sling 40cm',support:'top'})),
 objects:[truss,{...truss,id:'other',layerId:'reference',trussModel:'Global Truss F45-200'},
 ...[400,1600].flatMap((x,i)=>[layerId,'reference'].map((layerId):VwxObject=>({id:layerId+i,kind:'hoist',name:'M',layerId,position:[x,100,1450]})))]};
const proj={version:1 as const,name:'Test',screens:[screen],drawings};

test('a linked screen uses the local truss product and hoists even with a second layer overlaid',async()=>{
 const rig=vwxMounting(screen,model,scene);
 assert.deepEqual(rig.selected,['seg']);
 assert.deepEqual(rig.detected.pointIds,['video0','video1']);
 assert.equal(rig.truss.metres,2);
 const info=mountingInfo(screen,rig.truss);
 assert.equal(info.mode,'hanging');
 assert.equal(info.sling,.4);
 assert.equal(info.trussKey,'truss30');
 assert.equal(info.run,'VP 12');
 assert.equal(supportLoads(screen,undefined,rig.truss).count,2);
 const map=await projectTrusses(proj,mountingDrawingReader(async()=>scene));
 const [row]=riggingRows(proj,map);
 assert.match(row[3],/0,4 m/);
 assert.match(row[5],/Prolyte H30V · VP 12/);
 const total=projectHangingWeight(proj,catalogWeights(),map);
 assert.equal(total.count,1);
 assert.equal(total.groups.trusses,12.6);
 assert.ok(total.missing.has('slings'));
 assert.ok(!JSON.stringify(trussStockRows(proj,map)).includes('F45'));
});

test('screen rows count native hoists without importing separate rigs or turning hand-marked supports into motors',async()=>{
 const reader=mountingDrawingReader(async()=>scene);
 const s={...screen,mounting:{...screen.mounting!,drawingSupportCount:7}};
 const p={...proj,screens:[s]};
 const report=await projectTrusses(p,reader);
 const {rows,warnings}=rigInventory(p,report);
 assert.deepEqual(rows.find(r=>r.name==='Motorai'),{name:'Motorai',unit:'vnt.',rigging:2,screens:0,total:2});
 assert.equal(rows.find(r=>r.name==='Stropai 2 m')?.total,4);
 assert.deepEqual(rows.find(r=>r.name==='Šekeliai'),{name:'Šekeliai',unit:'vnt.',rigging:6,screens:4,total:10});
 assert.deepEqual(warnings,[]);
 const excluded={...model,settings:{...defaultVwxView(),excludedRigPoints:['video1']}};
 const edited={...p,drawings:{...drawings,vwxModels:[excluded]}};
 assert.equal(rigInventory(edited,await projectTrusses(edited,reader)).rows.find(r=>r.name==='Motorai')?.total,1);
 const noHoists=await projectTrusses(p,mountingDrawingReader(async()=>({...scene,objects:[truss]})));
 assert.equal(rigInventory(p,noHoists).rows.some(r=>r.name==='Motorai'),false);
});

test('shared VWX hoists, truss segments and motor kits count once even with conflicting legacy exclusions',async()=>{
 const reader=mountingDrawingReader(async()=>scene);
 const rigging={...defaultRigSettings(),supply:{truss:false,motors:false,screens:false,kit:false}};
 const a={...screen,mounting:{...screen.mounting!,rigging}};
 const b={...screen,id:'B'};
 const p={...proj,screens:[a,b]};
 const {rows,warnings}=rigInventory(p,await projectTrusses(p,reader));
 assert.ok(!warnings.some(note=>note.includes('tiekimas')));
 assert.equal(rows.find(r=>r.name==='Motorai')?.total,2);
 assert.equal(rows.find(r=>r.name.startsWith('Prolyte'))?.total,1);
 assert.deepEqual(rows.find(r=>r.name==='Šekeliai'),{name:'Šekeliai',unit:'vnt.',rigging:6,screens:8,total:14});
 const corrected={...b,mounting:{...b.mounting!,rigging:{...rigging,motors:3}}};
 for(const screens of [[a,corrected],[corrected,a]]){
  const updated={...p,screens};
  const result=rigInventory(updated,await projectTrusses(updated,reader));
  assert.equal(result.rows.find(row=>row.name==='Motorai')?.total,3);
 }
 const r=newRig([],{hash:model.hash,segmentIds:['seg'],pointIds:['video0','video1'],layer:layerId,model:'Prolyte H30V',length:2,name:'T1',estimated:false,motors:2});
 const linked={...p,rigs:[r]};
 const result=rigInventory(linked,await projectTrusses(linked,reader));
 assert.equal(result.rows.find(row=>row.name==='Motorai')?.total,2);
 assert.equal(result.rows.find(row=>row.name==='Šekeliai')?.total,14);
 assert.equal(result.rows.find(row=>row.name.startsWith('Prolyte'))?.total,2);
 assert.deepEqual(result.warnings,[]);
});

test('read explicit sling dimensions only, with units in either order',()=>{
 for(const value of ['Stropas 0,4 m','diržai 400 mm','40 cm sling','Sling 40cm','Stropų ilgis 0.4m','Round sling 40 cm'])assert.deepEqual(slingLengths(value),[.4],value);
 for(const value of ['1 m frame','2 m truss','Sling 400','Sling width 1m','Frame 2m Top Support'])assert.deepEqual(slingLengths(value),[]);
 assert.deepEqual(slingLengths('Stropas 1 m / stropas 2 m'),[1,2]);
 assert.equal(trussIdentity({...truss,trussModel:'Global Truss F44P R10-15-24-B Curved'}).key,null);
 assert.equal(trussIdentity({...truss,trussModel:'Global Truss F45-200 Straight'}).key,'trussF45');
});

test('a hanging screen with no VWX sling label uses the screen default until edited',()=>{
 const unmarked={...scene,ledAccessories:[]};
 const value=(s:Screen)=>mountingInfo(s,{source:'vwx',metres:2,drawing:inferMount(s,unmarked,[truss],2,false,false)}).sling;
 assert.equal(value(screen),1);
 assert.equal(value({...screen,mounting:{...screen.mounting!,drawingSlingM:1.5}}),1.5);
});

test('a partial sling label needs confirmation, other layers do not supply missing sections',()=>{
 const partial={...scene,ledAccessories:[scene.ledAccessories![0],{...scene.ledAccessories![1],layerId:'other'}]};
 const found=inferMount(screen,partial,[truss],2,false,false);
 assert.equal(found.proposedSling,.4);
 assert.equal(found.sling,null);
 assert.equal(mountingInfo(screen,{source:'vwx',metres:2,drawing:found}).sling,null);
 assert.match(found.slingNote!,/1 iš 2/);
 const updated={...screen,mounting:{...screen.mounting!,drawingSlingM:.4}};
 assert.equal(inferMount(updated,partial,[truss],2,false,false).sling,.4);
 assert.equal(withMountSource(updated,'drawing','other').mounting?.drawingSlingM,undefined);
 const mixed={...scene,ledAccessories:[scene.ledAccessories![0],{...scene.ledAccessories![1],name:'Sling 2m'}]};
 const conflict=inferMount(screen,mixed,[truss],2,false,false);
 assert.equal(conflict.sling,null);
 assert.equal(mountingInfo(screen,{source:'vwx',metres:2,drawing:conflict}).sling,null);
 assert.equal(conflict.proposedSling,undefined);
 assert.match(conflict.slingNote!,/skirtingi/);
});

test('ground supports, inconclusive walls and contradictory records do not become hanging hardware',()=>{
 const ground={...scene,ledAccessories:[{layerId,wallId:'w1',support:'ground' as const,name:'Bottom Support'}]};
 const standing=vwxMounting(screen,model,ground).truss;
 assert.equal(standing.drawing?.mode,'standing');
 assert.deepEqual(riggingRows(proj,new Map([[screen.id,standing]])),[]);
 const conflict={...ground,ledAccessories:[...ground.ledAccessories,...scene.ledAccessories!]};
 assert.equal(inferMount(screen,conflict,[truss],2,false,false).mode,'unknown');
 const bare={...scene,ledAccessories:undefined,objects:[]};
 const t=vwxMounting(screen,model,bare).truss;
 assert.equal(t.drawing?.mode,'unknown');
 assert.equal(mountingSummary(screen,undefined,t).lines.length,1);
 const result=projectHangingWeight(proj,catalogWeights(),new Map([[screen.id,t]]));
 assert.equal(result.unknown,1);
 assert.equal(result.count,0);
 assert.equal(result.total,0);
});

test('manual data survive linking, project reload, assignment transfer and reimport',async()=>{
 const linked={...screen,mounting:{...screen.mounting!,drawingWall:{layerId,wallIds:['w2'],folded:true},drawingSlingM:.5}};
 const saved=parseProject(JSON.parse(JSON.stringify({...proj,drawings:undefined,screens:[linked]})));
 const restored=withMountSource(saved.screens[0],'manual');
 assert.deepEqual(mountScreen(linked).vwxSource?.wallIds,['w2']);
 assert.deepEqual(mountScreen(restored).vwxSource?.wallIds,['w1','w2']);
 assert.equal(restored.mounting?.mode,'standing');
 assert.equal(configuredTruss(restored).metres,7);
 assert.equal(await readMountView(restored,drawings,mountingDrawingReader(async()=>scene)),undefined);
 assert.equal(remapVwxMounting(linked,new Map([[model.hash,'new']])).mounting?.drawingHash,'new');
 const updated=withDrawingSupportCount(restored,12,model.hash);
 assert.equal(updated.mounting?.source,'drawing');
 assert.equal(updated.mounting?.supportCount,3);
 assert.equal(updated.mounting?.mode,'standing');
 assert.equal(updated.mounting?.drawingSlingM,.5);
 assert.equal(validateMounting({...updated.mounting!,drawingSlingM:-1}),false);
 assert.equal(validateMounting({...updated.mounting!,customTrussKg:Infinity}),false);
 assert.equal(validateMounting({...updated.mounting!,drawingWall:{layerId,wallIds:[]}}),false);
});

test('manual custom parts use entered mass even when a VWX is loaded',async()=>{
 const custom:Screen={...manual,mounting:{...manual.mounting!,mode:'hanging',customTruss:'F44P',customTrussKg:12,customSlingM:.4,customSlingKg:.75}};
 const project={...proj,screens:[custom]};
 const map=await projectTrusses(project,mountingDrawingReader(async()=>{throw Error('manual mode must not read drawing');}));
 assert.equal(map.get(custom.id)?.metres,7);
 const {groups}=projectHangingWeight(project,catalogWeights(),map);
 assert.equal(groups.trusses,84);
 assert.equal(groups.slings,3);
 assert.match(riggingRows(project,map)[0][5],/F44P/);
});

test('a missing pinned model does not read a different drawing, even when wall IDs coincide',async()=>{
 const drawings={...proj.drawings,vwxModels:[{...model,hash:'different'}]};
 const map=await projectTrusses({...proj,drawings},mountingDrawingReader(async()=>scene));
 assert.equal(map.get(screen.id)?.drawing?.mode,'unknown');
 assert.equal(map.get(screen.id)?.metres,null);
 const migrated=restoreMountSources({...proj,screens:[manual,{...manual,mounting:undefined},{...manual,mounting:undefined,vwxSource:undefined}]});
 assert.deepEqual(migrated.screens.map(s=>s.mounting?.source),['manual','drawing','manual']);
});

test('plan mode uses only visible assigned marks and never implies an unrecorded truss or sling',async()=>{
 const files={...emptyDrawings(),plan:'plan',files:[{hash:'plan',name:'Top.png'}],
  rows:[{id:'row',target:'A',name:'VP',include:true,cols:2,rows:2,model:'XV'}],
  rigColors:{blue:true,red:false},marks:[{owner:'row',x:1,y:2},{owner:'other',x:5,y:2},{owner:'row',x:2,y:2,symbol:'red' as const}]};
 const plan=withMountSource(screen,'drawing','plan');
 const view=await readMountView(plan,files,mountingDrawingReader(async()=>scene));
 assert.equal(view?.plan?.drawing?.points,1);
 assert.equal(view?.plan?.drawing?.sling,null);
 assert.equal(mountingInfo(plan,view!.plan!).sling,1);
 assert.equal(view?.plan?.drawing?.trussKey,null);
 assert.equal(view?.plan?.metres,null);
 assert.equal(supportLoads(plan,undefined,view?.plan).ready,false);
});

test('an arc index is not the length of a straight segment, folded screens have no straight support diagram',()=>{
 const arc={...truss,trussModel:'Global Truss F44P R10-15-24-B Curved'};
 const ring={...screen,vwxSource:{...screen.vwxSource!,folded:true}};
 const {truss:t}=vwxMounting(ring,model,{...scene,objects:[arc]});
 assert.ok(Math.abs(t.metres!-20*Math.PI/24)<1e-8);
 assert.equal(t.source,'bounds');
 assert.equal(t.drawing?.trussName,'Global Truss F44P R10-15-24-B');
 assert.equal(supportLoads(ring,undefined,t).spacing,null);
});

test('a label on one class does not specify the sling for every section of a hanging screen',()=>{
 const partial={...scene,ledAccessories:undefined,classes:[{id:'one',name:'Kabinamas LED – stropai 1,5 m'}],
  panels:[{...scene.panels[0],classId:'one'},scene.panels[1]]};
 const result=inferMount(screen,partial,[],0,false,false);
 assert.equal(result.mode,'hanging');
 assert.equal(result.sling,null);
 assert.equal(result.proposedSling,1.5);
 const complete={...partial,layers:[{id:layerId,name:'Stropai 150 cm'}]};
 assert.equal(inferMount(screen,complete,[],0,false,false).sling,1.5);
 const tagged=inferMount(screen,complete,[{...truss,rigPositionName:undefined}],0,false,false);
 assert.equal(tagged.run,'T1');
});

test('numbered VWX segments keep the shared truss class as the name of the run',()=>{
 const parts=['T1','T2'].map(name=>({...truss,rigPositionName:undefined,name,classId:'circle'}));
 const ring={...scene,classes:[{id:'circle',name:'4 VP Circle Truss'}]};
 assert.equal(inferMount(screen,ring,parts,2,false,false).run,'4 VP Circle Truss');
});

test('drawing count overrides preserve both the native points and the separate manual choice',()=>{
 const truss=vwxMounting(screen,model,scene).truss;
 const edited={...screen,mounting:withSupportCount(screen,6,truss.drawing?.hash)};
 const saved=parseProject(JSON.parse(JSON.stringify({version:1,name:'Test',screens:[edited]}))).screens[0];
 assert.equal(mountingInfo(saved,truss).points,6);
 assert.equal(supportLoads(saved,undefined,truss).count,6);
 assert.equal(truss.drawing?.points,2);
 assert.equal(saved.mounting?.supportCount,3);
 assert.equal(saved.mounting?.mode,'standing');
 assert.equal(saved.mounting?.drawingHash,model.hash);
 assert.equal(riggingRows({...proj,screens:[saved]},new Map([[screen.id,truss]]))[0].at(-1),'6 (plane 2)');
 const reset={...saved,mounting:withSupportCount(saved,undefined)};
 assert.equal(mountingInfo(reset,truss).points,2);
 assert.equal(withMountSource(saved,'drawing','other').mounting?.drawingSupportCount,undefined);
 const transferred=withDrawingSupportCount(saved,2,model.hash);
 assert.equal(transferred.mounting?.drawingSupportCount,undefined);
 assert.equal(transferred.mounting?.supportCount,3);
 for(const n of [0,-1,1.5,NaN,Infinity,10001]){
  assert.equal(validateMounting({...edited.mounting,drawingSupportCount:n}),false);
  assert.throws(()=>withSupportCount(screen,n));
 }
});

test('report groups screens only with the same point count and excludes standing screens',()=>{
 const copy=(id:string,n:number)=>({...manual,id,mounting:{...withSupportCount(manual,n),mode:'hanging' as const}});
 const items=[copy('a',4),copy('b',12),copy('c',4),manual];
 const rows=riggingRows({...proj,screens:items},new Map(),true);
 assert.deepEqual(rows.map(row=>[row[0],row.at(-1)]),[['1, 3','4'],['2','12']]);
 const attachments=items.slice(0,2).map(s=>mountingSummary(s).lines.find(l=>l.group==='slings')?.quantity);
 assert.deepEqual(attachments,[4,4]);
 assert.equal(mountingInfo(manual,configuredTruss(manual)).points,0);
});

test('front view maps every face to its screen and rejects ambiguous or unrelated VWX walls',()=>{
 const both=mountingPanelOwners(scene.panels,[screen],model.hash,new Map());
 assert.deepEqual([...both],[['p0','A'],['p1','A']]);
 const other={...screen,id:'B',mounting:{...screen.mounting!,drawingHash:'another'}};
 const differentLayer={...screen,id:'C',vwxSource:{layerId:'reference',wallIds:['w1']}};
 const remapped={...screen,mounting:{...screen.mounting!,drawingWall:{layerId,wallIds:['w2']}}};
 const first={...screen,id:'D',vwxSource:{layerId,wallIds:['w1']}};
 const screens=[other,differentLayer,remapped,first];
 assert.deepEqual([...mountingPanelOwners(scene.panels,screens,model.hash,new Map())],[['p0','D'],['p1','A']]);
 assert.equal(mountingPanelOwners(scene.panels,[...screens,screen],model.hash,new Map()).size,0);
 const old={...screen,mounting:{...screen.mounting!,drawingHash:undefined}};
 assert.equal(mountingPanelOwners(scene.panels,[old],model.hash,new Map([['A',{hash:'other'}]])).size,0);
});

test('VWX table edits preserve the drawing and replace the independent run in reports and inventory',async()=>{
 const changed={...screen,mounting:{...screen.mounting!,drawingTrussM:2.5,drawingTrussName:'Global Truss F45'}};
 const project={...parseProject({...proj,drawings:undefined,screens:[changed]}),drawings};
 const result=await projectTrusses(project,mountingDrawingReader(async()=>scene));
 const t=result.get('A')!;
 assert.equal(t.source,'manual');
 assert.equal(t.metres,2.5);
 assert.equal(t.drawing?.points,2);
 assert.equal(t.drawing?.sling,.4);
 assert.equal(t.drawing?.trussKey,'trussF45');
 assert.deepEqual(t.segmentIds,['seg']);
 assert.equal(t.segments,undefined);
 assert.ok(Math.abs(projectHangingWeight(project,catalogWeights(),result).groups.trusses-2.5*15)<1e-8);
 assert.deepEqual(trussStockRows(project,result),[['Global Truss F45 · įvesta ranka','2,5 m']]);
 const [row]=riggingRows(project,result);
 assert.match(row[5],/Global Truss F45/);
 assert.match(row[6],/2,5 m/);
 const fresh=withMountSource(changed,'drawing','different');
 assert.equal(fresh.mounting?.drawingTrussM,undefined);
 assert.equal(fresh.mounting?.drawingTrussName,undefined);
 assert.equal(validateMounting({...changed.mounting,drawingTrussM:0}),false);
 assert.equal(validateMounting({...changed.mounting,drawingTrussName:' '}),false);
});

test('editing the model alone keeps the segment list, with one count for overlapping segments',async()=>{
 const changed={...screen,mounting:{...screen.mounting!,drawingTrussName:'Global Truss F45'}};
 const shared={...changed,id:'B',mounting:{...changed.mounting,drawingTrussM:9}};
 const project={...proj,screens:[changed,shared]};
 const result=await projectTrusses(project,mountingDrawingReader(async()=>scene));
 assert.equal(result.get('B')?.overlap,true);
 assert.equal(result.get('B')?.metres,2);
 assert.match(result.get('B')?.issue??'',/ilgis netaikomas/);
 assert.deepEqual(trussStockRows(project,result),[['Global Truss F45 · 2 m','1 vnt.']]);
 assert.equal(projectHangingWeight(project,catalogWeights(),result).groups.trusses,2*15);
});

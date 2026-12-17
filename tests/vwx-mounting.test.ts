import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeScreen} from '../src/lib/project.ts';
import {catalogWeights,defaultMounting,mountingSummary} from '../src/lib/mounting.ts';
import {emptyDrawings} from '../src/lib/drawing-project.ts';
import {mountingDrawingReader,mountingOverviewObjects,trussParts,vwxMounting} from '../src/lib/vwx-mounting.ts';
import {projectHangingWeight,projectTrusses,riggingRows,trussStockRows} from '../src/lib/rigging-summary.ts';
import type {VwxScene,VwxObject,VwxVec3} from '../src/lib/vwx-types.ts';

const screen={...makeScreen({name:'P4',widthM:.5,heightM:.5,resX:104,resY:104,power:100,weightKg:5,frame1Kg:4,frameHalfKg:2}),cols:7,vwxSource:{layerId:'video',wallIds:['led']}};
function segment(id:string,x:number,name='FD44-200'):VwxObject{
 const corners:VwxVec3[]=[[x,0,1200],[x+2000,0,1200],[x+2000,0,1500],[x,0,1500],[x,300,1200],[x+2000,300,1200],[x+2000,300,1500],[x,300,1500]];
 return {id,kind:'truss',name,layerId:'video',position:[x,0,1200],corners};
}
const scene:VwxScene={fileName:'rig',layers:[],panels:[{id:'p',model:'LED',layerId:'video',wallId:'led',
 front:[[0,0,1000],[3500,0,1000],[3500,0,0],[0,0,0]],back:[]}],objects:[segment('a',0),segment('b',2000),...([300,3300].map((x,i):VwxObject=>({id:'h'+i,kind:'hoist',name:'Video',layerId:'video',position:[x,100,1450]})))]};
const model={hash:'rig',name:'rig.vwx'};
test('the overview combines hanging rigs in the current drawing and follows manual edits',async()=>{
 const other={hash:'other',name:'other.vwx'};
 const drawings={...emptyDrawings(),vwxModels:[model,other],activeVwx:model.hash};
 const drawing={...scene,objects:[...scene.objects,segment('side',6000),segment('venue',16000)]};
 const read=mountingDrawingReader(async()=>drawing);
 const manual=(id:string,hash:string,ids:string[])=>({...screen,id,mounting:{...defaultMounting(),vwxTrusses:{[hash]:ids}}});
 const side=manual('DJ',model.hash,['b','side']);
 const standing=manual('floor',model.hash,['venue']);
 standing.mounting.mode='standing';
 const foreign=manual('other screen',other.hash,['venue']);
 const visible=await mountingOverviewObjects([screen,side,standing,foreign],drawings,model,read);
 assert.deepEqual(visible,new Set(['a','b','side','h0','h1']));
 const edited=await mountingOverviewObjects([manual(screen.id,model.hash,[]),side],drawings,model,read);
 assert.deepEqual(edited,new Set(['b','side','h1']));
 assert.deepEqual(await mountingOverviewObjects([standing,foreign],drawings,model,read),new Set());
});
test('a 3.5 m wall uses four metres of F45 for mass and seven screen attachment sets',()=>{
 const {truss}=vwxMounting(screen,model,scene);
 assert.deepEqual(truss,{source:'vwx',metres:4});
 const summary=mountingSummary(screen,undefined,truss);
 const line=summary.lines.find(l=>l.name==='Global Truss F45')!;
 assert.equal(line.quantity*line.kg!,56.88);
 assert.equal(summary.lines.find(l=>l.name==='Stropai 2 m')?.quantity,7);
 assert.equal(summary.incomplete,false);
});
test('manual selection, unknown, missing and geometrically estimated Prolyte lengths are distinct',()=>{
 const prolyte={...defaultMounting(),truss:'truss30' as const};
 const manual=(ids:string[],s=scene)=>vwxMounting({...screen,mounting:{...prolyte,vwxTrusses:{rig:ids}}},model,s).truss;
 assert.equal(manual(['b']).metres,2);
 assert.equal(manual([]).metres,null);
 assert.equal(manual(['a','missing']).metres,null);
 const unknown={...scene,objects:[{...segment('b',2000,'unknown'),corners:undefined}]};
 assert.equal(manual(['b'],unknown).metres,null);
 const approx=manual(['b'],{...scene,objects:[segment('b',2000,'unknown')]});
 assert.equal(approx.source,'bounds');
 assert.equal(approx.metres,2);
 const measured={...screen,mounting:{...prolyte,vwxTrusses:{rig:['b']},vwxSegmentMetres:{rig:{b:1.95}}}};
 const confirmed=vwxMounting(measured,model,unknown).truss;
 assert.equal(confirmed.source,'confirmed');
 assert.equal(confirmed.metres,1.95);
 assert.equal(mountingSummary(screen).incomplete,true);
});

test('F45 reports and weighs individual stock lengths for VWX symbols with extra millimetres',async()=>{
 function stockObject(id:string,mm:number){
  const o=segment(id,0,'Santvara');
  for(const corner of o.corners!)if(corner[0]===2000)corner[0]=mm;
  return o;
 }
 const objects=[stockObject('a',2008),stockObject('b',1992),stockObject('c',1008)];
 const selected={...defaultMounting(),vwxTrusses:{rig:objects.map(o=>o.id)}};
 const wall={...screen,mounting:selected};
 const drawing={...scene,objects};
 const project={version:1 as const,name:'Test',screens:[wall],drawings:{...emptyDrawings(),vwxModels:[model]}};
 const trusses=await projectTrusses(project,mountingDrawingReader(async()=>drawing));
 const truss=trusses.get(wall.id)!;
 assert.equal(truss.source,'vwx');
 assert.deepEqual(riggingRows(project,trusses)[0].slice(-3),['2 × 2 m + 1 m','5 m','2']);
 assert.deepEqual(trussStockRows(project,trusses),[['Global Truss F45 · 2 m','2 vnt.'],['Global Truss F45 · 1 m','1 vnt.']]);
 const beam=mountingSummary(wall,undefined,truss).lines.find(line=>line.unit==='m')!;
 assert.ok(Math.abs(beam.quantity*beam.kg!-71.1)<1e-9);
 function resolve(o:VwxObject,saved?:number){
  const mounting={...selected,vwxTrusses:{rig:[o.id]},vwxSegmentMetres:{rig:saved===undefined?{}:{[o.id]:saved}}};
  return vwxMounting({...wall,mounting},model,{...scene,objects:[o]}).truss;
 }
 assert.equal(resolve(stockObject('half',508)).metres,0.5);
 const unknown=stockObject('unknown',1500);
 assert.equal(resolve(unknown).metres,null);
 assert.equal(resolve(unknown,1.5).metres,null);
 assert.equal(resolve(unknown,1).metres,1);
 assert.equal(resolve(unknown,2.008).metres,2);
 assert.equal(resolve({...unknown,name:'F45-050',corners:undefined}).metres,0.5);
 assert.equal(resolve({...unknown,name:'F45 3 m'}).metres,null);
});
test('M1 straight truss models use nominal lengths even with connector geometry; boxes have no nominal length',async()=>{
 const models=[
  ['F31-100',1],['F34-050',.5],['Global Truss F44-200 Straight',2],
  ['Global Truss F45-100-B Straight [de]',1],['Prolyte B100RV-300 Straight',3],['F34Box',undefined],
  ['F45-200-B Corner',undefined]
 ] as const;
 const objects=models.map(([name],i)=>({...segment(String(i),0,name),corners:undefined}));
 assert.deepEqual(trussParts({...scene,objects}).map(p=>p.nominal),models.map(([,length])=>length));
 const corner=segment('corner',0,'Global Truss F34Box Corner');
 assert.equal(trussParts({...scene,objects:[corner]})[0].m,undefined);

 const run=['F45-200-B','F45-200-B','F45-100-B','F45-200-B','F45-200-B'].map((name,i)=>{
  const part=segment(String(i),i*2000,name);
  for(const corner of part.corners!)if(corner[0]>part.position[0])corner[0]=part.position[0]+(i===2?1024:2024);
  return part;
 });
 const mounting={...defaultMounting(),vwxTrusses:{rig:run.map(o=>o.id)}};
 const wall={...screen,mounting};
 const result=await projectTrusses({screens:[wall],drawings:{...emptyDrawings(),vwxModels:[model]}},
  mountingDrawingReader(async()=>({...scene,objects:run})));
 assert.equal(result.get(wall.id)?.metres,9);
 assert.deepEqual(result.get(wall.id)?.segments?.map(p=>p.metres),[2,2,1,2,2]);
});
test('resolve a saved screen in its own drawing when a different drawing is active',async()=>{
 const other={hash:'other',name:'other.vwx'};
 const drawings={...emptyDrawings(),activeVwx:other.hash,vwxModels:[other,model]};
 const reads:string[]=[];
 const reader=mountingDrawingReader(async m=>{reads.push(m.hash);return m===model?scene:{...scene,panels:[]};});
 assert.equal((await reader(drawings,screen.vwxSource,[]))?.model.hash,model.hash);
 assert.equal((await reader(drawings,undefined,[model.hash]))?.model.hash,model.hash);
 assert.deepEqual(reads,['other','rig']);
});

test('report keeps hardware tied to width and groups actual VWX segments by length',async()=>{
 const drawings={...emptyDrawings(),vwxModels:[model],activeVwx:model.hash};
 // A second 1 m screen selects one of the same physical segments.
 const second={...screen,id:'second',name:'DJ',cols:2,mounting:{...defaultMounting(),vwxTrusses:{rig:['a']}}};
 const project={version:1 as const,name:'Test',screens:[screen,second],drawings};
 const map=await projectTrusses(project,mountingDrawingReader(async()=>scene));
 assert.deepEqual(riggingRows(project,map),[
  [screen.name,'3,5 m','3 × 1 m + 1 × 0,5 m','7 × 2 m','7 vnt.','2 × 2 m','4 m','2'],
  ['DJ','1 m','1 × 1 m','2 × 2 m','2 vnt.','2 m','2 m','2']
 ]);
 assert.deepEqual(trussStockRows(project,map),[['Global Truss F45 · 2 m','2 vnt.']]);
});
test('a project with a VWX file never substitutes width for missing truss geometry',async()=>{
 const loose={...screen,vwxSource:undefined,panel:{...screen.panel,name:'P2 XR'}};
 const project={version:1 as const,name:'Test',screens:[loose],drawings:{...emptyDrawings(),vwxModels:[model]}};
 for(const read of [async()=>scene,async()=>{throw Error('missing');}]){
  const map=await projectTrusses(project,mountingDrawingReader(read));
  assert.equal(map.get(loose.id)?.metres,null);
  assert.deepEqual(riggingRows(project,map)[0].slice(2),['7 × 0,5 m','7 × 2 m','7 vnt.','—','Nenustatytas','2']);
  assert.deepEqual(trussStockRows(project,map),[]);
 }
});

test('the numbered cover groups equal equipment per screen and retains the diagram numbers',()=>{
 const copy=(id:string)=>({...screen,id,name:'Tas pats pavadinimas'});
 const floor={...copy('floor'),mounting:{...defaultMounting(),mode:'standing' as const}};
 const longerSlings={...copy('long'),mounting:{...defaultMounting(),slingLength:3 as const}};
 const otherModel={...copy('other'),panel:{...screen.panel,name:'Kitas modelis'}};
 const otherTruss={...copy('h30'),mounting:{...defaultMounting(),truss:'truss30' as const}};
 const project={version:1 as const,name:'Kabinimas',screens:[copy('first'),floor,copy('third'),longerSlings,otherModel,otherTruss]};
 const individual=riggingRows(project,new Map());
 const compact=riggingRows(project,new Map(),true);
 assert.deepEqual(compact.map(row=>row[0]),['1, 3','4','5','6']);
 assert.deepEqual(compact[0].slice(1),individual[0].slice(2));
 assert.equal(compact[1][2],'7 × 3 m');
 assert.equal(individual.length,5);
 assert.deepEqual(individual[0].slice(0,2),['Tas pats pavadinimas','3,5 m']);
});

test('the project weighs each suspended screen and its hardware, and a shared VWX segment only once',async()=>{
 const drawings={...emptyDrawings(),vwxModels:[model]};
 const second={...screen,id:'second',cols:2,mounting:{...defaultMounting(),vwxTrusses:{rig:['b']},slingLength:1 as const}};
 const floor={...screen,id:'floor',mounting:{...defaultMounting(),mode:'standing' as const}};
 const project={screens:[screen,second,floor],drawings};
 const trusses=await projectTrusses(project,mountingDrawingReader(async()=>scene));
 const weights={...catalogWeights(),shackle:0.7};
 const result=projectHangingWeight(project,weights,trusses);
 const expected=(screen.rows*7+second.rows*2)*5+4*14.22+4*4+2+7*1.8+2*1.1+9*.7;
 assert.ok(Math.abs(result.total-expected)<1e-9);
 assert.equal(result.groups.trusses,56.88);
 assert.equal(result.groups.frames,18);
 assert.equal(result.count,2);
 assert.equal(result.missing.size,0);
 assert.equal(result.estimated,false);
 assert.equal(mountingSummary(second,weights,trusses.get(second.id)).lines.find(l=>l.group==='trusses')?.quantity,2);
 const conflict={...second,mounting:{...second.mounting,truss:'truss30' as const}};
 const uncertain=projectHangingWeight({...project,screens:[screen,conflict]},weights,trusses);
 assert.deepEqual([...uncertain.missing],['trusses']);
 assert.equal(uncertain.groups.trusses,2*14.22);
});

test('project weights honour manual lengths, width estimates, missing values and standing-only projects',()=>{
 const manual={...screen,vwxSource:undefined,mounting:{...defaultMounting(),manualTrussM:5}};
 const estimated={...manual,id:'estimate',mounting:undefined};
 const weights=catalogWeights();
 const total=projectHangingWeight({screens:[manual,estimated]},weights,new Map());
 assert.ok(Math.abs(total.total-mountingSummary(manual,weights).total-mountingSummary(estimated,weights).total)<1e-9);
 assert.equal(total.estimated,true);
 const incomplete=projectHangingWeight({screens:[screen]}, {...weights,shackle:null},new Map());
 assert.equal(incomplete.missing.has('shackles'),true);
 assert.equal(incomplete.missing.has('trusses'),true);
 assert.equal(incomplete.groups.trusses,0);
 assert.equal(incomplete.groups.panels,screen.cols*screen.rows*5);
 const floor={...manual,mounting:{...manual.mounting,mode:'standing' as const}};
 for(const screens of [[],[floor]]){
  const result=projectHangingWeight({screens},weights,new Map());
  assert.equal(result.total,0);
  assert.equal(result.count,0);
  assert.equal(result.missing.size,0);
 }
});

import assert from 'node:assert/strict';
import test from 'node:test';
import {alreadyImported,createVwxScreen,detectVwxScreens,initialVwxScreenSelection,previousRiserFaces,matchingVwxModels,suggestedVwxModel,vwxScreenLayers} from '../src/lib/vwx-screens.ts';
import {parseProject,stats,type Panel} from '../src/lib/project.ts';
import type {VwxPanel,VwxScene,VwxVec3} from '../src/lib/vwx-types.ts';

const catalog:Panel[]=[500,1000].map(width=>({name:`P3/7 Transparent ${width/1000}m x 0.5m`,
 widthM:width/1000,heightM:.5,resX:width===500?128:256,resY:64,weightKg:8,power:width===500?100:210}));
function panel(wallId:string,x:number,y:number,z:number,dx:number,dy=0,layerId='stage'):VwxPanel{
 const front:VwxVec3[]=[[x,y,z],[x+dx,y+dy,z],[x+dx,y+dy,z+500],[x,y,z+500]];
 return {id:[wallId,x,y,z].join('/'),layerId,wallId,model:'Unilumin XV Cabinet '+Math.round(Math.hypot(dx,dy))+'x500',
  front,back:front.map(([x,y,z])=>[x,y+80,z])};
}
const scene=(panels:VwxPanel[]):VwxScene=>({fileName:'fixture.vwx',layers:[{id:'stage',name:'Stage'}],panels,objects:[]});

test('unfolds an offset U and preserves exact physical cabinet inventory and file identity',()=>{
 const panels:VwxPanel[]=[];
 for(let r=0;r<5;r++){
  const z=r*500;
  panels.push(panel('front',0,0,z,1000),panel('front',1000,0,z,1000));
  for(const [x,side] of [[6,'left'],[1994,'right']] as const){
   panels.push(panel(side+'-wide',x,-2,z-25,0,1000),panel(side+'-small',x+4,998,z,0,500));
  }
 }
 const [g,...others]=detectVwxScreens(scene(panels));
 assert.equal(others.length,0);assert.equal(g.issue,'');assert.deepEqual([g.folded,g.cols,g.rows,g.count],[true,10,5,30]);
 const map=Object.fromEntries(g.models.map(m=>[m.key,suggestedVwxModel(m,catalog)]));
 const screen=createVwxScreen(g,'DJ',map,catalog),s=stats(screen);
 assert.deepEqual([s.n,screen.mixed?.anchors.length,s.area,s.pixels,s.power],[30,20,12.5,409600,5200]);
 assert.equal(alreadyImported(g,parseProject({version:1,name:'Fixture',screens:[screen]}).screens),true);
});

test('one irregular screen with empty rows at the arm edges and narrow tips',()=>{
 const panels:VwxPanel[]=[];
 for(let r=0;r<27;r++)for(let c=0;c<3;c++)panels.push(panel('stem',c*1000,0,r*500,1000));
 for(let r=0;r<5;r++)for(const sign of [-1,1]){
  const start=sign===1?3000:-6000,z=5000+r*500;
  for(let c=0;c<6;c++)panels.push(panel('wing'+sign,start+c*1000,1,z,1000));
  panels.push(panel('tip'+sign,sign===1?9000:-6500,1,z,500));
 }
 const [g,...others]=detectVwxScreens(scene(panels));assert.equal(others.length,0);
 const s=createVwxScreen(g,'Kryžius',Object.fromEntries(g.models.map(m=>[m.key,suggestedVwxModel(m,catalog)])),catalog);
 assert.deepEqual([s.cols,s.rows,stats(s).n,s.mixed?.anchors.length,stats(s).area],[32,27,151,141,73]);
 assert.ok(!g.folded&&s.removed.length>0);
});

test('corner contact, detached surfaces and distinct native layers do not merge',()=>{
 const panels=[panel('a',0,0,0,500),panel('b',500,0,500,500),panel('c',2000,0,0,500),
  panel('d',0,0,0,500,0,'balcony')];
 assert.equal(detectVwxScreens(scene(panels)).length,4);
});

test('screen import starts with visible layer versions and leaves hidden classes for manual selection',()=>{
 const drawing=scene([panel('main',0,0,0,500),panel('v1',0,0,0,500,0,'v1'),panel('v2',0,0,0,500,0,'v2'),
  {...panel('owner-hidden',2000,0,0,500),classId:'optional'},
  {...panel('source-hidden',4000,0,0,500),sourceClassId:'optional'}]);
 drawing.layers.push({id:'v1',name:'Video v1',nativeVisibility:'grey'},{id:'v2',name:'Video v2',nativeVisibility:'hidden'});
 drawing.classes=[{id:'optional',name:'Alternatyva',nativeVisibility:'hidden'}];
 const groups=detectVwxScreens(drawing),layers=vwxScreenLayers(drawing,groups);
 assert.deepEqual(layers.map(l=>[l.id,l.groups.length]),[['stage',3],['v1',1],['v2',1]]);
 const selected=initialVwxScreenSelection(layers);
 assert.deepEqual(groups.filter(g=>selected[g.id]).flatMap(g=>g.wallIds).sort(),['main','v1']);
 assert.equal(groups.find(g=>g.wallIds.includes('source-hidden'))?.hiddenByClass,true);
 assert.equal(groups.find(g=>g.wallIds.includes('owner-hidden'))?.hiddenByClass,true);
 const onlyHidden=layers.filter(l=>l.id==='v2');
 assert.equal(initialVwxScreenSelection(onlyHidden)[onlyHidden[0].groups[0].id],true);
 assert.ok(Object.values(initialVwxScreenSelection(layers.map(l=>({...l,nativeVisibility:'hidden'})))).every(v=>!v));
});

test('an unknown or ambiguous catalogue mapping stays unselected; loops and intersecting cabinets stay in 3D',()=>{
 const p=panel('x',0,0,0,500);
 const [g]=detectVwxScreens(scene([{...p,model:'Unknown'}]));
 assert.equal(suggestedVwxModel(g.models[0],catalog),'');
 assert.throws(()=>createVwxScreen(g,'Test',{},catalog),/katalogo/);
 assert.equal(suggestedVwxModel({...g.models[0],name:p.model},[...catalog,{...catalog[0],name:'Transparent(500x500)'}]),'');
 const [overlap]=detectVwxScreens(scene([p,{...p,id:'another'}]));assert.match(overlap.issue,/tą pačią/);
 const loop=scene([panel('a',0,0,0,500),panel('b',500,0,0,0,500),panel('c',500,500,0,-500),panel('d',0,500,0,0,-500)]);
 assert.match(detectVwxScreens(loop)[0].issue,/pjūvį/);
});

test('Spotlight screen owners preserve adjacent screens and leave unbranded cabinet choice to the operator',()=>{
 const panels=[panel('scr1',0,0,0,500),panel('scr1',500,0,0,500),panel('scr2',1000,0,0,500)]
  .map(p=>({...p,model:'VWX LED 500 × 500 mm',provenance:'screen-grid' as const}));
 const groups=detectVwxScreens(scene(panels));
 assert.deepEqual(groups.map(g=>g.count),[2,1]);
 assert.deepEqual(groups.map(g=>g.wallIds),[['scr1'],['scr2']]);
 const choices=[catalog[0],{...catalog[0],name:'P2 XR',resX:192,resY:192,power:150}];
 const model=groups[0].models[0];
 assert.equal(suggestedVwxModel(model,[{...catalog[0],name:model.name}]),'');
 assert.throws(()=>createVwxScreen(groups[0],'A',{},choices));
 assert.equal(createVwxScreen(groups[0],'A',{[model.key]:'P2 XR'},choices).panel.resX,192);
 assert.equal(createVwxScreen(groups[1],'B',{[model.key]:choices[0].name},choices).panel.resX,128);
});

test('two isolated corner faces stay independent and only whole catalogue cabinets establish their grids',()=>{
 const faces=[0,1].map((n)=>{
  const p=panel('riser-'+n,0,0,2200,n?0:2000,n?2000:0);
  p.front.slice(2).forEach(v=>v[2]=3700);
  p.back=p.front.map(([x,y,z])=>[x+(n?50:0),y+(n?0:50),z]);
  return {...p,provenance:'riser-face' as const,model:'Pakylos LED sienelė'};
 });
 const groups=detectVwxScreens(scene(faces));assert.equal(groups.length,2);
 const g=groups[0],m=g.models[0];
 assert.deepEqual([m.width,m.height,g.count,g.issue],[2000,1500,0,'']);
 assert.equal(suggestedVwxModel(m,catalog),'');
 assert.throws(()=>createVwxScreen(g,'Side',{},catalog),/katalogo/);
 const uneven={...catalog[0],widthM:.6,name:'600 mm'};
 assert.throws(()=>createVwxScreen(g,'Side',{[m.key]:uneven.name},[uneven]),/katalogo/);
 const screen=createVwxScreen(g,'Side',{[m.key]:catalog[0].name},catalog);
 assert.deepEqual([screen.cols,screen.rows,stats(screen).n,stats(screen).pxW,screen.mounting?.mode],[4,3,12,512,'standing']);
 assert.equal(alreadyImported(g,[screen]),true);
 assert.equal(alreadyImported(groups[1],[screen]),false);
});

test('assembles distinct three-sided risers in world space and tiles each return separately',()=>{
 function riserFace(id:string,x:number,y:number,dx:number,dy:number,height=1500):VwxPanel{
  const face=panel(id,x,y,2200,dx,dy);
  for(const p of face.front.slice(2))p[2]=2200+height;
  face.back=face.front.map(([x,y,z])=>[x+(dy?50:0),y+(dx?-50:0),z]);
  return {...face,provenance:'riser-face',model:'Pakylos LED sienelė'};
 }
 function riser(prefix:string,x:number){
  return [riserFace(prefix+'L',x+1,2000,0,-2000),riserFace(prefix+'C',x,0,2000,0),riserFace(prefix+'R',x+2000,-1,0,2000)];
 }
 const faces=[...riser('A',0),...riser('B',2500)];
 const groups=detectVwxScreens(scene([...faces].reverse()));
 assert.deepEqual(groups.map(g=>g.wallIds),[['AC','AL','AR'],['BC','BL','BR']]);
 const group=groups[0],m=group.models[0];
 assert.deepEqual([group.name,group.folded,m.width,m.height,group.issue],['Pakyla 1',true,6000,1500,'']);
 const noCornerFit={...catalog[0],widthM:.75,name:'750 mm'};
 assert.deepEqual(matchingVwxModels(m,[...catalog,noCornerFit]),catalog);
 const whole=createVwxScreen(group,'Pakyla',{[m.key]:catalog[0].name},catalog);
 assert.deepEqual([whole.cols,whole.rows,stats(whole).n,stats(whole).area,whole.mounting?.mode],[12,3,36,9,'standing']);
 const singles=faces.map(f=>{
  const [g]=detectVwxScreens(scene([f]));
  return createVwxScreen(g,g.name,{[g.models[0].key]:catalog[0].name},catalog);
 });
 assert.equal(alreadyImported(group,singles),false);
 assert.equal(previousRiserFaces(group,singles).length,3);
 assert.equal(alreadyImported(group,[whole]),true);
 const uneven=detectVwxScreens(scene([riserFace('l',0,0,0,1000),riserFace('m',0,0,3000,0),riserFace('r',3000,0,0,1500)]))[0];
 assert.equal(uneven.models[0].width,5500);
 assert.equal(createVwxScreen(uneven,uneven.name,{[uneven.models[0].key]:catalog[0].name},catalog).cols,11);
 assert.equal(detectVwxScreens(scene([faces[0],faces[1],{...faces[2],classId:'other'}])).length,3);
 const closed=[...riser('square',0),riserFace('back',0,2000,2000,0)];
 assert.equal(detectVwxScreens(scene(closed)).length,4);
});

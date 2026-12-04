import {test} from 'node:test';
import assert from 'node:assert/strict';
import {overhead} from '../src/lib/vwx-overhead.ts';
import type {Screen} from '../src/lib/project.ts';
import type {VwxScene,VwxVec3,VwxObject} from '../src/lib/vwx-types.ts';
test('only horizontal segments above the linked wall; assigned points ordered along screen',()=>{
 const panel=(z:number)=>({id:'p'+z,model:'p',layerId:'l',wallId:'w',front:[[0,0,z],[1000,0,z],[1000,0,z+500],[0,0,z+500]] as VwxVec3[],back:[]});
 function segment(id:string,y:number,z:number):VwxObject{
  return {id,name:id,layerId:'l',kind:'truss',position:[0,y,z],corners:[[0,y,z],[1000,y,z],[1000,y,z+100],[0,y,z+100],[0,y+100,z],[1000,y+100,z],[1000,y+100,z+100],[0,y+100,z+100]]};
 }
 const scene:VwxScene={fileName:'a',layers:[],panels:[panel(0),panel(500)],objects:[segment('top',0,1200),segment('inside',0,550),segment('far',3000,1200)]};
 const screen={id:'s',vwxSource:{layerId:'l',wallIds:['w']}} as Screen;
 const r=overhead(scene,screen,{hiddenLayers:[],hiddenClasses:[],hiddenKinds:[],hiddenObjects:[],measurements:[],rigPlanManualPoints:[{id:'b',x:1200,y:0},{id:'a',x:200,y:0}],rigPlanScreenAssignments:{a:'s',b:'s'}});
 assert.deepEqual(r.ids,['top']);assert.deepEqual(r.gaps,[1]);
 const hoist=(id:string,x:number,name:string):VwxObject=>({id,name,kind:'hoist',layerId:'l',position:[x,50,1250]});
 scene.objects.push(hoist('first',250,'Video'),hoist('second',1450,'Video'),hoist('lighting',1400,'Lights'));
 assert.deepEqual(overhead(scene,screen).pointIds,['first']);
 const extension=segment('extension',0,1200);
 extension.corners!.forEach(p=>p[0]+=1000);
 scene.objects=scene.objects.filter(o=>o.id!=='lighting');
 scene.objects.push(extension);
 const connected=overhead(scene,screen);
 assert.deepEqual(connected.ids,['top','extension']);
 assert.deepEqual(connected.pointIds,['first','second']);
 assert.deepEqual(overhead(scene,screen,undefined,['top']).pointIds,['first']);
});

test('a rotated 4 m screen may need a 5 m or 7 m truss to reach its hoists',()=>{
 const angle=Math.PI/7;
 const world=(x:number,y:number,z:number):VwxVec3=>[3000+x*Math.cos(angle)-y*Math.sin(angle),5000+x*Math.sin(angle)+y*Math.cos(angle),z];
 const screen={id:'s',vwxSource:{layerId:'v',wallIds:['wall']}} as Screen;
 function segment(x:number,length:number):VwxObject{
  const end=x+length;
  return {id:'truss'+x,name:'FD44-'+length/10,kind:'truss',layerId:'v',position:world(x,0,5050),
   corners:[[x,-200,5050],[end,-200,5050],[end,-200,5450],[x,-200,5450],[x,200,5050],[end,200,5050],[end,200,5450],[x,200,5450]].map(([a,b,c])=>world(a,b,c))};
 }
 const panel={id:'panel',model:'LED',layerId:'v',wallId:'wall',front:[world(0,0,5000),world(4000,0,5000),world(4000,0,1000),world(0,0,1000)],back:[]};
 const hoist=(id:string,x:number,y=0):VwxObject=>({id,kind:'hoist',name:'Video',layerId:'v',position:world(x,y,5250)});
 for(const end of [5000,7000]){
  const segments=[segment(0,2000),segment(2000,2000)];
  if(end===7000)segments.push(segment(4000,2000));
  segments.push(segment(end-1000,1000));
  const scene:VwxScene={fileName:'rig',layers:[],panels:[panel],objects:[
   ...segments,hoist('left',300),hoist('outer',end-100),hoist('beyond',end+50),hoist('beside',350,220)]};
  const result=overhead(scene,screen);
  assert.deepEqual(result.ids.sort(),segments.map(s=>s.id).sort());
  assert.deepEqual(result.pointIds,['left','outer']);
  assert.deepEqual(result.uncovered,[]);
  const trimmed=overhead(scene,screen,undefined,segments.slice(0,-1).map(s=>s.id));
  assert.deepEqual(trimmed.uncovered,['T2']);
  const assignments={hiddenLayers:[],hiddenClasses:[],hiddenKinds:[],hiddenObjects:[],measurements:[],rigPlanScreenAssignments:{outer:'s',beside:'s',beyond:'s'}};
  assert.deepEqual(overhead(scene,screen,assignments).uncovered,['T3','T4']);
  scene.objects.push(hoist('inGap',2500));
  assert.deepEqual(overhead(scene,screen,{...assignments,rigPlanScreenAssignments:{inGap:'s'}},['truss0','truss'+(end-1000)]).uncovered,['T5']);
 }
});

test('separate hanging positions can serve adjacent screens without taking a neighbouring run',()=>{
 function section(id:string,rigPositionId:string,x:number,end:number,z:number):VwxObject{
  return {id,name:'Straight',kind:'truss',layerId:'rig',rigPositionId,position:[x,0,z],
   corners:[[x,-100,z],[end,-100,z],[end,-100,z+200],[x,-100,z+200],
    [x,100,z],[end,100,z],[end,100,z+200],[x,100,z+200]]};
 }
 function panel(wallId:string,x:number,end:number,z:number){
  return {id:wallId,wallId,model:'LED',layerId:'video',front:[[x,0,z],[end,0,z],[end,0,z-500],[x,0,z-500]] as VwxVec3[],back:[]};
 }
 const screen=(id:string)=>({id,vwxSource:{layerId:'video',wallIds:[id]}} as Screen);
 const scene:VwxScene={fileName:'rig.vwx',layers:[],
  panels:[panel('left',0,3500,5000),panel('right',3500,6000,5700)],
  objects:[section('l1','lower',0,2000,5200),section('l2','lower',2000,4000,5200),
   section('r1','higher',3300,5300,5900),section('r2','higher',5300,6300,5900),
   section('extra','separate',4000,5000,5200)]};
 assert.deepEqual(overhead(scene,screen('left')).ids,['l1','l2']);
 assert.deepEqual(overhead(scene,screen('right')).ids,['r1','r2']);
 // A lower segment covers only part of a wide panel. A second authored
 // position still serves the rest, even though it has a greater clearance.
 scene.panels=[panel('wide',0,6000,5000)];
 scene.objects=scene.objects.filter(o=>o.id!=='extra');
 assert.deepEqual(overhead(scene,screen('wide')).ids,['l1','l2','r1','r2']);
});

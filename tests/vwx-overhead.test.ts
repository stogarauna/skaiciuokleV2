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

import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {VwxObject,VwxScene,VwxVec3} from '../src/lib/vwx-types.ts';
import {vwxVideoRigCandidates} from '../src/lib/vwx-screen-rig.ts';

test('suggestions use the placed truss volume or video layer and class without removing any hoists',()=>{
 const corners:VwxVec3[]=[[0,0,0],[100,100,0],[100,100,20],[0,0,20],[-10,10,0],[90,110,0],[90,110,20],[-10,10,20]];
 const hoist=(id:string,position:VwxVec3,layerId='rig',classId?:string):VwxObject=>({kind:'hoist',name:id,id,layerId,classId,position});
 const scene:VwxScene={fileName:'Rig.vwx',panels:[],layers:[{id:'video',name:'Video_truss'},{id:'rig',name:'Rigging'}],classes:[{id:'led',name:'VP LED'}],
  objects:[{id:'t',kind:'truss',layerId:'video',name:'t',position:[0,0,0],corners},
   hoist('inside',[45,55,10]),hoist('above',[45,55,200]),hoist('outside box',[20,90,10]),
   hoist('layer',[1000,1000,1000],'video'),hoist('class',[1000,900,1000],'rig','led'),hoist('1/2 Ton Video',[500,500,500],'rig')]};
 assert.deepEqual([...vwxVideoRigCandidates(scene)],['inside','layer','class','1/2 Ton Video']);
 assert.equal(scene.objects.filter(o=>o.kind==='hoist').length,6);
});

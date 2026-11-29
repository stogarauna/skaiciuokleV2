import assert from 'node:assert/strict';
import {test} from 'node:test';
import type {VwxObject,VwxScene,VwxVec3} from '../src/lib/vwx-types.ts';
import {vwxRigPointRoles,vwxVideoRigCandidates} from '../src/lib/vwx-screen-rig.ts';

test('suggestions use the placed truss volume or video layer and class without removing any hoists',()=>{
 const corners:VwxVec3[]=[[0,0,0],[100,100,0],[100,100,20],[0,0,20],[-10,10,0],[90,110,0],[90,110,20],[-10,10,20]];
 const hoist=(id:string,position:VwxVec3,layerId='rig',classId?:string):VwxObject=>({kind:'hoist',name:id,id,layerId,classId,position});
 const scene:VwxScene={fileName:'Rig.vwx',panels:[],layers:[{id:'video',name:'Video_truss'},{id:'rig',name:'Rigging'}],classes:[{id:'led',name:'VP LED'}],
  objects:[{id:'t',kind:'truss',layerId:'video',name:'t',position:[0,0,0],corners},
   hoist('inside',[45,55,10]),hoist('above',[45,55,200]),hoist('outside box',[20,90,10]),
   hoist('layer',[1000,1000,1000],'video'),hoist('class',[1000,900,1000],'rig','led'),hoist('1/2 Ton Video',[500,500,500],'rig')]};
 assert.deepEqual([...vwxVideoRigCandidates(scene)],['inside','layer','class','1/2 Ton Video']);
 assert.deepEqual(Object.fromEntries(vwxRigPointRoles(scene)),{
  inside:'suggested-video',above:'other','outside box':'other',layer:'video',class:'video','1/2 Ton Video':'video'
 });
 assert.equal(scene.objects.filter(o=>o.kind==='hoist').length,6);
});

test('authored hoist disciplines take priority over a shared truss footprint',()=>{
 const corners:VwxVec3[]=[[0,0,0],[100,0,0],[100,0,20],[0,0,20],[0,10,0],[100,10,0],[100,10,20],[0,10,20]];
 const at:VwxVec3=[50,5,10];
 const hoist=(id:string,name:string,layerId='rig',classId?:string):VwxObject=>({kind:'hoist',name,id,layerId,classId,position:at});
 const scene:VwxScene={fileName:'stage.vwx',panels:[],layers:[{id:'rig',name:'Rigging'},{id:'sound',name:'Rigging Sound'}],
  classes:[{id:'lighting',name:'Apšvietimas'},{id:'vp',name:'VP_Ekranai'}],objects:[
   {kind:'truss',name:'Video_truss',id:'t',layerId:'rig',position:at,corners},
   hoist('one','LED Lights'),hoist('two','Grandininis keltuvas','sound'),hoist('three','T3','rig','lighting'),
   hoist('four','LED01'),hoist('five','T5'),{...hoist('six','T6'),sourceClassId:'vp'}
  ]};
 assert.deepEqual(Object.fromEntries(vwxRigPointRoles(scene)),{
  one:'other',two:'other',three:'other',four:'video',five:'suggested-video',six:'video'
 });
 assert.deepEqual([...vwxVideoRigCandidates(scene)],['four','five','six']);
});

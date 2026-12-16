import {paintMap} from '../src/lib/pixel-map.ts';
import {fitMap,zoomMap,visibleBox} from '../src/lib/map-camera.ts';
import test from 'node:test';
import assert from 'node:assert/strict';

test('8K detail levels and unchanged full output geometry',()=>{
 const port={width:1920,height:1080},size={width:7680,height:4320,style:'test',x:0,y:0};
 const screen={name:'LED 8K',cols:60,rows:33,removed:[],panel:{resX:128,resY:128,widthM:.5,heightM:.5}};
 const item={screen,x:0,y:0,width:7680,height:4224,color:'#00cfea',output:1};
 let calls=[],ctx=new Proxy({measureText:t=>({width:t.length*10})},{get:(t,k)=>t[k]??((...args)=>calls.push([k,...args]))});
 const cam=fitMap(port,size);
 for(const z of [.125,.25,1,4,32]){
  calls=[];
  const c=zoomMap(cam,{x:784,y:528},z);
  paintMap(ctx,[item],size,'output','Test','Test',{scale:z,box:visibleBox(c,port),numbers:true,labels:true,pixels:true,grid:true,moduleX:64,moduleY:64});
  const labels=calls.filter(a=>a[0]==='fillText').map(a=>a[1]);
  const count=labels.filter(l=>l.startsWith('#')).length;
  assert.equal(count>0,z>=1);assert.equal(labels.includes('7680 × 4224 px'),z>=.15);
  assert.ok(calls.flat().every(v=>typeof v!=='number'||Number.isFinite(v)));
  assert.ok(calls.some(a=>a[0]==='arc'&&a[3]===3840));
  if(z===32)assert.equal(count,1);
 }
 calls=[];paintMap(ctx,[item],size,'output','Test','Test');assert.equal(calls.filter(a=>a[0]==='fillRect'&&a[3]===124&&a[4]===124).length,1980);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {fitMap,zoomMap,visibleBox,intersects} from '../src/lib/map-camera.ts';

const port={width:1920,height:1080},map={x:0,y:0,width:7680,height:4320};
test('8K fit and pointer lock through multiple zoom steps',()=>{
 let camera=fitMap(port,map);
 assert.equal(camera.scale,.25);
 const at={x:321,y:799};
 for(const step of [.5,1,1.25,3,8,32,64,.01,.25]){
  camera=zoomMap(camera,at,step);
  assert.ok(Math.abs((at.x-camera.x)/camera.scale-1284)<1e-6);
  assert.ok(Math.abs((at.y-camera.y)/camera.scale-3196)<1e-6);
  assert.ok(camera.scale<=32);
 }
});
test('fit selection, pan and offscreen clipping',()=>{
 const box={x:4000,y:3200,width:128,height:128};
 const cam=fitMap(port,box);
 assert.equal(cam.x+4064*cam.scale,960);
 assert.equal(cam.y+3264*cam.scale,540);
 assert.ok(intersects(visibleBox(cam,port),box));
 assert.ok(!intersects(visibleBox({...cam,x:cam.x+2048},port),box));
});
test('physical zoom range at 200% display scaling',()=>{
 const cam=fitMap(port,map,2);
 assert.equal(zoomMap(cam,{x:0,y:0},40,2).scale,16);
 assert.equal(zoomMap(cam,{x:0,y:0},0,2).scale,.005);
});

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {drawVwxFront} from '../src/lib/vwx-front-export.ts';
import type {VwxPanel,VwxVec3} from '../src/lib/vwx-types.ts';

function cabinet(id:string,x:number,z:number):VwxPanel {
 const face = (y:number):VwxVec3[] => [[x,y,z],[x+500,y,z],[x+500,y,z+500],[x,y,z+500]];
 return {id,wallId:id,layerId:'stage',model:'500',front:face(0),back:face(100)};
}

test('front sheet labels each visible screen once, anchoring a multi-wall screen on a real cabinet',t => {
 const labels:string[] = [];
 const anchors:number[][] = [];
 const background:string[] = [];
 const noop = () => {};
 const ctx = {
  globalCompositeOperation:'source-over',fillStyle:'',
  scale:noop,clearRect:noop,beginPath:noop,moveTo:noop,lineTo:noop,closePath:noop,
  fill:noop,stroke:noop,save:noop,restore:noop,translate:noop,rotate:noop,strokeText:noop,
  arc:(x:number,y:number) => anchors.push([x,y]),
  fillText:(text:string) => labels.push(text),
  fillRect() { background.push(this.globalCompositeOperation + ' ' + this.fillStyle); },
  measureText:(text:string) => ({width:text.length*4})
 };
 const canvas = {width:0,height:0,getContext:() => ctx};
 const original = Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:() => canvas}});
 t.after(() => {
  if (original) Object.defineProperty(globalThis,'document',original);
  else Reflect.deleteProperty(globalThis,'document');
 });
 const exported = drawVwxFront({
  fileName:'front.vwx',layers:[{id:'stage',name:'Stage'}],objects:[],
  panels:[cabinet('left',0,0),cabinet('right',2000,0),cabinet('upper',1000,2000)]
 },new Map([
  ['left','E1 · LED'],['right','E1 · LED'],['upper','E2 · LED'],['hidden','E3 · LED']
 ]));
 assert.deepEqual([exported.width,exported.height],[2400,1360]);
 assert.deepEqual(background,['destination-over #fff']);
 assert.deepEqual(labels,['E1 · LED','E2 · LED']);
 assert.equal(anchors.length,2);
 // The two lower cabinets are separated by a hole. The upper one is centred on that hole.
 assert.ok(Math.abs(anchors[0][0]-anchors[1][0])>200);
 assert.ok(anchors[1][1]<anchors[0][1]);
});

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createPixelMap} from '../src/lib/pixel-map.ts';
import type {Screen} from '../src/lib/project.ts';

test('pixel mapping preserves the native cabinet grid and encodes the requested format', async t => {
 const screen: Screen = {
  id: 'map', name: 'Main / LED', cols: 58, rows: 18, x: 7, y: 3,
  panel: {name: 'P4', widthM: .5, heightM: .5, resX: 104, resY: 104, weightKg: null, power: null},
  removed: ['0,0', '25,12', '57,17']
 };
 type Rect={x:number;y:number;width:number;height:number};
 const rectangles:(Rect & {color:string;mask:Rect[]|null})[]=[];
 let path:Rect[]=[],mask:Rect[]|null=null;
 const masks:(Rect[]|null)[]=[];
 const ctx = {
  fillStyle: '',
  fillRect(x:number,y:number,width:number,height:number){rectangles.push({x,y,width,height,color:this.fillStyle,mask});},
  beginPath(){path=[];},rect(x:number,y:number,width:number,height:number){path.push({x,y,width,height});},
  clip(){mask=path;},save(){masks.push(mask);},restore(){mask=masks.pop()??null;},
  translate(){},setLineDash(){},strokeRect(){},moveTo(){},lineTo(){},stroke(){},arc(){},fillText(){},
  measureText(text:string) {return {width:text.length * 10};}
 };
 let fallback = false;
 const encoded: {width:number; height:number; mime:string; quality?:number}[] = [];
 const canvas = {
  width: 0, height: 0,
  getContext: () => ctx,
  toBlob(callback:(image:Blob|null)=>void, mime:string, quality?:number) {
   encoded.push({width:this.width,height:this.height,mime,quality});
   callback(new Blob(['image'], {type:fallback?'image/png':mime}));
  }
 };
 const original = Object.getOwnPropertyDescriptor(globalThis, 'document');
 Object.defineProperty(globalThis, 'document', {configurable:true,value:{createElement:()=>canvas}});
 t.after(() => {
  if (original) Object.defineProperty(globalThis, 'document', original);
  else Reflect.deleteProperty(globalThis, 'document');
 });

 const png = await createPixelMap(screen, 'png');
 const jpg = await createPixelMap(screen, 'jpg');
 assert.equal(png.filename, 'Main - LED-6032x1872.png');
 assert.equal(jpg.filename, 'Main - LED-6032x1872.jpg');
 assert.deepEqual(encoded, [
  {width:6032,height:1872,mime:'image/png',quality:undefined},
  {width:6032,height:1872,mime:'image/jpeg',quality:1}
 ]);
 function colorAt(x:number, y:number) {
  const contains=(r:Rect)=>x>=r.x && x<r.x+r.width && y>=r.y && y<r.y+r.height;
  return rectangles.findLast(r=>contains(r)&&(!r.mask||r.mask.some(contains)))?.color;
 }
 assert.equal(colorAt(9,90),'#000');
 assert.equal(colorAt(116,83),'rgb(0,207,196)');
 assert.equal(colorAt(217,83),'rgb(0,83,78)');
 assert.equal(colorAt(2609,1257),'#000');
 assert.equal(colorAt(6020,1857),'#000');
 assert.equal(colorAt(104,83),'#edf6f6');
 assert.equal(canvas.width, 0);

 const large={...screen.panel,name:'P4 plati',widthM:1,resX:208};
 const mixed={...screen,cols:4,rows:1,removed:['0,0'],mixed:{large,anchors:['1,0']}};
 rectangles.length=0;
 const wideMap=await createPixelMap(mixed,'png');
 assert.equal(wideMap.filename,'Main - LED-416x104.png');
 assert.equal(colorAt(48,30),'#000');
 assert.equal(colorAt(104,30),'#edf6f6');
 assert.equal(colorAt(208,30),'rgb(0,207,196)','no grid line through the middle of a wide cabinet');
 assert.equal(colorAt(312,30),'#edf6f6','the next physical cabinet starts here');
 assert.equal(colorAt(324,30),'rgb(0,83,78)');

 fallback = true;
 await assert.rejects(createPixelMap(screen, 'jpg'), /pasirinktu formatu/);
});

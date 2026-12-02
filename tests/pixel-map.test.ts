import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createPixelMap,exportMap} from '../src/lib/pixel-map.ts';
import {defaultMap,sceneExportScale,sceneExportScales,validMapSettings} from '../src/lib/map-layout.ts';
import type {Screen} from '../src/lib/project.ts';

test('pixel mapping preserves the native cabinet grid and encodes the requested format', async t => {
 const screen: Screen = {
  id: 'map', name: 'Main / LED', cols: 58, rows: 18, x: 7, y: 3,
  panel: {name: 'P4', widthM: .5, heightM: .5, resX: 104, resY: 104, weightKg: null, power: null},
  removed: ['0,0', '25,12', '57,17']
 };
 type Rect={x:number;y:number;width:number;height:number};
 const rectangles:(Rect & {color:string;clips:Rect[][]})[]=[];
 let path:Rect[]=[];
 let state={dx:0,dy:0,clips:[] as Rect[][]};
 const stack:(typeof state)[]=[];
 const rect=(x:number,y:number,width:number,height:number)=>({x:x+state.dx,y:y+state.dy,width,height});
 const ctx = {
  fillStyle: '',
  fillRect(x:number,y:number,width:number,height:number){rectangles.push({...rect(x,y,width,height),color:this.fillStyle,clips:state.clips});},
  beginPath(){path=[];},rect(x:number,y:number,width:number,height:number){path.push(rect(x,y,width,height));},
  clip(){state.clips=[...state.clips,path];},save(){stack.push({...state});},restore(){state=stack.pop()!;},
  translate(dx:number,dy:number){state.dx+=dx;state.dy+=dy;},
  setLineDash(){},strokeRect(){},moveTo(){},lineTo(){},stroke(){},arc(){},fillText(){},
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
  return rectangles.findLast(r=>contains(r)&&r.clips.every(clip=>clip.some(contains)))?.color;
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

 // The bottom-right quarter starts halfway through a normal cabinet on both axes.
 const wall={...mixed,cols:5,rows:3,removed:['4,1'],mixed:{large,anchors:['3,2']}};
 const offsets=[[12,7],[165,7],[60,80],[156,80]];
 const sourceX=260,sourceY=156,x=13,y=17;
 rectangles.length=0;
 await createPixelMap(wall,'png');
 const sourceColors=offsets.map(([dx,dy])=>colorAt(sourceX+dx,sourceY+dy));
 assert.equal(sourceColors[1],'#000','the slice contains a missing cabinet');
 assert.equal(sourceColors[2],sourceColors[3],'the source has one wide cabinet across the grid line');
 assert.notEqual(sourceColors[2],'#000');
 const piece={screen:wall,x,y,output:3,color:'#00cfc4',width:260,height:156,
  part:{index:3,count:4 as const,sourceX,sourceY}};
 for(const format of ['png','jpg'] as const){
  rectangles.length=0;
  await exportMap([piece],{width:320,height:220,style:'test'},'output','',wall.name,format);
  assert.deepEqual(offsets.map(([dx,dy])=>colorAt(x+dx,y+dy)),sourceColors);
  assert.equal(colorAt(x-1,y+80),'#000','source content cannot bleed to the left');
  assert.equal(colorAt(x+12,y-1),'#000','source content cannot bleed above');
 }

 fallback = true;
 await assert.rejects(createPixelMap(screen, 'jpg'), /pasirinktu formatu/);
});

test('scene export renders at the selected density and output maps retain native pixels',async t=>{
 const transforms:number[][]=[];
 const ctx={save(){},restore(){},fillRect(){},scale(x:number,y:number){transforms.push([x,y]);}};
 const encoded:{width:number;height:number;mime:string}[]=[];
 const canvas={
  width:0,height:0,getContext:()=>ctx,
  toBlob(done:(file:Blob)=>void,mime:string){
   encoded.push({width:this.width,height:this.height,mime});
   done(new Blob(['image'],{type:mime}));
  }
 };
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>canvas}});
 t.after(()=>{
  if(descriptor)Object.defineProperty(globalThis,'document',descriptor);
  else Reflect.deleteProperty(globalThis,'document');
 });
 const png=await exportMap([],defaultMap,'scene','LED','Scena','png');
 assert.equal(png.filename,'Scena-7680x4320.png');
 await exportMap([],{...defaultMap,sceneExportScale:1},'scene','LED','Scena','jpg');
 await exportMap([],{...defaultMap,sceneExportScale:2},'output','LED','OUT-1','png');
 assert.deepEqual(encoded,[
  {width:7680,height:4320,mime:'image/png'},
  {width:3840,height:2160,mime:'image/jpeg'},
  {width:3840,height:2160,mime:'image/png'}
 ]);
 assert.deepEqual(transforms,[[2,2]]);
 assert.equal(sceneExportScale({...defaultMap,width:1920,height:1080}),4);
 const wide={...defaultMap,width:10000,height:1000,sceneExportScale:2 as const};
 assert.deepEqual(sceneExportScales(wide),[1]);
 assert.equal(sceneExportScale(wide),1);
 assert.equal(validMapSettings({...defaultMap,sceneExportScale:2}),true);
 assert.equal(validMapSettings({...defaultMap,sceneExportScale:3 as 2}),false);
});

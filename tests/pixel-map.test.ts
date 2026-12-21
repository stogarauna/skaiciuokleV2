import assert from 'node:assert/strict';
import {test} from 'node:test';
import {crc32} from 'node:zlib';
import {createPixelMap,exportMap} from '../src/lib/pixel-map.ts';
import {defaultMap,sceneExportScale,sceneExportScales,screenOutputItems,validMapSettings} from '../src/lib/map-layout.ts';
import type {Screen} from '../src/lib/project.ts';
import {addRasterExportMark} from '../src/lib/raster-export-mark.ts';
import {exportMark} from '../src/lib/export-mark.ts';

// Small but complete source images, including a translucent RGBA pixel.
function encodedPixel(type:string) {
 const source=type==='image/png'
  ? 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mPgEpGLAgAA/wCXnGkyRwAAAABJRU5ErkJggg=='
  : '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAA//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AIiAYT//2Q==';
 return new Blob([Buffer.from(source,'base64')],{type});
}

test('PNG and JPEG preserve original image data and attach Unicode copyright and revision metadata',async()=>{
 const mark='© Video Projektai · Projekto versija 2.3 & Š';
 const png=encodedPixel('image/png'),jpg=encodedPixel('image/jpeg');
 const taggedPng=Buffer.from(await (await addRasterExportMark(png,mark)).arrayBuffer());
 const offset=33,len=taggedPng.readUInt32BE(offset);
 assert.equal(taggedPng.toString('ascii',offset+4,offset+8),'iTXt');
 assert.equal(taggedPng.toString('utf8',offset+8,offset+8+len),'Copyright\0\0\0\0\0'+mark);
 assert.equal(taggedPng.readUInt32BE(offset+8+len),crc32(taggedPng.subarray(offset+4,offset+8+len)));
 assert.deepEqual(Buffer.concat([taggedPng.subarray(0,offset),taggedPng.subarray(offset+12+len)]),Buffer.from(await png.arrayBuffer()));
 const jpeg=Buffer.from(await (await addRasterExportMark(jpg,mark)).arrayBuffer());
 const pos=4+jpeg.readUInt16BE(4); // after JFIF
 assert.equal(jpeg.readUInt16BE(pos),0xffe1);
 const end=pos+2+jpeg.readUInt16BE(pos+2);
 assert.match(jpeg.toString('utf8',pos+4,end),/dc:rights.*© Video Projektai · Projekto versija 2\.3 &amp; Š/);
 assert.deepEqual(Buffer.concat([jpeg.subarray(0,pos),jpeg.subarray(end)]),Buffer.from(await jpg.arrayBuffer()));
});

test('pixel mapping preserves the native cabinet grid and encodes the requested format', async t => {
 const screen: Screen = {
  id: 'map', name: 'Main / LED', cols: 58, rows: 18, x: 7, y: 3,
  panel: {name: 'P4', widthM: .5, heightM: .5, resX: 104, resY: 104, weightKg: null, power: null},
  removed: ['0,0', '25,12', '57,17']
 };
 type Rect={x:number;y:number;width:number;height:number};
 const rectangles:(Rect & {color:string;clips:Rect[][]})[]=[];
 const drawnText:string[]=[];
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
  setLineDash(){},strokeRect(){},moveTo(){},lineTo(){},stroke(){},arc(){},fillText(text:string){drawnText.push(text);},
  measureText(text:string) {return {width:text.length * 10};}
 };
 let fallback = false;
 const encoded: {width:number; height:number; mime:string; quality?:number}[] = [];
 const canvas = {
  width: 0, height: 0,
  getContext: () => ctx,
  toBlob(callback:(image:Blob|null)=>void, mime:string, quality?:number) {
   encoded.push({width:this.width,height:this.height,mime,quality});
   callback(encodedPixel(fallback?'image/png':mime));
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
 assert.ok((await png.blob.text()).includes(exportMark()));
 assert.ok((await jpg.blob.text()).includes(exportMark()));
 assert.equal(png.filename, `Main - LED-${exportMark()}-6032x1872.png`);
 assert.equal(jpg.filename, `Main - LED-${exportMark()}-6032x1872.jpg`);
 assert.ok(drawnText.join(' · ').includes(exportMark()));
 assert.deepEqual(encoded, [
  {width:6032,height:1872,mime:'image/png',quality:undefined},
  {width:6032,height:1872,mime:'image/jpeg',quality:1}
 ]);
 function colorAt(x:number, y:number) {
  const contains=(r:Rect)=>x>=r.x && x<r.x+r.width && y>=r.y && y<r.y+r.height;
  return rectangles.findLast(r=>contains(r)&&r.clips.every(clip=>clip.some(contains)))?.color;
 }
 assert.equal(colorAt(9,90),'#000');
 assert.equal(colorAt(116,83),'#00cfc4');
 assert.equal(colorAt(217,83),'#00534e');
 assert.equal(colorAt(2609,1257),'#000');
 assert.equal(colorAt(6020,1857),'#000');
 assert.equal(colorAt(104,83),'#ffffff');
 assert.equal(canvas.width, 0);

 const large={...screen.panel,name:'P4 plati',widthM:1,resX:208};
 const mixed={...screen,cols:4,rows:1,removed:['0,0'],mixed:{large,anchors:['1,0']}};
 rectangles.length=0;
 const wideMap=await createPixelMap(mixed,'png');
 assert.equal(wideMap.filename,`Main - LED-${exportMark()}-416x104.png`);
 assert.equal(colorAt(48,30),'#000');
 assert.equal(colorAt(104,30),'#ffffff');
 assert.equal(colorAt(208,30),'#00cfc4','no grid line through the middle of a wide cabinet');
 assert.deepEqual([309,310,311,312,313,314].map(x=>colorAt(x,30)),
  ['#00cfc4','#ffffff','#ffffff','#ffffff','#ffffff','#00534e'],
  'the shared edge of two physical cabinets is four white pixels wide');
 assert.equal(colorAt(324,30),'#00534e');

 // The same screen palette must reach both the whole-screen and per-OUT exports.
 const custom={...screen,cols:5,rows:2,removed:[],pixelMap:{color:'#7826e1',secondaryColor:'#ffb525'}};
 for(const format of ['png','jpg'] as const){
  rectangles.length=0;
  await createPixelMap(custom,format);
  assert.deepEqual([15,119,223].map(x=>colorAt(x,80)),['#ffb525','#7826e1','#ffb525']);
  const part={...screenOutputItems(custom,0)[0],width:208,part:{index:1,count:2,sourceX:104,sourceY:0}};
  rectangles.length=0;
  await exportMap([part],{...defaultMap,width:208,height:208},'output','','OUT',format);
  assert.deepEqual([15,119].map(x=>colorAt(x,80)),['#7826e1','#ffb525']);
 }

 // The bottom-right quarter starts halfway through a normal cabinet on both axes.
 const wall={...mixed,cols:5,rows:3,removed:['4,1'],mixed:{large,anchors:['3,2']}};
 // Sample the cabinet fill below the centered part/resolution labels.
 const offsets=[[12,7],[165,7],[60,112],[156,112]];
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
  assert.equal(colorAt(x-1,y+112),'#000','source content cannot bleed to the left');
  assert.equal(colorAt(x+12,y-1),'#000','source content cannot bleed above');
 }

 const mark=exportMark({revision:'M1/2'});
 for(const count of [2,3,4] as const){
  for(const axis of ['x','y',...(count===4?['grid' as const]:[])] as const){
   const split={...screen,cols:4,rows:2,removed:[],pixelMap:{split:{count,axis}}};
   for(const piece of screenOutputItems(split,0)){
    for(const style of ['test','technical'] as const){
     drawnText.length=0;
     const file=await exportMap([piece],{width:piece.width,height:piece.height,style},'output','LED','OUT','png',mark);
     assert.ok(drawnText.join(' · ').includes(mark));
     assert.ok(file.filename.includes('M1-2'));
    }
   }
  }
 }
 fallback = true;
 await assert.rejects(createPixelMap(screen, 'jpg'), /pasirinktu formatu/);
});

test('scene export renders at the selected density and output maps retain native pixels',async t=>{
 const transforms:number[][]=[];
 const labels:string[]=[];
 const ctx={save(){},restore(){},fillRect(){},fillText(text:string){labels.push(text);},measureText(text:string){return {width:text.length*42};},scale(x:number,y:number){transforms.push([x,y]);}};
 const encoded:{width:number;height:number;mime:string}[]=[];
 const canvas={
  width:0,height:0,getContext:()=>ctx,
  toBlob(done:(file:Blob)=>void,mime:string){
   encoded.push({width:this.width,height:this.height,mime});
   done(encodedPixel(mime));
  }
 };
 const descriptor=Object.getOwnPropertyDescriptor(globalThis,'document');
 Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>canvas}});
 t.after(()=>{
  if(descriptor)Object.defineProperty(globalThis,'document',descriptor);
  else Reflect.deleteProperty(globalThis,'document');
 });
 const mark=exportMark({revision:'2.7'});
 const png=await exportMap([],defaultMap,'scene','LED','Scena','png',mark);
 assert.equal(png.filename,`Scena-${mark}-7680x4320.png`);
 await exportMap([],{...defaultMap,sceneExportScale:1},'scene','LED','Scena','jpg',mark);
 const output=await exportMap([],{...defaultMap,sceneExportScale:2},'output','LED','OUT-1','png',mark);
 assert.deepEqual(labels,[mark,mark,mark],'scene footers and the empty OUT are identified');
 assert.ok((await png.blob.text()).includes(mark));
 assert.ok((await output.blob.text()).includes(mark));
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

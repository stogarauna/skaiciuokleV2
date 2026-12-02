import assert from 'node:assert/strict';
import {test} from 'node:test';
import {defaultMap,findOutputSpace,mapOutputs,outputDimensions,outputLayout,outputIssues,sceneLayout,validMapSettings} from '../src/lib/map-layout.ts';
import {parseProject,type Screen} from '../src/lib/project.ts';
function wall(name:string,cols:number,rows:number,x:number):Screen{
 return {id:name,name,cols,rows,removed:[],x,y:2,panel:{name:'P2',widthM:.5,heightM:.5,resX:192,resY:192,weightKg:9,power:180}};
}
const walls=[wall('Main',14,8,4),wall('Kairysis',6,7,0),wall('Dešinysis',5,4,12)];
test('all three native images fit the reference UHD output edge-to-edge',()=>{
 const items=outputLayout(walls,defaultMap);
 assert.deepEqual(items.map(p=>[p.output,p.x,p.y]),[[1,0,0],[1,2688,0],[1,2688,1344]]);
 assert.deepEqual(outputIssues(items,defaultMap),[]);
});
test('manual output placements survive reopening and diagnostics identify invalid layouts',()=>{
 const screens=structuredClone(walls);
 screens[0].pixelMap={position:{output:2,x:12,y:14},color:'#123abc'};
 screens[1].pixelMap={position:{output:2,x:11,y:14}};
 screens[2].pixelMap={position:{output:1,x:3800,y:0}};
 const opened=parseProject(JSON.parse(JSON.stringify({version:1,name:'T',screens,pixelMap:defaultMap})));
 const items=outputLayout(opened.screens,opened.pixelMap!);
 assert.equal(items[0].color,'#123abc');
 assert.deepEqual(items.map(p=>[p.output,p.x,p.y]),[[2,12,14],[2,11,14],[1,3800,0]]);
 assert.equal(outputIssues(items,defaultMap).length,2);
 assert.deepEqual(outputLayout(screens,defaultMap,true).map(p=>p.x),[0,2688,2688]);
 assert.throws(()=>parseProject({...opened,pixelMap:{...defaultMap,width:NaN}}));
});
test('spillover gets a separate output and an oversized screen retains native dimensions',()=>{
 const items=outputLayout([walls[0],{...walls[0],id:'B'},wall('Wide',25,1,0)],defaultMap);
 assert.equal(new Set(items.map(p=>p.output)).size,3);
 assert.equal(items[2].width,4800);
 assert.equal(outputIssues(items,defaultMap).length,1);
});
test('stage positions and gaps use metres even when cabinet pixel pitches differ',()=>{
 const screens=structuredClone(walls);screens[0].x=-7;screens[1].x=1;
 screens[1].panel.resX=104;screens[2].y=-3;
 const scene=sceneLayout(screens,defaultMap),[a,b,c]=scene.items;
 assert.ok(Math.abs((b.x-a.x-a.width)/scene.scale-1)<1e-8);
 assert.ok(Math.abs((a.y-c.y)/scene.scale-5)<1e-8);
 assert.ok(Math.abs(b.width/scene.scale-3)<1e-8);
});
test('distinct configured outputs retain IDs and native canvas sizes in saved projects',()=>{
 const settings={...defaultMap,outputs:[{id:2,width:1920,height:1080},{id:5,width:4096,height:2160},{id:8,width:1280,height:720}]};
 const opened=parseProject(JSON.parse(JSON.stringify({version:1,name:'M1',pixelMap:settings,screens:[walls[0],walls[2]]})));
 const items=outputLayout(opened.screens,opened.pixelMap!);
 // Main fits the second configured output. The small wall fits the first one.
 assert.deepEqual(items.map(p=>[p.output,p.x,p.y]),[[5,0,0],[2,0,0]]);
 assert.deepEqual(mapOutputs(items,opened.pixelMap!),[2,5,8]);
 assert.deepEqual(outputDimensions(opened.pixelMap!,5),{width:4096,height:2160,style:'test'});
 assert.deepEqual(outputIssues(items,opened.pixelMap!),[]);
});
test('manual output addresses and empty output sizes survive mixed-resolution spillover',()=>{
 const settings={...defaultMap,outputs:[{id:2,width:1920,height:1080}]};
 const small={...walls[2],pixelMap:{position:{output:2,x:1200,y:100}}};
 const manual={...walls[2],id:'Manual',pixelMap:{position:{output:7,x:2,y:200}}};
 const items=outputLayout([small,manual,walls[0]],settings);
 assert.deepEqual(items.slice(0,2).map(p=>[p.output,p.x,p.y]),[[2,1200,100],[7,2,200]]);
 assert.equal(outputIssues(items,settings).length,1);
 assert.equal(items[2].output,7);
 assert.deepEqual(mapOutputs(items,settings),[2,7]);
 // A new output inherits the legacy size when configured outputs cannot fit the wall.
 const spill=outputLayout([walls[0]],settings);
 assert.notEqual(spill[0].output,2);
 assert.deepEqual(outputDimensions(settings,spill[0].output),defaultMap);
 assert.deepEqual(mapOutputs([],defaultMap),[1]);
});
test('per-output dimensions and IDs are validated and free space respects the destination frame',()=>{
 const output={id:1,width:1920,height:1080};
 for(const invalid of [[output,output],[{...output,id:0}],[{...output,id:51}],[{...output,id:1.5}],
  [{...output,height:0}],[{...output,width:16000,height:16000}]]){
  assert.equal(validMapSettings({...defaultMap,outputs:invalid}),false);
 }
 assert.deepEqual(findOutputSpace({width:640,height:1080},[{x:0,y:0,width:1280,height:1080}],output),{x:1280,y:0});
 assert.equal(findOutputSpace({width:641,height:1080},[{x:0,y:0,width:1280,height:1080}],output),undefined);
});

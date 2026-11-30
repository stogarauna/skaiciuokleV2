import assert from 'node:assert/strict';
import {test} from 'node:test';
import {defaultMap,outputLayout,outputIssues,sceneLayout} from '../src/lib/map-layout.ts';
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

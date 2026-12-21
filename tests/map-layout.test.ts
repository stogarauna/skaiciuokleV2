import assert from 'node:assert/strict';
import {test} from 'node:test';
import {canSplitScreen,changeMapSplit,defaultMap,findOutputSpace,mapItemKey,mapItemName,mapOutputs,outputDimensions,outputLayout,outputRoster,outputIssues,projectOutputs,selectedMapItem,sceneLayout,validMapSettings,withMapPositions,type SplitAxis,type SplitCount} from '../src/lib/map-layout.ts';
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
 screens[0].pixelMap={position:{output:2,x:12,y:14},color:'#123abc',secondaryColor:'#ffaa00'};
 screens[1].pixelMap={position:{output:2,x:11,y:14}};
 screens[2].pixelMap={position:{output:1,x:3800,y:0}};
 const opened=parseProject(JSON.parse(JSON.stringify({version:1,name:'T',screens,pixelMap:defaultMap})));
 const items=outputLayout(opened.screens,opened.pixelMap!);
 assert.equal(items[0].color,'#123abc');
 assert.equal(items[0].screen.pixelMap?.secondaryColor,'#ffaa00');
 assert.throws(()=>parseProject({...opened,screens:[{...screens[0],pixelMap:{secondaryColor:'orange'}}]}));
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
test('strips and quadrants partition every native pixel once, without cutting odd-sized cabinets',()=>{
 const screen=wall('Odd',7,5,0);
 screen.panel={...screen.panel,resX:11,resY:7};
 for(const count of [2,3,4] as SplitCount[]){
  const axes:SplitAxis[]=count===4?['x','y','grid']:['x','y'];
  for(const axis of axes){
   const screens=changeMapSplit([screen],defaultMap,screen.id,count,axis);
   const items=outputLayout(screens,defaultMap);
   assert.equal(items.length,count);
   const coverage=new Array(77*7*5).fill(0);
   for(const item of items){
    const {sourceX,sourceY}=item.part!;
    assert.deepEqual([sourceX%11,sourceY%7,item.width%11,item.height%7],[0,0,0,0]);
    for(let y=sourceY;y<sourceY+item.height;y++)for(let x=sourceX;x<sourceX+item.width;x++)coverage[y*77+x]++;
   }
   assert.ok(coverage.every(n=>n===1));
   for(const dim of ['width','height'] as const){
    const sizes=items.map(p=>p[dim]);
    assert.ok(Math.max(...sizes)-Math.min(...sizes)<=(dim==='width'?11:7));
   }
   if(axis==='grid')assert.deepEqual(items.map(p=>[p.part!.sourceX,p.part!.sourceY]),[[0,0],[44,0],[0,21],[44,21]]);
   assert.deepEqual(outputIssues(items,defaultMap),[]);
  }
 }
});
test('an oversized wall splits into four independent UHD outputs without changing the project screen or other placements',()=>{
 const big=wall('Ekranas 3',28,14,5),other=wall('Kitas',1,1,0);
 other.pixelMap={position:{output:8,x:120,y:195}};
 big.removed=['1,1'];
 big.pixelMap={position:{output:2,x:31,y:29},color:'#123abc'};
 const screens=changeMapSplit([big,other],defaultMap,big.id,4,'grid');
 assert.equal(screens.length,2);
 let items=outputLayout(screens,defaultMap);
 const parts=items.filter(p=>p.screen.id===big.id);
 assert.equal(new Set(parts.map(mapItemKey)).size,4);
 assert.equal(new Set(parts.map(p=>p.output)).size,4);
 assert.deepEqual(parts.map(p=>[p.width,p.height]),Array(4).fill([2688,1344]));
 assert.equal(mapItemName(parts[2]),'Ekranas 3 · 3/4');
 assert.deepEqual(outputIssues(items,defaultMap),[]);
 assert.deepEqual(sceneLayout(screens,defaultMap).items.map(p=>[p.x,p.y,p.width,p.height]),sceneLayout([big,other],defaultMap).items.map(p=>[p.x,p.y,p.width,p.height]));
 const restored=parseProject(JSON.parse(JSON.stringify({version:1,name:'T',screens:withMapPositions(screens,[...items].reverse().map(p=>
  p.screen.id===big.id && p.part!.index===2?{...p,output:9,x:72,y:81}:p))}))).screens;
 items=outputLayout(restored,defaultMap);
 assert.deepEqual(items.map(p=>[p.output,p.x,p.y]),[...parts.map(p=>p.part!.index===2?[9,72,81]:[p.output,p.x,p.y]),[8,120,195]]);
 const joined=changeMapSplit(restored,defaultMap,big.id,1,'x');
 assert.deepEqual(joined[0],big);
 assert.deepEqual(joined[1],other);
});
test('invalid split shapes are rejected and a wall resized below its split count remains usable',()=>{
 const screen=wall('tiny',1,1,0);
 screen.panel={...screen.panel,resX:2,resY:2};
 assert.equal(canSplitScreen(screen,3,'x'),false);
 assert.equal(canSplitScreen(screen,3,'grid'),false);
 assert.equal(canSplitScreen(screen,4,'grid'),false);
 assert.equal(canSplitScreen({...screen,cols:2,rows:2},4,'grid'),true);
 assert.deepEqual(changeMapSplit([screen],defaultMap,screen.id,4,'y'),[screen]);
 const position={output:1,x:0,y:1};
 for(const split of [{axis:'z',count:2},{axis:'grid',count:3},{axis:'y',count:5},{axis:'x',count:3,positions:[position]},
  {axis:'y',count:2,positions:[position,{...position,output:0}]}]){
  assert.throws(()=>parseProject({version:1,name:'Bad',screens:[{...screen,pixelMap:{split}}]}));
 }
 const saved={...screen,pixelMap:{position,split:{count:3 as const,axis:'x' as const}}};
 const items=outputLayout([saved],defaultMap);
 assert.equal(items.length,1);
 assert.deepEqual([items[0].x,items[0].y,items[0].width,items[0].height],[0,1,2,2]);
 assert.equal(items[0].part,undefined);
});
test('when all 50 outputs are full every extra piece keeps a valid address and reports a conflict',()=>{
 const screens=Array.from({length:13},(_,i)=>({...wall('wall-'+i,4,1,0),pixelMap:{split:{axis:'x' as const,count:4 as const}}}));
 const settings={...defaultMap,width:192,height:192};
 const items=outputLayout(screens,settings);
 assert.equal(items.length,52);
 assert.equal(new Set(items.map(p=>p.output)).size,50);
 assert.ok(items.every(p=>p.output>=1&&p.output<=50));
 assert.ok(outputIssues(items,settings).length>=2);
 const auto=outputLayout(screens,settings,true);
 assert.equal(auto.filter(p=>p.suggested).length,2,'overflow is still unassigned after auto-arrange');
 assert.doesNotThrow(()=>parseProject({version:1,name:'52 dalys',screens:withMapPositions(screens,items)}));
});

test('automatic previews remain unassigned when another screen is placed and the file is reopened',()=>{
 const settings={...defaultMap,outputs:[{id:1,width:3840,height:2160},{id:4,width:1920,height:1080}]};
 const items=outputLayout(walls,settings);
 assert.equal(outputRoster(items,settings).pending,3);
 const screens=withMapPositions(walls,items.map((item,i)=>i===2?{...item,output:4,x:0,y:0,suggested:undefined}:item));
 const reopened=parseProject(JSON.parse(JSON.stringify({version:1,name:'T',screens,pixelMap:settings})));
 const packed=outputLayout(reopened.screens,settings);
 const roster=outputRoster(packed,settings);
 assert.equal(roster.pending,2);
 assert.deepEqual(roster.outputs.get(1),{assigned:0,pending:2,problems:0});
 assert.deepEqual(roster.outputs.get(4),{assigned:1,pending:0,problems:0});
 assert.equal(outputRoster(outputLayout(reopened.screens,settings,true),settings).pending,0);
 assert.throws(()=>parseProject({...reopened,screens:[{...walls[0],pixelMap:{position:{output:1,x:0,y:0,suggested:'yes'}}}]}));
});

test('one screen can span confirmed and suggested OUTs, with empty outputs and layout issues tracked independently',()=>{
 const split:Screen={...wall('Split',9,2,0),pixelMap:{split:{axis:'x',count:3,positions:[
  {output:2,x:0,y:0},{output:4,x:0,y:0},{output:2,x:576,y:0,suggested:true}
 ]}}};
 const settings={...defaultMap,outputs:[{id:7,width:3840,height:2160}]};
 const other={...wall('Other',2,1,1),pixelMap:{position:{output:4,x:10,y:15}}};
 const wide={...wall('Wide',25,1,2),pixelMap:{position:{output:1,x:0,y:0}}};
 const items=outputLayout([split,other,wide],settings);
 const {screens,outputs,pending,problems}=outputRoster(items,settings);
 assert.equal(pending,1);
 assert.equal(screens[0].pending,1);
 assert.deepEqual(screens[0].parts.map(p=>[p.part?.index,p.output]),[[0,2],[1,4],[2,2]]);
 assert.deepEqual(outputs.get(2),{assigned:1,pending:1,problems:0});
 assert.deepEqual(outputs.get(4),{assigned:2,pending:0,problems:2});
 assert.deepEqual(outputs.get(7),{assigned:0,pending:0,problems:0});
 assert.equal(problems.get(items[4]),'Netelpa');
 assert.equal(problems.get(items[1]),'Persidengia');
 assert.equal(problems.get(items[3]),'Persidengia');
});

test('screen cards follow the selected OUT part across views without saving a suggested address',()=>{
 const strip=wall('Juosta',6,2,0);
 strip.pixelMap={split:{axis:'manual',regions:[0,3].map(x=>({x,y:0,width:3,height:2})),
  positions:[{output:1,x:0,y:0},{output:3,x:0,y:0,suggested:true}]}};
 const screens=[wall('Centras',4,4,0),strip];
 const before=structuredClone(screens);
 const {packed,roster}=projectOutputs(screens);
 const partKey=mapItemKey(packed[2]);
 assert.equal(selectedMapItem(packed,strip.id,partKey),roster.screens[1].parts[1]);
 assert.equal(selectedMapItem(packed,strip.id,partKey)?.output,3);
 assert.equal(selectedMapItem(packed,strip.id,'')?.output,1);
 assert.equal(selectedMapItem(packed,screens[0].id,partKey),packed[0]);
 assert.equal(selectedMapItem([],strip.id,partKey),undefined);
 assert.equal(roster.pending,2);
 assert.deepEqual(screens,before);
});

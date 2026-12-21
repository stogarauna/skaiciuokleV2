import assert from 'node:assert/strict';
import test from 'node:test';
import {alreadyImported,createVwxScreen,detectVwxScreens,withRingSeam} from '../src/lib/vwx-screens.ts';
import {parseProject,stats} from '../src/lib/project.ts';
import type {VwxPanel,VwxScene,VwxVec3} from '../src/lib/vwx-types.ts';

function fixture(close=true,branch=false):VwxScene {
 const panels:VwxPanel[]=[];
 function add(x:number,y:number,dx:number,dy:number,z:number){
  const front:VwxVec3[]=[[x,y,z],[x+dx,y+dy,z],[x+dx,y+dy,z+500],[x,y,z+500]];
  const id=String(panels.length),width=Math.hypot(dx,dy);
  panels.push({id,wallId:id,layerId:'stage',model:'XV '+width,front,
   back:front.map(([x,y,z])=>[x-80*dy/width,y+80*dx/width,z])});
 }
 for(const z of [0,500]){
  // Stagger the joints along both long sides. Only the corners are safe to cut.
  const split=z===0?1000:500;
  add(0,0,split,0,z);add(split,0,1500-split,0,z);
  add(1500,0,0,500,z);
  add(1500,500,-split,0,z);add(1500-split,500,split-1500,0,z);
  if(close)add(0,500,0,-500,z);
  if(branch)add(0,0,-500,0,z);
 }
 return {fileName:'ring.vwx',layers:[{id:'stage',name:'Stage'}],panels,objects:[]};
}

test('only joints shared by all rows can start a mixed cabinet ring',()=>{
 const [g,...others]=detectVwxScreens(fixture());
 assert.equal(others.length,0);
 assert.deepEqual([g.issue,g.folded,g.cols,g.rows,g.count],['',true,8,2,12]);
 assert.ok(g.ring);
 const {seams}=g.ring;
 assert.deepEqual(seams.map(s=>s.point.slice(0,2).join(',')).sort(),['0,0','0,500','1500,0','1500,500']);
 assert.equal(new Set(seams.map(s=>s.column)).size,4);
 assert.ok(seams.some(s=>s.column===0));
 const middle=g.cells.find(p=>p.span===2)!.c+1;
 assert.throws(()=>withRingSeam(g,middle),/sandūrą/);
 const original=structuredClone(g.cells);
 for(const {column} of seams){
  const rotated=withRingSeam(g,column);
  const occupied=new Set<string>();
  for(const {c,r,span,model} of rotated.cells){
   assert.ok(c>=0&&c+span<=g.cols);
   assert.ok(original.some(p=>p.r===r&&p.c===(c+column)%g.cols&&p.span===span&&p.model===model));
   for(let i=0;i<span;i++)occupied.add([c+i,r].join(','));
  }
  assert.equal(occupied.size,16);
  assert.equal(rotated.cells.length,12);
 }
 assert.deepEqual(g.cells,original);
});

test('a non-default start survives saving the flat screen and keeps native wall links',()=>{
 const drawing=fixture();
 const [g]=detectVwxScreens(drawing);
 const [reversed]=detectVwxScreens({...drawing,panels:[...drawing.panels].reverse()});
 const points=(group:typeof g)=>group.ring!.seams.map(s=>s.point.slice(0,2));
 assert.deepEqual(points(reversed),points(g));
 const column=g.ring!.seams[1].column,rotated=withRingSeam(g,column);
 assert.deepEqual(withRingSeam(rotated,0).cells,g.cells);
 const catalog=[500,1000].map(width=>({name:'Transparent ('+width+')',widthM:width/1000,heightM:.5,
  resX:width===500?128:256,resY:64,power:null,weightKg:null}));
 const mapping=Object.fromEntries(g.models.map(m=>[m.key,'Transparent ('+m.width+')']));
 const screen=createVwxScreen(rotated,'Ring',mapping,catalog);
 const [saved]=parseProject(JSON.parse(JSON.stringify({version:1,name:'Test',screens:[screen]}))).screens;
 assert.equal(saved.vwxSource?.ringSeam,column);
 assert.ok(alreadyImported(g,[saved]));
 assert.deepEqual(saved.mixed?.anchors,rotated.cells.filter(p=>p.span===2).map(p=>p.c+','+p.r));
 assert.deepEqual([stats(saved).n,saved.removed.length],[12,0]);
});

test('open screens still unfold normally and a branched loop remains blocked',()=>{
 const [open]=detectVwxScreens(fixture(false));
 assert.deepEqual([open.issue,open.cols,open.rows,open.ring],['',7,2,undefined]);
 const [branched]=detectVwxScreens(fixture(true,true));
 assert.ok(branched.issue);
 assert.equal(branched.ring,undefined);
});

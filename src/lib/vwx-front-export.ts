import {drawAnnotations} from './plan-annotations.ts';
import {sheetHeight, sheetWidth} from './vwx-rig-plan.ts';
import type {VwxScene} from './vwx-types.ts';
import {drawVwxScene, presetCamera, vwxBounds, type VwxHits} from './vwx-view.ts';

type Point = {x:number; y:number};
type Bounds = {left:number; right:number; top:number; bottom:number};

function screenCallouts(hits:VwxHits, labels:ReadonlyMap<string,string>) {
 const cabinets = new Map<string,Bounds>();
 for (const hit of hits) {
  if (hit.point || hit.stroke || !labels.has(hit.id)) continue;
  const bounds = cabinets.get(hit.id) ?? {left:Infinity, right:-Infinity, top:Infinity, bottom:-Infinity};
  for (const [x,y] of hit.poly) {
   bounds.left = Math.min(bounds.left,x);
   bounds.right = Math.max(bounds.right,x);
   bounds.top = Math.min(bounds.top,y);
   bounds.bottom = Math.max(bounds.bottom,y);
  }
  cabinets.set(hit.id,bounds);
 }
 const groups = new Map<string,Point[]>();
 for (const [id,bounds] of cabinets) {
  const label = labels.get(id)!;
  const group = groups.get(label) ?? [];
  group.push({x:(bounds.left+bounds.right)/2,y:(bounds.top+bounds.bottom)/2});
  groups.set(label,group);
 }
 return Array.from(groups, ([label,points]) => {
  const sum = points.reduce((sum,p) => ({x:sum.x+p.x,y:sum.y+p.y}), {x:0,y:0});
  const center = {x:sum.x/points.length,y:sum.y/points.length};
  const distance = (p:Point) => (p.x-center.x)**2 + (p.y-center.y)**2;
  // Keep the leader on an actual cabinet when a screen has a gap at its centre.
  const anchor = points.reduce((nearest,p) => distance(p)<distance(nearest) ? p : nearest);
  return {label,point:{x:anchor.x/sheetWidth,y:anchor.y/sheetHeight}};
 });
}

export function drawVwxFront(scene:VwxScene, labels:ReadonlyMap<string,string>):HTMLCanvasElement {
 const canvas = document.createElement('canvas');
 canvas.width = sheetWidth * 2;
 canvas.height = sheetHeight * 2;
 const ctx = canvas.getContext('2d');
 if (!ctx) throw new Error('Nepavyko paruošti vaizdo iš priekio.');
 ctx.scale(2,2);
 const hits = drawVwxScene(ctx,sheetWidth,sheetHeight,scene,vwxBounds(scene),presetCamera('front'),'','',[]);
 ctx.save();
 ctx.globalCompositeOperation = 'destination-over';
 ctx.fillStyle = '#fff';
 ctx.fillRect(0,0,sheetWidth,sheetHeight);
 ctx.restore();
 drawAnnotations(ctx,sheetWidth,sheetHeight,{marks:[],groups:[],screens:screenCallouts(hits,labels)});
 return canvas;
}

import type { VwxScene, VwxVec3 } from './vwx-types.ts';
import {vwxBeamGeometry} from './vwx-beam-axes.ts';
import { findVwxEndpoint } from './vwx-endpoints.ts';

export type RigXY = { x: number; y: number };
export type RigAxis = 'direct' | 'x' | 'y';
export type RigPlanMeasurement = { from: RigXY; to: RigXY; axis?: RigAxis; chainId?: string };
export const sheetWidth = 1200;
export const sheetHeight = 680;

function isPoint(value: unknown): value is RigXY {
	if (!value || typeof value !== 'object') return false;
	const p = value as RigXY;
	return Number.isFinite(p.x) && Number.isFinite(p.y);
}
export function validRigPlanMeasurements(value: unknown): value is RigPlanMeasurement[] {
	return Array.isArray(value) && value.every(m => m && isPoint(m.from) && isPoint(m.to)
		&& (m.chainId === undefined || (typeof m.chainId === 'string' && m.chainId.trim().length > 0))
		&& (m.axis === undefined || ['direct','x','y'].includes(m.axis)));
}

type RigMeasurementGroup = { chainId?: string; measurements: RigPlanMeasurement[]; indices: number[] };

export function groupRigPlanMeasurements(items: readonly RigPlanMeasurement[]): RigMeasurementGroup[] {
	const groups: RigMeasurementGroup[] = [];
	const byChain = new Map<string, RigMeasurementGroup>();
	items.forEach((item, index) => {
		// Older files store individual segments; two touching endpoints do not establish a chain.
		let group = item.chainId === undefined ? undefined : byChain.get(item.chainId);
		if (!group) {
			group = { chainId: item.chainId, measurements: [], indices: [] };
			groups.push(group);
			if (item.chainId !== undefined) byChain.set(item.chainId, group);
		}
		group.measurements.push(item);
		group.indices.push(index);
	});
	return groups;
}

const xy = ([x,y]: VwxVec3): RigXY => ({x,y});
const pointKey = (p: RigXY) => p.x + ',' + p.y;

// Saved 3D measurements keep their native endpoints and only their footprint is drawn here.
export function rigModelProjections(scene: VwxScene, pairs: readonly {from:string;to:string}[], planar: readonly RigPlanMeasurement[]) {
	const result: {from:RigXY;to:RigXY;name:string}[] = [];
	if (!pairs.length) return result;
	const segmentKey = (from:RigXY,to:RigXY) => [pointKey(from),pointKey(to)].sort().join(';');
	const seen = new Set(planar.filter(m => m.axis==='x' ? m.from.y===m.to.y : m.axis==='y' ? m.from.x===m.to.x : true)
		.map(m => segmentKey(m.from,m.to)));
	for (const pair of pairs) {
		const a = findVwxEndpoint(scene,pair.from), b = findVwxEndpoint(scene,pair.to);
		if (!a || !b) continue;
		const from = xy(a.position), to = xy(b.position), key = segmentKey(from,to);
		if (seen.has(key)) continue;
		seen.add(key);
		result.push({from,to,name:a.name+' – '+b.name});
	}
	return result;
}


function hull(points: RigXY[]) {
	const sorted = [...new Map(points.map(p => [pointKey(p), p])).values()].sort((a,b) => a.x-b.x || a.y-b.y);
	if (sorted.length < 3) return sorted;
	const cross = (a:RigXY,b:RigXY,c:RigXY) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
	function chain(seq: RigXY[]) {
		const part: RigXY[] = [];
		for (const p of seq) {
			while (part.length > 1 && cross(part[part.length-2],part[part.length-1],p) <= 0) part.pop();
			part.push(p);
		}
		part.pop();
		return part;
	}
	return [...chain(sorted),...chain(sorted.reverse())];
}

export function rigPlanGeometry(scene: VwxScene) {
	const paths = { context: '', roof: '', truss: '', panel: '' };
	const vertices = new Map<string,RigXY>();
	const edgeKeys = new Set<string>();
	const edges: [RigXY,RigXY][] = [];
	const hoists = scene.objects.filter(o => o.kind === 'hoist').map((o,i) => ({
		id:o.id, name:o.name, label:'T'+(i+1), p:xy(o.position)
	}));
	const focus: RigXY[] = hoists.map(h=>h.p);
	const frame={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
	function includeInFrame(p: RigXY) {
		frame.minX=Math.min(frame.minX,p.x); frame.minY=Math.min(frame.minY,p.y);
		frame.maxX=Math.max(frame.maxX,p.x); frame.maxY=Math.max(frame.maxY,p.y);
	}
	for (const h of hoists) includeInFrame(h.p);
	function addEdge(a:RigXY,b:RigXY) {
		const ka=pointKey(a), kb=pointKey(b);
		if (ka===kb) return;
		const key=ka<kb?ka+';'+kb:kb+';'+ka;
		if (!edgeKeys.has(key)) { edges.push([a,b]); edgeKeys.add(key); }
	}
	const add = (kind: keyof typeof paths, coords: VwxVec3[], closed: boolean) => {
		const pts = closed ? hull(coords.map(xy)) : coords.map(xy);
		if (!pts.length) return;
		for (const p of pts) {
			vertices.set(pointKey(p),p);
			if (kind!=='context') includeInFrame(p);
		}
		if (kind === 'panel') focus.push(...pts);
		paths[kind] += 'M'+pts.map(pointKey).join('L')+(closed && pts.length>2 ? 'Z' : '');
		for (let i=0;i<pts.length;i++) {
			if (i+1===pts.length && (!closed || pts.length<=2)) break;
			addEdge(pts[i],pts[(i+1)%pts.length]);
		}
	};
	const roofPaths:string[]=[];
	for (const group of scene.roofGeometry??[]) {
		const points=group.vertices.map(xy);
		for (const [i,j] of group.edges) {
			const a=points[i],b=points[j];
			const size=edges.length;
			addEdge(a,b);
			if (size===edges.length) continue;
			for(const p of [a,b]) {
				vertices.set(pointKey(p),p);
				includeInFrame(p);
			}
			roofPaths.push('M'+pointKey(a)+'L'+pointKey(b));
		}
	}
	paths.roof=roofPaths.join('');
	for (const obj of scene.objects) {
		if (obj.kind==='hoist') continue;
		if (obj.vertices?.length) add(obj.kind,obj.vertices,false);
		else if (obj.corners?.length) add(obj.kind,obj.corners,true);
	}
	for (const panel of scene.panels) add('panel',[...panel.front,...panel.back],true);
	const planFrame=Number.isFinite(frame.minX)?[{x:frame.minX,y:frame.minY},{x:frame.maxX,y:frame.maxY}]:[];
	return {paths,hoists,...vwxBeamGeometry(scene),vertices:[...vertices.values()],edges,focus,planFrame};
}

export type RigCamera = { cx: number; cy: number; scale: number };
export function fitRigPlan(points: RigXY[]): RigCamera {
	if (!points.length) return {cx:0,cy:0,scale:0.05};
	let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
	for (const {x,y} of points) {
		x0=Math.min(x0,x); x1=Math.max(x1,x); y0=Math.min(y0,y); y1=Math.max(y1,y);
	}
	return { cx:(x0+x1)/2, cy:(y0+y1)/2, scale: Math.min((sheetWidth-100)/Math.max(x1-x0,500),(sheetHeight-100)/Math.max(y1-y0,500)) };
}
export const projectRig = (p: RigXY,c:RigCamera): RigXY => ({
	x:sheetWidth/2+(p.x-c.cx)*c.scale, y:sheetHeight/2-(p.y-c.cy)*c.scale
});
export const unprojectRig = (p: RigXY,c:RigCamera): RigXY => ({
	x:c.cx+(p.x-sheetWidth/2)/c.scale, y:c.cy-(p.y-sheetHeight/2)/c.scale
});

export function snapRigPoint(p: RigXY, tolerance: number, scene: ReturnType<typeof rigPlanGeometry>) {
	let best: RigXY | undefined, min = tolerance*tolerance;
	function consider(q: RigXY) {
		const d=(q.x-p.x)**2+(q.y-p.y)**2;
		if (d <= min) {min=d;best=q;}
	}
	for (const h of scene.hoists) consider(h.p);
	if (best) return best;
	for (const q of scene.vertices) consider(q);
	if (best) return best;
	const nearby: [RigXY,RigXY][] = [];
	const radius2=tolerance*tolerance;
	for (const edge of scene.edges) {
		const [a,b]=edge;
		if (p.x < Math.min(a.x,b.x)-tolerance || p.x > Math.max(a.x,b.x)+tolerance ||
			p.y < Math.min(a.y,b.y)-tolerance || p.y > Math.max(a.y,b.y)+tolerance) continue;
		const dx=b.x-a.x, dy=b.y-a.y;
		const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)));
		const q={x:a.x+t*dx,y:a.y+t*dy};
		if ((p.x-q.x)**2+(p.y-q.y)**2 <= radius2) { nearby.push(edge); consider(q); }
	}
	const onEdge=best;
	// A roof grid crossing is often a pair of projected lines with no shared CAD vertex.
	best=undefined; min=radius2;
	for (let i=0;i<nearby.length;i++) {
		const [a,b]=nearby[i], ax=b.x-a.x, ay=b.y-a.y;
		for (let j=i+1;j<nearby.length;j++) {
			const [c,d]=nearby[j], cx=d.x-c.x, cy=d.y-c.y;
			const det=ax*cy-ay*cx;
			if (Math.abs(det)<1e-9) continue;
			const dx=c.x-a.x,dy=c.y-a.y, t=(dx*cy-dy*cx)/det, u=(dx*ay-dy*ax)/det;
			if (t>=0 && t<=1 && u>=0 && u<=1) consider({x:a.x+t*ax,y:a.y+t*ay});
		}
	}
	return best ?? onEdge ?? p;
}

const millimetres = new Intl.NumberFormat('lt-LT',{maximumFractionDigits:0});
export const rigMm = (value:number) => millimetres.format(value);
export function rigDistance({from,to,axis}:RigPlanMeasurement) {
	const dx=Math.abs(to.x-from.x),dy=Math.abs(to.y-from.y);
	return axis==='x'?dx:axis==='y'?dy:Math.hypot(dx,dy);
}

export function dimensionLines(m:RigPlanMeasurement,c:RigCamera,i:number) {
	const a=projectRig(m.from,c), b=projectRig(m.to,c);
	let u=a,v=b;
	if (m.axis==='x') {const y=Math.min(a.y,b.y);u={x:a.x,y};v={x:b.x,y};}
	if (m.axis==='y') {const x=Math.min(a.x,b.x);u={x,y:a.y};v={x,y:b.y};}
	const dx=v.x-u.x,dy=v.y-u.y,len=Math.hypot(dx,dy);
	if (!len) return;
	const tx=dx/len,ty=dy/len;
	let nx=-ty,ny=tx;
	if ((Math.abs(ny)>=Math.abs(nx) && ny>0)||(Math.abs(nx)>Math.abs(ny)&&nx>0)) {nx=-nx;ny=-ny;}
	const offset=16+(i%4)*9;
	const p={x:u.x+nx*offset,y:u.y+ny*offset}, q={x:v.x+nx*offset,y:v.y+ny*offset};
	const line=(a:RigXY,b:RigXY)=>'M'+pointKey(a)+'L'+pointKey(b);
	const extend=(a:RigXY)=>({x:a.x+nx*4,y:a.y+ny*4});
	const tick=(a:RigXY)=>line({x:a.x-(tx+nx)*3,y:a.y-(ty+ny)*3},{x:a.x+(tx+nx)*3,y:a.y+(ty+ny)*3});
	let angle=Math.atan2(dy,dx)*180/Math.PI;
	if(angle>90)angle-=180; else if(angle < -90)angle+=180;
	return {path:line(p,q)+tick(p)+tick(q), extensions:line(a,extend(p))+line(b,extend(q)),
		x:(p.x+q.x)/2+nx*6,y:(p.y+q.y)/2+ny*6,angle,label:rigMm(rigDistance(m))};
}

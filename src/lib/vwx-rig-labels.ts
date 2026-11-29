import {sheetHeight, sheetWidth, type RigXY} from './vwx-rig-plan.ts';
import type {VwxRigPointRole} from './vwx-screen-rig.ts';

type Mark = {id:string; screen:RigXY; caption:string; role:VwxRigPointRole};
type Box = {left:number; right:number; top:number; bottom:number};
const priority: Record<VwxRigPointRole,number> = {video:0, 'suggested-video':1, other:2};

// Keep labels away from nearby motor centres, especially in the full-arena view.
// Distances between symbols always remain the projected CAD distances.
export function layoutRigLabels(marks: Mark[]) {
	const onSheet = marks.filter(({screen:p}) => p.x >= 0 && p.x <= sheetWidth && p.y >= 0 && p.y <= sheetHeight);
	const reserved: Box[] = onSheet.map(({screen:p}) => ({
		left:p.x-6.5, right:p.x+6.5, top:p.y-6.5, bottom:p.y+6.5
	}));
	const offsets = new Map<string,{x:number; y:number; left:boolean}>();
	for (const mark of onSheet.sort((a,b) => priority[a.role]-priority[b.role])) {
		const width = mark.caption.length*6.1 + 2;
		let best, least = Infinity;
		for (const y of [-7, 14, -20, 27, -33, 40]) {
			for (const left of [false, true]) {
				const x = left ? -8 : 8;
				const near = mark.screen.x+x, top = mark.screen.y+y-10;
				const box = {left:left?near-width:near, right:left?near:near+width, top, bottom:top+13};
				let cost = box.left < 0 || box.right > sheetWidth || box.top < 0 || box.bottom > sheetHeight-22 ? 10000 : 0;
				for (const r of reserved) {
					if (cost >= least) break;
					cost += Math.max(0,Math.min(box.right,r.right)-Math.max(box.left,r.left))
						* Math.max(0,Math.min(box.bottom,r.bottom)-Math.max(box.top,r.top));
				}
				if (cost < least) { best={x,y,left,box}; least=cost; }
				if (!least) break;
			}
			if (!least) break;
		}
		if (best) {
			reserved.push(best.box);
			offsets.set(mark.id,{x:best.x,y:best.y,left:best.left});
		}
	}
	return offsets;
}

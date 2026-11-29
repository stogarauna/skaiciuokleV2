import {sheetHeight, sheetWidth, type RigXY} from './vwx-rig-plan.ts';
import type {VwxRigPointRole} from './vwx-screen-rig.ts';

type Mark = {id:string; screen:RigXY; caption:string; role:VwxRigPointRole};
type Box = {left:number; right:number; top:number; bottom:number};
const priority: Record<VwxRigPointRole,number> = {video:0, 'suggested-video':1, other:2};

// Keep labels away from nearby motor centres, especially in the full-arena view.
// Distances between symbols always remain the projected CAD distances.
export function layoutRigLabels(marks: Mark[]) {
	const onSheet = marks.filter(({screen:p}) => p.x >= 0 && p.x <= sheetWidth && p.y >= 0 && p.y <= sheetHeight);
	// Work in small sheet cells so panning a large rig does not compare every
	// candidate label against every other motor and label.
	const cell = 3, columns = Math.ceil(sheetWidth/cell), rows = Math.ceil(sheetHeight/cell);
	const occupied = new Uint8Array(rows*columns);
	function occupancy(box:Box, reserve=false) {
		const left=Math.max(0,Math.floor(box.left/cell)), right=Math.min(columns-1,Math.floor(box.right/cell));
		const top=Math.max(0,Math.floor(box.top/cell)), bottom=Math.min(rows-1,Math.floor(box.bottom/cell));
		let count=0;
		for (let y=top;y<=bottom;y++) {
			for (let x=left;x<=right;x++) {
				const i=y*columns+x;
				count+=occupied[i];
				if (reserve) occupied[i]=1;
			}
		}
		return count;
	}
	for (const {screen:p} of onSheet) {
		occupancy({left:p.x-6.5, right:p.x+6.5, top:p.y-6.5, bottom:p.y+6.5},true);
	}
	const offsets = new Map<string,{x:number; y:number; left:boolean}>();
	for (const mark of onSheet.sort((a,b) => priority[a.role]-priority[b.role])) {
		const width = mark.caption.length*6.1 + 2;
		let best, least = Infinity;
		for (const y of [-7, 14, -20, 27, -33, 40]) {
			for (const left of [false, true]) {
				const x = left ? -8 : 8;
				const near = mark.screen.x+x, top = mark.screen.y+y-10;
				const box = {left:left?near-width:near, right:left?near:near+width, top, bottom:top+13};
				const clipped=box.left<0 || box.right>sheetWidth || box.top<0 || box.bottom>sheetHeight-23;
				const cost=occupancy(box)+(clipped?10000:0);
				if (cost < least) { best={x,y,left,box}; least=cost; }
				if (!least) break;
			}
			if (!least) break;
		}
		if (best) {
			occupancy(best.box,true);
			offsets.set(mark.id,{x:best.x,y:best.y,left:best.left});
		}
	}
	return offsets;
}

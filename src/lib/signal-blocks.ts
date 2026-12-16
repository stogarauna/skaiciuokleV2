import type {BlockRoutingSettings} from './signal.ts';

// For a vertical snake starting at the top, even column counts return
// to the top. Starting at the bottom reverses the parity.
export function verticalEntry(settings:BlockRoutingSettings) {
 if(settings.direction!=='columns'||settings.entryEdge==='left'||settings.entryEdge==='right')return;
 return settings.entryEdge??(settings.corner.startsWith('bottom')?'bottom':'top');
}

export function returnsToTop(width:number,entry:'top'|'bottom'){
 return width%2===(entry==='top'?0:1);
}

// Work backwards over consecutive tracks. Minimise port count first, then
// maximise actual top endpoints. On a tie, fill the earlier ports first.
export function bestBlocks(length:number,endpoint:(start:number,end:number)=>boolean|undefined){
 const ports=new Array<number>(length+1).fill(Infinity);
 const top=new Array<number>(length+1).fill(0);
 const next=new Array<number>(length);
 ports[length]=0;
 for(let start=length-1;start>=0;start--){
  for(let end=start+1;end<=length;end++){
   const atTop=endpoint(start,end);
   if(atTop===undefined)break; // Extending an over-limit block cannot make it fit.
   const count=1+ports[end],score=Number(atTop)+top[end];
   if(count<ports[start] || (count===ports[start] && score>=top[start])){
    ports[start]=count;top[start]=score;next[start]=end;
   }
  }
 }
 if(!Number.isFinite(ports[0]))return;
 const widths:number[]=[];
 for(let i=0;i<length;i=next[i])widths.push(next[i]-i);
 return {widths,top:top[0]};
}

export function portWidths(length:number,limit:number,entry?:'top'|'bottom'){
 if(!length||limit<1)return [];
 const count=Math.ceil(length/limit);
 const balanced=Array.from({length:count},(_,i)=>Math.floor(length/count)+Number(i<length%count));
 if(!entry||count<2)return balanced;
 const alreadyTop=balanced.filter(width=>returnsToTop(width,entry)).length;
 // A fixed total has fixed parity, so an improvement needs at least two ends.
 const best=count-alreadyTop<2?undefined:
  bestBlocks(length,(start,end)=>end-start>limit?undefined:returnsToTop(end-start,entry));
 const widths=best && best.top>alreadyTop?best.widths:balanced;
 // When a single lower endpoint is unavoidable, leave it on the last port.
 const lower=widths.filter(w=>!returnsToTop(w,entry));
 if(lower.length===1 && widths.at(-1)!==lower[0]){
  widths.splice(widths.indexOf(lower[0]),1);
  widths.push(lower[0]);
 }
 return widths;
}

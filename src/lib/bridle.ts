export type Bridle = Partial<Record<'span'|'offset'|'leftHeight'|'rightHeight'|'mass', number>>;
export function validBridle(value:unknown):value is Bridle {
 return !!value && typeof value==='object' && !Array.isArray(value) && Object.entries(value).every(([key,n])=>
  ['span','offset','leftHeight','rightHeight','mass'].includes(key) && typeof n==='number' && Number.isFinite(n));
}

export function solveBridle({span,offset,leftHeight,rightHeight,mass}:Bridle){
 if(span===undefined||offset===undefined||leftHeight===undefined||rightHeight===undefined||
    !(span>0&&offset>0&&offset<span&&leftHeight>0&&rightHeight>0))return;
 const right=span-offset;
 const leftAngle=Math.atan2(offset,leftHeight),rightAngle=Math.atan2(right,rightHeight);
 // Horizontal components cancel. Their vertical components together support the load.
 const horizontal=mass!==undefined&&mass>0 ? mass*0.00980665/(leftHeight/offset+rightHeight/right) : undefined;
 function leg(run:number,rise:number,angle:number){
  const length=Math.hypot(run,rise);
  return {length,angle:angle*180/Math.PI,tension:horizontal===undefined?undefined:horizontal*(length/run),
   vertical:horizontal===undefined?undefined:horizontal*(rise/run)};
 }
 return {left:leg(offset,leftHeight,leftAngle),right:leg(right,rightHeight,rightAngle),horizontal,angle:(leftAngle+rightAngle)*180/Math.PI};
}

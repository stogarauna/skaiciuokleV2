/** Footer dimensions are in final bitmap pixels, independent of the drawing's scale. */
export function exportFooterHeight(width:number):number {
 return Math.max(36,Math.min(88,Math.round(width*.029)));
}

export function drawExportFooter(
 ctx:CanvasRenderingContext2D,mark:string,width:number,y:number,height:number,light=false
){
 ctx.save();
 ctx.setTransform(1,0,0,1,0,0);
 ctx.fillStyle=light?'#f3f6f8':'#15212a';
 ctx.fillRect(0,y,width,height);
 const inset=Math.min(32,Math.round(width*.024));
 const available=Math.max(1,width-2*inset);
 const size=Math.round(height*.45);
 ctx.font=`${size}px Arial, sans-serif`;
 const measured=ctx.measureText(mark).width;
 if(measured>available)ctx.font=`${size*available/measured}px Arial, sans-serif`;
 ctx.textAlign='right';
 ctx.textBaseline='middle';
 ctx.fillStyle=light?'#354b56':'#d6e2e9';
 ctx.fillText(mark,width-inset,y+height/2);
 ctx.restore();
}

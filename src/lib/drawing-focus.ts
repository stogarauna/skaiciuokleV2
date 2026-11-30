import type {DrawingPoint,DrawingRow} from './drawing-project.ts';
import type {Mark} from './plan-recognition.ts';

export type ImageFocus={x:number;y:number;width:number;height:number};

// Coordinates stay in the original image, so reframing never changes a measurement.
export function imageScreenFocus(screenId:string,rows:DrawingRow[],pins:Record<string,DrawingPoint>|undefined,hash:string,marks?:Mark[]):ImageFocus|null{
 const linked=rows.filter(row=>row.target===screenId);
 const ids=new Set(linked.map(row=>row.id));
 const points:DrawingPoint[]=marks?marks.filter(m=>ids.has(m.owner)):[];
 if(!marks)for(const row of linked){
  const pin=pins?.[row.id],region=row.regionSource===hash?row.region:undefined;
  if(region&&(!pin||(pin.x===region.x&&pin.y===region.y))){
   const {left,right,top,bottom}=region.bounds;
   points.push({x:left,y:top},{x:right,y:bottom});
  }else if(pin)points.push(pin);
 }
 if(!points.length)return null;
 let left=1,right=0,top=1,bottom=0;
 for(const p of points){
  left=Math.min(left,p.x);right=Math.max(right,p.x);
  top=Math.min(top,p.y);bottom=Math.max(bottom,p.y);
 }
 return {x:(left+right)/2,y:(top+bottom)/2,width:Math.max(.18,(right-left)*1.35),height:Math.max(.18,(bottom-top)*1.35)};
}

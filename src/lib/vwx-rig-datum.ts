import { layoutMeasuredRigPoints } from './rig-dimensions.ts';
import { projectRig, sheetHeight, sheetWidth, type RigCamera, type RigXY } from './vwx-rig-plan.ts';

export type VwxRigAxis = {
 id:string;
 orientation:'horizontal'|'vertical';
 /** Native model X for a vertical axis, Y for a horizontal axis, in mm. */
 position:number;
 /** Across-row position of the dimension lines, in native model mm. */
 lane?:number;
 excludedIds?:string[];
};

type Mark = {id:string; p:RigXY};

export function validVwxRigAxes(value:unknown):value is VwxRigAxis[] {
 if(!Array.isArray(value))return false;
 const ids=new Set<string>();
 for(const axis of value){
  if(!axis||typeof axis.id!=='string'||!axis.id||ids.has(axis.id)
    ||!['vertical','horizontal'].includes(axis.orientation)||!Number.isFinite(axis.position)
    ||(axis.lane!==undefined&&!Number.isFinite(axis.lane))
    ||(axis.excludedIds!==undefined&&(!Array.isArray(axis.excludedIds)
     ||!axis.excludedIds.every((id:unknown)=>typeof id==='string'&&id.length>0))))return false;
  ids.add(axis.id);
 }
 return true;
}

export function rigDatumPosition(orientation:VwxRigAxis['orientation'],p:RigXY){
 return orientation==='vertical'?p.x:p.y;
}

export function rigDatumDistances<T extends Mark>(axis:VwxRigAxis,marks:readonly T[]){
 const excluded=new Set(axis.excludedIds);
 return marks.filter(mark=>!excluded.has(mark.id)).map(mark=>({
  mark,mm:Math.round(Math.abs(rigDatumPosition(axis.orientation,mark.p)-axis.position))
 }));
}

/** A bulk change applies only to visible points and preserves choices made with other filters. */
export function selectRigDatumPoints(axis:VwxRigAxis,marks:readonly {id:string}[],include:boolean):VwxRigAxis {
 const excluded=new Set(axis.excludedIds);
 for(const {id} of marks){
  if(include)excluded.delete(id);
  else excluded.add(id);
 }
 return {...axis,excludedIds:[...excluded]};
}

export function vwxRigDatumLayouts(axes:readonly VwxRigAxis[],marks:readonly Mark[],camera:RigCamera){
 return axes.map(axis=>{
  const vertical=axis.orientation==='vertical';
  const datumPoint=vertical?{x:axis.position,y:axis.lane??camera.cy}:{x:axis.lane??camera.cx,y:axis.position};
  const sheet=projectRig(datumPoint,camera);
  const datum=vertical?sheet.x:sheet.y;
  const lane=axis.lane===undefined?undefined:vertical?sheet.y:sheet.x;
  const points=rigDatumDistances(axis,marks).flatMap(({mark,mm},index)=>{
   const {x,y}=projectRig(mark.p,camera);
   if(x<0||y<0||x>sheetWidth||y>sheetHeight)return [];
   return [{u:vertical?x:y,v:vertical?y:x,index,mm}];
  });
  return layoutMeasuredRigPoints(sheetWidth,sheetHeight,vertical,datum,lane,points);
 });
}

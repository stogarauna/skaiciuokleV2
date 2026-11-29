<script lang="ts">
 import RigControls from './RigControls.svelte';
 import { rigMm, type RigXY } from './vwx-rig-plan';
 import { rigDatumDistances, rigDatumPosition, selectRigDatumPoints, type VwxRigAxis } from './vwx-rig-datum';

 export let enabled:boolean;
 export let axes:VwxRigAxis[];
 export let marks:{id:string;p:RigXY;caption:string}[];
 export let onchange:(axes:VwxRigAxis[],previousSelection:string)=>void;
 export let excludedIds:string[]=[];

 type Tool='idle'|'place'|'lane'|'points';
 let activeId='';
 let tool:Tool='idle';
 let newOrientation:VwxRigAxis['orientation']|undefined;
 $: if(!axes.some(axis=>axis.id===activeId))activeId=axes[0]?.id??'';
 $: active=axes.find(axis=>axis.id===activeId);
 $: if(!enabled)finish();
 $: excludedIds=enabled&&tool==='points'?(active?.excludedIds??[]):[];

 function setTool(next:Tool){
  newOrientation=undefined;
  tool=next;
 }
 export function finish(){
  const pending=tool!=='idle';
  setTool('idle');
  return pending;
 }
 function createAxis(orientation:VwxRigAxis['orientation']){
  setTool('place');
  newOrientation=orientation;
 }
 export function selectAxis(id:string){
  activeId=id;
  finish();
 }
 function update(axis:VwxRigAxis){
  onchange(axes.map(existing=>existing.id===axis.id?axis:existing),activeId);
 }
 function removeAxis(){
  const next=axes.filter(axis=>axis.id!==activeId);
  onchange(next,activeId);
  selectAxis(next.at(-1)?.id??'');
 }
 function setAll(include:boolean){
  if(!active)return;
  const excluded=new Set(active.excludedIds);
  if(marks.some(mark=>excluded.has(mark.id)===include))update(selectRigDatumPoints(active,marks,include));
 }

 // Both mouse and keyboard placement reach this entry point with a native model position.
 export function place(point:RigXY,markId?:string){
  if(!enabled)return;
  if(tool==='place'){
   const orientation=newOrientation??active?.orientation;
   if(!orientation)return;
   const position=rigDatumPosition(orientation,point);
   if(newOrientation){
    const id=crypto.randomUUID();
    onchange([...axes,{id,orientation,position}],activeId);
    activeId=id;
   }else if(active&&position!==active.position)update({...active,position});
   finish();
  }else if(tool==='lane'&&active){
   const lane=active.orientation==='vertical'?point.y:point.x;
   if(lane!==active.lane)update({...active,lane});
   finish();
  }else if(tool==='points'&&active&&markId){
   const mark=marks.find(m=>m.id===markId);
   if(mark)update(selectRigDatumPoints(active,[mark],active.excludedIds?.includes(mark.id)??false));
  }
 }
</script>

{#if enabled}
 <div class="datum">
  <RigControls marksCount={marks.length}
   {axes} {activeId} {tool} scale={1} {createAxis} {selectAxis} {setTool} {removeAxis} {setAll}/>
  {#if axes.length}
   <details class="distances">
    <summary>Taškų matmenys nuo ašių (mm)</summary>
    {#each axes as axis,i (axis.id)}
     <div class="axis-row">
      <strong>{i+1} · {axis.orientation==='vertical'?'Vertikali':'Horizontali'}</strong>
      <ul>
       {#each rigDatumDistances(axis,marks) as {mark,mm} (mark.id)}
        <li><span>{mark.caption}</span> <b>{rigMm(mm)} mm</b></li>
       {:else}<li>Nepasirinkta rodytinų taškų.</li>{/each}
      </ul>
     </div>
    {/each}
   </details>
  {/if}
 </div>
{/if}

<style>
 .datum{display:grid;gap:.55rem}
 .distances{color:#c1cfdc;font-size:.83rem}
 summary{cursor:pointer;width:fit-content}
 .axis-row{margin-top:.5rem}
 ul{display:flex;flex-wrap:wrap;gap:.3rem .85rem;margin:.3rem 0;padding:0;list-style:none}
 li{white-space:nowrap}li b{color:#edf3f8}
</style>

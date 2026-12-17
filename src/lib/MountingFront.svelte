<script lang="ts">
 export let overview=false;
 export let ontoggle:()=>void=()=>overview=!overview;
 import {drawVwxScene,presetCamera,vwxBounds,panelStyles,pickVwxItem,type VwxHits} from './vwx-view';
 import type {VwxScene} from './vwx-types';
 import type {Screen} from './project';
 import ScreenElevation from './ScreenElevation.svelte';
 import ModelViewBar from './ModelViewBar.svelte';
 export let scene:VwxScene;
 export let screen:Screen;
 export let owners:ReadonlyMap<string,string>;
 export let onselect:(id:string)=>void;
 export let trusses:string[],points:string[];
 export let loadOverview:()=>Promise<Set<string>>;
 let canvas:HTMLCanvasElement,width=0;
 let hits:VwxHits=[];
 let start:PointerEvent|undefined;
 function at(e:PointerEvent){
  const rect=canvas.getBoundingClientRect();
  const panel=pickVwxItem(hits,(e.clientX-rect.left)*width/rect.width,(e.clientY-rect.top)*height/rect.height);
  return panel&&owners.get(panel);
 }
 function pick(e:PointerEvent){
  const down=start;
  start=undefined;
  if(!down||e.pointerId!==down.pointerId||Math.hypot(e.clientX-down.clientX,e.clientY-down.clientY)>6)return;
  const id=at(e);
  if(id)onselect(id);
 }
 let overviewIds=new Set<string>();
 const camera=presetCamera('front');
 $: walls=new Set(screen.vwxSource?.wallIds);
 $: cabinets=scene.panels.filter(p=>p.layerId===screen.vwxSource?.layerId&&walls.has(p.wallId));
 $: all=overview;
 $: overviewRequest=all?loadOverview():null;
 $: if(overviewRequest)void showOverview(overviewRequest);
 async function showOverview(request:Promise<Set<string>>){
  overviewIds=new Set();
  const ids=await request;
  if(request===overviewRequest)overviewIds=ids;
 }
 $: chosen=all?overviewIds:new Set([...trusses,...points]);
 $: projection={...scene,panels:all?scene.panels:cabinets,objects:scene.objects.filter(o=>o.kind!=='context'&&chosen.has(o.id))};
 $: labels=Object.fromEntries(scene.objects.filter(o=>o.kind==='hoist').map((o,i)=>[o.id,'T'+(i+1)]));
 $: height=Math.max(220,Math.min(460,width*.55));
 $: highlighted=new Set(all?scene.panels.filter(p=>owners.get(p.id)===screen.id).map(p=>p.id):[]);
 function render(el:HTMLCanvasElement,w:number,h:number,view:VwxScene,names:Record<string,string>,active:Set<string>){
  const ctx=el.getContext('2d');if(!ctx)return;
  const ratio=Math.min(window.devicePixelRatio||1,2);
  el.width=Math.round(w*ratio);el.height=Math.round(h*ratio);ctx.scale(ratio,ratio);
  hits=drawVwxScene(ctx,w,h,view,vwxBounds(view),camera,'','',[],panelStyles(scene.panels),false,undefined,all&&w<560?false:names,active)
   .filter(h=>!h.point&&!h.stroke);
 }
 $: if(canvas&&width)render(canvas,width,height,projection,labels,highlighted);
</script>
<ModelViewBar title={`Vaizdas iš priekio · ${all?'Visas modelis':screen.name}`} overview={all}
 {ontoggle}/>
{#if !overview&&!cabinets.length}<small>Šis ekranas nesusietas su šio VWX modelio panelėmis.</small>
 <ScreenElevation screens={[screen]} selected={screen.id} {onselect}/>
{:else}
<div class="view" bind:clientWidth={width}>
 <canvas bind:this={canvas} style:height={height+'px'} aria-label={'Ekranai, santvaros ir keltuvai iš priekio · '+screen.name}
  on:pointermove={e=>canvas.style.cursor=at(e)?'pointer':'default'}
  on:pointerdown={e=>start=e.button===0?e:undefined} on:pointercancel={()=>start=undefined} on:pointerup={pick}></canvas>
</div>
{/if}
{#if !all&&points.some(id=>!scene.objects.some(o=>o.id===id))}
 <small>Rankiniai plano taškai turi tik X ir Y koordinates. Jų aukštis priekiniame vaizde nežinomas.</small>
{/if}
<style>
 .view{width:100%;min-width:0;background:#101720;border:1px solid #344351;border-radius:.5rem;overflow:hidden}
 canvas{display:block;width:100%}
</style>

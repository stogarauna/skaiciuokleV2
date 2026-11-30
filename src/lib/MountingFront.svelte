<script lang="ts">
 export let overview=false;
 export let ontoggle:()=>void=()=>overview=!overview;
 import {drawVwxScene,presetCamera,vwxBounds,panelStyles} from './vwx-view';
 import type {VwxScene} from './vwx-types';
 import type {Screen} from './project';
 import ScreenElevation from './ScreenElevation.svelte';
 import ModelViewBar from './ModelViewBar.svelte';
 export let scene:VwxScene;
 export let screen:Screen;
 export let trusses:string[],points:string[];
 export let loadOverview:()=>Promise<Set<string>>;
 let canvas:HTMLCanvasElement,width=0;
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
 function render(el:HTMLCanvasElement,w:number,h:number,view:VwxScene,names:Record<string,string>){
  const ctx=el.getContext('2d');if(!ctx)return;
  const ratio=Math.min(window.devicePixelRatio||1,2);
  el.width=Math.round(w*ratio);el.height=Math.round(h*ratio);ctx.scale(ratio,ratio);
  drawVwxScene(ctx,w,h,view,vwxBounds(view),camera,'','',[],panelStyles(scene.panels),false,undefined,names);
 }
 $: if(canvas&&width)render(canvas,width,height,projection,labels);
</script>
<ModelViewBar title={`Vaizdas iš priekio · ${all?'Visas modelis':screen.name}`} overview={all}
 {ontoggle}/>
{#if !overview&&!cabinets.length}<small>Šis ekranas nesusietas su šio VWX modelio panelėmis.</small>
 <ScreenElevation screens={[screen]}/>
{:else}
<div class="view" bind:clientWidth={width}><canvas bind:this={canvas} style:height={height+'px'} aria-label="Ekranai, santvaros ir keltuvai iš priekio"></canvas></div>
{/if}
{#if !all&&points.some(id=>!scene.objects.some(o=>o.id===id))}
 <small>Rankiniai plano taškai turi tik X ir Y koordinates. Jų aukštis priekiniame vaizde nežinomas.</small>
{/if}
<style>
 .view{width:100%;min-width:0;background:#101720;border:1px solid #344351;border-radius:.5rem;overflow:hidden}
 canvas{display:block;width:100%}
</style>

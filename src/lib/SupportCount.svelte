<script lang="ts">
 import type {Screen} from './project';
 import {validSupportCount,type DrawingMount} from './mounting';
 export let screen:Screen;
 export let info:DrawingMount;
 export let detected:number|undefined=undefined;
 export let compact=false;
 export let onchange:(count:number|undefined)=>void;

 $: fromDrawing=screen.mounting?.source==='drawing';
 $: entered=fromDrawing?screen.mounting?.drawingSupportCount:screen.mounting?.supportCount;
 $: label='Pakabinimo taškų skaičius · '+screen.name;
 function commit(input:HTMLInputElement){
  const count=input.valueAsNumber;
  if(!input.validity.badInput&&input.value===''){
   if(entered!==undefined)onchange(undefined);
   input.value=String(fromDrawing?detected??0:2);
  }else if(!validSupportCount(count)){
   input.reportValidity();
   input.value=String(info.points);
  }else if(count!==info.points)onchange(count);
 }
 function keyboard(event:KeyboardEvent&{currentTarget:HTMLInputElement}){
  if(event.key!=='Enter'&&event.key!=='Escape')return;
  event.preventDefault();
  event.stopPropagation();
  if(event.key==='Escape')event.currentTarget.value=String(info.points);
  event.currentTarget.blur();
 }
</script>

<div class="points" class:compact>
 <div class="quantity">
  {#if !compact}<button type="button" class="secondary" aria-label={'Atimti tašką · '+screen.name} disabled={info.points<=1} on:click={()=>onchange(info.points-1)}>−</button>{/if}
  <input type="number" aria-label={label} min={info.points===0?0:1} max="10000" step="1" inputmode="numeric"
   value={info.points} on:change={e=>commit(e.currentTarget)} on:keydown={keyboard}/>
  {#if !compact}<button type="button" class="secondary" aria-label={'Pridėti tašką · '+screen.name} disabled={info.points>=10000} on:click={()=>onchange(info.points+1)}>+</button>{/if}
 </div>
 {#if fromDrawing&&entered!==undefined}
  <button type="button" class="reset" title="Grąžinti taškų skaičių iš brėžinio" aria-label={'Grąžinti taškus iš brėžinio · '+screen.name} on:click={()=>onchange(undefined)}>
   ↶ {compact?'Plane':'Grąžinti pagal brėžinį'} · {detected??0}
  </button>
 {:else if !compact}
  <small>{fromDrawing?'Pagal brėžinį':entered===undefined?'Numatytoji reikšmė':'Įvesta ranka'}</small>
 {/if}
</div>

<style>
 .points,.quantity{display:flex;align-items:center;gap:.45rem}
 .points{flex-wrap:wrap;gap:.5rem .85rem}
 .compact{gap:.15rem;align-items:flex-start;flex-direction:column}
 .quantity button{font-size:1.15rem;width:2.3rem;height:2.3rem;padding:0}
 input{width:5.25rem;font-size:1rem;font-weight:650;font-variant-numeric:tabular-nums;padding:.4rem .3rem .4rem .65rem;text-align:center;height:2.3rem}
 .compact .quantity{padding:0;width:100%;border:0}.compact input{height:2rem;width:100%;padding:.28rem .4rem;font-size:.86rem}
 small,.reset{font-size:.79rem;color:#bacbd6}
 .reset{border:0;background:transparent;padding:.3rem 0;color:#98e7d9;white-space:normal}
 .reset:hover{text-decoration:underline}
</style>

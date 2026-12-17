<script lang="ts">
 import {supplyKeys,type RigSettings} from './rigs';

 export let settings:RigSettings;
 // A separate screen follows the live drawing until its motor count is edited.
 export let detected:number|null=null;
 export let onchange:(patch:Partial<RigSettings>)=>void;
 const labels={motors:'Motorai',kit:'Motorų tvirtinimas',truss:'Santvara',screens:'Ekranų kabinimas'};
 $: motors=settings.motors??detected;
 let kitOpen=false;
 function number(field:'motors'|'slingsPerMotor'|'slingLength'|'shacklesPerMotor',input:HTMLInputElement){
  const current=field==='motors'?motors:settings[field];
  if(!input.reportValidity()){input.value=String(current??'');return;}
  const value=input.value===''?null:input.valueAsNumber;
  if(field==='motors'&&value===null)input.value=String(detected??'');
  if(value!==settings[field])onchange({[field]:value});
 }
 function enter(e:KeyboardEvent){
  if(e.key==='Enter'&&e.target instanceof HTMLInputElement){e.preventDefault();e.target.blur();}
 }
</script>

<div class="motor-settings">
 <div class="motors">
  <label>Motorų sk.
   <input aria-label="Motorų skaičius" type="number" inputmode="numeric" min="0" max="10000" step="1" value={motors??''}
    placeholder="?" on:keydown={enter} on:change={e=>number('motors',e.currentTarget)}/>
  </label>
  {#if detected!==null}
   {#if settings.motors===null}<small title="Brėžinyje atpažinti motorai">VWX</small>
   {:else}<button type="button" aria-label="Grąžinti motorų skaičių iš brėžinio" on:click={()=>onchange({motors:null})}>↶ VWX · {detected}</button>{/if}
  {/if}
 </div>
 <div class="checks" role="group" aria-label="Vežamės patys">
  <strong>Vežamės patys</strong>
  {#each supplyKeys as k}
   <label><input type="checkbox" checked={settings.supply[k]} on:change={e=>onchange({supply:{...settings.supply,[k]:e.currentTarget.checked}})}/>{labels[k]}</label>
  {/each}
 </div>
 <button type="button" class="kit-toggle" aria-expanded={kitOpen} on:click={()=>kitOpen=!kitOpen}>{kitOpen?'▾':'▸'} Vieno motoro komplektas</button>
 {#if kitOpen}
  <div class="kit">
   <label>Stropai motorui, vnt.<input type="number" required min="0" step="1" max="10000" value={settings.slingsPerMotor} on:keydown={enter} on:change={e=>number('slingsPerMotor',e.currentTarget)}/></label>
   <label>Stropo ilgis, m<input type="number" required min="0.001" max="10000" step="any" value={settings.slingLength} on:keydown={enter} on:change={e=>number('slingLength',e.currentTarget)}/></label>
   <label>Šekeliai motorui, vnt.<input type="number" required min="0" step="1" max="10000" value={settings.shacklesPerMotor} on:keydown={enter} on:change={e=>number('shacklesPerMotor',e.currentTarget)}/></label>
  </div>
 {/if}
</div>

<style>
 .motor-settings,.motors,.checks,label{display:flex;align-items:center;gap:.45rem;flex-wrap:wrap}
 .motor-settings{gap:.5rem 1.4rem;padding:.65rem 0;font-size:.81rem;color:#c5d4df}
 .checks{gap:.4rem 1rem}.checks label{cursor:pointer;min-height:1.75rem;gap:.25rem}
 .checks strong{font-weight:600;color:#e3edf6}
 .motors input{width:4.3rem;font-weight:650}
 input[type=number]{font-size:.86rem;text-align:center;padding:.3rem .4rem;height:2rem}
 small{font-size:.72rem;color:#a9c2ce}
 button{background:none;color:var(--accent);padding:.3rem 0;font-size:.78rem}
 button:hover{text-decoration:underline}
 .kit-toggle{margin-left:auto}
 .kit{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));gap:.8rem;flex-basis:100%}
 .kit label{display:grid;gap:.35rem}
</style>

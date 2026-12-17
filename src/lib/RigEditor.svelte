<script lang="ts">
 import {rigEdited,type Rig} from './rigs';
 import MotorSettings from './MotorSettings.svelte';
 import TrussPicker from './TrussPicker.svelte';
 import TrussWeight from './TrussWeight.svelte';
 import {trussModelKey,trussRate,type EquipmentWeights} from './mounting';

 export let rig:Rig;
 export let weights:EquipmentWeights;
 export let projectModels:string[];
 export let onchange:(rig:Rig)=>void;
 export let onremove:()=>void;
 $: edited=rigEdited(rig);
 $: origin=rig.origin;
 $: length=rig.length===null?'':origin?.estimated&&rig.length===origin.length?Number(rig.length.toFixed(3)):rig.length;
 function update(values:Partial<Rig>){onchange({...rig,...values});}
 function rename(input:HTMLInputElement){
  const value=input.value.trim();
  if(value)update({name:value});
  else input.value=rig.name;
 }
 function changeLength(input:HTMLInputElement){
  if(!input.reportValidity()){input.value=String(length);return;}
  update({length:input.value===''?null:input.valueAsNumber});
 }
 function enter(e:KeyboardEvent){
  if(e.key==='Enter'&&e.target instanceof HTMLInputElement)e.target.blur();
 }
</script>

<section class="rig" aria-label={'Santvara · '+rig.name}>
 <div class="top">
  <small>{origin?(edited?'VWX · patikslinta ranka':'Iš VWX')+' · '+origin.layer+' · segmentų '+origin.segmentIds.length:'Įvesta ranka'}</small>
  {#if edited&&origin}<button type="button" class="link" on:click={()=>origin&&update({model:origin.model,length:origin.length,motors:origin.motors})}>Grąžinti VWX reikšmes</button>{/if}
  <button type="button" class="link remove" on:click={onremove}>Pašalinti santvarą</button>
 </div>
 <div class="fields">
  <label>Pavadinimas<input maxlength="100" value={rig.name} on:keydown={enter} on:change={e=>rename(e.currentTarget)}/></label>
  <div class="model">Tipas<TrussPicker label={'Santvaros tipas · '+rig.name} {projectModels} maxlength={200}
   value={rig.model} onchange={model=>update({model})}/></div>
  <label>Ilgis, m{origin?.estimated&&rig.length===origin.length?' (≈)':''}<input aria-label="Santvaros ilgis, m" type="number" step="any" min="0.001" max="10000" value={length} placeholder="Tikslinti" on:keydown={enter} on:change={e=>changeLength(e.currentTarget)}/></label>
  <slot/>
 </div>
 <div class="mass"><TrussWeight rate={trussRate(trussModelKey(rig.model),weights)} metres={rig.length}/></div>
 <TrussPicker quick label={rig.name} {projectModels} maxlength={200} value={rig.model} onchange={model=>update({model})}/>
 <MotorSettings settings={rig} onchange={update}/>
</section>
<style>
 .rig{border:1px solid #354555;background:#18222c;border-radius:10px;padding:12px 16px}
 .top{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px}
 .link{color:var(--accent);background:none;padding:3px}
 .remove{margin-left:auto;color:#f2ada9}
 small,.fields{font-size:.8rem;color:#bacbdb}
 .fields{display:grid;align-items:end;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));gap:10px}
 input{margin-top:5px;height:2.4rem;font-size:.88rem}
 .mass{width:max-content;margin-top:.5rem}
 .model{display:grid;gap:5px;min-width:0;--picker-height:2.4rem}
</style>

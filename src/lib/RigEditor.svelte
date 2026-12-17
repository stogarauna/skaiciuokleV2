<script lang="ts">
 import {rigEdited,supplyKeys,type Rig,type Supply} from './rigs';

 export let rig:Rig;
 export let onchange:(rig:Rig)=>void;
 export let onremove:()=>void;
 const labels={motors:'Motorai',kit:'Motorų tvirtinimas',truss:'Santvara',screens:'Ekranų kabinimas'};
 const scenarios=[
  ['1111','Visą įrangą tiekiame mes'],['0011','Motorus su tvirtinimu tiekia kiti'],
  ['0001','Mūsų tik įranga po santvara'],['0000','Visą įrangą tiekia kiti']
 ];
 let custom=false;
 $: signature=supplyKeys.map(k=>Number(rig.supply[k])).join('');
 $: selected=scenarios.some(([key])=>signature===key)?signature:'custom';
 $: edited=rigEdited(rig);
 $: origin=rig.origin;
 function update(values:Partial<Rig>){onchange({...rig,...values});}
 function preset(code:string){
  custom=code==='custom';
  if(!custom)update({supply:Object.fromEntries(supplyKeys.map((key,i)=>[key,code[i]==='1'])) as Supply});
 }
 function text(field:'name'|'model',input:HTMLInputElement){
  const value=input.value.trim();
  if(value||field==='model')update({[field]:value});
  else input.value=rig[field];
 }
 function number(field:'length'|'motors'|'slingsPerMotor'|'slingLength'|'shacklesPerMotor',input:HTMLInputElement){
  if(!input.reportValidity()){input.value=String(rig[field]??'');return;}
  update({[field]:input.value===''?null:input.valueAsNumber});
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
  <label>Pavadinimas<input maxlength="100" value={rig.name} on:keydown={enter} on:change={e=>text('name',e.currentTarget)}/></label>
  <label>Tipas<input list="rig-models" maxlength="200" value={rig.model} placeholder="Įrašykite modelį" on:keydown={enter} on:change={e=>text('model',e.currentTarget)}/></label>
  <datalist id="rig-models"><option>Global Truss F45</option><option>Prolyte H30V</option><option>Global Truss F44P</option></datalist>
  <label>Ilgis, m{origin?.estimated&&rig.length===origin.length?' (≈)':''}<input aria-label="Santvaros ilgis, m" type="number" step="any" min="0.001" max="10000" value={rig.length??''} placeholder="Tikslinti" on:keydown={enter} on:change={e=>number('length',e.currentTarget)}/></label>
  <div>Motorai
   <div class="motors">
    <button type="button" class="secondary" aria-label="Atimti motorą" disabled={!rig.motors} on:click={()=>update({motors:(rig.motors??0)-1})}>−</button>
    <input aria-label="Motorų skaičius" type="number" min="0" max="10000" step="1" value={rig.motors??''} placeholder="?" on:keydown={enter} on:change={e=>number('motors',e.currentTarget)}/>
    <button type="button" class="secondary" aria-label="Pridėti motorą" disabled={rig.motors===10000} on:click={()=>update({motors:(rig.motors??0)+1})}>+</button>
   </div>
  </div>
 </div>
 <div class="drawing">
  <div class="hoists" aria-hidden="true">
   {#if rig.motors===null}Nurodykite motorų skaičių
   {:else if rig.motors>32}Motorų · {rig.motors}
   {:else}{#each Array(rig.motors) as _}<i></i>{/each}{/if}
  </div>
  <div class="beam"></div>
  <slot/>
 </div>
 <div class="assignment">
  <label>Įrangos tiekimas<select aria-label="Įrangos tiekimas" value={selected} on:change={e=>{preset(e.currentTarget.value);if(custom)e.currentTarget.value=selected;}}>
   {#each scenarios as [key,title]}<option value={key}>{title}</option>{/each}
   <option value="custom">Pasirinkti atskirai…</option>
  </select></label>
  <label>Kas kabina motorus?<select aria-label="Kas kabina motorus?" value={rig.installMotors?'ours':'others'} on:change={e=>update({installMotors:e.currentTarget.value==='ours'})}>
   <option value="ours">Mūsų komanda</option><option value="others">Kita įmonė</option>
  </select></label>
 </div>
 <details bind:open={custom}>
  <summary>Patikslinti tiekimą ir vieno motoro komplektą</summary>
  <small>Pažymėkite, ką vežamės mes</small>
  <div class="checks">
   {#each supplyKeys as k}
    <label><input type="checkbox" checked={rig.supply[k]} on:change={e=>update({supply:{...rig.supply,[k]:e.currentTarget.checked}})}/>{labels[k]}</label>
   {/each}
  </div>
  <div class="kit">
   <label>Stropai motorui, vnt.<input type="number" required min="0" step="1" max="10000" value={rig.slingsPerMotor} on:keydown={enter} on:change={e=>number('slingsPerMotor',e.currentTarget)}/></label>
   <label>Stropo ilgis, m<input type="number" required min="0.001" max="10000" step="any" value={rig.slingLength} on:keydown={enter} on:change={e=>number('slingLength',e.currentTarget)}/></label>
   <label>Šekeliai motorui, vnt.<input type="number" required min="0" step="1" max="10000" value={rig.shacklesPerMotor} on:keydown={enter} on:change={e=>number('shacklesPerMotor',e.currentTarget)}/></label>
  </div>
 </details>
</section>
<style>
 .rig{border:1px solid #354555;background:#18222c;border-radius:10px;padding:12px 16px}
 .top,.checks,.motors{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 .top{margin-bottom:10px}
 .link{color:var(--accent);background:none;padding:3px}
 .remove{margin-left:auto;color:#f2ada9}
 small,.fields,.assignment,.kit{font-size:.8rem;color:#bacbdb}
 .fields,.assignment,.kit{display:grid;align-items:end;grid-template-columns:1.05fr 1.65fr 1fr minmax(9rem,1fr);gap:10px}
 .assignment{grid-template-columns:1.45fr 1fr}.kit{grid-template-columns:repeat(3,1fr)}
 input:not([type=checkbox]),select,.motors{margin-top:5px;height:2.4rem;font-size:.88rem}
 .motors{flex-wrap:nowrap;gap:4px}.motors button{height:100%;width:2.3rem;font-size:1.2rem}
 .motors input[type=number]{margin:0;text-align:center;padding:0 3px}
 .drawing{border:1px solid #2c4353;background:#101922;padding:10px 18px 14px;border-radius:7px;margin:14px 0}
 .hoists{height:32px;display:flex;justify-content:space-around;color:#99aec2;font-size:.77rem}
 .hoists i{width:2px;background:#95c0cd;position:relative}
 .hoists i::before{content:'';position:absolute;top:3px;left:-5px;width:10px;height:12px;border:1px solid #97cbdc;border-radius:2px;background:#31596b}
 .beam{height:13px;border-block:2px solid #b1c8d6;background:linear-gradient(45deg,transparent 46%,#92b4c6 47% 54%,transparent 55%) left/18px 100%,linear-gradient(-45deg,transparent 46%,#92b4c6 47% 54%,transparent 55%) left/18px 100%}
 details{margin-top:12px}summary{cursor:pointer;color:var(--accent);font-size:.82rem;padding:5px 0}
 details small{display:block;margin:10px 0}
 .checks{margin-bottom:12px;gap:5px 18px}.checks label{display:flex;align-items:center;font-size:.82rem;gap:5px}
 @container (max-width:660px){.fields{grid-template-columns:1fr 1fr}.assignment{grid-template-columns:1fr}.drawing{padding-inline:9px}}
 @container (max-width:440px){.kit,.fields{grid-template-columns:1fr}.rig{padding-inline:10px}}
</style>

<script lang="ts">
 import type {VwxRing} from './vwx-screens';
 export let ring:VwxRing;
 export let column:number;
 export let name:string;
 export let locked:boolean;
 export let onpick:(column:number)=>void;

 const metres=new Intl.NumberFormat('lt-LT',{maximumFractionDigits:3});
 function plan(outline:VwxRing['outline']){
  const xs=outline.map(p=>p[0]),ys=outline.map(p=>p[1]);
  const x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  const scale=84/Math.max(1,x1-x0,y1-y0);
  return outline.map(([x,y])=>({x:50+(x-(x0+x1)/2)*scale,y:50-(y-(y0+y1)/2)*scale}));
 }
 $: points=plan(ring.outline);
 $: joints=ring.seams.map(({column,point},i)=>({
  column,...points[column],label:(i+1)+' · X '+metres.format(point[0]/1000)+' m · Y '+metres.format(point[1]/1000)+' m'
 }));
 $: index=Math.max(0,joints.findIndex(s=>s.column===column));
 $: start=joints[index];
 $: next=points[(start.column+1)%points.length];
 function step(delta:number){
  onpick(joints[(index+delta+joints.length)%joints.length].column);
 }
</script>

<div class="ring">
 <div class="plan" role="group" aria-label={name+' · žiedo planas iš viršaus'}>
  <svg viewBox="0 0 100 100" aria-hidden="true">
   <polygon points={points.map(p=>p.x+','+p.y).join(' ')} fill="none" stroke="#688499" stroke-width="1.5"/>
   <line x1={start.x} y1={start.y} x2={next.x} y2={next.y} stroke="#53e5cb" stroke-width="3" stroke-linecap="round"/>
  </svg>
  {#each joints as joint (joint.column)}
   <button type="button" class="joint" class:current={joint.column===start.column}
    style:left={joint.x+'%'} style:top={joint.y+'%'} tabindex="-1" disabled={locked}
    aria-label={'Sandūra '+joint.label} aria-pressed={joint.column===start.column}
    title={'Sandūra '+joint.label} on:click={()=>onpick(joint.column)}></button>
  {/each}
 </div>
 <div class="settings">
  <strong>360° žiedas · vaizdas iš viršaus</strong>
  <span>Išklotinės pradžia · sandūra {index+1} iš {joints.length}</span>
  {#if locked}
   <small>{start.label}</small>
  {:else}
   <div class="controls">
    <button type="button" aria-label="Ankstesnė sandūra" disabled={joints.length<2} on:click={()=>step(-1)}>‹</button>
    <select aria-label={name+' · išklotinės pradžia'} value={start.column} on:change={e=>onpick(Number(e.currentTarget.value))}>
     {#each joints as joint}<option value={joint.column}>{joint.label}</option>{/each}
    </select>
    <button type="button" aria-label="Kita sandūra" disabled={joints.length<2} on:click={()=>step(1)}>›</button>
   </div>
   <small>Pradžią galite pasirinkti ir plane. Rodomos tik visoms eilėms tinkamos sandūros.</small>
  {/if}
  <small>Žiedas išskleidžiamas prieš laikrodžio rodyklę.</small>
 </div>
</div>

<style>
 .ring{display:flex;flex-wrap:wrap;align-items:center;gap:.8rem;padding:.75rem;max-width:36rem;border:1px solid var(--line,#334150);border-radius:.6rem;background:#101e2b;color:#e5eef8}
 .plan{position:relative;width:min(12rem,100%);aspect-ratio:1;margin:auto}
 svg{width:100%;height:100%;display:block}
 .plan .joint{position:absolute;transform:translate(-50%,-50%);border:0;padding:0;width:12px;height:12px;min-height:0;min-width:0;background:transparent;box-shadow:none;display:grid;place-items:center;cursor:pointer;opacity:1}
 .joint::after{content:'';width:5px;height:5px;background:#a4bed3;border:1px solid #101e2b;border-radius:50%}
 .joint:enabled:hover::after,.joint:focus-visible::after{background:white;width:9px;height:9px}
 .plan .current::after{background:#53e5cb;width:10px;height:10px;box-shadow:0 0 0 2px #53e5cb55}
 .plan .joint:disabled{cursor:default}
 .settings{display:grid;gap:.4rem;flex:1 1 17rem;min-width:0;font-size:.85rem}
 .settings span,.settings small{color:#bdd0df}.settings small{font-size:.77rem;line-height:1.45}
 .controls{display:grid;grid-template-columns:2rem minmax(0,1fr) 2rem;gap:.3rem}
 .controls button,.controls select{min-width:0;width:100%;padding:.4rem;border:1px solid #405669;border-radius:.35rem;background:#1a2d3e;color:#eff8ff;cursor:pointer;font-size:.8rem}
 .controls button{font-size:1.2rem;line-height:1}.controls button:enabled:hover{border-color:#53e5cb}
</style>

<script lang="ts">
 import {solveBridle,type Bridle} from './bridle';
 export let value:Bridle;
 export let onchange:(value:Bridle)=>void;
 const fields:{key:keyof Bridle;label:string}[]=[
  {key:'span',label:'Horizontalus tarpas A–B, m'},{key:'offset',label:'Nuo A iki krovinio horizontaliai, m'},
  {key:'leftHeight',label:'A aukštis virš jungties, m'},{key:'rightHeight',label:'B aukštis virš jungties, m'},
  {key:'mass',label:'Bendra pakabinta masė, kg'}];
 function change(key:keyof Bridle,input:HTMLInputElement){
  const next={...value};
  if(Number.isFinite(input.valueAsNumber))next[key]=input.valueAsNumber;else delete next[key];
  onchange(next);
 }
 const format=new Intl.NumberFormat('lt-LT',{maximumFractionDigits:3});
 $: result=solveBridle(value);
 $: scale=Math.min(510/(value.span||1),210/Math.max(value.leftHeight||1,value.rightHeight||1));
</script>
<section class="bridle">
 <div class="fields">{#each fields as field}<label>{field.label}<input type="number" step="any" min="0" value={value[field.key]??''} on:input={e=>change(field.key,e.currentTarget)}/></label>{/each}</div>
 {#if result}
  {@const ax=300-(value.span??0)*scale/2}
  {@const bx=600-ax}
  {@const cx=ax+(value.offset??0)*scale}
  {@const ay=245-(value.leftHeight??0)*scale}
  {@const by=245-(value.rightHeight??0)*scale}
 <svg viewBox="0 0 600 290" role="img" aria-label="Dviejų šakų pakabinimo schema iš priekio">
  <path d={'M'+ax+' '+ay+' L'+cx+' 245 L'+bx+' '+by} fill="none" stroke="#65ddcc" stroke-width="3"/>
  {#each [[ax,ay],[bx,by],[cx,245]] as [x,y],i}<circle cx={x} cy={y} r="5" fill="white"/><text x={x} y={y+(i===2?25:-12)}>{['A','B','Jungtis'][i]}</text>{/each}
 </svg>
 <table><thead><tr><th>Šaka</th><th>Ilgis tarp jungčių</th><th>Kampas nuo vertikalės</th><th>Tempimas</th><th>Vertikali jėga</th></tr></thead>
 <tbody>{#each [result.left,result.right] as leg,i}<tr><th>{i===0?'A':'B'}</th><td>{format.format(leg.length)} m</td><td>{format.format(leg.angle)}°</td><td>{leg.tension===undefined?'—':format.format(leg.tension)+' kN'}</td><td>{leg.vertical===undefined?'—':format.format(leg.vertical)+' kN'}</td></tr>{/each}</tbody></table>
 <p>Kampas tarp šakų <strong>{format.format(result.angle)}°</strong>{#if result.horizontal!==undefined} · Horizontali jėga kiekvienai atramai <strong>{format.format(result.horizontal)} kN</strong>{:else} · Jėgoms apskaičiuoti įveskite teigiamą masę.{/if}</p>
 {:else}<p>Įveskite tarpą ir abiejų tvirtinimo taškų aukščius virš apatinės jungties. Jungties projekcija turi būti tarp A ir B.</p>{/if}
 <small>Preliminarus statinis 2D skaičiavimas. Ilgiai matuojami tarp jungčių centrų. Stropų apjuosimą, jungiamąsias dalis, dinamines apkrovas ir leistinas stogo taškų apkrovas prieš montavimą turi patikrinti už kabinimą atsakingas specialistas.</small>
</section>
<style>
 .bridle{display:grid;gap:1rem;overflow:auto}.fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:.8rem}
 label{display:grid;gap:.3rem}svg{width:100%;max-height:320px;background:#171d26;border-radius:8px}text{text-anchor:middle;fill:#edf4fc;font-size:14px}
 th,td{text-align:left;padding:.55rem;border-bottom:1px solid #384555}p{margin:0}
</style>

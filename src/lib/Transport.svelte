<script lang="ts">
 import {caseKey,type CaseRules} from './case-needs';
 export let rules:CaseRules,onsize:(key:string,n:number|null)=>void;
 import Transport3D from './Transport3D.svelte';
 export let onexport:(opener:HTMLButtonElement)=>void;
 export let exportLevel:number|'all'='all';
 let three=true;
 export let onsplit:(current:Plan,next:Plan)=>void;
 import {isScreenCase,newLine,splitRemainder,vehicles,totals,validBox,validPlan,type Line,pack,fits,supports,type Box,type Plan,type Place} from './transport';
 export let boxes:Box[],plan:Plan,onchange:(p:Plan,record?:boolean)=>void;
 let choice=0,qty=1,level=1,selected='',notice='',svg:SVGSVGElement;
 let editingQty=false;
 let drag:{p:Place;dx:number;dy:number}|null=null,preview:Place|null=null;
 const f=(n:number)=>n.toLocaleString('lt-LT',{maximumFractionDigits:2});
 $: vehicle=vehicles[plan.vehicle];
 $: result=pack(plan);
 $: levels=Math.max(1,...result.placed.map(p=>p.level));
 $: if(level>levels)level=1;
 $: exportLevel=three?'all':level;
 $: stats=totals(plan,result.placed);
 $: count=plan.lines.reduce((a,b)=>a+b.qty,0);
 function settings(changes:Partial<Plan>,record=true){
  selected='';notice='';onchange({...plan,...changes,positions:undefined},record);
 }
 function patch(i:number,changes:Partial<Line>){
  update(plan.lines.map((b,j)=>i===j?{...b,...changes}:b));
 }
 $: active=result.placed.find(b=>b.key===selected&&b.level===level);
 function update(lines:Plan['lines'],vehicle=plan.vehicle,record=true){
  if(lines.reduce((a,b)=>a+b.qty,0)>500||lines.some(b=>b.qty>250)){notice='Vienam tipui galima pasirinkti iki 250 vnt., planui – iki 500 vnt.';return false;}
  if(!validPlan({vehicle,lines})){notice='Patikrinkite matmenis, kiekį ir aukštų skaičių.';return false;}
  settings({vehicle,lines,order:plan.order??'compact'},record);
  return true;
 }
 function quantity(i:number,el:HTMLInputElement){
  const qty=el.valueAsNumber;
  if(!el.value)return;
  if(!el.validity.valid){notice='Dėžių kiekis turi būti nuo 1 iki 250.';return;}
  if(qty===plan.lines[i].qty){notice='';return;}
  // Update the fleet on each valid keystroke, with one undo step per edit.
  const lines=plan.lines.map((line,j)=>i===j?{...line,qty}:line);
  if(update(lines,plan.vehicle,!editingQty))editingQty=true;
 }
 let customName='',lengthCm=120,widthCm=60,heightCm=75,mass:number|undefined,units=1;
 function customBox(){
  const box={name:customName.trim(),l:lengthCm,w:widthCm,h:heightCm,kg:mass??null};
  if(!validBox(box)||!Number.isInteger(units)||units<1||units>250){
   notice='Įrašykite pavadinimą, matmenis (1–2000 cm) ir kiekį (1–250). Nežinomą svorį palikite tuščią.';return;
  }
  update([...plan.lines,newLine(box,units)]);
 }
 function example(){
  if(plan.lines.length)return;
  settings({vehicle:vehicles.findIndex(v=>v[0]==='Standard semitrailer 33 EP'),order:'compact',limitWeight:true,
   lines:[{name:'TRANSPARENT 1x0.5',l:110,w:64,h:74,kg:85,qty:120,stack:true,maxLevel:3,rotate:true}]});
 }
 function add(){
  if(!boxes[choice]||!Number.isInteger(qty)||qty<1)return;
  const box=boxes[choice],lines=[...plan.lines],i=lines.findIndex(b=>b.name===box.name&&b.l===box.l&&b.w===box.w&&b.h===box.h&&b.kg===box.kg);
  if(i<0)lines.push(newLine(box,qty));else lines[i]={...lines[i],qty:lines[i].qty+qty};
  update(lines);
 }
 function move(p:Place){
  const others=result.placed.filter(b=>b.key!==p.key);
  if(!fits(p,others,plan)||others.some(b=>active&&supports(active,b)&&!supports(p,b))){notice='Šioje vietoje krovinys netelpa arba prarastų atramą.';return;}
  onchange({...plan,positions:result.placed.map(b=>b.key===p.key?p:b)});notice='';
 }
 function point(e:PointerEvent){const m=svg.getScreenCTM();return new DOMPoint(e.clientX,e.clientY).matrixTransform(m?.inverse());}
 function start(e:PointerEvent,p:Place){selected=p.key;const pos=point(e);drag={p,dx:pos.x-p.x,dy:pos.y-p.y};svg.setPointerCapture(e.pointerId);}
 function motion(e:PointerEvent){if(!drag)return;const pos=point(e);preview={...drag.p,x:Math.round(pos.x-drag.dx),y:Math.round(pos.y-drag.dy)};}
 function end(){if(preview)move(preview);drag=null;preview=null;}
</script>
<div class="transport">
 <div class="row"><label>Transportas<select value={plan.vehicle} on:change={e=>update(plan.lines,+e.currentTarget.value)}><optgroup label="Pagrindiniai">
 <option value={6}>8,20 m · {vehicles[6][0]}</option>
 <option value={9}>13,60 m · {vehicles[9][0]}</option>
 </optgroup><optgroup label="Kiti kėbulai">
 {#each vehicles as v,i}{#if i!==6&&i!==9}<option value={i}>{v[0]} · {f(v[1]/100)} m</option>{/if}{/each}
 </optgroup></select></label><span>{vehicle[1]} × {vehicle[2]} × {vehicle[3]} cm · {f(vehicle[4])} kg</span>
  <label class="check"><input type="checkbox" checked={!!plan.limitWeight} on:change={e=>settings({limitWeight:e.currentTarget.checked})}> Riboti pagal žinomą svorį</label>
 </div>
 <div class="row"><label>Dėžė<select bind:value={choice}>{#each boxes as b,i}<option value={i}>{b.name} · {b.l} × {b.w} × {b.h} cm · {b.kg===null?'svoris nežinomas':f(b.kg)+' kg'}</option>{/each}</select></label><label>Kiekis<input type="number" min="1" max="250" bind:value={qty}></label><button disabled={!boxes.length} on:click={add}>＋ Pridėti</button></div>
 <details><summary>Dėžių katalogas ({boxes.length})</summary>
 <div class="catalog"><table><thead><tr><th>Dėžė</th><th>Ilgis × plotis × aukštis, cm</th><th>kg / vnt.</th><th>Modulių dėžėje</th></tr></thead>
 <tbody>{#each boxes as b,i}<tr><td><button on:click={()=>choice=i} aria-pressed={i===choice}>{b.name}</button></td><td>{b.l} × {b.w} × {b.h}</td><td class:warn={b.kg===null}>{b.kg===null?'Nežinoma':f(b.kg)}</td><td><input aria-label={b.name+' – modulių dėžėje'} type="number" min="1" max="10000" value={rules.sizes[caseKey(b)]??''} placeholder="—" on:change={e=>{
 const el=e.currentTarget;if(el.validity.valid)onsize(caseKey(b),el.value?el.valueAsNumber:null);else el.value=String(rules.sizes[caseKey(b)]??'');
 }}/></td></tr>{/each}</tbody></table></div>
 </details>
 {#if !count}<div class="row"><button on:click={example}>Išbandyti su 120 „Transparent“ dėžių</button><small>„Standard“ · 3 aukštai · 10 200 kg</small></div>{/if}
 <details>
  <summary>Pridėti atskirą dėžę tik šiam projektui</summary>
  <div class="row">
   <label>Pavadinimas<input maxlength="120" bind:value={customName}></label>
   <label>Ilgis, cm<input type="number" step="any" min="1" bind:value={lengthCm}></label>
   <label>Plotis, cm<input type="number" step="any" min="1" bind:value={widthCm}></label>
   <label>Aukštis, cm<input type="number" step="any" min="1" bind:value={heightCm}></label>
   <label>Vieneto kg<input type="number" step="any" min="0" placeholder="—" bind:value={mass}></label>
   <label>Vnt.<input type="number" min="1" max="250" bind:value={units}></label>
   <button on:click={customBox}>Pridėti į planą</button>
  </div>
 </details>
 {#if plan.lines.length}
  <div class="cargo" role="group" aria-label="Transporto dėžės">
   {#each plan.lines as line,i}
    <div class="line">
     <strong><i style:background={'hsl('+((i*59+170)%360)+' 45% 45%)'}></i>{line.name}
      <small>{line.l} × {line.w} × {line.h} cm · {line.kg===null?'Svoris nežinomas':f(line.kg)+' kg'}</small>
     </strong>
     <label>Vnt. <input aria-label={line.name+' – dėžių kiekis'} type="number" min="1" max="250" step="1" inputmode="numeric"
      value={line.qty} on:input={e=>quantity(i,e.currentTarget)}
      on:keydown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}
      on:blur={e=>{editingQty=false;e.currentTarget.value=String(line.qty);}}/></label>
     <label><input type="checkbox" checked={line.stack} on:change={e=>patch(i,{stack:e.currentTarget.checked})}> Galima krauti ant viršaus</label>
     <label><input type="checkbox" checked={line.rotate!==false} on:change={e=>patch(i,{rotate:e.currentTarget.checked})}> Sukti 90°</label>
     <label>Iki aukšto <input aria-label={line.name+' – aukščiausias leidžiamas sluoksnis'} type="number" placeholder="Auto" min="1" max={isScreenCase(line)?3:500} value={line.maxLevel??''} on:change={e=>{
      const el=e.currentTarget;
      if(el.validity.valid)patch(i,{maxLevel:el.value?el.valueAsNumber:isScreenCase(line)?3:undefined});
      else el.value=String(line.maxLevel??'');
     }}/></label>
     <button aria-label={'Pašalinti '+line.name} on:click={()=>update(plan.lines.filter((_,j)=>j!==i))}>×</button>
     {#if result.overweight[i]}<b class="warn">Dėl svorio nepakrauta {result.overweight[i]} vnt.</b>{/if}
     {#if result.missed[i]}<b class="warn">Netilpo {result.missed[i]} vnt.</b>{/if}
    </div>
   {/each}
   {#if plan.lines.some(isScreenCase)}<small>Ekranų dėžes galima krauti iki 3 aukštų, jei pakanka kėbulo aukščio.</small>{/if}
  </div>
 {/if}
 {#if notice}<small class="warn" role="status">{notice}</small>{/if}
 {#if plan.positions}<small>Pakeitus transportą, sąrašą ar taisykles, dėžės bus išdėstytos iš naujo.</small>{/if}
 <div class="facts" aria-live="polite">
  <b class:warn={result.placed.length<count}>Pakrauta {result.placed.length} / {count}</b>
  <b>Užimta {f(stats.used)} m</b><b>Laisva gale {f(stats.free)} m</b>
  <b class:warn={stats.kg>stats.capacity||stats.unknown>0}>Žinomas svoris {f(stats.kg)} / {f(stats.capacity)} kg</b>
  <b>Tūris {f(stats.volume)} / {f(stats.totalVolume)} m³</b><b>Laisvos grindys {f(stats.freeFloor)} m²</b>
  <div class="meter" aria-hidden="true"><div style:width={100*stats.used*100/vehicle[1]+'%'}></div></div>
 </div>
 {#if result.placed.length<count}
  <div class="row"><button on:click={()=>{
   if(!plan.positions||confirm('Perkėlus likutį, šio sunkvežimio dėžės bus išdėstytos iš naujo. Tęsti?'))onsplit(...splitRemainder(plan,result));
  }}>Perkelti nepakrautas dėžes į naują transportą ({count-result.placed.length})</button></div>
 {/if}
 {#if stats.unknown}<strong class="warn">Nežinomas {stats.unknown} pakrautų dėžių svoris. Bendro svorio patikrinti negalima.</strong>{/if}
 {#if stats.kg>stats.capacity}<strong class="warn">Keliamoji galia viršyta {f(stats.kg-stats.capacity)} kg.</strong>{/if}
 <div class="row"><button aria-pressed={three} on:click={()=>three=true}>3D</button><button aria-pressed={!three} on:click={()=>three=false}>2D</button>{#if !three}<label>Sluoksnis<select bind:value={level}>{#each Array(levels) as _,i}<option value={i+1}>{i+1}</option>{/each}</select></label>{/if}<button disabled={!active||plan.lines[active.line].rotate===false} on:click={()=>active&&move({...active,l:active.w,w:active.l})}>Pasukti 90°</button><button disabled={!count} on:click={()=>settings({order:'compact'})}>Išdėstyti automatiškai</button>
  <button type="button" aria-haspopup="dialog" disabled={!count} on:click={e=>onexport(e.currentTarget)}>Eksportuoti 2D planą</button></div>
 {#if three}
 <Transport3D {plan} placed={result.placed} {selected} onselect={b=>{selected=b.key;level=b.level;}} onmove={move}/>
 {#if active}<small>{plan.lines[active.line].name} · {active.l} × {active.w} × {active.h} cm · {active.level} sluoksnis</small>{/if}
 {:else}
 <svg bind:this={svg} viewBox={'-2 -2 '+(vehicle[1]+4)+' '+(vehicle[2]+4)} role="img" aria-label="Transporto pakrovimo planas iš viršaus" on:pointermove={motion} on:pointerup={end} on:pointercancel={()=>{drag=null;preview=null;}}>
 <rect width={vehicle[1]} height={vehicle[2]} fill="#15202b" stroke="#81a1b6" stroke-width="2"/>
 {#each result.placed.filter(b=>b.level===level) as box}
 {@const b=preview?.key===box.key?preview:box}
 <g role="img" aria-label={plan.lines[b.line].name} on:pointerdown={e=>start(e,box)}>
 <title>{plan.lines[b.line].name} · {b.l} × {b.w} cm</title>
 <rect x={b.x+0.5} y={b.y+0.5} width={b.l-1} height={b.w-1} fill={'hsl('+((b.line*59+170)%360)+' 45% 30%)'} stroke={b.key===selected?'white':'#96b1c0'} stroke-width={b.key===selected?2:1}/>
 <text x={b.x+b.l/2} y={b.y+b.w/2} text-anchor="middle" dominant-baseline="central" font-size={Math.min(13,b.l/(plan.lines[b.line].name.length*.65))} fill="white">{plan.lines[b.line].name}</text></g>
 {/each}</svg>{/if}
</div>
<style>
.transport{display:grid;grid-template-columns:minmax(0,1fr);gap:1rem}.row,.line,.facts{display:flex;align-items:center;flex-wrap:wrap;gap:1rem}.line,.facts{padding:.7rem;background:#1c2935;border-radius:.4rem}.row label,details label{display:grid;gap:.3rem}.row{align-items:end}.transport input[type=number]{width:5rem}.transport select,.transport button,.transport input{background:#15202b;color:inherit;padding:.5rem;border:1px solid #496071;border-radius:.3rem}.transport button[aria-pressed=true]{border-color:#5ed9c8;color:#75e0d2}.transport button:disabled{opacity:.45}.transport svg{width:100%;touch-action:none}.transport g{cursor:grab}.warn{color:#ffbd76}summary{cursor:pointer}

 .row label.check,.line label{display:flex;align-items:center;gap:.45rem}
 .row label.check{padding:.5rem 0}
 .cargo{display:grid;gap:.45rem}
 .cargo small{color:#b1c8d6}
 .line strong{min-width:min(100%,14rem);overflow-wrap:anywhere}
 .line button{margin-left:auto;width:2rem;height:2rem;font-size:1.1rem}
 .line button:hover{border-color:#f6aa9d;color:#f6aa9d}
 .line input:invalid{border-color:#ffbd76}
 @media(max-width:750px){
  .line{gap:.65rem 1rem}
  .line strong{flex:1 1 11rem;min-width:0}
  .line label:nth-of-type(3){margin-right:auto}
 }
 .meter{width:100%;height:6px;border-radius:4px;background:#405465;overflow:hidden}
 .meter div{height:100%;background:#56d5bf}
 .line i{display:inline-block;width:.7rem;height:.7rem;border-radius:50%;margin-right:.5rem}
 .line small{display:block;color:#b1c8d6;font-weight:400}
 .row label,.transport select{min-width:0;max-width:100%}
.catalog{overflow:auto;max-height:22rem;margin-top:.65rem}
 .catalog table{width:100%;text-align:left;border-collapse:collapse}
 .catalog th,.catalog td{padding:.35rem .6rem;border-bottom:1px solid #35495a}
 .catalog th{position:sticky;top:0;background:#1c2935}
 .catalog td:last-child,.catalog th:last-child{text-align:right}
</style>

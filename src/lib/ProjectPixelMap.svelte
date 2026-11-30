<script lang="ts">
 import type {Project,Screen} from './project.ts';
 import {defaultMap,outputLayout,outputIssues,sceneLayout,validMapSize,type MapItem,type MapSettings,type MapPosition} from './map-layout.ts';
 import {paintMap,exportMap,type MapView,type PixelMapFormat} from './pixel-map.ts';
 export let project:Project;
 export let selected:string;
 export let onselect:(id:string)=>void;
 export let onchange:(next:Project)=>void;
 export let download:(blob:Blob,name:string)=>void;
 let view:MapView='output',busy=false,error='';
 let canvas:HTMLCanvasElement,frame:HTMLDivElement;
 let drag:{id:string;pointer:number;sx:number;sy:number;dx:number;dy:number;items:MapItem[];scale:number;snapshot:Project}|null=null;
 $: settings=project.pixelMap??defaultMap;
 $: packed=outputLayout(project.screens,settings);
 $: picked=packed.find(p=>p.screen.id===selected)??packed[0];
 $: page=picked?.output??1;
 $: pages=[...new Set(packed.map(p=>p.output))].sort((a,b)=>a-b);
 $: scene=sceneLayout(project.screens,settings);
 $: items=view==='scene'?scene.items:packed.filter(p=>p.output===page);
 $: visible=drag&&drag.snapshot===project?drag.items.map(p=>p.screen.id===drag?.id?{...p,x:p.x+drag.dx,y:p.y+drag.dy}:p):items;
 $: issues=view==='output'?outputIssues(visible,settings):[];
 $: if(canvas)preview(canvas,visible,settings,view,project.name);
 function preview(el:HTMLCanvasElement,entries:MapItem[],size:MapSettings,mode:MapView,name:string){
  const k=Math.min(1,1800/size.width,1250/size.height);
  el.width=Math.max(1,Math.round(size.width*k));el.height=Math.max(1,Math.round(size.height*k));
  const ctx=el.getContext('2d');if(!ctx)return;
  ctx.scale(el.width/size.width,el.height/size.height);paintMap(ctx,entries,size,mode,name);
 }
 function editSettings(patch:Partial<MapSettings>){
  error='';drag=null;onchange({...project,pixelMap:{...settings,...patch}});
 }
 function dimension(key:'width'|'height',input:HTMLInputElement){
  const next={...settings,[key]:input.valueAsNumber};
  if(!validMapSize(next.width,next.height)){input.value=String(settings[key]);error='Išvesties matmuo turi būti 1–16 384 px, bendras plotas – iki 64 Mpix.';return;}
  editSettings(next);
 }
 function editScreens(fn:(s:Screen)=>Screen){
  error='';onchange({...project,screens:project.screens.map(fn)});
 }
 function placeOutput(id:string,patch:Partial<MapPosition>){
  const byId=new Map(packed.map(p=>[p.screen.id,p]));
  editScreens(s=>{
   const p=byId.get(s.id)!;
   return {...s,pixelMap:{...s.pixelMap,position:{output:p.output,x:p.x,y:p.y,...(s.id===id?patch:{})}}};
  });
 }
 function autoArrange(){
  editScreens(s=>({...s,pixelMap:s.pixelMap?.color?{color:s.pixelMap.color}:undefined}));
 }
 function placeScene(id:string,x:number,y:number){
  editScreens(s=>s.id===id?{...s,x:Math.round(x*1000)/1000,y:Math.round(y*1000)/1000}:s);
 }
 function coordinate(key:'x'|'y',input:HTMLInputElement){
  if(!picked)return;
  const n=input.valueAsNumber,source=view==='output'?picked:picked.screen;
  const valid=view==='output'?Number.isInteger(n)&&n>=0&&n<=16384:Number.isFinite(n)&&Math.abs(n)<=1000;
  if(!valid){input.value=String(source[key]);error=view==='output'?'Įveskite sveiką koordinatę nuo 0 iki 16 384 px.':'Įveskite koordinatę nuo −1 000 iki 1 000 m.';return;}
  if(n===source[key])return;
  if(view==='output')placeOutput(picked.screen.id,{[key]:n});
  else placeScene(picked.screen.id,key==='x'?n:source.x,key==='y'?n:source.y);
 }
 function start(e:PointerEvent,p:MapItem){
  if(e.button!==0||drag)return;
  onselect(p.screen.id);
  drag={id:p.screen.id,pointer:e.pointerId,sx:e.clientX,sy:e.clientY,dx:0,dy:0,items,scale:scene.scale,snapshot:project};
  frame.setPointerCapture(e.pointerId);
 }
 function move(e:PointerEvent){
  if(!drag||e.pointerId!==drag.pointer)return;
  if(project!==drag.snapshot){drag=null;return;}
  const rect=frame.getBoundingClientRect(),p=drag.items.find(p=>p.screen.id===drag!.id)!;
  let dx=(e.clientX-drag.sx)*settings.width/rect.width,dy=(e.clientY-drag.sy)*settings.height/rect.height;
  if(view==='output'){
   dx=Math.round(Math.max(-p.x,Math.min(dx,Math.max(0,settings.width-p.width)-p.x)));
   dy=Math.round(Math.max(-p.y,Math.min(dy,Math.max(0,settings.height-p.height)-p.y)));
  }
  drag={...drag,dx,dy};
 }
 function finish(e:PointerEvent){
  if(!drag||e.pointerId!==drag.pointer)return;
  const d=drag;drag=null;
  if(e.type!=='pointerup'||project!==d.snapshot||(!d.dx&&!d.dy))return;
  const p=d.items.find(p=>p.screen.id===d.id)!;
  if(view==='output')placeOutput(d.id,{x:p.x+d.dx,y:p.y+d.dy});
  else placeScene(d.id,Math.max(-1000,Math.min(1000,p.screen.x+d.dx/d.scale)),Math.max(-1000,Math.min(1000,p.screen.y+d.dy/d.scale)));
 }
 async function save(format:PixelMapFormat){
  if(busy||issues.length||drag||!items.length)return;
  busy=true;error='';
  try{
   const suffix=view==='output'?'OUT-'+page:'scenine-kompozicija';
   const file=await exportMap(items,settings,view,project.name,project.name+'-'+suffix,format);
   download(file.blob,file.filename);
  }catch(e){error=e instanceof Error?e.message:'Nepavyko eksportuoti vaizdo.';}
  finally{busy=false;}
 }
</script>

<section class="mapper" aria-label="Projekto pikselių žemėlapis">
 <div class="top">
  <div class="switch" role="group" aria-label="Žemėlapio vaizdas">
   <button class:active={view==='output'} aria-pressed={view==='output'} on:click={()=>{view='output';error='';drag=null;}}>Output Map</button>
   <button class:active={view==='scene'} aria-pressed={view==='scene'} on:click={()=>{view='scene';error='';drag=null;}}>Sceninė kompozicija</button>
  </div>
  <div class="exports">
   <button disabled={busy||!!issues.length||!!drag} on:click={()=>save('png')}>Atsisiųsti PNG</button>
   <button disabled={busy||!!issues.length||!!drag} on:click={()=>save('jpg')}>Atsisiųsti JPG</button>
  </div>
 </div>
 <div class="settings">
  <label>Eksporto raiška<select aria-label="Eksporto raiška" value={settings.width+'x'+settings.height} on:change={e=>{const [width,height]=e.currentTarget.value.split('x').map(Number);editSettings({width,height});}}>
   {#each [[1920,1080],[3840,2160],[4096,2160]] as preset}
    <option value={preset.join('x')}>{preset.join(' × ')}</option>
   {/each}
   {#if !['1920x1080','3840x2160','4096x2160'].includes(settings.width+'x'+settings.height)}
    <option value={settings.width+'x'+settings.height}>Pasirinktinė</option>
   {/if}
  </select></label>
  <label>Plotis, px<input type="number" min="1" max="16384" value={settings.width} on:change={e=>dimension('width',e.currentTarget)}/></label>
  <span class="times" aria-hidden="true">×</span>
  <label>Aukštis, px<input type="number" min="1" max="16384" value={settings.height} on:change={e=>dimension('height',e.currentTarget)}/></label>
  {#if view==='output'}
   <label>Raštas<select value={settings.style} on:change={e=>editSettings({style:e.currentTarget.value==='technical'?'technical':'test'})}>
    <option value="test">Testinis raštas</option><option value="technical">Techninis tinklelis</option>
   </select></label>
   <button class="arrange" on:click={autoArrange}>Automatiškai išdėstyti</button>
  {/if}
 </div>
 {#if view==='output' && pages.length>1}
  <div class="pages" role="group" aria-label="Išvestys">{#each pages as out}
   <button class:active={out===page} aria-pressed={out===page} on:click={()=>onselect(packed.find(p=>p.output===out)!.screen.id)}>OUT {out}</button>
  {/each}</div>
 {/if}
 <div class="preview">
  <div class="art" bind:this={frame} style={`--aspect:${settings.width}/${settings.height};width:min(100%, ${68*settings.width/settings.height}vh)`}
   role="group" aria-label="Ekranų išdėstymas" on:pointermove={move} on:pointerup={finish} on:pointercancel={finish} on:lostpointercapture={finish}>
   <canvas bind:this={canvas} aria-label={view==='output'?'Išvesties pikselių žemėlapis':'Sceninė kompozicija'}></canvas>
   {#each visible as p (p.screen.id)}
    <button class="hit" class:current={p.screen.id===picked?.screen.id}
     style={`left:${100*p.x/settings.width}%;top:${100*p.y/settings.height}%;width:${100*p.width/settings.width}%;height:${100*p.height/settings.height}%`}
     aria-label={'Pasirinkti ekraną '+p.screen.name} on:pointerdown={e=>start(e,p)} on:click={()=>onselect(p.screen.id)}></button>
   {/each}
  </div>
 </div>
 <p class="caption"><strong>{view==='output'?'OUT '+page:'Scena'}</strong>{settings.width} × {settings.height} px <span>{view==='output'?'1:1 pikselių išdėstymas':'Vienodas fizinis mastelis'}</span></p>
 {#if picked}
  <div class="selection">
   <label>Ekranas<select value={picked.screen.id} on:change={e=>onselect(e.currentTarget.value)}>
    {#each project.screens as s}<option value={s.id}>{s.name}</option>{/each}
   </select></label>
   <label>Spalva<input type="color" value={picked.color} on:change={e=>{const color=e.currentTarget.value;editScreens(s=>s.id===picked.screen.id?{...s,pixelMap:{...s.pixelMap,color}}:s);}}/></label>
   {#if view==='output'}<label>Išvestis<select value={page} on:change={e=>placeOutput(picked.screen.id,{output:+e.currentTarget.value,x:0,y:0})}>
    {#each pages as out}<option value={out}>OUT {out}</option>{/each}
    {#if pages.length<50}{@const free=Array.from({length:50},(_,i)=>i+1).find(n=>!pages.includes(n))}<option value={free}>Nauja · OUT {free}</option>{/if}
   </select></label>{/if}
   {#each ['x','y'] as key}
    {@const axis=key as 'x'|'y'}
    <label>{key.toUpperCase()}, {view==='output'?'px':'m'}<input type="number" step={view==='output'?1:0.001} value={view==='output'?picked[axis]:picked.screen[axis]} on:change={e=>coordinate(axis,e.currentTarget)}/></label>
   {/each}
  </div>
 {/if}
 {#if issues.length}<div class="problem" role="alert">{#each issues as issue}<p>{issue}</p>{/each}</div>{/if}
 {#if error}<p class="problem" role="alert">{error}</p>{/if}
</section>
<style>
 .mapper{background:var(--panel,#151e28);border:1px solid var(--line,#354352);border-radius:10px;overflow:hidden;color:#e3edf4}
 .top,.settings,.selection,.pages,.exports,.switch,.caption{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 .top,.settings,.selection,.pages{padding:12px 14px}.top{justify-content:space-between;border-bottom:1px solid var(--line,#354352)}
 .switch{background:#101820;border-radius:7px;padding:3px;gap:2px}.mapper button,.mapper select,.mapper input{font:inherit;font-size:.875rem;box-sizing:border-box}
 .mapper button,.mapper select,.mapper input{min-height:44px;background:#1a2934;color:#e3edf4;border:1px solid #3c5261;border-radius:5px;padding:6px 10px}
 .mapper button{cursor:pointer}.mapper button:disabled{opacity:.42;cursor:default}.mapper button:hover:not(:disabled){border-color:#68d7c6}
 .switch button{border-color:transparent;background:transparent}.mapper button.active{background:#22463f;color:#96f4df;border-color:#427f72}
 .exports button:first-child{background:#83e3cf;color:#102923;font-weight:650;border-color:#83e3cf}
 .mapper label{display:grid;gap:5px;font-size:.83rem;color:#bacbd6}.settings,.selection{align-items:flex-end;column-gap:12px}
 .mapper input[type=number]{width:90px}.mapper select{max-width:100%}.mapper input[type=color]{width:54px;padding:4px;cursor:pointer}.times{align-self:flex-end;margin-bottom:12px;color:#8da4b2}
 .preview{background:#0b1118;border-block:1px solid #354352;display:flex;justify-content:center;padding:12px}
 .art{position:relative;aspect-ratio:var(--aspect);overflow:hidden;background:#000;outline:1px solid #40505a;touch-action:none}
 canvas{display:block;width:100%;height:100%}.mapper .hit{position:absolute;background:transparent;border:0;border-radius:0;padding:0;min-height:0;cursor:grab}
 .mapper .hit.current{box-shadow:inset 0 0 0 1px #e6fff6aa}.mapper .hit:focus-visible{outline:2px solid white;outline-offset:-3px}.mapper .hit:active{cursor:grabbing}
 .caption{margin:0;padding:8px 14px;font: .82rem monospace;color:#b1c2ce;background:#101922}.caption strong{color:#8ce5cd}.caption span{margin-left:auto}
 .selection label:first-child{min-width:120px;max-width:100%}.selection label:first-child select{max-width:220px}
 .problem{margin:8px 14px 14px;padding:8px 12px;color:#ffcf99;background:#3a2a19;border-radius:5px}.problem p{margin:4px 0}
</style>

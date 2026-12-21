<script lang="ts">
 import {tick} from 'svelte';
 import type {Panel,Project,Screen} from './project';
 import type PlanImport from './PlanImport.svelte';
 import {reportSections,type ReportSection,type ReportSelection} from './report-sections';
 import {drawingFields} from './vwx-drawing-export';
 import type {DrawingField,DrawingInputSource} from './drawing-project';
 import {cadEntities,createDXF,dxfFilename} from './dxf';
 import {cadBounds,cadFrame,cadPNG,cadSizes} from './cad-png';
 import {defaultMap,mapOutputs,outputDimensions,outputIssues,outputLayout,pixelMapDimensions,
  sceneExportScale,sceneExportScales,type SceneExportScale} from './map-layout';
 import {pack,trucksOf,vehicles} from './transport';
 import {zonesFor} from './foh-diagram';
 import {safeName,fohFile,pixelFile,transportFile,type DrawingViews,type ExportFile,type ExportTab,
  type FohFormat,type FohView,type MapTarget} from './project-export';

 export let project:Project;
 export let catalog:Panel[];
 export let download:(blob:Blob,name:string)=>void;
 export let onexport:(selection:ReportSelection)=>Promise<void>;
 export let onfront:(screens:Screen[],whole:boolean,width:number,numbered:boolean,measured:boolean)=>Promise<Blob>;
 export let onprepare:()=>void;
 export let planImport:PlanImport|undefined;
 export let drawingViews:DrawingViews;
 export let fohView:FohView|undefined;
 type Choice=number|'all';
 type Start={initial:ExportTab;whole:boolean;level:Choice;screenIndex:number;target:MapTarget;numbers:boolean;dimensions:boolean};
 type Option={id:ExportTab;label:string;formats:string;available:boolean};
 const storageKey='led-studija-report-selection-v1';
 let dialog:HTMLDialogElement,opener:HTMLButtonElement;
 let shown=false,busy=false,error='',tab:ExportTab='report';
 let mode:'firstPage'|'all'|'custom'='firstPage',sections:ReportSection[]=[];
 let scope:Choice='all',numbered=true,measured=true;
 let cadSide=8192,frontWidth=4096,planFormat:'png'|'dxf'='png';
 let target:MapTarget='screen',screenIndex=0,sceneScale:SceneExportScale=1,mapFormat:'png'|'jpg'='png';
 let truck:Choice=0,level:Choice='all',truckFormat:'png'|'pdf'='pdf';
 let view:'front'|'plan'|'both'='front',fields:DrawingField[]=[],source:DrawingInputSource='vwx',drawingFormat:'png'|'jpg'='png';
 let zone='',fohFormat:FohFormat='pdf',labels=true,unused=true;

 $: screens=project.screens;
 $: trucks=project.transport?trucksOf(project.transport):[];
 $: hasScreens=!!screens.length;
 $: hasRigs=!!project.rigs?.length;
 $: hasDrawings=!!(project.drawings?.files.length||project.drawings?.vwxModels?.length);
 $: options=[
  {id:'report',label:'Suvestinė',formats:'PDF',available:hasScreens||hasRigs},
  {id:'drawing',label:'2D brėžinys',formats:'PNG · DXF',available:hasScreens},
  {id:'geometry',label:'Lenkimas',formats:'PNG · DXF',available:hasScreens},
  {id:'map',label:'Pixel Map',formats:'PNG · JPG',available:hasScreens},
  {id:'import',label:'Brėžiniai',formats:'PNG · JPG',available:hasDrawings},
  {id:'transport',label:'Transportas',formats:'PDF · PNG',available:trucks.some(t=>t.lines.length>0)},
  ...(project.fohDiagram?.devices.length?[{id:'foh' as const,label:'FOH schema',formats:'SVG · PNG · PDF · CSV',available:true}]:[])
 ] satisfies Option[];
 $: active=options.find(item=>item.id===tab);
 $: title=scope==='all'?project.name:screens[scope]?.name??'Ekranas';
 $: drawingName=title+(tab==='geometry'?'-geometrija':'');
 $: chosen=shown&&(tab==='drawing'||tab==='geometry')?
    (scope==='all'?screens:screens[scope]?[{...screens[scope],x:0,y:0}]:[]):[];
 $: entities=tab==='geometry'&&planFormat==='png'&&chosen.length?cadEntities(chosen,title,catalog):[];
 function resolutions(data:ReturnType<typeof cadEntities>){
  if(!data.length)return [];
  const ctx=document.createElement('canvas').getContext('2d');
  if(!ctx)return [];
  const bounds=cadBounds(data,ctx);
  return cadSizes.map(side=>({side,...cadFrame(bounds,side,true)}))
   .filter((size,i,list)=>!i||size.width!==list[i-1].width||size.height!==list[i-1].height);
 }
 $: sizes=resolutions(entities);
 $: if(sizes.length&&!sizes.some(s=>s.side===cadSide))cadSide=sizes[sizes.length-1].side;
 $: settings=project.pixelMap??defaultMap;
 $: packed=shown&&tab==='map'?outputLayout(screens,settings):[];
 $: outputs=mapOutputs(packed,settings);
 $: targetScreen=screens[screenIndex];
 $: pixelSize=targetScreen?pixelMapDimensions(targetScreen):null;
 $: mapIssue=tab==='map'&&typeof target==='number'?outputIssues(packed.filter(p=>p.output===target),settings)[0]:'';
 $: layers=shown&&tab==='transport'&&truck!=='all'&&trucks[truck]?Math.max(1,...pack(trucks[truck]).placed.map(p=>p.level)):1;
 $: if(truck==='all'||(level!=='all'&&level>layers))level='all';
 $: canFront=!!(drawingViews.front||drawingViews.modelFront);
 $: canPlan=drawingViews.model&&(!drawingViews.plan||source==='vwx')?!!drawingViews.modelReady:!!drawingViews.plan;
 $: if(tab==='import'&&canFront!==canPlan)view=canFront?'front':'plan';
 $: unavailable=!active?.available||(tab==='report'&&hasScreens&&mode==='custom'&&!sections.length)
  ||(tab==='import'&&(!planImport||(!canFront&&!canPlan)))
  ||(tab==='map'&&!!mapIssue)||(tab==='foh'&&fohFormat==='cables'&&!project.fohDiagram?.cables.length);
 $: format=tab==='report'?'PDF':tab==='map'?mapFormat.toUpperCase():tab==='import'?drawingFormat.toUpperCase():
  tab==='transport'?truckFormat.toUpperCase():tab==='foh'?(['gear','cables'].includes(fohFormat)?'CSV':fohFormat.toUpperCase()):
  planFormat==='dxf'?'DXF R12':'PNG';

 function choose(next:ExportTab){
  tab=next;
  error='';
  if(next==='import')onprepare();
 }
 export async function open(button:HTMLButtonElement,start:Start){
  if(shown)return;
  opener=button;
  mode='firstPage';sections=[];
  try{
   const saved:unknown=JSON.parse(localStorage.getItem(storageKey)??'null');
   if(saved==='all')mode='all';
   if(Array.isArray(saved)){
    sections=reportSections.map(section=>section.id).filter(id=>saved.includes(id));
    if(sections.length)mode='custom';
   }
  }catch{ /* Storage is optional. */ }
  screenIndex=Math.max(0,start.screenIndex);
  scope=start.whole?'all':screenIndex;
  numbered=start.numbers;measured=start.dimensions;
  planFormat='png';mapFormat='png';
  target=start.target;sceneScale=sceneExportScale(settings);
  const current=project.transport&&'trucks' in project.transport?project.transport.active:0;
  truck=trucks[current]?.lines.length?current:Math.max(0,trucks.findIndex(t=>t.lines.length));
  level=start.level;truckFormat='pdf';
  fields=[...project.drawings?.selectedFields??[]];
  drawingFormat=project.drawings?.exportFormat??'png';
  source=project.drawings?.exportPlanSource??'vwx';
  view=project.drawings?.front?'front':'plan';
  zone=fohView?.zone??'';labels=fohView?.showLabels??true;unused=fohView?.showUnused??true;
  fohFormat='pdf';
  shown=true;
  choose(options.find(o=>o.id===start.initial&&o.available)?.id??options.find(o=>o.available)?.id??'report');
  await tick();
  dialog.showModal();
  dialog.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
 }
 function close(){
  dialog.close();
  shown=false;
  opener.focus();
 }
 async function file():Promise<ExportFile>{
  if(tab==='map')return pixelFile(project,targetScreen,target,packed,mapFormat,sceneScale);
  if(tab==='transport')return transportFile(project,truck,level,truckFormat);
  if(tab==='foh')return fohFile(project,{zone,showLabels:labels,showUnused:unused},fohFormat);
  if(tab==='import'){
   if(!planImport)throw Error('Palaukite, kol įkelsime brėžinį.');
   return planImport.exportDrawing(view,drawingFormat,source,fields);
  }
  if(planFormat==='dxf')return {
   blob:new Blob([createDXF(chosen,title,catalog,project.revision)],{type:'application/dxf;charset=utf-8'}),
   filename:dxfFilename(drawingName)
  };
  if(tab==='geometry')return {blob:await cadPNG(entities,cadSide,project.revision),filename:safeName(drawingName)+'.png'};
  return {blob:await onfront(chosen,scope==='all',frontWidth,numbered,measured),filename:safeName(drawingName)+'-2D.png'};
 }
 async function submit(){
  if(busy||unavailable)return;
  busy=true;error='';
  try{
   if(tab==='report'){
    const selection:ReportSelection=!hasScreens?['equipment']:mode==='custom'?[...sections]:mode;
    await onexport(selection);
    if(hasScreens)try{localStorage.setItem(storageKey,JSON.stringify(selection));}catch{ /* Already downloaded. */ }
   }else{
    const result=await file();
    download(result.blob,result.filename);
   }
   close();
  }catch(e){error=e instanceof Error?e.message:'Nepavyko eksportuoti failo. Bandykite dar kartą.';}
  finally{busy=false;}
 }
</script>

<dialog bind:this={dialog} aria-labelledby="export-title" on:cancel={e=>{e.preventDefault();if(!busy)close();}}>
 {#if shown}
  <form on:submit|preventDefault={submit}>
   <header>
    <div><h2 id="export-title">Eksportuoti</h2><p>{project.name}</p></div>
    <button class="close" type="button" aria-label="Uždaryti" disabled={busy} on:click={close}>×</button>
   </header>
   <div class="content">
    <nav aria-label="Eksporto skiltys">
     {#each options as option}
      <button type="button" aria-pressed={tab===option.id} disabled={busy||!option.available}
       title={option.available?option.formats:'Šioje skiltyje dar nėra duomenų'} on:click={()=>choose(option.id)}>
       {option.label}<small>{option.formats}</small>
      </button>
     {/each}
    </nav>
    <fieldset class="pane" disabled={busy} aria-label={active?.label}>
     <h3>{tab==='report'?'PDF suvestinė':tab==='transport'?'2D planas iš viršaus':tab==='import'?'Įkelti brėžiniai':active?.label}</h3>
     {#if tab==='report'}
      {#if hasScreens}
       <div class="modes">
        <label><input name="report-mode" type="radio" value="firstPage" bind:group={mode}/>Tik pirmas lapas</label>
        <label><input name="report-mode" type="radio" value="all" bind:group={mode}/>Visa suvestinė</label>
        <label><input name="report-mode" type="radio" value="custom" bind:group={mode}/>Pasirinkti skiltis</label>
       </div>
       {#if mode==='custom'}
        <fieldset class="checks"><legend>Įtraukti į PDF</legend>
         {#each reportSections as section (section.id)}
          <label><input type="checkbox" value={section.id} bind:group={sections}/>{section.label}</label>
         {/each}
        </fieldset>
       {/if}
      {:else}<p>Riggingo įranga ir projekto santvaros.</p>{/if}
     {:else if tab==='drawing'||tab==='geometry'}
      <label>Brėžinio apimtis
       <select bind:value={scope}>
        <option value="all">Visas projektas</option>
        {#each screens as s,i}<option value={i}>{i+1} · {s.name}</option>{/each}
       </select>
      </label>
      <label>Formatas<select bind:value={planFormat}><option value="png">PNG</option><option value="dxf">DXF R12</option></select></label>
      {#if planFormat==='dxf'}
       <p>CAD išklotinė ir geometrija iš viršaus. Matmenys milimetrais, mastelis 1:1.</p>
      {:else if tab==='geometry'}
       <label>PNG raiška
        <select bind:value={cadSide}>
         {#each sizes as size}<option value={size.side}>{size.width} × {size.height} px</option>{/each}
        </select>
       </label>
       <p>Išklotinė ir vaizdas iš viršaus su matmenimis, lenkimo kampais bei panelių numeriais.</p>
      {:else}
       <label>PNG raiška<select bind:value={frontWidth}>
        {#each [2048,4096,8192] as width}<option value={width}>{width} px pločio</option>{/each}
       </select></label>
       <div class="checks">
        <label><input type="checkbox" bind:checked={numbered}/>Panelių numeracija</label>
        <label><input type="checkbox" bind:checked={measured}/>Matmenys</label>
       </div>
      {/if}
     {:else if tab==='map'}
      <label>Vaizdas<select bind:value={target}>
       <option value="screen">Vieno ekrano pikselių žemėlapis</option>
       <option value="scene">Sceninė kompozicija</option>
       {#each outputs as id}
        {@const dim=outputDimensions(settings,id)}
        <option value={id}>OUT {id} · {dim.width} × {dim.height} px</option>
       {/each}
      </select></label>
      {#if target==='screen'}
       <label>Ekranas<select bind:value={screenIndex}>
        {#each screens as s,i}<option value={i}>{i+1} · {s.name}</option>{/each}
       </select></label>
      {:else if target==='scene'}
       <label>Eksporto raiška<select bind:value={sceneScale}>
        {#each sceneExportScales(settings) as scale}<option value={scale}>{settings.width*scale} × {settings.height*scale} px</option>{/each}
       </select></label>
      {/if}
      <label>Formatas<select bind:value={mapFormat}><option value="png">PNG</option><option value="jpg">JPG</option></select></label>
      {#if mapIssue}<p class="error" role="alert">{mapIssue}</p>
      {:else if target==='screen'&&pixelSize}<p>Originali raiška · {pixelSize.width} × {pixelSize.height} px</p>
      {:else if typeof target==='number'&&!packed.some(item=>item.output===target)}<p>Šis OUT yra tuščias.</p>
      {:else if typeof target==='number'&&packed.some(item=>item.output===target&&item.suggested)}
       <p>Į failą pateks ir siūlomose vietose rodomi ekranai bei jų dalys. Eksportas jų priskyrimo nekeičia.</p>
      {/if}
     {:else if tab==='import'}
      {#if drawingViews.model&&drawingViews.plan}
       <label>Plano iš viršaus šaltinis<select bind:value={source}>
        <option value="vwx">VWX · {drawingViews.model}</option>
        <option value="image">Vaizdas · {drawingViews.plan}</option>
       </select></label>
      {/if}
      {#if canFront||canPlan}
       <label>Vaizdas<select bind:value={view}>
        {#if canFront}<option value="front">Vaizdas iš priekio</option>{/if}
        {#if canPlan}<option value="plan">Planas iš viršaus</option>{/if}
        {#if canFront&&canPlan}<option value="both">Abu viename lape</option>{/if}
       </select></label>
       <label>Formatas<select bind:value={drawingFormat}><option value="png">PNG</option><option value="jpg">JPG</option></select></label>
       <fieldset class="checks"><legend>Papildomi ekranų duomenys</legend>
        {#each drawingFields as field}
         <label><input type="checkbox" value={field.key} bind:group={fields}/>{field.label}</label>
        {/each}
       </fieldset>
      {:else}<p role="status">Laukiama brėžinio. Jei jis nepasirodo, skiltyje „Brėžiniai“ patikrinkite failą ir jo paskirtį.</p>{/if}
     {:else if tab==='transport'}
      <label>Transporto priemonė<select bind:value={truck} on:change={()=>level='all'}>
       {#if trucks.length>1}<option value="all">Visos su kroviniu</option>{/if}
       {#each trucks as t,i}
        <option value={i} disabled={!t.lines.length}>Nr. {i+1} · {vehicles[t.vehicle][0]}{!t.lines.length?' · tuščia':''}</option>
       {/each}
      </select></label>
      {#if truck!=='all'}
       <label>Sluoksnis<select bind:value={level}>
        <option value="all">Visi sluoksniai</option>
        {#each Array(layers) as _,i}<option value={i+1}>{i+1} sluoksnis</option>{/each}
       </select></label>
      {/if}
      <label>Formatas<select bind:value={truckFormat}><option value="pdf">PDF</option><option value="png">PNG</option></select></label>
      <p>{truckFormat==='pdf'?'Kiekvienas sluoksnis pateikiamas atskirame PDF lape.':'Kiekvienas sluoksnis išsaugomas atskiru PNG. Keli failai sudedami į ZIP.'} Plane kairėje pažymėtas priekis, dešinėje – galas.</p>
     {:else if tab==='foh'&&project.fohDiagram}
      <label>Failas<select bind:value={fohFormat}>
       <option value="pdf">Schema · PDF</option><option value="svg">Schema · SVG</option><option value="png">Schema · PNG</option>
       <option value="cables" disabled={!project.fohDiagram.cables.length}>Kabeliai · CSV</option><option value="gear">Įranga · CSV</option>
      </select></label>
      {#if fohFormat!=='cables'&&fohFormat!=='gear'}
       <label>Zona<select bind:value={zone}><option value="">Visos zonos</option>
        {#each zonesFor(project.fohDiagram) as z}<option value={z.id}>{z.name}</option>{/each}
       </select></label>
       <div class="checks">
        <label><input type="checkbox" bind:checked={labels}/>Kabelių žymos</label>
        <label><input type="checkbox" bind:checked={unused}/>Nenaudojamos jungtys</label>
       </div>
      {:else}<p>Įtraukiamos visos zonos.</p>{/if}
     {/if}
     {#if error}<p class="error" role="alert">{error}</p>{/if}
    </fieldset>
   </div>
   <footer>
    <button class="secondary" type="button" disabled={busy} on:click={close}>Atšaukti</button>
    <button class="primary" type="submit" disabled={busy||unavailable}>{busy?'Ruošiama…':'Atsisiųsti '+format}</button>
   </footer>
  </form>
 {/if}
</dialog>

<style>
 dialog{width:min(44rem,calc(100vw - 1.6rem));max-height:calc(100dvh - 2rem);margin:auto;padding:0;background:#171e27;color:#e2e8f0;border:1px solid #3a495b;border-radius:14px;box-shadow:0 24px 80px #0008}
 dialog::backdrop{background:#060b12bd}
 form{display:flex;flex-direction:column;max-height:calc(100dvh - 2.2rem)}
 header,footer{display:flex;align-items:center;gap:.8rem;padding:1rem 1.25rem}
 header{justify-content:space-between;border-bottom:1px solid #354050}
 h2,h3,p{margin:0}h2{font-size:1.28rem}h3{font-size:1rem}
 p,small{font-size:.8rem;color:#aabed1;line-height:1.45;overflow-wrap:anywhere}
 header p{margin-top:.25rem}
 .close{background:transparent;font-size:1.45rem;color:#adbecf;min-width:2rem;height:2rem}
 .content{display:grid;grid-template-columns:12rem minmax(0,1fr);overflow:auto}
 nav{background:#121922;padding:.65rem;display:grid;gap:.3rem;align-content:start}
 nav button{flex-direction:column;align-items:flex-start;gap:.22rem;background:none;font-size:.88rem;padding:.64rem .8rem;text-align:left;color:#c4d2e0}
 nav button:enabled:hover,.close:hover{background:#253442}
 small{font-size:.69rem;font-weight:400}
 nav button[aria-pressed=true]{background:#1b3d3d;color:#81ead7;border-color:#427670}
 nav button[aria-pressed=true] small{color:#afe2da}
 fieldset{margin:0;padding:0;border:0;min-width:0}
 .pane{display:grid;align-content:start;gap:1rem;padding:1.35rem}
 label,legend{font-size:.84rem;color:#c0cfdd}
 .pane>label,select{min-width:0;max-width:100%}
 select{font-size:.88rem;margin-top:.38rem;text-overflow:ellipsis}
 .checks,.modes{display:grid;gap:.4rem}
 .checks label,.modes label{display:flex;align-items:center;gap:.65rem;min-height:1.75rem;color:#dfe9f3;cursor:pointer}
 input{width:1rem;height:1rem;flex:none;margin:0;accent-color:var(--accent)}
 .modes label{padding:.68rem;border:1px solid #364453;border-radius:7px}
 .modes label:has(input:checked){background:#213934;border-color:#518477}
 legend{padding:0 0 .45rem;font-weight:600}
 .error{color:#ffc49c}
 footer{justify-content:flex-end;border-top:1px solid #354050}
 footer button{padding:.68rem 1.12rem;font-size:.86rem}
 @media(max-width:600px){
  header,footer,.pane{padding:.9rem}
  .content{display:block}
  nav{grid-template-columns:1fr 1fr;padding:.45rem}
  nav button{padding:.5rem .6rem;font-size:.81rem}
  nav small{display:none}
  .pane{gap:.7rem}
 }
</style>

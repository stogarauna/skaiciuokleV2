<script lang="ts">
 import {onMount,tick} from 'svelte';
 import {fitMap,zoomMap,visibleBox,type Camera} from './map-camera.ts';
 import type {PreviewOptions} from './pixel-map.ts';
 import ProjectTextField from './ProjectTextField.svelte';
 import ScreenCut from './ScreenCut.svelte';
 import SignalMapLayer from './SignalMapLayer.svelte';
 import {cutRegions,joinRoutes,placeRegions,type stripPreset} from './screen-parts.ts';
 import {automaticRegions} from './panel-divisions.ts';
 import {signalOutputs} from './signal-output.ts';
 import {exportMark} from './export-mark.ts';
 import {mapNumber,snapOutput,type MapGuides} from './map-input.ts';
 import type {Project,Screen} from './project.ts';
 import {
  canSplitScreen,changeMapSplit,defaultMap,findOutputSpace,mapItemKey,mapItemName,mapOutputs,mapSecondaryColor,maxMapOutputs,
  outputDimensions,outputIssues,outputLayout,selectedMapItem,sceneExportScale,sceneExportScales,sceneLayout,validMapSize,withMapPositions,
  type Box,type MapItem,type MapOutput,type MapPosition,type MapSettings,type ProjectOutputs,type SceneExportScale,type SplitAxis,type SplitCount
 } from './map-layout.ts';
 import {paintMap,type MapView} from './pixel-map.ts';
 export let project:Project;
 export let layout:ProjectOutputs;
 export let outputPage:number|undefined=undefined;
 export let selected:string;
 export let onselect:(id:string)=>void;
 export let onchange:(next:Project,record?:boolean)=>void;
 export let onroute:(()=>void)|undefined=undefined;
 export let preset:ReturnType<typeof stripPreset>;
 export let onstack:()=>void;
 export let onundo:(()=>void)|undefined=undefined;
 export let onredo:(()=>void)|undefined=undefined;
 export let selectedPiece='';
 export let cutting=false;
 let showRoutes=!!onroute,snapEdges=true;
 type Panel='screens'|'settings'|'display';
 let panel:Panel|null=cutting?'screens':null;
 function togglePanel(next:Panel){
  panel=panel===next?null:next;
 }
 let view:MapView='output',error='';
 const presets=[[1920,1080],[2560,1440],[3840,2160],[4096,2160],[7680,4320]];
 const splitCounts:SplitCount[]=[2,3,4];
 let activeId:number|null=null;
 let outputTabs:HTMLDivElement;
 async function revealPage(id:number){
  await tick();
  const tab=outputTabs?.querySelector<HTMLElement>('[data-page="'+id+'"]');
  if(!tab)return;
  const area=outputTabs.getBoundingClientRect(),rect=tab.getBoundingClientRect();
  if(rect.top<area.top)outputTabs.scrollTop-=area.top-rect.top+8;
  else if(rect.bottom>area.bottom)outputTabs.scrollTop+=rect.bottom-area.bottom+8;
 }
 let picked:MapItem|undefined;
 let visible:MapItem[],items:MapItem[];
 let axisChoice:{id:string;axis:'x'|'y'}|null=null;
 let draggedScreen='',overCanvas=false;
 let canvas:HTMLCanvasElement,frame:HTMLDivElement;
 let drag:{id:string;pointer:number;sx:number;sy:number;dx:number;dy:number;items:MapItem[];scale:number;snapshot:Project;guides?:MapGuides}|null=null;
 $: settings=project.pixelMap??defaultMap;
 $: exportScale=sceneExportScale(settings);
 $: ({packed,roster}=layout);
 $: scene=sceneLayout(project.screens,settings);
 $: picked=view==='scene'?(scene.items.find(p=>p.screen.id===selected)??scene.items[0]):
  selectedMapItem(packed,selected,selectedPiece);
 $: split=picked?.screen.pixelMap?.split;
 $: oldSignal=picked?.screen.signal?.output;
 $: regular=picked?regularSplit(picked.screen):undefined;
 $: stripAxis=axisChoice&&axisChoice.id===picked?.screen.id?axisChoice.axis:(regular?.axis==='y'?'y':'x');
 $: pages=mapOutputs(packed,settings);
 $: page=activeId!==null&&pages.includes(activeId)?activeId:(picked?.output??pages[0]);
 $: if(view==='output'&&outputTabs)revealPage(page);
 $: outputPage=view==='output'?page:undefined;
 $: frameSize=view==='output'?outputDimensions(settings,page):settings;
 $: outputs=pages.map(id=>{
  const {width,height}=outputDimensions(settings,id);
  return {id,width,height};
 });
 $: items=view==='scene'?scene.items:packed.filter(p=>p.output===page);
 $: visible=drag&&drag.snapshot===project?drag.items.map(p=>mapItemKey(p)===drag?.id?{...p,x:p.x+drag.dx,y:p.y+drag.dy}:p):items;
 $: target=visible.find(p=>picked&&mapItemKey(p)===mapItemKey(picked))??picked;
 $: confirmable=items.filter(p=>p.suggested&&!roster.problems.has(p));
 $: issues=view==='output'?outputIssues(visible,settings):[];
 $: if(canvas&&vw&&vh)preview(canvas,visible,frameSize,view,project.name,exportMark(project),camera,port,dpr,
  {box:visibleBox(camera,port),scale:camera.scale*dpr,labels,numbers,pixels,grid,moduleX,moduleY});
 function regularSplit(screen:Screen){
  const saved=screen.pixelMap?.split;
  if(saved?.axis!=='manual')return saved;
  const count=saved.regions.length;
  if(count<2||count>4)return;
  const axes:SplitAxis[]=count===4?['x','y','grid']:['x','y'];
  for(const axis of axes){
   const boxes=automaticRegions(screen,count,axis);
   if(boxes.length===count&&boxes.every((box,i)=>{
    const b=saved.regions[i];
    return box.x===b.x&&box.y===b.y&&box.width===b.width&&box.height===b.height;
   }))return {axis,count};
  }
 }
 let viewport:HTMLDivElement;
 let vw=0,vh=0,dpr=1,raf=0;
 let camera:Camera={x:0,y:0,scale:1};
 let pan:{id:number;x:number;y:number}|null=null;
 let labels=true,numbers=true,pixels=true,grid=true,moduleX=0,moduleY=0;
 $: port={width:vw,height:vh};
 $: resetKey=[view,view==='output'?page:0,frameSize.width,frameSize.height,vw,vh].join('/');
 $: if(resetKey && vw && vh && dpr) fit();
 function fit(box:Box={...frameSize,x:0,y:0}){
  if(vw&&vh&&!drag&&!pan)camera=fitMap(port,box,dpr);
 }
 function zoom(scale:number,x=vw/2,y=vh/2){
  if(!drag&&!pan)camera=zoomMap(camera,{x,y},scale,dpr);
 }
 function wheel(e:WheelEvent){
  e.preventDefault();
  const rect=viewport.getBoundingClientRect();
  const delta=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?vh:1);
  zoom(camera.scale*Math.exp(-Math.max(-240,Math.min(240,delta))*.0016),e.clientX-rect.left,e.clientY-rect.top);
 }
 function beginPan(e:PointerEvent){
  if(e.button!==1||drag||pan)return;
  e.preventDefault();
  pan={id:e.pointerId,x:e.clientX-camera.x,y:e.clientY-camera.y};
  viewport.setPointerCapture(e.pointerId);
 }
 function panMove(e:PointerEvent){
  if(pan&&e.pointerId===pan.id)camera={...camera,x:e.clientX-pan.x,y:e.clientY-pan.y};
 }
 function endPan(e:PointerEvent){if(pan?.id===e.pointerId)pan=null;}
 function shortcut(e:KeyboardEvent){
  if(e.ctrlKey||e.altKey||e.metaKey||e.defaultPrevented||!viewport)return;
  if(e.target instanceof HTMLElement && (e.target.isContentEditable||e.target.closest('input,textarea,select')))return;
  if(!viewport.matches(':hover,:focus-within'))return;
  if(e.key.toLowerCase()==='f'){e.preventDefault();fit();}
 }
 onMount(()=>{
  const density=()=>{dpr=window.devicePixelRatio||1;};
  density();window.addEventListener('resize',density);
  return ()=>{window.removeEventListener('resize',density);cancelAnimationFrame(raf);};
 });
 function preview(el:HTMLCanvasElement,entries:MapItem[],size:MapSettings,mode:MapView,name:string,mark:string,
  cam:Camera,bounds:{width:number;height:number},density:number,options:PreviewOptions){
  cancelAnimationFrame(raf);
  raf=requestAnimationFrame(()=>{
   const w=Math.round(bounds.width*density),h=Math.round(bounds.height*density);
   if(el.width!==w)el.width=w;
   if(el.height!==h)el.height=h;
   const ctx=el.getContext('2d');if(!ctx)return;
   ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,w,h);
   ctx.save();
   ctx.setTransform(cam.scale*density,0,0,cam.scale*density,cam.x*density,cam.y*density);
   ctx.beginPath();ctx.rect(0,0,size.width,size.height);ctx.clip();
   paintMap(ctx,entries,size,mode,name,mark,options);
   ctx.restore();
  });
 }

 function editSettings(patch:Partial<MapSettings>){
  error='';drag=null;onchange({...project,pixelMap:{...settings,...patch}});
 }
 function selectItem(item:MapItem){
  if(view==='output')selectedPiece=mapItemKey(item);
  onselect(item.screen.id);
 }
 export function showOutputItem(item:MapItem){
  error='';drag=null;
  activeId=item.output;
  selectItem(item);
  if(item.output===page){
   const b=visibleBox(camera,port);
   if(item.x<b.x||item.y<b.y||item.x+item.width>b.x+b.width||item.y+item.height>b.y+b.height)fit();
  }
 }
 function selectPage(id:number){
  activeId=id;drag=null;error='';
  const first=packed.find(p=>p.output===id);
  if(first && picked?.output!==id)selectItem(first);
 }
 // Commit all current positions together so editing an OUT cannot repack another one.
 function saveOutputs(definitions:MapOutput[],positions=packed,base=settings){
  const screens=withMapPositions(project.screens,positions);
  drag=null;error='';
  onchange({...project,screens,pixelMap:{...base,outputs:definitions}});
 }
 function addOutput(){
  const id=Array.from({length:maxMapOutputs},(_,i)=>i+1).find(n=>!pages.includes(n));
  if(!id)return;
  const {width,height}=outputDimensions(settings,page);
  saveOutputs([...outputs,{id,width,height}]);
  activeId=id;
 }
 function removeEmptyOutput(){
  if(pages.length<=1||packed.some(p=>p.output===page))return;
  const remaining=outputs.filter(o=>o.id!==page);
  saveOutputs(remaining);
  selectPage(remaining[0].id);
 }
 function resizeFrame(width:number,height:number){
  if(view==='output')saveOutputs(outputs.map(o=>o.id===page?{...o,width,height}:o));
  else saveOutputs(outputs,packed,{...settings,width,height});
 }
 const mathHint='Galima skaičiuoti, pvz., 512+512. Enter – pritaikyti, Esc – atšaukti.';
 function numberKey(event:KeyboardEvent & {currentTarget:HTMLInputElement},original:number,step=1){
  if(event.isComposing)return;
  const field=event.currentTarget;
  if(event.key==='Enter'||event.key==='Escape'){
   event.preventDefault();
   if(event.key==='Escape')field.value=String(original);
   field.blur();
  }else if(event.key==='ArrowUp'||event.key==='ArrowDown'){
   event.preventDefault();
   const value=mapNumber(field.value);
   if(Number.isFinite(value)){
    field.value=String(Math.round((value+(event.key==='ArrowUp'?step:-step))*1000)/1000);
    field.dispatchEvent(new Event('change'));
   }
  }
 }
 function dimension(key:'width'|'height',input:HTMLInputElement){
  const next={...frameSize,[key]:mapNumber(input.value)};
  if(!validMapSize(next.width,next.height)){input.value=String(frameSize[key]);error='Matmuo turi būti 1–16 384 px, bendras plotas – iki 64 Mpix.';return;}
  input.value=String(next[key]);error='';
  if(next[key]===frameSize[key])return;
  resizeFrame(next.width,next.height);
 }
 function editScreens(fn:(s:Screen)=>Screen){
  error='';onchange({...project,screens:project.screens.map(fn)});
 }
 function changePatternColor(key:'color'|'secondaryColor',value:string){
  if(!picked)return;
  const item=picked;
  const colors={color:item.color,secondaryColor:mapSecondaryColor(item)};
  if(colors[key]===value)return;
  colors[key]=value;
  editScreens(screen=>screen.id===item.screen.id?{...screen,pixelMap:{...screen.pixelMap,...colors}}:screen);
 }
 function placeOutput(id:string,patch:Partial<MapPosition>){
  saveOutputs(outputs,packed.map(p=>mapItemKey(p)===id?{...p,...patch,suggested:undefined}:p));
 }
 function acceptSuggestions(){
  const accepted=new Set(confirmable);
  if(accepted.size)saveOutputs(outputs,packed.map(p=>accepted.has(p)?{...p,suggested:undefined}:p));
 }
 function stackOutput(){
  if(!preset)return;
  error='';drag=null;activeId=preset.definition.id;
  onstack();
 }
 function divideScreen(count:1|SplitCount,axis:SplitAxis){
  if(!picked)return;
  if(count!==1){
   const regions=automaticRegions(picked.screen,count,axis);
   if(!regions.length||(regular?.axis===axis&&regular.count===count))return;
   if(axis==='x' && preset?.regions.length===count && (preset.replacesBalancedStack||(!project.pixelMap && !picked.screen.pixelMap && !oldSignal))){
    stackOutput();return;
   }
   applyRegions(regions,0);
   return;
  }
  const screenId=picked.screen.id;
  const screens=changeMapSplit(project.screens,settings,screenId,count,axis);
  const index=screens.findIndex(s=>s.id===screenId);
  if(screens===project.screens)return;
  screens[index]=joinRoutes(picked.screen,screens[index]);
  commitDivision(screens,screenId,0);
 }
 function commitDivision(screens:Screen[],screenId:string,index:number){
  const first=outputLayout(screens,settings).filter(item=>item.screen.id===screenId)[index];
  if(!first)return;
  drag=null;error='';axisChoice=null;
  selectedPiece=mapItemKey(first);activeId=first.output;
  onchange({...project,screens});onselect(screenId);
 }
 function applyRegions(regions:Box[],index:number){
  if(!picked)return;
  const id=picked.screen.id;
  commitDivision(placeRegions(project.screens,settings,id,regions),id,index);
 }
 function cut(box:Box){
  if(!picked)return;
  try{
   const {regions,index}=cutRegions(picked.screen,box);
   if(split?.axis==='manual' && JSON.stringify(regions)===JSON.stringify(split.regions)){
    const item=packed.find(p=>p.screen===picked?.screen && p.part?.index===index);
    if(item){selectItem(item);activeId=item.output;error='';}
    return;
   }
   applyRegions(regions,index);
  }catch(e){error=e instanceof Error?e.message:'Nepavyko atskirti dalies.';}
 }
 function useSignalParts(){
  if(!picked)return;
  const {parts,issue}=signalOutputs(picked.screen);
  if(issue||parts.length<2){error=issue??'Komutacijoje ekranas turi vieną dalį.';return;}
  applyRegions(parts.map(p=>({x:p.column,y:p.row,width:p.screen.cols,height:p.screen.rows})),0);
 }
 function dropPart(index:number,clientX:number,clientY:number,free:boolean){
  const clip=viewport.getBoundingClientRect();
  if(clientX<clip.left||clientX>clip.right||clientY<clip.top||clientY>clip.bottom)return false;
  const rect=frame.getBoundingClientRect();
  if(clientX<rect.left||clientX>rect.right||clientY<rect.top||clientY>rect.bottom)return false;
  const item=packed.find(p=>p.screen===picked?.screen&&p.part?.index===index);
  if(!item)return false;
  dropAt(item,clientX,clientY,free);
  return true;
 }
 function moveToPage(id:string,out:number,at?:{x:number;y:number}){
  const screen=packed.find(p=>mapItemKey(p)===id);
  if(!screen)return;
  const size=outputDimensions(settings,out);
  const occupied=packed.filter(p=>p.output===out&&mapItemKey(p)!==id);
  const pos=at??findOutputSpace(screen,occupied,size)??{x:0,y:0};
  placeOutput(id,{output:out,...pos});
  activeId=out;selectItem(screen);
 }
 function autoArrangePage(){
  const order=items.slice().sort((a,b)=>b.width*b.height-a.width*a.height);
  const placed:MapItem[]=[];
  for(const item of order){
   const pos=findOutputSpace(item,placed,frameSize);
   if(!pos){error='Automatiškai sutalpinti šių ekranų nepavyko. Galite juos išdėstyti ranka arba perkelti į kitą OUT.';return;}
   placed.push({...item,...pos,suggested:undefined});
  }
  saveOutputs(outputs,[...packed.filter(p=>p.output!==page),...placed]);
 }
 function autoArrangeProject(){
  const positions=outputLayout(project.screens,settings,true);
  const nextIds=mapOutputs(positions,settings);
  const definitions=nextIds.map(id=>{
   const {width,height}=outputDimensions(settings,id);
   return {id,width,height};
  });
  saveOutputs(definitions,positions);
 }
 export function endTrayDrag(){draggedScreen='';overCanvas=false;}
 export function startTrayDrag(e:DragEvent,id:string){
  if(!e.dataTransfer)return;
  draggedScreen=id;
  e.dataTransfer.effectAllowed='move';
  e.dataTransfer.setData('text/plain',id);
 }
 function acceptScreenDrag(e:DragEvent){
  if(!draggedScreen||view!=='output')return;
  e.preventDefault();
  if(e.dataTransfer)e.dataTransfer.dropEffect='move';
 }
 function dropOnTab(e:DragEvent,out:number){
  if(!draggedScreen)return;
  e.preventDefault();
  const id=draggedScreen;
  draggedScreen='';overCanvas=false;
  const item=packed.find(p=>mapItemKey(p)===id);
  if(item?.output===out){
   selectPage(out);selectItem(item);
   if(item.suggested&&!roster.problems.has(item))placeOutput(id,{});
   return;
  }
  moveToPage(id,out);
 }
 function dropScreen(e:DragEvent){
  if(!draggedScreen||view!=='output')return;
  e.preventDefault();
  const p=packed.find(p=>mapItemKey(p)===draggedScreen);
  draggedScreen='';overCanvas=false;
  if(p)dropAt(p,e.clientX,e.clientY,e.altKey);
 }
 function dropAt(p:MapItem,clientX:number,clientY:number,free=false){
  const rect=frame.getBoundingClientRect();
  if(!rect.width||!rect.height)return;
  const x=(clientX-rect.left)*frameSize.width/rect.width-p.width/2;
  const y=(clientY-rect.top)*frameSize.height/rect.height-p.height/2;
  const pos=snapOutput({...p,x,y},items.filter(other=>other!==p),frameSize,rect,snapEdges&&!free);
  moveToPage(mapItemKey(p),page,{x:pos.x,y:pos.y});
 }
 function placeScene(id:string,x:number,y:number){
  editScreens(s=>s.id===id?{...s,x:Math.round(x*1000)/1000,y:Math.round(y*1000)/1000}:s);
 }
 function coordinate(key:'x'|'y',input:HTMLInputElement){
  if(!picked || (view==='output' && picked.output!==page))return;
  const n=mapNumber(input.value),source=view==='output'?picked:picked.screen;
  const valid=view==='output'?Number.isInteger(n)&&n>=0&&n<=16384:Number.isFinite(n)&&Math.abs(n)<=1000;
  if(!valid){input.value=String(source[key]);error=view==='output'?'Įveskite sveiką koordinatę nuo 0 iki 16 384 px.':'Įveskite koordinatę nuo −1 000 iki 1 000 m.';return;}
  input.value=String(view==='output'?n:Math.round(n*1000)/1000);error='';
  if(Number(input.value)===source[key])return;
  if(view==='output')placeOutput(mapItemKey(picked),{[key]:n});
  else placeScene(picked.screen.id,key==='x'?n:source.x,key==='y'?n:source.y);
 }
 function start(e:PointerEvent,p:MapItem){
  if(e.button!==0||drag||pan)return;
  
  if(view==='output')activeId=page;
  selectItem(p);
  drag={id:mapItemKey(p),pointer:e.pointerId,sx:e.clientX,sy:e.clientY,dx:0,dy:0,items,scale:scene.scale,snapshot:project};
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
 }
 function move(e:PointerEvent){
  if(!drag||e.pointerId!==drag.pointer)return;
  if(project!==drag.snapshot){drag=null;return;}
  const rect=frame.getBoundingClientRect(),p=drag.items.find(p=>mapItemKey(p)===drag!.id)!;
  if(!rect.width||!rect.height)return;
  let dx=(e.clientX-drag.sx)*frameSize.width/rect.width,dy=(e.clientY-drag.sy)*frameSize.height/rect.height;
  let guides:MapGuides|undefined;
  if(view==='output'){
   const pos=snapOutput({...p,x:p.x+dx,y:p.y+dy},drag.items.filter(other=>other!==p),frameSize,rect,
    snapEdges&&!e.altKey&&!!(dx||dy));
   dx=pos.x-p.x;dy=pos.y-p.y;guides=pos.guides;
  }
  drag={...drag,dx,dy,guides};
 }
 function finish(e:PointerEvent){
  if(!drag||e.pointerId!==drag.pointer)return;
  const d=drag;drag=null;
  if(e.type!=='pointerup'||project!==d.snapshot||(!d.dx&&!d.dy))return;
  const p=d.items.find(p=>mapItemKey(p)===d.id)!;
  if(view==='output')placeOutput(d.id,{x:p.x+d.dx,y:p.y+d.dy});
  else placeScene(p.screen.id,Math.max(-1000,Math.min(1000,p.screen.x+d.dx/d.scale)),Math.max(-1000,Math.min(1000,p.screen.y+d.dy/d.scale)));
 }
 export function exportTarget(){return view==='scene'?'scene' as const:page;}
</script>

<svelte:window on:keydown={shortcut}/>
<section class="mapper" aria-label="Projekto pikselių žemėlapis">
 <div class="top">
  {#if onroute}
   <button on:click={onroute}>← Grįžti į komutaciją</button>
  {:else}
  <div class="switch" role="group" aria-label="Žemėlapio vaizdas">
   <button class:active={view==='output'} aria-pressed={view==='output'} on:click={()=>{view='output';error='';drag=null;}}>Output Map</button>
   <button class:active={view==='scene'} aria-pressed={view==='scene'} on:click={()=>{view='scene';error='';drag=null;}}>Sceninė kompozicija</button>
  </div>
  {/if}
  {#if view==='output'}
   <div class="history" role="group" aria-label="Veiksmų istorija">
    <button aria-label="Atšaukti" title="Atšaukti (Ctrl+Z)" disabled={!onundo} on:click={()=>{error='';onundo?.();}}>↶</button>
    <button aria-label="Pakartoti" title="Pakartoti (Ctrl+Shift+Z)" disabled={!onredo} on:click={()=>{error='';onredo?.();}}>↷</button>
   </div>
   <label class="show-routes" title="Laikykite Alt, jei norite laikinai išjungti pritraukimą"><input type="checkbox" bind:checked={snapEdges}/> Pritraukti prie kraštų</label>
   <div class="menus">
    <button class:active={panel==='screens'} aria-expanded={panel==='screens'} on:click={()=>togglePanel('screens')}>Ekranai ir dalijimas ▾</button>
    <button class:active={panel==='settings'} aria-expanded={panel==='settings'} on:click={()=>togglePanel('settings')}>Raiška ir raštas ▾</button>
    <button class:active={panel==='display'} aria-expanded={panel==='display'} on:click={()=>togglePanel('display')}>Rodymas ▾</button>
   </div>
  {/if}
 </div>
 {#if view==='output'}
  <div class="pages" bind:this={outputTabs} role="group" aria-label="Išvestys">
   {#each outputs as out (out.id)}
    {@const count=roster.outputs.get(out.id)!}
    <button class="page" data-page={out.id} aria-label={'OUT '+out.id} class:active={out.id===page} aria-pressed={out.id===page}
     title={out.width+' × '+out.height+' px · '+(packed.filter(p=>p.output===out.id).map(p=>mapItemName(p)+(p.suggested?' (siūloma)':'')).join(', ')||'Tuščia')}
     on:click={()=>selectPage(out.id)} on:dragover={acceptScreenDrag} on:drop={e=>dropOnTab(e,out.id)}>
     <span><strong>OUT {out.id}</strong>{#if out.id===page}<small>{out.width} × {out.height}</small>{/if}</span>
     <span class="out-count">
      {#if !count.assigned&&!count.pending}Tuščia{:else}
       {#if count.assigned}Priskirta {count.assigned}{/if}
       {#if count.pending}<span class="pending-text">Siūloma {count.pending}</span>{/if}
       {#if count.problems}<b class="out-error">! {count.problems}</b>{/if}
      {/if}
     </span>
    </button>
   {/each}
   <button class="add" aria-label="Pridėti OUT" disabled={pages.length>=maxMapOutputs} on:click={addOutput}>＋ OUT</button>
  </div>
  {#if items.some(item=>item.suggested)}
   <div class="proposals">
    <span><i aria-hidden="true"></i> Punktyru pažymėtos siūlomos vietos</span>
    {#if confirmable.length&&(confirmable.length>1||!picked||!confirmable.includes(picked))}
     <button type="button" on:click={acceptSuggestions}>Priskirti siūlomas vietas OUT {page} ({confirmable.length})</button>
    {/if}
   </div>
  {/if}
 {/if}
 {#if view==='output'&&panel==='display'}
  <div class="tools navigation extras">
   <label class="show-routes"><input type="checkbox" bind:checked={showRoutes}/> Rodyti komutaciją</label>
  {#if !showRoutes}
   <label><input type="checkbox" bind:checked={labels}/> Užrašai</label>
   <label><input type="checkbox" bind:checked={grid}/> Ribos</label>
   <label><input type="checkbox" bind:checked={numbers}/> Numeriai nuo 100 %</label>
   <label><input type="checkbox" bind:checked={pixels}/> Pikseliai nuo 300 %</label>
   <label title="Modulio plotis ir aukštis pikseliais. 0 išjungia tinklelį.">Modulis, px
    <input type="number" min="0" max="16384" aria-label="Modulio plotis" bind:value={moduleX}/> ×
    <input type="number" min="0" max="16384" aria-label="Modulio aukštis" bind:value={moduleY}/>
   </label>
  {/if}
   <button disabled={!target||!visible.includes(target)} on:click={()=>target&&fit(target)}>Pasirinktas ekranas</button>
  </div>
 {/if}
 {#if view==='scene'||panel==='settings'}
 <div class="settings">
  {#if view==='scene'}
   <ProjectTextField label="Projekto pavadinimas" value={project.name} fallback="Naujas LED projektas" onchange={(name,first)=>onchange({...project,name},first)}/>
  {/if}
  <label>{view==='output'?'OUT '+page+' raiška':'Kompozicijos drobė'}<select aria-label={view==='output'?'OUT '+page+' raiška':'Kompozicijos drobė'} value={frameSize.width+'x'+frameSize.height} on:change={e=>{const [w,h]=e.currentTarget.value.split('x').map(Number);resizeFrame(w,h);}}>
   {#each presets as preset}<option value={preset.join('x')}>{preset.join(' × ')}</option>{/each}
   {#if !presets.some(p=>p[0]===frameSize.width&&p[1]===frameSize.height)}
    <option value={frameSize.width+'x'+frameSize.height}>Pasirinktinė</option>
   {/if}
  </select></label>
  <label>Plotis, px<input type="text" maxlength="100" title={mathHint} value={frameSize.width} on:keydown={e=>numberKey(e,frameSize.width)} on:change={e=>dimension('width',e.currentTarget)}/></label>
  <span class="times" aria-hidden="true">×</span>
  <label>Aukštis, px<input type="text" maxlength="100" title={mathHint} value={frameSize.height} on:keydown={e=>numberKey(e,frameSize.height)} on:change={e=>dimension('height',e.currentTarget)}/></label>
  {#if view==='output'}
   <label>Raštas<select value={settings.style} on:change={e=>editSettings({style:e.currentTarget.value==='technical'?'technical':'test'})}>
    <option value="test">Testinis raštas</option><option value="technical">Techninis tinklelis</option>
   </select></label>
   {#if !items.length&&pages.length>1}<button on:click={removeEmptyOutput}>Pašalinti tuščią OUT</button>{/if}
  {:else}
   <label>Eksporto raiška<select value={exportScale} on:change={e=>editSettings({sceneExportScale:Number(e.currentTarget.value) as SceneExportScale})}>
    {#each sceneExportScales(settings) as scale}
     <option value={scale}>{settings.width*scale} × {settings.height*scale} px{settings.width*scale===7680&&settings.height*scale===4320?' (8K)':''}</option>
    {/each}
   </select></label>
  {/if}
 </div>
 {/if}
 {#if view==='output'&&panel==='screens'}
  <section class="tray" aria-label="Projekto ekranai išvestims">
   <div class="tray-heading"><h2>Projekto ekranai</h2><small>{packed.length?'Tempk ekraną į pasirinktą OUT arba spustelėk ekrano kortelę.':'Pasirink „Pridėti ekraną“ projekto šoninėje juostoje.'}</small></div>
   <div class="screen-list">
    {#each packed as p (mapItemKey(p))}
     <button draggable="true" class:proposed={p.suggested} aria-pressed={picked&&mapItemKey(p)===mapItemKey(picked)} class:picked={picked&&mapItemKey(p)===mapItemKey(picked)}
      style={'--screen-color:'+p.color} on:dragstart={e=>startTrayDrag(e,mapItemKey(p))} on:dragend={endTrayDrag}
      on:click={()=>{activeId=page;selectItem(p);}}>
      <strong>{mapItemName(p)}</strong>
      <span class:pending-text={p.suggested}>{p.suggested?'Nepriskirta · Siūloma ':''}OUT {p.output}</span>
      <small>{p.width/p.screen.panel.resX} × {p.height/p.screen.panel.resY} · {p.width} × {p.height} px</small>
      {#if roster.problems.has(p)}<small class="out-error">{roster.problems.get(p)}</small>{/if}
     </button>
    {/each}
   </div>
   {#if picked&&picked.output!==page}
    <button class="assign" on:click={()=>picked&&moveToPage(mapItemKey(picked),page)}>{picked.suggested?'Priskirti':'Perkelti'} „{mapItemName(picked)}“ į OUT {page}</button>
    <button on:click={()=>picked&&selectPage(picked.output)}>Rodyti OUT {picked.output}</button>
   {/if}
   {#if picked}
    <fieldset class="split-controls">
     <legend>{picked.screen.name} · Dalijimas</legend>
     <label>Dalijimo kryptis<select value={stripAxis} on:change={e=>{if(picked)axisChoice={id:picked.screen.id,axis:e.currentTarget.value==='y'?'y':'x'};}}>
      <option value="x">Per plotį (stulpeliais)</option><option value="y">Per aukštį (eilėmis)</option>
     </select></label>
     <div class="split-options" role="group" aria-label="Dalių skaičius">
      {#each splitCounts as count}
       <button class:active={regular?.axis===stripAxis&&regular.count===count} aria-pressed={regular?.axis===stripAxis&&regular.count===count}
        disabled={!canSplitScreen(picked.screen,count,stripAxis)} on:click={()=>divideScreen(count,stripAxis)}>{count} dalys</button>
      {/each}
      <button class:active={regular?.axis==='grid'} aria-pressed={regular?.axis==='grid'} disabled={!canSplitScreen(picked.screen,4,'grid')}
       on:click={()=>divideScreen(4,'grid')}>4 dalys (2 × 2)</button>
     </div>
     <button class="cut" class:active={cutting} aria-pressed={cutting} on:click={()=>{cutting=!cutting;error='';}}>Dalyti ranka</button>
     {#if oldSignal}<button on:click={useSignalParts}>Pagal komutaciją</button>{/if}
     {#if split||picked.part}<button on:click={()=>divideScreen(1,stripAxis)}>Sujungti dalis</button>{/if}
    </fieldset>
    {#if preset}
     <div class="hint"><button class="cut" on:click={()=>stackOutput()}>{preset.label}</button> {preset.description}</div>
    {/if}
    {#if cutting}
     <ScreenCut screen={picked.screen} {picked} oncut={cut} ondropPart={dropPart}/>
    {/if}
   {/if}
  </section>
 {/if}
 <div class="editbar">
 {#if picked && (view==='scene'||picked.output===page)}
  <div class="selection">
   {#if view==='output'}<div class="current-name"><strong>{mapItemName(picked)} · {picked.width} × {picked.height} px</strong>
    {#if roster.problems.has(picked)}<small class="out-error">{roster.problems.get(picked)} · OUT {page}</small>{/if}
    {#if picked.part&&panel==='screens'}<small>Vieta visame ekrane · X {picked.part.sourceX}, Y {picked.part.sourceY} px</small>{/if}
   </div>
   {:else}<label>Ekranas<select value={picked.screen.id} on:change={e=>onselect(e.currentTarget.value)}>
    {#each project.screens as s}<option value={s.id}>{s.name}</option>{/each}
   </select></label>{/if}
   <label>Spalva 1<input type="color" value={picked.color} on:change={e=>changePatternColor('color',e.currentTarget.value)}/></label>
   <label>Spalva 2<input type="color" value={mapSecondaryColor(picked)} on:change={e=>changePatternColor('secondaryColor',e.currentTarget.value)}/></label>
   {#if view==='output'}
    {#if picked.suggested}
     <button class="confirm" type="button" disabled={roster.problems.has(picked)}
      on:click={()=>picked&&placeOutput(mapItemKey(picked),{})}>Priskirti OUT {page}</button>
    {/if}
    <label>{picked.suggested?'Siūloma':'Išvestis'}<select aria-label="Išvestis" value={page} on:change={e=>picked&&moveToPage(mapItemKey(picked),+e.currentTarget.value)}>
    {#each pages as out}<option value={out}>OUT {out}</option>{/each}
   </select></label>{/if}
   {#each ['x','y'] as key}
    {@const axis=key as 'x'|'y'}
    {@const value=view==='output'?(target??picked)[axis]:picked.screen[axis]}
    <label>{key.toUpperCase()}, {view==='output'?'px':'m'}<input type="text" maxlength="100" title={mathHint} value={value}
     on:keydown={e=>numberKey(e,value,view==='output'?1:0.001)} on:change={e=>coordinate(axis,e.currentTarget)}/></label>
   {/each}
  </div>
 {/if}

 <div class="tools navigation" role="group" aria-label="Žemėlapio mastelis">
  <button on:click={()=>fit()} title="F virš žemėlapio">Sutalpinti</button>
  <button on:click={()=>zoom(camera.scale/1.2)} aria-label="Atitolinti">−</button>
  <output>{+(camera.scale*dpr*100).toFixed(1)} %</output>
  <button on:click={()=>zoom(camera.scale*1.2)} aria-label="Priartinti">+</button>
  <button on:click={()=>zoom(1/dpr)} title="Vienas projekto pikselis vienam monitoriaus pikseliui">1:1</button>
  {#if view==='scene'}<button disabled={!target||!visible.includes(target)} on:click={()=>target&&fit(target)}>Pasirinktas ekranas</button>{/if}
 </div>
 </div>
 {#if error}<p class="problem" role="alert">{error}</p>{/if}
 <div class="preview" class:panning={!!pan} bind:this={viewport} bind:clientWidth={vw} bind:clientHeight={vh}
  role="group" aria-label="Žemėlapio peržiūra" on:wheel|nonpassive={wheel} on:pointerdown={beginPan}
  on:pointermove={panMove} on:pointerup={endPan} on:pointercancel={endPan} on:lostpointercapture={endPan}>
   <canvas bind:this={canvas} aria-label={view==='output'?'Išvesties pikselių žemėlapis':'Sceninė kompozicija'}></canvas>
  <div class="art" class:drop-target={overCanvas} bind:this={frame}
   style={`left:${camera.x}px;top:${camera.y}px;width:${camera.scale*frameSize.width}px;height:${camera.scale*frameSize.height}px`}
   role="group" aria-label="Ekranų išdėstymas" on:dragover={e=>{acceptScreenDrag(e);overCanvas=e.defaultPrevented;}} on:dragleave={e=>{if(!(e.relatedTarget instanceof Node)||!frame.contains(e.relatedTarget))overCanvas=false;}} on:drop={dropScreen} on:pointermove={move} on:pointerup={finish} on:pointercancel={finish} on:lostpointercapture={finish}>

   {#if showRoutes && view==='output'}
    <SignalMapLayer items={visible} size={frameSize}/>
   {/if}
   {#if view==='output'&&!items.length}<div class="empty"><button on:click={()=>panel='screens'}>Priskirti ekraną į OUT {page}</button></div>{/if}
   {#each visible as p (mapItemKey(p))}
    <button class="hit" class:proposed={p.suggested} class:conflict={roster.problems.has(p)} class:current={picked&&mapItemKey(p)===mapItemKey(picked)}
     style={`left:${100*p.x/frameSize.width}%;top:${100*p.y/frameSize.height}%;width:${100*p.width/frameSize.width}%;height:${100*p.height/frameSize.height}%`}
     aria-label={'Pasirinkti ekraną '+mapItemName(p)} on:pointerdown={e=>start(e,p)} on:click={()=>selectItem(p)} on:dblclick={()=>fit(p)}></button>
    {#if p.part && !showRoutes && (cutting||p.screen.pixelMap?.split?.axis==='manual')}
     <span class="part-number" style={`left:${100*p.x/frameSize.width}%;top:${100*p.y/frameSize.height}%`}>{p.part.index+1}</span>
    {/if}
   {/each}
   {#if drag?.guides?.x!==undefined}<span class="snap-line vertical" style:left={100*drag.guides.x/frameSize.width+'%'}></span>{/if}
   {#if drag?.guides?.y!==undefined}<span class="snap-line horizontal" style:top={100*drag.guides.y/frameSize.height+'%'}></span>{/if}
  </div>
 </div>
 <p class="caption"><strong>{view==='output'?'OUT '+page:'Scena'}</strong>{frameSize.width} × {frameSize.height} px <span>{view==='output'?'Ratukas – mastelis · Vidurinis mygtukas – slinkimas · F – visas vaizdas':'Vienodas fizinis mastelis'}</span></p>
 {#if view==='output'}
  <div class="tools"><button disabled={!items.length} on:click={autoArrangePage}>Išdėstyti OUT {page}</button><button on:click={autoArrangeProject}>Išdėstyti visą projektą</button></div>
 {/if}
 {#if issues.length}<div class="problem" role="alert">{#each issues as issue}<p>{issue}</p>{/each}</div>{/if}

</section>
<style>
 .mapper .cut{color:#8eebd8;border-color:#427f72;font-weight:600}
 .history{display:flex;gap:4px;flex-wrap:wrap}
 .mapper .show-routes{display:flex;align-items:center;gap:7px;cursor:pointer}
 .mapper .show-routes input{min-height:0;accent-color:#83e3cf}
 .part-number{position:absolute;background:#0e1c26df;color:white;font:600 .76rem monospace;padding:2px 5px;pointer-events:none}
 .hint{font-size:.82rem;color:#ffe1ad;margin:10px 0 0}
 .mapper .art .hit.current{box-shadow:inset 0 0 0 2px #a5ffed}
 .mapper{background:var(--panel,#151e28);border:1px solid var(--line,#354352);border-radius:10px;overflow:hidden;color:#e3edf4}
 .top,.settings,.selection,.pages,.switch,.caption{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 .top,.settings,.selection,.pages{padding:12px 14px}.top{justify-content:space-between;border-bottom:1px solid var(--line,#354352)}
 .switch{background:#101820;border-radius:7px;padding:3px;gap:2px}.mapper button,.mapper select,.mapper input{font:inherit;font-size:.875rem;box-sizing:border-box}
 .mapper button,.mapper select,.mapper input{min-height:44px;background:#1a2934;color:#e3edf4;border:1px solid #3c5261;border-radius:5px;padding:6px 10px}
 .mapper button{cursor:pointer}.mapper button:disabled{opacity:.42;cursor:default}.mapper button:hover:not(:disabled){border-color:#68d7c6}
 .switch button{border-color:transparent;background:transparent}.mapper button.active{background:#22463f;color:#96f4df;border-color:#427f72}
 .mapper label{display:grid;gap:5px;font-size:.83rem;color:#bacbd6}.settings,.selection{align-items:flex-end;column-gap:12px}
 .mapper input[type=text]{width:110px;font-variant-numeric:tabular-nums}.mapper select{max-width:100%}.mapper input[type=color]{width:54px;padding:4px;cursor:pointer}.times{align-self:flex-end;margin-bottom:12px;color:#8da4b2}
 .snap-line{position:absolute;background:#69ffec;box-shadow:0 0 3px #001c23;pointer-events:none;z-index:3}
 .snap-line.vertical{top:0;bottom:0;width:2px;transform:translateX(-1px)}
 .snap-line.horizontal{left:0;right:0;height:2px;transform:translateY(-1px)}
 .navigation{align-items:center;padding-bottom:10px}
 .navigation output{min-width:68px;text-align:center;font-variant-numeric:tabular-nums}
 .mapper .navigation label{display:flex;flex-direction:row;align-items:center;gap:4px}
 .navigation input[type=number]{width:66px}
 .preview{position:relative;overflow:hidden;isolation:isolate;height:68vh;background:#0b1118;touch-action:none;overscroll-behavior:contain}
 .preview.panning,.preview.panning .hit{cursor:grabbing}
 .art{position:absolute;overflow:hidden;outline:1px solid #40505a;touch-action:none}
 canvas{display:block;width:100%;height:100%}.mapper .hit{position:absolute;background:transparent;border:0;border-radius:0;padding:0;min-height:0;cursor:grab}
 .mapper .hit.current{box-shadow:inset 0 0 0 1px #e6fff6aa}.mapper .hit:focus-visible{outline:2px solid white;outline-offset:-3px}.mapper .hit:active{cursor:grabbing}
 .caption{margin:0;padding:8px 14px;font: .82rem monospace;color:#b1c2ce;background:#101922}.caption strong{color:#8ce5cd}.caption span{margin-left:auto}
 .selection label:first-child{min-width:120px;max-width:100%}.selection label:first-child select{max-width:220px}
 .problem{margin:8px 14px 14px;padding:8px 12px;color:#ffcf99;background:#3a2a19;border-radius:5px}.problem p{margin:4px 0}
 .pages{padding-bottom:4px;gap:8px}.mapper .page{display:grid;gap:3px;text-align:left;padding:8px 14px;min-width:124px}.page small,.screen-list small{font: .75rem monospace;color:#b2c6d0}.mapper .page.active{box-shadow:inset 0 -2px #83e3cf}
 .mapper .add{border-style:dashed}.tray{padding:10px 14px 14px;border-top:1px solid var(--line,#354352)}.tray-heading{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin-bottom:8px}.tray-heading h2{font-size:.95rem;margin:0}.tray-heading small{color:#b5c7d1;font-size:.82rem}
 .screen-list{display:flex;flex-direction:row;gap:7px;flex-wrap:wrap;max-height:172px;overflow:auto}.mapper .screen-list button{display:grid;gap:3px;min-width:124px;max-width:100%;text-align:left;border-left:4px solid var(--screen-color);cursor:grab}.screen-list strong,.current-name{overflow-wrap:anywhere}.mapper .screen-list .picked{background:#253a46;outline:1px solid #a4c1ce;outline-offset:-2px}.mapper .assign{margin-top:10px;background:#24463f;color:#b6f2df}
 .empty{position:absolute;inset:0;display:grid;place-items:center;color:#90a3b1;pointer-events:none}.empty button{pointer-events:auto}.art.drop-target{outline:3px solid #83e3cf}.tools{display:flex;gap:8px;flex-wrap:wrap;padding:10px 14px 0}.current-name{align-self:center}
 .split-controls{display:flex;align-items:flex-end;flex-wrap:wrap;gap:8px;border:0;border-top:1px solid var(--line,#354352);padding:6px 0 0;margin:12px 0 0;min-width:0}.split-controls legend{padding:0 8px 0 0;font-size:.85rem;font-weight:650}.split-options{display:flex;flex-wrap:wrap;gap:5px}.current-name small{display:block;margin-top:4px;font: .75rem monospace;color:#b2c6d0}

 .mapper .top,.mapper .pages,.editbar,.mapper .extras{padding:8px 12px;gap:8px}
 .mapper .top{justify-content:flex-start}
 .mapper .menus,.editbar{display:flex;align-items:center;flex-wrap:wrap;gap:6px}
 .menus,.editbar .navigation{margin-left:auto}
 .mapper .history button{font-size:1.13rem;line-height:1;width:34px;padding:0}
 .mapper button:not(.hit),.mapper select,.mapper input:not([type=checkbox]){min-height:34px;padding:5px 9px;font-size:.82rem}
 .mapper .page{display:flex;align-items:center;gap:8px;min-width:0}
 .mapper .page small{color:#a1dbd0}
 .editbar{border-top:1px solid var(--line,#354352)}
 .editbar .selection,.editbar .navigation{padding:0;gap:6px;align-items:center}
 .mapper .selection label{display:flex;align-items:center;gap:5px;flex-wrap:wrap}
 .mapper .selection input[type=text]{width:86px}
 .mapper .selection input[type=color]{width:36px;padding:2px}
 .current-name{font-size:.83rem;margin-right:6px}
 .mapper .navigation output{min-width:54px;font-size:.82rem}
 .mapper .preview{width:100%;height:auto;aspect-ratio:16/9;min-height:300px;max-height:68vh}
 .mapper .preview canvas{position:absolute;inset:0}
 .mapper .extras,.mapper .settings,.mapper .tray{background:#101922}
 .mapper .extras input[type=checkbox]{min-height:0;accent-color:#83e3cf}
 @media(max-width:850px){.menus,.editbar .navigation{margin-left:0}}
 .mapper .pages{max-height:142px;overflow:auto;align-items:stretch;scrollbar-width:thin}
 .mapper button.page{display:grid;align-content:center;justify-items:start;gap:4px;padding-block:7px}
 .page>span{display:flex;align-items:center;gap:8px}
 .page .out-count{font-size:.7rem;font-weight:550;color:#a6c4ca}
 .page.active .out-count{color:#8ce5cd}
 .mapper .pending-text{color:#ffcf83}
 .mapper .out-error,.mapper .current-name .out-error,.mapper .screen-list .out-error{color:#ffac98}
 .mapper .hit.proposed{outline:2px dashed #ffce80;outline-offset:-3px}
 .mapper .hit.conflict{outline:2px solid #ff7b65;outline-offset:-3px}
 .mapper .hit.conflict.proposed{outline-style:dashed}
 .mapper .hit:focus-visible{outline:2px solid white;outline-offset:-4px}
 .mapper .screen-list .proposed{border-block-style:dashed;border-right-style:dashed}
 .proposals,.proposals>span{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
 .proposals{padding:0 12px 8px;font-size:.75rem;color:#e0c493}
 .proposals i{width:17px;height:12px;border:1.5px dashed #ffce80;border-radius:2px}
 .mapper .proposals button,.mapper .confirm{background:#1b3d3a;color:#aef7e4;border-color:#427f72}
 .mapper .proposals button:not(.hit){font-size:.75rem;min-height:28px}
</style>

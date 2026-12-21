import type {Project,Screen} from './project.ts';
import {exportMark} from './export-mark.ts';
import {drawExportFooter,exportFooterHeight} from './export-footer.ts';
import {defaultMap,mapColor,outputDimensions,outputIssues,sceneLayout,type MapItem,type SceneExportScale} from './map-layout.ts';
import {createPixelMap,exportMap,type PixelMapFormat} from './pixel-map.ts';

export type ExportTab='report'|'drawing'|'geometry'|'map'|'import'|'transport'|'foh';
export type MapTarget='screen'|'scene'|number;
export type FohView={zone:string;showLabels:boolean;showUnused:boolean};
export type DrawingViews={front?:string;plan?:string;model?:string;modelReady?:boolean;modelFront?:boolean};
export type ExportFile={blob:Blob;filename:string};

export const safeName=(name:string)=>name.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').slice(0,70)||'LED';
export async function pixelFile(project:Project,screen:Screen,target:MapTarget,packed:MapItem[],format:PixelMapFormat,scale:SceneExportScale){
 const settings=project.pixelMap??defaultMap;
 const mark=exportMark(project);
 if(target==='screen')return createPixelMap(screen,format,settings.style,mapColor(screen,project.screens.indexOf(screen)),mark);
 const name=project.name.trim().slice(0,100)||'LED projektas';
 if(target==='scene'){
  const scene=sceneLayout(project.screens,settings);
  return exportMap(scene.items,{...settings,sceneExportScale:scale},'scene',project.name,name+'-scenine-kompozicija',format,mark);
 }
 const entries=packed.filter(p=>p.output===target);
 const issue=outputIssues(entries,settings)[0];
 if(issue)throw Error(issue);
 return exportMap(entries,outputDimensions(settings,target),'output',project.name,'OUT-'+target+'-'+name,format,mark);
}

export async function frontPNG(svg:SVGSVGElement,width:number,mark:string){
 const drawingHeight=Math.round(width*.7),footer=exportFooterHeight(width);
 svg.setAttribute('xmlns','http://www.w3.org/2000/svg');
 svg.setAttribute('width',String(width));
 svg.setAttribute('height',String(drawingHeight));
 const url=URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)],{type:'image/svg+xml'}));
 const canvas=document.createElement('canvas');
 try{
  const img=new Image();
  img.src=url;
  await img.decode();
  canvas.width=width;
  canvas.height=drawingHeight+footer;
  const ctx=canvas.getContext('2d');
  if(!ctx)throw Error('Nepavyko sukurti brėžinio.');
  ctx.fillStyle='#10151d';
  ctx.fillRect(0,0,width,drawingHeight);
  ctx.drawImage(img,0,0);
  drawExportFooter(ctx,mark,width,drawingHeight,footer);
  return await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>{
   if(blob?.size)resolve(blob);else reject(Error('Nepavyko sukurti PNG. Pasirinkite mažesnę raišką.'));
  },'image/png'));
 }finally{
  canvas.width=canvas.height=0;
  URL.revokeObjectURL(url);
 }
}

export async function transportFile(project:Project,truck:number|'all',level:number|'all',format:'pdf'|'png'):Promise<ExportFile>{
 if(!project.transport)throw Error('Projekte nėra krovinio.');
 const [{transportSheets,transportPDF},response]=await Promise.all([
  import('./transport-export.ts'),fetch('/fonts/OpenSans-Latin.base64')
 ]);
 if(!response.ok)throw Error('Nepavyko įkelti brėžinio šrifto.');
 const sheets=transportSheets(project.transport,truck,level);
 const {blob,pages}=transportPDF(sheets,project,await response.text());
 const name=safeName(project.name)+'-transportas'+(truck==='all'?'':'-'+(truck+1))+(level==='all'?'':'-sluoksnis-'+level);
 if(format==='pdf')return {blob,filename:name+'.pdf'};
 // Rasterize the same vector pages one by one so no layers are hidden or scaled from a preview.
 const {openDrawingPdf}=await import('./drawing-pdf');
 const pdf=await openDrawingPdf(blob);
 try{
  if(pages.length===1)return {blob:await pdf.renderPage(1),filename:name+'.png'};
  const {zipSync}=await import('fflate');
  const files:Record<string,Uint8Array>={};
  for(let i=0;i<pages.length;i++){
   const image=await pdf.renderPage(i+1);
   files[pages[i]+'.png']=new Uint8Array(await image.arrayBuffer());
  }
  return {blob:new Blob([zipSync(files,{level:0})],{type:'application/zip'}),filename:name+'.zip'};
 }finally{await pdf.destroy();}
}

export type FohFormat='svg'|'png'|'pdf'|'cables'|'gear';
export async function fohFile(project:Project,view:FohView,format:FohFormat){
 const graph=project.fohDiagram;
 if(!graph?.devices.length)throw Error('Schemoje nėra įrangos.');
 const {fohCsv,gearCsv,diagramView,zonesFor}=await import('./foh-diagram.ts');
 const mark=exportMark(project);
 if(format==='cables'||format==='gear'){
  const csv=format==='cables'?fohCsv(graph,mark):gearCsv(graph,mark);
  return {blob:new Blob([csv],{type:'text/csv;charset=utf-8'}),filename:format==='cables'?'Signalo-kabeliai.csv':'Įranga.csv'};
 }
 const diagram=diagramView(graph,view.zone);
 if(!diagram.devices.length)throw Error('Pasirinktoje zonoje nėra įrangos.');
 const title=project.name+' · '+(zonesFor(graph).find(z=>z.id===view.zone)?.name??'Signalo schema');
 const {exportDiagram}=await import('./signal-diagram-export.ts');
 const blob=await exportDiagram(diagram,title,format,view.showLabels,view.showUnused,mark);
 return {blob,filename:safeName(title)+'.'+format};
}

import {jsPDF} from 'jspdf';
import {vehicles,pack,totals,trucksOf,type Fleet} from './transport.ts';
import {exportMark} from './export-mark.ts';

const f=(n:number)=>n.toLocaleString('lt-LT',{maximumFractionDigits:2}).replace(/\u00a0/g,' ');
const code=(line:number)=>String(line+1).padStart(2,'0');


// Use the same packing result as the editor, including manually rotated or repositioned cases.
// A layer of its own keeps lower cases visible even under a different type of cargo.
export function transportSheets(fleet:Fleet,truck:number|'all',layer:number|'all'){
 const sheets=trucksOf(fleet).flatMap((plan,index)=>{
  if((truck!=='all'&&truck!==index)||!plan.lines.length)return [];
  const {placed}=pack(plan);
  const stats=totals(plan,placed);
  const requested=plan.lines.reduce((n,line)=>n+line.qty,0);
  const levels=Math.max(1,...placed.map(p=>p.level));
  const layers=layer==='all'?Array.from({length:levels},(_,i)=>i+1):[layer];
  return layers.filter(level=>level>=1&&level<=levels).map(level=>{
   const boxes=placed.filter(p=>p.level===level);
   const legend=plan.lines.flatMap((line,i)=>{
    const count=boxes.filter(p=>p.line===i).length;
    return count?[{line,i,count}]:[];
   });
   return {index,vehicle:vehicles[plan.vehicle],level,levels,boxes,legend,stats,requested,loaded:placed.length};
  });
 });
 if(!sheets.length)throw Error('Pasirinkite transporto priemonę su kroviniu ir esamą sluoksnį.');
 return sheets;
}

// Match the hue of each cargo type in the interactive 2D plan.
function color(line:number):[number,number,number]{
 const h=((line*59+170)%360)/30;
 const channel=(n:number)=>Math.round(255*(.30-.135*Math.max(-1,Math.min((n+h)%12-3,9-(n+h)%12,1))));
 return [channel(0),channel(8),channel(4)];
}

export function transportPDF(sheets:ReturnType<typeof transportSheets>,project:{name:string;revision?:string},font:string){
 const doc=new jsPDF({orientation:'landscape',unit:'mm',format:'a4',compress:true,putOnlyUsedFonts:true});
 doc.addFileToVFS('OpenSans.ttf',font);
 doc.addFont('OpenSans.ttf','OpenSans','normal');
 doc.setFont('OpenSans');
 const ink='#152936',muted='#465f70',accent='#096960',warn='#a13718';
 const pages:string[]=[];
 function label(value:string,x:number,y:number,size:number,width:number,fill=ink,align:'left'|'center'|'right'='left'){
  const text=value.replace(/\s+/g,' ').trim();
  doc.setFontSize(size);
  const actual=doc.getTextWidth(text);
  if(actual>width)doc.setFontSize(size*width/actual);
  doc.setTextColor(fill);
  doc.text(text,x,y,{align});
 }
 for(const sheet of sheets){
  const {index,level,levels,stats,boxes,legend,loaded,requested}=sheet;
  const [name,length,width,height]=sheet.vehicle;
  const truck='Nr. '+(index+1)+' · '+name;
  const notices=[
   loaded<requested?'Nepakrauta '+(requested-loaded)+' vnt.':'',
   stats.unknown?'Nežinomo svorio dėžės · '+stats.unknown:'',
   stats.kg>stats.capacity?'Viršyta keliamoji galia · '+f(stats.kg-stats.capacity)+' kg':''
  ].filter(Boolean);
  const scale=Math.min(267/length,86/width);
  const w=length*scale,h=width*scale,x=(297-w)/2,y=50+(86-h)/2;
  const perPage=12;
  for(let offset=0;offset<Math.max(1,legend.length);offset+=perPage){
   if(pages.length)doc.addPage();
   pages.push('Transportas-'+(index+1)+'-sluoksnis-'+level+(offset?'-'+(offset/perPage+1):''));
   doc.setFillColor(accent);doc.rect(12,10,1.4,14,'F');
   label('PAKROVIMO PLANAS  /  VAIZDAS IŠ VIRŠAUS',17,13,9,154,accent);
   label(project.name,17,22,17,160);
   label(truck,285,14,12,100,ink,'right');
   label('Sluoksnis '+level+' / '+levels+'    ·    '+boxes.length+' vnt.',285,22,11,100,accent,'right');
   doc.setFillColor('#edf4f5');doc.roundedRect(12,28,273,10,1.5,1.5,'F');
   label('Pakrauta '+loaded+' / '+requested+' vnt.',15,34.5,9,48);
   label('Žinomas svoris '+f(stats.kg)+' / '+f(stats.capacity)+' kg',66,34.5,9,78);
   label('Užimta '+f(stats.used)+' m    ·    Laisva gale '+f(stats.free)+' m',149,34.5,9,81);
   label('Kėbulo aukštis '+f(height/100)+' m',282,34.5,9,49,muted,'right');

   label('PRIEKIS',x,y-3,8.5,35,muted);
   label(f(length/100)+' × '+f(width/100)+' m',148.5,y-3,9,68,ink,'center');
   label('GALAS',x+w,y-3,8.5,35,muted,'right');
   doc.setLineWidth(.38);doc.setDrawColor('#415969');doc.setFillColor('#f2f5f7');doc.rect(x,y,w,h,'FD');
   doc.setDrawColor('#d5dfe6');doc.setLineWidth(.16);
   for(let cm=100;cm<length;cm+=100)doc.line(x+cm*scale,y,x+cm*scale,y+h);
   for(const box of boxes){
    const dx=x+box.x*scale,dy=y+box.y*scale,bw=box.l*scale,bh=box.w*scale;
    doc.setFillColor(...color(box.line));doc.setDrawColor('#ffffff');doc.setLineWidth(Math.min(.27,bw*.1,bh*.1));
    doc.rect(dx,dy,bw,bh,'FD');
    const size=Math.min(12,bh*1.65,bw*1.6);
    if(size>=2)label(code(box.line),dx+bw/2,dy+bh/2+size*.12,size,bw*.82,'#ffffff','center');
   }
   if(!boxes.length)label('Krovinys nepakrautas',148.5,y+h/2,13,120,warn,'center');
   doc.setDrawColor('#415969');doc.setLineWidth(.32);doc.rect(x,y,w,h);
   for(let cm=0;cm<length;cm+=100){
    const pos=x+cm*scale;
    doc.line(pos,y+h,pos,y+h+1.3);
    if(length-cm>30)label(f(cm/100)+' m',pos,y+h+4.8,7.5,11,muted,'center');
   }
   label(f(length/100)+' m',x+w,y+h+4.8,7.5,13,muted,'center');
   label('ŠIO SLUOKSNIO KROVINYS'+(offset?'  /  TĘSINYS':''),12,149,8.5,89,accent);
   if(notices.length)label(notices.join('    ·    '),285,149,9,180,warn,'right');
   legend.slice(offset,offset+perPage).forEach(({line,i,count},j)=>{
    const lx=j<6?12:152,ly=156+j%6*7;
    doc.setFillColor(...color(i));doc.roundedRect(lx,ly-3.8,9,5,1,1,'F');
    label(code(i),lx+4.5,ly,8,7,'#ffffff','center');
    label(line.name,lx+12,ly,9,67);
    label([line.l,line.w,line.h].map(f).join(' × ')+' cm',lx+82,ly,8.5,34,muted);
    label(count+' vnt.',lx+133,ly,9,16,ink,'right');
   });
  }
 }
 for(let i=0;i<pages.length;i++){
  doc.setPage(i+1);doc.setDrawColor('#cfdbdf');doc.setLineWidth(.25);doc.line(12,196,285,196);
  label(exportMark(project),12,202,8.5,210,muted);
  label((i+1)+' / '+pages.length,285,202,8.5,40,muted,'right');
 }
 return {blob:doc.output('blob'),pages};
}

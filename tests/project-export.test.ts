import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {cadBounds,cadFrame,cadSizes} from '../src/lib/cad-png.ts';
import {validMapSize} from '../src/lib/map-layout.ts';
import {pack,type Plan} from '../src/lib/transport.ts';
import {transportSheets,transportPDF} from '../src/lib/transport-export.ts';

test('bend export includes rotated dimensions, normal labels and its footer in the requested resolution',()=>{
 const ctx={font:'',measureText:()=>({width:2000} as TextMetrics)};
 const bounds=cadBounds([
  {type:'line',layer:'KAMPAI',a:{x:0,y:-30},b:{x:800,y:400}},
  {type:'text',layer:'MATMENYS',at:{x:0,y:0},height:60,text:'A'},
  {type:'text',layer:'MATMENYS',at:{x:1200,y:0},height:60,text:'B',rotation:90}
 ],ctx);
 assert.deepEqual(bounds,{left:-1000,right:1254,top:1000,bottom:-1000});
 const preview=cadFrame(bounds,3200,false);
 const exported=cadFrame(bounds,8192,true);
 assert.ok(exported.scale>preview.scale*2.5);
 assert.equal(exported.width,8192);
 assert.equal(exported.drawingHeight+exported.footer,exported.height);
 assert.ok(exported.footer>0);
 for(const side of cadSizes){
  for(const rect of [bounds,{...bounds,right:30000},{...bounds,top:30000}]){
   const {originX,originY,width,height,drawingHeight,scale}=cadFrame(rect,side,true);
   assert.ok(validMapSize(width,height)&&Math.max(width,height)<=side);
   assert.ok(originX+rect.left*scale>0&&originX+rect.right*scale<width);
   assert.ok(originY-rect.top*scale>0&&originY-rect.bottom*scale<drawingHeight);
  }
  assert.equal(cadFrame({...bounds,right:30000},side,true).width,side);
 }
});

const transparent={name:'TRANSPARENT 1x0.5',l:110,w:64,h:74,kg:85,qty:120,stack:true,maxLevel:3,rotate:true};
const trailer:Plan={vehicle:9,lines:[transparent]};
const empty:Plan={vehicle:6,lines:[]};
test('truck and layer selection respects the packed cases and manually rotated positions',()=>{
 const solo:Plan={vehicle:6,lines:[{...transparent,qty:1}]};
 const [box]=pack(solo).placed;
 solo.positions=[{...box,x:200,y:15,l:box.w,w:box.l}];
 const fleet={trucks:[trailer,empty,solo],active:2};
 const all=transportSheets(fleet,'all','all');
 assert.deepEqual(all.map(s=>[s.index,s.level,s.boxes.length]),[[0,1,40],[0,2,40],[0,3,40],[2,1,1]]);
 assert.deepEqual(all[3].boxes,solo.positions);
 assert.equal(all[0].stats.kg,10200);
 assert.equal(new Set(all.slice(0,3).flatMap(s=>s.boxes.map(p=>p.key))).size,120);
 assert.deepEqual(transportSheets(trailer,0,2),[all[1]]);
 assert.throws(()=>transportSheets(fleet,1,'all'));
 assert.throws(()=>transportSheets(fleet,2,3));
});

test('transport PDF includes every cargo type, continued legends, unplaced counts and vehicle warnings',async()=>{
 const font=readFileSync(new URL('../static/fonts/OpenSans-Latin.base64',import.meta.url),'utf8');
 const lines=Array.from({length:13},(_,i)=>({name:'Įranga '+(i+1),l:40,w:40,h:50,kg:i===0?null:90,qty:1,stack:false}));
 const solo:Plan={vehicle:6,lines:[...lines,{...transparent,l:1800,w:1000,qty:2}]};
 const sheets=transportSheets({trucks:[solo,trailer],active:0},'all','all');
 const {blob,pages}=transportPDF(sheets,{name:'Bandomasis vežimas',revision:'2.3'},font);
 assert.equal(pages.length,5);
 assert.equal(new Set(pages).size,5);
 const task=getDocument({data:new Uint8Array(await blob.arrayBuffer()),useSystemFonts:true});
 try{
  const pdf=await task.promise;
  assert.equal(pdf.numPages,pages.length);
  const text=async(i:number)=>{
   const page=await pdf.getPage(i);
   const content=await page.getTextContent();
   return content.items.flatMap(item=>'str' in item?[item.str]:[]).join(' ').replace(/\s+/g,' ');
  };
  const first=await text(1);
  assert.match(first,/Bandomasis vežimas/);
  assert.match(first,/PRIEKIS.*GALAS/);
  assert.match(first,/Nepakrauta 2 vnt/);
  assert.match(first,/Nežinomo svorio dėžės · 1/);
  assert.match(first,/Projekto versija 2.3/);
  assert.match(await text(2),/TĘSINYS.*Įranga 13/);
  assert.match(await text(5),/Nr. 2.*Sluoksnis 3 \/ 3.*40 vnt/);
 }finally{await task.destroy();}
});

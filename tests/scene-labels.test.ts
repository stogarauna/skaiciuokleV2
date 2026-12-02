import assert from 'node:assert/strict';
import {test} from 'node:test';
import {paintMap} from '../src/lib/pixel-map.ts';
import type {MapItem} from '../src/lib/map-layout.ts';

const strip:MapItem={
 screen:{id:'front',name:'Priekis dešinėje',cols:28,rows:2,x:0,y:0,removed:[],
  panel:{name:'P4',resX:104,resY:104,widthM:.5,heightM:.5,power:null,weightKg:null}},
 output:0,color:'#000000',x:0,y:0,width:530,height:38
};
function recordScene(item:MapItem|MapItem[],width:number,height:number,name:string){
 const labels:{text:string;font:number;color:string;x:number;y:number;maxWidth:number}[]=[];
 let origin={x:0,y:0},logoOrigin:{x:number;y:number}|undefined;
 const ctx={
  font:'',fillStyle:'',textAlign:'',textBaseline:'',
  save(){},restore(){},beginPath(){},rect(){},clip(){},translate(x:number,y:number){origin={x,y};},fillRect(){},strokeRect(){},
  moveTo(){},lineTo(){},stroke(){},scale(){},bezierCurveTo(){},closePath(){},fill(){logoOrigin=origin;},
  measureText(text:string){return {width:parseFloat(this.font.match(/[\d.]+(?=px)/)?.[0]??'0')*text.length*.58};},
  fillText(text:string,x:number,y:number,maxWidth:number){labels.push({text,font:Number(this.font.match(/[\d.]+(?=px)/)?.[0]),color:this.fillStyle,x,y,maxWidth});}
 };
 paintMap(ctx as unknown as CanvasRenderingContext2D,Array.isArray(item)?item:[item],{width,height,style:'test'},'scene',name);
 return {labels,logoOrigin};
}
function render(item:MapItem,width=2048,height=1152){
 return recordScene(item,width,height,'Projektas').labels.slice(-3);
}
test('thin scene strips display the screen name and both units side by side at a readable size',()=>{
 const [title,pixels,metres]=render(strip);
 assert.deepEqual([title.text,pixels.text,metres.text],['Priekis dešinėje','2912 × 208 px','14 × 1 m']);
 assert.equal(title.y,pixels.y);
 assert.equal(pixels.y,metres.y);
 assert.ok(title.x<pixels.x && pixels.x<metres.x);
 assert.ok(pixels.font>=18 && metres.font>=15);
 assert.notEqual(pixels.color,strip.color);
 const doubled=render({...strip,width:strip.width*2,height:strip.height*2},4096,2304);
 assert.equal(doubled[1].font,2*pixels.font);
});
test('scene dimensions describe each screen and the gap without a full-width ruler',()=>{
 const second={...strip,x:strip.width*2};
 const {labels}=recordScene([strip,second],2048,1152,'Projektas');
 assert.deepEqual(labels.filter(label=>/^\d+ m$/.test(label.text)).map(label=>label.text),['14 m']);
 assert.equal(labels.filter(label=>label.text==='14 × 1 m').length,2);
});
test('taller scene screens stack labels and a long name does not shrink the resolution',()=>{
 const square={...strip,width:170,height:170};
 const [title,pixels,metres]=render(square);
 assert.ok(title.y<pixels.y && pixels.y<metres.y);
 assert.equal(title.x,pixels.x);
 const longName={...square,screen:{...square.screen,name:'A'.repeat(200)}};
 assert.equal(render(longName)[1].font,pixels.font);
});
test('renamed projects share the scene header with the logo at wide and portrait sizes',()=>{
 const name='M-1 muzikos apdovanojimai Žalgirio arenoje – pagrindinės scenos LED ekranų planas';
 for(const [width,height] of [[3840,2160],[1080,1920]]){
  const {logoOrigin,labels}=recordScene(strip,width,height,name);
  assert.ok(logoOrigin && logoOrigin.x>width*.7 && logoOrigin.y>0);
  const lines=labels.filter(text=>text.color==='#f3f7fa');
  assert.equal(lines.length,2);
  assert.equal(lines.map(line=>line.text).join(' '),name);
  assert.ok(lines[1].y>lines[0].y);
  assert.ok(lines.every(line=>line.x+line.maxWidth<logoOrigin.x));
 }
});

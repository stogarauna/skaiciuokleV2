import assert from 'node:assert/strict';
import {test} from 'node:test';
import {paintMap} from '../src/lib/pixel-map.ts';
import type {MapItem} from '../src/lib/map-layout.ts';

const strip:MapItem={
 screen:{id:'front',name:'Priekis dešinėje',cols:28,rows:2,x:0,y:0,removed:[],
  panel:{name:'P4',resX:104,resY:104,widthM:.5,heightM:.5,power:null,weightKg:null}},
 output:0,color:'#000000',x:0,y:0,width:530,height:38
};
function render(item:MapItem,width=2048,height=1152){
 const labels:{text:string;font:number;color:string;x:number;y:number}[]=[];
 const ctx={
  font:'',fillStyle:'',textAlign:'',textBaseline:'',
  save(){},restore(){},beginPath(){},rect(){},clip(){},translate(){},fillRect(){},strokeRect(){},
  moveTo(){},lineTo(){},stroke(){},
  measureText(text:string){return {width:parseFloat(this.font.match(/[\d.]+(?=px)/)?.[0]??'0')*text.length*.58};},
  fillText(text:string,x:number,y:number){labels.push({text,font:Number(this.font.match(/[\d.]+(?=px)/)?.[0]),color:this.fillStyle,x,y});}
 };
 paintMap(ctx as unknown as CanvasRenderingContext2D,[item],{width,height,style:'test'},'scene','Projektas');
 return labels.slice(-3);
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
test('taller scene screens stack labels and a long name does not shrink the resolution',()=>{
 const square={...strip,width:170,height:170};
 const [title,pixels,metres]=render(square);
 assert.ok(title.y<pixels.y && pixels.y<metres.y);
 assert.equal(title.x,pixels.x);
 const longName={...square,screen:{...square.screen,name:'A'.repeat(200)}};
 assert.equal(render(longName)[1].font,pixels.font);
});

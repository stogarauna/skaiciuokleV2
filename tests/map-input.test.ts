import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mapNumber,snapOutput} from '../src/lib/map-input.ts';

test('map fields calculate operator precedence, parentheses and Lithuanian decimals',()=>{
 for(const [text,expected] of [
  ['512+512',1024],[' 2048 - (128 + 16) * 2 ',1760],['3840/2+128',2048],
  ['1,5 × 256',384],['2x2x2',8],['−0,25 + .125',-.125],['1024 ÷ 4 / 2',128],
  ['(0.1+0.2)*10',3],['5/2',2.5],['512-512',0],['-(-5)',5]
 ] as const)assert.equal(mapNumber(text),expected,text);
});

test('map fields reject partial expressions, division by zero, and non-arithmetic syntax',()=>{
 for(const text of ['','   ','2 2','2+','512/0','5/(1/0)','(2','1)','x','2**4','1,2.4','1e3',
  'Math.round(123)','2;alert(1)','3px','1'.repeat(101)])assert.ok(Number.isNaN(mapNumber(text)),text);
});

const frame={width:4096,height:2160},preview={width:1024,height:540};
const other={x:512,y:512,width:512,height:512};
const snap=(x:number,y:number,enabled=true)=>snapOutput({x,y,width:256,height:256},[other],frame,preview,enabled);
test('adjacent edges meet exactly on each side including small gaps and overlaps',()=>{
 assert.deepEqual(snap(1044,519),{x:1024,y:512,guides:{x:1024,y:512}});
 assert.deepEqual(snap(260,628),{x:256,y:628,guides:{x:512}});
 assert.deepEqual(snap(632,1010),{x:632,y:1024,guides:{y:1024}});
 assert.deepEqual(snap(774,232),{x:768,y:256,guides:{x:1024,y:512}});
 assert.deepEqual(snap(1029,1031),{x:1024,y:1024,guides:{x:1024,y:1024}});
});
test('snap range follows preview scale, ignores distant edges and can be disabled',()=>{
 assert.equal(snap(1056,622).x,1024);
 assert.equal(snap(1057,622).x,1057);
 assert.equal(snap(1030,1450).x,1030);
 assert.deepEqual(snap(1030.3,505.8,false),{x:1030,y:506,guides:{}});
 assert.deepEqual(snap(18,1890),{x:0,y:1904,guides:{x:0,y:2160}});
 assert.deepEqual(snap(-15,2000,false),{x:0,y:1904,guides:{}});
 const box={x:1039,y:624,width:256,height:256};
 assert.equal(snapOutput(box,[other],frame,frame).x,1039);
 assert.equal(snapOutput(box,[],frame,preview).x,1039);
});
test('an alignment guide does not pull the part into a third rectangle',()=>{
 const blocker={x:1090,y:498,width:96,height:20};
 const result=snapOutput({x:1033,y:528,width:256,height:256},[other,blocker],frame,preview);
 assert.equal(result.x,1024);
 assert.ok(result.y>=518);
});

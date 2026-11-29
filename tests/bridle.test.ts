import assert from 'node:assert/strict';
import test from 'node:test';
import {solveBridle} from '../src/lib/bridle.ts';
test('centred 45 degree legs each carry half the vertical load',()=>{
 const s=solveBridle({span:6,offset:3,leftHeight:3,rightHeight:3,mass:1000})!;
 assert.equal(s.angle,90);
 assert.ok(Math.abs(s.left.tension!-9.80665/Math.sqrt(2))<1e-10);
 assert.equal(s.left.tension,s.right.tension);
});
test('different anchor heights balance both force components',()=>{
 const s=solveBridle({span:8,offset:3,leftHeight:4,rightHeight:2,mass:1000})!;
 assert.equal(s.left.length,5);
 assert.ok(Math.abs(s.left.vertical!+s.right.vertical!-9.80665)<1e-10);
 assert.ok(Math.abs(s.left.tension!*3/5-s.right.tension!*5/Math.sqrt(29))<1e-10);
});
test('geometry without mass and invalid inputs',()=>{
 const geo={span:6,offset:2,leftHeight:4,rightHeight:2};
 assert.equal(solveBridle(geo)?.left.tension,undefined);
 for(const offset of [-1,0,6,7])assert.equal(solveBridle({...geo,offset}),undefined);
});

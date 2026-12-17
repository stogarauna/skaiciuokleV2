import assert from 'node:assert/strict';
import {pack,totals,validPlan,fits} from '../src/lib/transport.ts';
const line={name:'Transparent',qty:120,l:110,w:64,h:74,kg:85,stack:true};
const plan={vehicle:10,lines:[line]};
const {placed}=pack(plan);
assert.equal(placed.length,120);
assert.equal(totals(plan,placed).kg,10200);
assert.equal(totals(plan,placed).volume,62.5152);
assert.deepEqual(pack({...plan,positions:[...placed].reverse()}).placed,[...placed].reverse());
for(const rotate of [true,false])for(const maxLevel of [1,2,3,4]){
 const p={...plan,lines:[{...line,rotate,maxLevel}]};
 const r=pack(p);
 assert.equal(r.placed.length+(r.missed[0]??0),120);
 for(const b of r.placed){
  assert.ok(b.level<=maxLevel);
  assert.ok(rotate||b.l===110);
  assert.ok(fits(b,r.placed.filter(a=>a!==b),p));
 }
}
const small={vehicle:0,limitWeight:true,lines:[{...line,kg:800,qty:3},{...line,qty:1,kg:null}]};
const r=pack(small);
assert.deepEqual(r.overweight,[2,0]);
assert.equal(totals(small,r.placed).unknown,1);
assert.equal(totals(small,r.placed).kg,800);
assert.ok(validPlan(plan));
assert.ok(!validPlan({...plan,lines:[{...line,maxLevel:-1}]}));
assert.ok(!validPlan({...plan,order:'other'}));
for(const order of ['list','weight','volume']){
 const p={...plan,order,lines:[{...line,qty:1},{...line,qty:1,h:80,kg:120}]};
 assert.equal(pack(p).placed[0].line,order==='list'?0:1);
}

const demo={vehicle:10,order:'compact',lines:[{...line,maxLevel:3}]};
const boxes=pack(demo).placed;
assert.equal(boxes.length,120);
assert.equal(totals(demo,boxes).used,12.1);
assert.equal(totals(demo,boxes).freeFloor,5.84);
assert.equal(totals(demo,boxes).free,1.5);
for(const b of boxes)assert.ok(fits(b,boxes.filter(a=>a!==b),demo));
assert.deepEqual(pack({...demo,positions:boxes}).placed,boxes);

const mixedLines=[
 {name:'P4',qty:20,l:111,w:56,h:76,kg:115,stack:false},
 {name:'Variklis',qty:10,l:60,w:60,h:54,kg:50,stack:false},
 {...line,qty:6,stack:false}
];
for(const vehicle of [6,9]){
 const trial={vehicle,order:'compact',lines:mixedLines,limitWeight:true};
 const layout=pack(trial);
 assert.ok(layout.placed.length>=(vehicle===6?33:36));
 assert.equal(layout.placed.length+layout.missed.reduce((a,b)=>a+b,0),36);
 for(const p of layout.placed)assert.ok(fits(p,layout.placed.filter(b=>p!==b),trial));
 assert.deepEqual(pack({...trial,positions:layout.placed}).placed,layout.placed);
 const stacked={...trial,lines:mixedLines.map(l=>({...l,stack:true,maxLevel:2,rotate:false}))};
 const full=pack(stacked).placed;
 assert.equal(full.length,36);
 for(const p of full)assert.ok(p.level<=2&&fits(p,full.filter(b=>p!==b),stacked));
}
assert.equal(pack({...demo,vehicle:9}).placed.length,120);

import {fleetOf,trucksOf,validFleet,splitRemainder} from '../src/lib/transport.ts';
const first={vehicle:6,order:'compact',lines:mixedLines};
assert.ok(validFleet(first));
const [loaded,rest]=splitRemainder(first,pack(first));
const fleet=fleetOf([loaded,{...rest,vehicle:9}],1);
assert.ok(validFleet(fleet));
assert.equal(pack(loaded).placed.length,33);
assert.equal(pack(rest).placed.length,3);
assert.deepEqual(trucksOf(JSON.parse(JSON.stringify(fleet))),JSON.parse(JSON.stringify([loaded,{...rest,vehicle:9}])));
assert.equal(trucksOf(fleet).flatMap(t=>t.lines).reduce((n,l)=>n+l.qty,0),36);
assert.equal(fleetOf([loaded],1),loaded);
assert.ok(!validFleet({trucks:[],active:0}));
assert.ok(!validFleet({trucks:[loaded,rest],active:2}));
assert.ok(!validFleet({trucks:[loaded,{...rest,vehicle:-1}],active:0}));
const [under,above]=splitRemainder(small,pack(small));
assert.equal(above.lines[0].qty,2);
assert.equal(under.lines[0].qty,1);

import {newLine,normalizeScreenLine} from '../src/lib/transport.ts';
const led=newLine({...line,name:'TRANSPARENT 1x0.5'},120);
assert.equal(led.stack,true);
assert.equal(led.maxLevel,3);
assert.equal(normalizeScreenLine({...line,stack:false}).stack,true);
assert.equal(normalizeScreenLine({...line,stack:false},true).stack,false);
assert.equal(newLine({name:'Variklis',l:60,w:60,h:54,kg:50},5).stack,false);
for(const order of ['compact','area','list','volume','weight']){
 const high={vehicle:10,order,lines:[{...led,maxLevel:5,h:50}]};
 for(const plan of [high,{...high,lines:[...high.lines,{...led,qty:6,name:'P4 YESTECH',h:55}]}]){
  const placed=pack(plan).placed;
  assert.equal(Math.max(...placed.map(p=>p.level)),3);
  assert.ok(!fits({...placed[0],level:4},[],plan));
 }
}
assert.equal(Math.max(...pack({vehicle:6,lines:[{...led,h:81}]}).placed.map(p=>p.level)),2);

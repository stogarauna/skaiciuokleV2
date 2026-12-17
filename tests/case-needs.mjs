import assert from 'node:assert/strict';
import {addCases,caseKey,emptyRules,requirements,panelKey,validRules,suggested} from '../src/lib/case-needs.ts';
import {cargoLibrary} from '../src/lib/server/cargo-library.ts';
const boxes=cargoLibrary(),rules=emptyRules();
const small={name:'P3/7 Transparent 0.5m x 0.5m',widthM:.5,heightM:.5};
const large={...small,name:'P3/7 Transparent 1m x 0.5m',widthM:1};
const screen={panel:small,cols:5,rows:2,removed:['4,1'],mixed:{large,anchors:['0,0','2,0']}};
const screens=[screen,{...screen,cols:3,rows:1,mixed:undefined,removed:[]}];
const plan={vehicle:6,lines:[{...boxes[0],qty:2,stack:false}]};
const calc=(trucks)=>requirements(screens,boxes,rules,trucks);
assert.equal(calc([plan]).total,0);
rules.sizes[suggested(small,boxes)]=8;
rules.sizes[suggested(large,boxes)]=1;
assert.ok(validRules(rules));
assert.ok(!validRules({...rules,sizes:{'[x]':-2}}));
const report=calc([plan]);
assert.deepEqual(report.rows.map(r=>[r.count,r.needed]),[[8,1],[2,2]]);
const next=addCases(plan,report.needs);
assert.equal(next.lines[0].qty,2);
assert.equal(calc([next]).missing,0);
assert.equal(calc([{...plan,lines:next.lines.slice(0,2)},{...plan,lines:next.lines.slice(2)}]).missing,0);
assert.equal(plan.lines.length,1);
assert.equal(suggested({...small,name:'P3 INFI G2'},boxes),caseKey(boxes.find(b=>b.name==='P3 Infiled 0.5')));
assert.equal(suggested({...small,name:'P3 INFI G1',heightM:1},boxes),caseKey(boxes.find(b=>b.name==='P3 Infiled 1.0')));
rules.sizes[suggested(small,boxes)]=7;
assert.equal(calc([next]).missing,1);
rules.links[panelKey(small)]='';
assert.equal(calc([next]).rows[0].needed,null);

import {defaultSizes} from '../src/lib/case-needs.ts';
const names=['P1 LEDTITGO','P1-S Curved','P2 XR','P2 YESTECH','P3 INFI G1','P3 INFI G2','P3 vidinis 0.5m x 0.5m','P3 vidinis 0.5m x 1m','P3 SPECTRUM','P4 YESTECH','P4 SPECTRUM','P5 YESTECH','P7 ROE',large.name,small.name];
const panels=names.map((name,i)=>({name,widthM:i===13?1:i===12?.6:.5,heightM:i===4||i===7?1:i===12?.6:.5}));
const seeded={sizes:defaultSizes(panels,boxes),links:{}};
const all=panels.map(panel=>({panel,rows:5,cols:8,removed:[]}));
const counts=requirements(all,boxes,seeded,[plan]);
assert.deepEqual(counts.rows.map(r=>r.size),[10,10,8,10,6,10,10,6,null,10,null,10,12,5,10]);
assert.deepEqual(counts.rows.map(r=>r.needed),[4,4,5,4,7,4,4,7,null,4,null,4,4,8,4]);
assert.equal(counts.total,63);
assert.equal(counts.missing,51);
assert.equal(counts.rows[3].box,undefined);
assert.equal(validRules(seeded),true);
seeded.links[panelKey(panels[12])]=caseKey(boxes.find(b=>b.name==='P2 XR'));
assert.equal(requirements([all[12]],boxes,seeded,[plan]).rows[0].size,12);

assert.equal(counts.rows[1].box,undefined);
assert.equal(counts.rows[11].box.name,'P4 YESTECH');
const shared=requirements([all[9],all[11]],boxes,seeded,[plan]);
assert.equal(shared.needs.length,1);
assert.equal(shared.missing,8);
const loaded=addCases(plan,shared.needs);
assert.equal(requirements([all[9],all[11]],boxes,seeded,[loaded]).missing,0);

assert.ok(next.lines.slice(1).every(l=>l.stack&&l.maxLevel===3));

const sample=[[9,8,5],[11,7,3],[2,5,5],[2,3,2],[4,5,4],[13,6,4]]
 .map(([i,cols,rows])=>({panel:panels[i],cols,rows,removed:[]}));
const summary=requirements(sample,boxes,seeded,[plan]);
assert.deepEqual([summary.used,summary.full,summary.spare,summary.total],[136,151,15,20]);
assert.deepEqual(summary.rows.map(r=>r.spare),[0,9,1,4,1]);
assert.equal(counts.unknown,80);
assert.equal(counts.full,null);
assert.equal(counts.spare,null);
assert.equal(shared.spare,0);
// P4 and P5 share one type of case. Eight assigned cases cover 4 + 3,
// with one extra, while the other panel types are still missing.
const partial=requirements(sample,boxes,seeded,[loaded,plan]);
assert.deepEqual(partial.rows.map(r=>r.assigned),[5,3,0,0,0]);
assert.deepEqual([partial.assigned,partial.full,partial.spare,partial.shortage,partial.missing],[8,80,19,75,13]);
const complete=addCases(plan,partial.needs);
const toppedUp=requirements(sample,boxes,seeded,[loaded,complete]);
assert.deepEqual([toppedUp.total,toppedUp.assigned,toppedUp.full,toppedUp.spare,toppedUp.shortage,toppedUp.missing],[20,21,161,25,0,0]);

// 61 × 8 Transparent panels, five to a case. Adding a case must update
// the reserve even after the required minimum has already been reached.
const ring=[{panel:large,cols:61,rows:8,removed:[]}];
const transparent=boxes.find(b=>b.name==='TRANSPARENT 1x0.5');
const truck=qty=>({vehicle:10,lines:[{...transparent,qty,stack:true}]});
const forecast=requirements(ring,boxes,seeded,[plan]);
assert.deepEqual([forecast.preview,forecast.assigned,forecast.total,forecast.full,forecast.spare],[true,0,98,490,2]);
for(const [qty,full,spare,shortage,missing] of [[97,485,0,3,1],[98,490,2,0,0],[99,495,7,0,0],[100,500,12,0,0]]){
 const result=requirements(ring,boxes,seeded,[truck(qty)]);
 const row=result.rows[0];
 assert.deepEqual([result.preview,result.used,result.total,result.assigned,result.full,result.spare,result.shortage,result.missing],
  [false,488,98,qty,full,spare,shortage,missing]);
 assert.deepEqual([row.needed,row.assigned,row.full,row.spare,row.shortage],[98,qty,full,spare,shortage]);
}
const fleet=[truck(50),truck(49),plan];
const combined=requirements(ring,boxes,seeded,fleet);
assert.deepEqual([combined.assigned,combined.full,combined.spare],[99,495,7]);
assert.deepEqual(addCases(fleet[0],combined.needs).lines,fleet[0].lines);
const resized={...seeded,sizes:{...seeded.sizes,[caseKey(transparent)]:6}};
const largerCases=requirements(ring,boxes,resized,fleet);
assert.deepEqual([largerCases.total,largerCases.full,largerCases.spare],[82,594,106]);
const noSize=requirements(ring,boxes,emptyRules(),fleet);
assert.deepEqual([noSize.assigned,noSize.unknown,noSize.full,noSize.spare],[99,488,null,null]);

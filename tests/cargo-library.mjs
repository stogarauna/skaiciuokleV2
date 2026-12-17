import assert from 'node:assert/strict';
import {cargoLibrary} from '../src/lib/server/cargo-library.ts';
import {vehicles,validBox,pack,cargoName} from '../src/lib/transport.ts';
const boxes=cargoLibrary();
assert.equal(boxes.length,18);
assert.equal(boxes.filter(b=>b.kg!==null).length,6);
assert.ok(boxes.every(validBox));
assert.deepEqual(vehicles[5],['Solo truck 18 EP',720,245,240,6000]);
assert.deepEqual(vehicles[10],['Mega semitrailer 33 EP',1360,250,300,24000]);
const merged=cargoLibrary([{...boxes[0],kg:null},{...boxes[1],kg:62},{...boxes[10],name:'P3 i 0.5'}]);
assert.equal(merged.length,18);
assert.equal(merged[0].kg,50);
assert.equal(merged[1].kg,62);
for(const vehicle of [5,10])for(const box of boxes){
 const plan={vehicle,lines:[{...box,qty:1,stack:false}]};
 assert.equal(pack(plan).placed.length,1);
}

const labels=[
 ['P3 0.5','P3 Vidinis 0.5',114,58,73,null],
 ['P3 I 0.5','P3 Infiled 0.5',125,63,81,null],
 ['P3 i 1.0','P3 Infiled 1.0',113,77,80,null],
 ['P3 1.0','P3 Vidinis 1.0',115,86,74,null]
];
for(const [legacy,name,l,w,h,kg] of labels){
 assert.equal(cargoName(legacy),name);
 assert.equal(cargoName(name),name);
 assert.deepEqual(boxes.find(b=>b.name===name),{name,l,w,h,kg});
 const updated=cargoLibrary([{name:legacy,l,w,h,kg:92}]);
 assert.equal(updated.length,18);
 assert.equal(updated.find(b=>b.name===name).kg,92);
}
assert.equal(cargoName('P3 lauko'),'P3 lauko');

for(const name of ['P3 Vidinis 1x0.5','P3 1x0.5']){
 const library=cargoLibrary([{name,l:114,w:84,h:75,kg:115}]);
 assert.equal(library.length,18);
 assert.ok(library.some(b=>b.name==='TRANSPARENT 1x0.5'));
 assert.ok(!library.some(b=>b.name==='P3 Vidinis 1x0.5'));
}

import assert from 'node:assert/strict';
import {cargoLibrary} from '../src/lib/server/cargo-library.ts';
import {vehicles,validBox,pack} from '../src/lib/transport.ts';
const boxes=cargoLibrary();
assert.equal(boxes.length,19);
assert.equal(boxes.filter(b=>b.kg!==null).length,7);
assert.ok(boxes.every(validBox));
assert.deepEqual(vehicles[5],['Solo truck 18 EP',720,245,240,6000]);
assert.deepEqual(vehicles[10],['Mega semitrailer 33 EP',1360,250,300,24000]);
const merged=cargoLibrary([{...boxes[0],kg:null},{...boxes[1],kg:62},{...boxes[10],name:'P3 i 0.5'}]);
assert.equal(merged.length,19);
assert.equal(merged[0].kg,50);
assert.equal(merged[1].kg,62);
for(const vehicle of [5,10])for(const box of boxes){
 const plan={vehicle,lines:[{...box,qty:1,stack:false}]};
 assert.equal(pack(plan).placed.length,1);
}

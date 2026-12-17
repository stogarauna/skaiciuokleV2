import {test} from 'node:test';
import assert from 'node:assert/strict';
import {sceneFromVwxBlocks} from '../src/lib/vwx-scene.ts';

let sequence=0;
function record(type:number, size:number, parent=0) {
 const r=Buffer.alloc(size);
 r.writeUInt32LE(size,0);
 r.writeUInt16BE(type,24);
 r.writeUInt32LE(parent,38);
 r.writeUInt32LE(++sequence,56);
 return r;
}

function layer(name:string, design:boolean) {
 const bytes=Buffer.from(name,'utf16le');
 const r=record(31,686+bytes.length);
 r.writeUInt16LE(design?1:2,588);
 r.writeUInt32LE(bytes.length,674);
 bytes.copy(r,678);
 return r;
}

function placed(parent:number,x:number,y:number,z:number) {
 const r=record(86,433,parent);
 [1000,80,500,0,0,0].forEach((v,i)=>r.writeDoubleLE(v,156+8*i));
 [1,0,0,0,1,0,0,0,1,x,y,z].forEach((v,i)=>r.writeDoubleLE(v,240+8*i));
 return r;
}

function equipment(parent:number,label:string,kind:string,product='Modelis',tag='') {
 const fields=[label,product,'','',tag,'',kind,''].map(s=>Buffer.from(s,'utf16le'));
 const r=record(48,158+fields.reduce((s,f)=>s+f.length,0),parent);
 r.writeUInt16LE(8,84);
 let pos=158;
 fields.forEach((f,i)=>{
  r.writeUInt32LE(f.length,94+i*8);r.writeUInt32LE(pos-94,98+i*8);
  f.copy(r,pos);pos+=f.length;
 });
 return r;
}

async function* split(bytes:Buffer) {
 // Split length prefixes, data tables and large payloads across tiny blocks.
 for(let i=0;i<bytes.length;i+=37)yield bytes.subarray(i,i+37);
}

test('authored cabinet inherits its wall transform, edit copies and sheets are excluded',async()=>{
 const bytes=Buffer.concat([
  record(33,16023),
  layer('Rytinė siena',true),record(44,118,100),
  placed(100,3100,100,250),equipment(101,'','LED Wall'),
  placed(101,250,50,-100),equipment(102,'Bandomoji panelė','LED Panel'),
  record(11,204,101),record(44,118,103),placed(103,250,50,-100),equipment(104,'Dubliuota','LED Panel'),
  layer('Lapas',false),record(44,118,200),placed(200,0,0,0),equipment(201,'Kopija','LED Panel')
 ]);
 const scene=await sceneFromVwxBlocks('Test.vwx',split(bytes));
 assert.equal(scene.layers.length,1);
 assert.equal(scene.layers[0].name,'Rytinė siena');
 assert.equal(scene.panels.length,1);
 assert.equal(scene.panels[0].model,'Bandomoji panelė');
 assert.deepEqual(scene.panels[0].front[0],[3350,150,150]);
 assert.deepEqual(scene.panels[0].back[2],[4350,230,650]);
});

test('preserves the accessory on its owning wall and the truss product behind a position tag',async()=>{
 const bytes=Buffer.concat([
  record(33,16023),layer('Video',true),record(44,118,100),
  placed(100,0,0,0),equipment(101,'','LED Wall'),
  placed(101,0,0,0),equipment(102,'XV','LED Panel'),
  placed(101,0,0,500),equipment(103,'Support','LED Accessory','Frame 1m Sling 40cm'),
  placed(100,0,0,1000),equipment(104,'Truss','Straight Truss','Prolyte H30V-200','T1'),
  placed(100,0,0,0),equipment(105,'Loose','LED Accessory','Sling 3m')
 ]);
 const scene=await sceneFromVwxBlocks('VP.vwx',split(bytes));
 const {layerId,wallId}=scene.panels[0];
 assert.deepEqual(scene.ledAccessories,[{layerId,wallId,name:'Frame 1m Sling 40cm'}]);
 assert.equal(scene.objects.find(o=>o.name==='T1')?.trussModel,'Prolyte H30V-200');
 const old=await sceneFromVwxBlocks('VP.vwx',split(bytes),{readMountingRecords:false});
 assert.equal(old.ledAccessories,undefined);
 assert.equal(old.objects.find(o=>o.name==='T1')?.trussModel,undefined);
});

test('partial or invalid object fails before a scene can be committed',async()=>{
 const r=record(76,110);
 await assert.rejects(sceneFromVwxBlocks('bad.vwx',split(r.subarray(0,109))),/struktūros/);
 r.writeUInt32LE(0,0);
 await assert.rejects(sceneFromVwxBlocks('bad.vwx',split(r)),/struktūros/);
});

function ledScreenParameters(cols:number,rows:number) {
 const tileType=Buffer.from('Tile Flat','utf16le'), grid=Buffer.from(`${cols}w x ${rows}h`,'utf16le');
 const base=96;
 const r=record(48,base+16+tileType.length+grid.length,101);
 r.writeUInt16LE(base-86,84);
 r.writeUInt32LE(tileType.length,base);r.writeUInt32LE(16,base+4);
 r.writeUInt32LE(grid.length,base+8);r.writeUInt32LE(16+tileType.length,base+12);
 tileType.copy(r,base+16);grid.copy(r,base+16+tileType.length);
 return r;
}

function tile(parent:number,x:number,classIndex:number) {
 const r=record(24,324,parent);
 r.writeUInt32LE(classIndex,32);
 [x+500,70,500,x,0,0].forEach((v,i)=>r.writeDoubleLE(v,156+8*i));
 [1,0,0,0,1,0,0,0,1,0,0,0].forEach((v,i)=>r.writeDoubleLE(v,204+8*i));
 return r;
}

test('LED Screen reads placed solids and inherits the hidden design layer, owner class and its display class',async()=>{
 const names=Array.from({length:12},(_,i)=>Buffer.from((i===10?'Ekranai':i===11?'Moduliai':'Simbolis'.repeat(60))+i,'utf16le'));
 const nameTable=record(55,92+names.reduce((n,b)=>n+b.length+8,0));nameTable.writeUInt32LE(names.length,88);
 let pos=92;
 names.forEach((n,i)=>{nameTable.writeUInt32LE(i+1,pos);nameTable.writeUInt32LE(n.length,pos+4);n.copy(nameTable,pos+8);pos+=8+n.length});
 const wallClass=record(94,186),tileClass=record(94,186);
 wallClass.writeUInt32LE(11,26);tileClass.writeUInt32LE(12,26);
 const led=layer('Sluoksnis',true);led.writeInt16LE(-1,216);
 const wall=placed(100,1000,2000,3000);wall.writeUInt32LE(11,32);
 const geometry=Buffer.concat([record(11,204,101),record(44,118,102),tile(102,-500,12),tile(102,0,12)]);
 const bytes=(cols:number)=>Buffer.concat([nameTable,wallClass,tileClass,led,record(44,118,100),wall,
  equipment(101,'N/A','LED Screen'),ledScreenParameters(cols,1),geometry,layer('Kopija',false)]);
 const scene=await sceneFromVwxBlocks('generic.vwx',split(bytes(2)));
 assert.equal(scene.layers[0].nativeVisibility,'hidden');assert.equal(scene.classes?.length,2);
 assert.equal(scene.panels.length,2);
 assert.deepEqual(scene.panels.map(p=>p.front[0]),[[500,2000,3000],[1000,2000,3000]]);
 assert.equal(scene.panels[0].model,'VWX LED 500 × 500 mm');
 assert.equal(scene.panels[0].provenance,'screen-grid');
 assert.equal(scene.panels[0].classId,'class-11');assert.equal(scene.panels[0].sourceClassId,'class-12');
 const ambiguous=await sceneFromVwxBlocks('incomplete.vwx',split(bytes(3)));
 assert.equal(ambiguous.panels.length,0);
 assert.equal(ambiguous.objects.length,1);
});

test('placed wall panels use their native panel resource record without counting graphics symbols, edit copies or nested design layers',async()=>{
 const resourceId=542, resource=Buffer.from('Video LED Wall Panel','utf16le');
 const directory=record(55,100+resource.length,7);
 directory.writeUInt32LE(1,88);directory.writeUInt32LE(resourceId,92);directory.writeUInt32LE(resource.length,96);resource.copy(directory,100);
 function panelData(owner:number,resourceIndex=resourceId){
  const text=['Studio','Different Panel','Module'].map(v=>Buffer.from(v,'utf16le'));
  const base=119;
  const data=record(48,base+280+text.reduce((n,v)=>n+v.length,0),owner);
  data.writeUInt32LE(resourceIndex,80);data.writeUInt16LE(33,84);
  let off=280;
  text.forEach((v,i)=>{data.writeUInt32LE(v.length,base+8*i);data.writeUInt32LE(off,base+8*i+4);v.copy(data,base+off);off+=v.length;});
  return data;
 }
 function wall(){
  return [record(44,118,100),placed(100,3000,2000,1000),equipment(101,'','LED Wall'),
   placed(101,100,0,0),panelData(102),record(15,280,102),panelData(103),
   placed(101,1100,0,0),panelData(104,89),
   record(11,204,101),record(44,118,105),placed(105,100,0,0),panelData(106),
   placed(100,0,0,0),equipment(110,'M1','Hoist')];
 }
 const modelLayer=layer('Video',true);modelLayer.writeUInt32LE(7,38);
 const nestedLayer=layer('Resource preview',true);nestedLayer.writeUInt32LE(700,38);
 const bytes=Buffer.concat([directory,nestedLayer,...wall(),modelLayer,...wall()]);
 const scene=await sceneFromVwxBlocks('Tour.vwx',split(bytes));
 assert.deepEqual(scene.layers.map(l=>l.name),['Video']);
 assert.equal(scene.panels.length,1);
 assert.equal(scene.panels[0].model,'Studio Different Panel');
 assert.deepEqual(scene.panels[0].front[0],[3100,2000,1000]);
 assert.deepEqual(scene.panels[0].back[2],[4100,2080,1500]);
 const old=await sceneFromVwxBlocks('Tour.vwx',split(bytes),{readPanelRecords:false});
 assert.equal(old.panels.length,0);
 assert.deepEqual(old.layers.map(l=>l.name),['Resource preview','Video']);
});

function resourceDirectory(names:string[]){
 const formats=names.map(s=>Buffer.from(s,'utf16le'));
 const directory=record(55,92+formats.reduce((total,s)=>total+8+s.length,0));
 directory.writeUInt32LE(formats.length,88);
 let offset=92;
 for(const [i,s] of formats.entries()){
  directory.writeUInt32LE(i+1,offset);directory.writeUInt32LE(s.length,offset+4);
  s.copy(directory,offset+8); offset+=s.length+8;
 }
 return directory;
}

test('reads placed native hoist and truss records, preserving equipment tags and legacy decode',async()=>{
 const directory=resourceDirectory(['BrxHoist','TrussItem']);
 const native=(parent:number,index:number)=>{
  const r=record(48,96,parent);r.writeUInt32LE(index,80);return r;
 };
 const namedMotor=record(48,300,101),base=90;
 namedMotor.writeUInt32LE(1,80);namedMotor.writeUInt16LE(4,84);
 const text=['','1/2 Ton Video','Hoist','Suspension Point'];
 let cursor=base+34;
 text.forEach((label,i)=>{
  const bytes=Buffer.from(label,'utf16le');
  namedMotor.writeUInt32LE(bytes.length,base+2+i*8);namedMotor.writeUInt32LE(cursor-base,base+6+i*8);
  bytes.copy(namedMotor,cursor);cursor+=bytes.length;
 });
 const data=Buffer.concat([directory,layer('rigging',true),record(44,118,100),
  placed(100,30,40,50),namedMotor,placed(100,80,40,50),native(102,2),
  placed(100,120,40,50),equipment(103,'W3','Hoist'),native(103,1),
  layer('Sheet',false),placed(200,120,40,50),native(202,1)]);
 const scene=await sceneFromVwxBlocks('rig.vwx',split(data));
 assert.deepEqual(scene.objects.map(o=>[o.kind,o.position[0]]),[['hoist',30],['truss',80],['hoist',120]]);
 assert.equal(scene.objects[0].name,'1/2 Ton Video');
 assert.equal(scene.objects[2].name,'W3');
 const old=await sceneFromVwxBlocks('rig.vwx',split(data),{readRigRecords:false});
 assert.deepEqual(old.objects.filter(o=>o.kind==='hoist').map(o=>o.name),['W3']);
});

test('hanging positions import their trusses once in world coordinates and ignore unrelated object graphics',async()=>{
 const directory=resourceDirectory(['Light Position Obj','TrussItem','Truss Record','EntEquipUniversal','Fixture','Pozicijos','Segmentai']);
 function namedRecord(parent:number,format:number,fieldCount:number,textOffset:number,name:string){
  const text=Buffer.from(name,'utf16le'),base=86+fieldCount;
  const r=record(48,base+textOffset+text.length,parent);
  r.writeUInt32LE(format,80);r.writeUInt16LE(fieldCount,84);
  r.writeUInt32LE(text.length,base);r.writeUInt32LE(textOffset,base+4);text.copy(r,base+textOffset);
  return r;
 }
 function geometry(owner:number,groupId:number,copy:boolean){
  const group=record(11,204,owner);
  group.writeUInt8(copy?0x41:0x48,31);
  const forward=placed(groupId,500,80,0),backward=placed(groupId,500,80,0);
  forward.writeUInt32LE(7,32);backward.writeUInt32LE(7,32);
  backward.writeDoubleLE(-1,240);backward.writeDoubleLE(-1,272);
  const equip=equipment(groupId+1,'F34-200','Truss');equip.writeUInt32LE(4,80);
  return [group,record(44,118,groupId),
   forward,namedRecord(groupId+1,2,81,628,'F43-200'),equip,
   backward,namedRecord(groupId+2,2,81,628,''),namedRecord(groupId+2,3,0,116,'F44-100')];
 }
 const assembly=placed(100,1000,2000,3000);assembly.writeUInt32LE(6,32);
 const classRecords=[6,7].map(index=>{const cls=record(94,186);cls.writeUInt32LE(index,26);return cls;});
 [0,1,0,-1,0,0,0,0,1].forEach((n,i)=>assembly.writeDoubleLE(n,240+i*8));
 const source=Buffer.concat([directory,...classRecords,layer('Gamyba',true),record(44,118,100),
  assembly,namedRecord(101,1,27,168,'Šoninis ekranas'),
  ...geometry(101,200,false),...geometry(101,300,true),
  placed(100,8000,0,0),namedRecord(102,5,27,168,'Kita įranga'),...geometry(102,400,false)]);
 const scene=await sceneFromVwxBlocks('Nested.vwx',split(source));
 const parts=scene.objects.filter(o=>o.kind==='truss').sort((a,b)=>a.name.localeCompare(b.name));
 assert.deepEqual(parts.map(o=>o.name),['F34-200','F44-100']);
 assert.deepEqual(parts.map(o=>o.position),[[920,2500,3000],[920,2500,3000]]);
 assert.deepEqual(parts.map(o=>o.corners?.[1]),[[920,3500,3000],[920,1500,3000]]);
 for(const part of parts){
  assert.equal(part.rigPositionId,assembly.subarray(56,72).toString('hex'));
  assert.equal(part.rigPositionName,'Šoninis ekranas');
  assert.equal(part.classId,'class-6');assert.equal(part.sourceClassId,'class-7');
 }
 const legacy=await sceneFromVwxBlocks('Nested.vwx',split(source),{readPositionTrusses:false});
 assert.equal(legacy.objects.filter(o=>o.kind==='truss').length,0);
});

test('roof mesh uses native face indices across blocks and omits coplanar seams',async()=>{
 const count=340;
 const mesh=record(40,212+count*28,100);
 mesh.writeUInt32LE(count,208);
 // Last vertex lives after the generic 8 KiB metadata prefix.
 const pts:[[number,number,number],number][]=[[[0,0,5000],1],[[700,100,5050],2],[[800,800,5400],3],[[100,700,5350],count]];
 for(const [p,id] of pts)p.forEach((n,i)=>mesh.writeDoubleLE(n,212+28*(id-1)+8*i));
 [800,800,5400,0,0,5000].forEach((v,i)=>mesh.writeDoubleLE(v,156+8*i));
 const face=(indices:number[],parent=101)=>{
  const f=record(41,206+4*indices.length,parent);f.writeUInt16LE(indices.length,204);
  indices.forEach((id,i)=>f.writeUInt32LE(id,206+4*i));return f;
 };
 const bytes=Buffer.concat([layer('Stogo sijos',true),record(44,118,100),mesh,
  record(76,90,101),face([1,2,3]),face([1,3,count]),face([1,9999]),face([1,3],501)]);
 const scene=await sceneFromVwxBlocks('roof.vwx',split(bytes));
 assert.equal(scene.roofGeometry?.length,1);
 assert.deepEqual(scene.roofGeometry[0].vertices,pts.map(([p])=>p));
 assert.deepEqual(scene.roofGeometry[0].edges,[[0,1],[1,2],[2,3],[3,0]]);
 const old=await sceneFromVwxBlocks('roof.vwx',split(bytes),{readRoofRecords:false});
 const {roofGeometry,...rest}=scene;
 assert.deepEqual(rest,old);
});

test('named roof group preserves placed CAD segments and polylines with original coordinates',async()=>{
 const name=Buffer.from('Venue - Steel Beams','utf16le'),directory=record(55,100+name.length);
 directory.writeUInt32LE(1,88);directory.writeUInt32LE(5,92);directory.writeUInt32LE(name.length,96);name.copy(directory,100);
 const cls=record(94,186);cls.writeUInt32LE(5,26);
 const group=record(11,204,100);group.writeUInt32LE(5,32);
 const poly=record(25,258,101); poly.writeUInt16LE(2,208);
 [4,5,70,100,250,85].forEach((n,i)=>poly.writeDoubleLE(n,210+i*8));
 const line=record(2,140,101);
 [500,600,-300,700].forEach((n,i)=>line.writeDoubleLE(n,104+i*8));
 const light=layer('Lighting-Beam-Angle',true);
 const data=Buffer.concat([directory,cls,layer('Venue',true),record(44,118,100),group,
  record(44,118,101),poly,line,light,record(44,118,100),record(11,204,100),record(44,118,101),poly]);
 const scene=await sceneFromVwxBlocks('roof-lines.vwx',split(data));
 assert.equal(scene.roofGeometry?.length,1);
 const roof=scene.roofGeometry[0];
 assert.equal(roof.classId,'class-5');
 assert.deepEqual(roof.vertices,[[4,5,70],[100,250,85],[600,500,0],[700,-300,0]]);
 assert.deepEqual(roof.edges,[[0,1],[2,3]]);
});

test('placed LED riser faces keep their world orientation and skip stage decks, nested graphics and hidden reference copies',async()=>{
 const names=['Show - LED risers','Show - risers'];
 const classes=names.map((_,i)=>{const r=record(94,186);r.writeUInt32LE(i+1,26);return r;});
 const reference=layer('Previous revision',true);reference.writeInt16LE(-1,216);
 function face(parent:number,classIndex:number,matrix:number[]){
  const r=record(24,324,parent);r.writeUInt32LE(classIndex,32);
  [2000,1500,50,0,0,0].forEach((v,i)=>r.writeDoubleLE(v,156+8*i));
  matrix.forEach((v,i)=>r.writeDoubleLE(v,204+8*i));return r;
 }
 const side=[0,1,0,0,0,-1,1,0,0,100,200,3700];
 const deck=[1,0,0,0,1,0,0,0,1,100,200,2200];
 const bytes=Buffer.concat([resourceDirectory(names),...classes,layer('Stage',true),record(44,118,100),
  face(100,1,side),face(100,1,deck),face(100,2,side),placed(100,0,0,0),face(101,1,side),
  reference,record(44,118,200),face(200,1,side)]);
 const s=await sceneFromVwxBlocks('Stage.vwx',split(bytes));
 assert.equal(s.panels.length,1);
 const [p]=s.panels;
 assert.equal(p.provenance,'riser-face');
 assert.deepEqual(p.front,[[100,200,2200],[100,2200,2200],[100,2200,3700],[100,200,3700]]);
 assert.deepEqual(p.back[0],[150,200,2200]);
 assert.ok(!s.objects.some(o=>o.id===p.id));
 const previous=await sceneFromVwxBlocks('Stage.vwx',split(bytes),{readSolidFaces:false});
 assert.equal(previous.panels.length,0);
 assert.ok(previous.objects.some(o=>o.id===p.id&&o.kind==='context'));
});

import { createVwxClassIndex, vwxClassId, vwxLayerVisibility } from './vwx-classes.ts';
import {isRoofStructure, makeRoofGroup, roofMeshVertices} from './vwx-roof.ts';
import {solidFaceKind,solidScreenFace} from './vwx-solid-face.ts';
import { readVwxBlocks } from './vwx-stream.ts';
import type { SolidFaceKind, VwxObject, VwxPanel, VwxScene, VwxVec3 } from './vwx-types.ts';

type Matrix = number[];
type Bounds = [number, number, number, number, number, number];
type Layer = VwxScene['layers'][number];
type Equipment = { kind: string; name: string; tag: string; product:string };
type Accessory = {name:string;support?:'top'|'ground'};
type TileGeometry = { id: string; bounds: Bounds; matrix: Matrix; classId?: string };
type ScreenBuild = { count?: number; tileGroups: Map<number,TileGeometry[]> };
type NativeNode = { id: string; parent: number; matrix: Matrix; bounds?: Bounds; equipment?: Equipment; accessory?:Accessory; rigRecord?: 'Hoist'|'Truss'; hoistName?:string; panelRecord?: string; classId?: string; screen?: ScreenBuild; rigPositionName?:string; trussRecordName?:string; trussItemName?:string };
type PositionBranch = {owner:NativeNode; group:number};
type Pending = { parent: number; node?: NativeNode; layer?: boolean; group?: boolean; roofGroupClass?: string; screenOwner?: NativeNode; positionBranch?:PositionBranch };
export type VwxReadOptions = {readMountingRecords?:boolean;readSolidFaces?:boolean;readPanelRecords?: boolean; readRigRecords?:boolean;readRoofRecords?:boolean; readPositionTrusses?:boolean};

const little = true;
const utf16 = new TextDecoder('utf-16le');
// The payload of a mesh/embedded image can be tens of megabytes. Native object
// metadata and the modest polygon preview we use fit in the record prefix.
const prefixLimit = 8192;
const nameTableLimit = 8 * 1024 * 1024;
const contextPerLayer = 180;
const identity: Matrix = [1,0,0, 0,1,0, 0,0,1, 0,0,0];
const round = (n: number) => Math.round(n * 1000) / 1000;
const sane = (n: number) => Number.isFinite(n) && Math.abs(n) < 1e9;
const invalidRecord = () => new Error('Nepavyko perskaityti VWX objektų struktūros.');

function objectId(d: DataView, offset: number) {
 const b = new Uint8Array(d.buffer, d.byteOffset + 56, 16);
 return b.some(Boolean) ? Array.from(b, v => v.toString(16).padStart(2, '0')).join('') : 'vwx-' + offset;
}

function point(d: DataView, off: number): VwxVec3 {
 return [d.getFloat64(off, little), d.getFloat64(off+8, little), d.getFloat64(off+16, little)];
}

function bounds(d: DataView): Bounds | undefined {
 if (d.byteLength < 204) return;
 const box: Bounds = [...point(d,156), ...point(d,180)];
 if (box.every(sane) && box.slice(0,3).every((v,i) => v >= box[3+i]) &&
     box.slice(0,3).some((v,i) => v > box[3+i])) return box;
}

function matrixAt(d: DataView, offset: number): Matrix | undefined {
 if (d.byteLength < offset + 96) return;
 const m = Array.from({length:12}, (_,i) => d.getFloat64(offset+i*8, little));
 if (m.every(sane) && [0,3,6].every(i => Math.hypot(m[i],m[i+1],m[i+2]) > 0)) return m;
}

function apply(m: Matrix, p: VwxVec3): VwxVec3 {
 const [x,y,z] = p;
 return [x*m[0]+y*m[3]+z*m[6]+m[9], x*m[1]+y*m[4]+z*m[7]+m[10], x*m[2]+y*m[5]+z*m[8]+m[11]];
}

function corners(b: Bounds, m: Matrix, parent=identity): VwxVec3[] {
 const [X,Y,Z,x,y,z]=b;
 const vertices: VwxVec3[]=[[x,y,z],[X,y,z],[X,y,Z],[x,y,Z],[x,Y,z],[X,Y,z],[X,Y,Z],[x,Y,Z]];
 return vertices.map(v => apply(parent,apply(m,v)).map(round) as VwxVec3);
}

function stringAt(d: DataView, offset: number, bytes: number) {
 if (bytes < 0 || bytes%2 || offset+bytes > d.byteLength) return '';
 return utf16.decode(new Uint8Array(d.buffer,d.byteOffset+offset,bytes)).trim();
}

// Position, truss symbol and TrussItem records all begin with a string
// length/offset pair directly after their own field-type list.
function firstRecordString(d:DataView) {
 if(d.byteLength<86)return '';
 const base=86+d.getUint16(84,little);
 if(base+8>d.byteLength)return '';
 const size=d.getUint32(base,little),offset=d.getUint32(base+4,little);
 return offset>=8 ? stringAt(d,base+offset,size) : '';
}

// Spotlight equipment records contain a types table, then (length,offset)
// entries. Read the actual field boundaries so model names, equipment IDs and
// categories remain independent even though their UTF-16 bytes are adjacent.
function equipment(d: DataView): Equipment | undefined {
 if (d.byteLength < 158 || d.getUint16(84,little) !== 8) return;
 const base=94;
 const field = (i:number) => {
  const len=d.getUint32(base+i*8,little), off=d.getUint32(base+i*8+4,little);
  return off<64 ? '' : stringAt(d,base+off,len);
 };
 const kind=field(6);
 if (!['LED Wall','LED Panel','LED Screen','LED Accessory','Hoist','Truss','Straight Truss'].includes(kind)) return;
 return {kind:kind==='Straight Truss'?'Truss':kind, name:field(0)||field(1)||kind, tag:field(4),product:field(1)||field(0)};
}

// Spotlight's choice field includes all menu alternatives after the selected
// value. A search through the entire record would find both top and ground.
function wallAccessory(d:DataView):Accessory|undefined{
 if(d.byteLength<86)return;
 const count=d.getUint16(84,little),base=86+count;
 if(count<4||base+32>d.byteLength)return;
 function field(i:number){
  const len=d.getUint32(base+8*i,little),off=d.getUint32(base+8*i+4,little);
  return off<32?'':stringAt(d,base+off,len).split('\0')[0].trim();
 }
 const name=field(1)||field(2),choice=field(3).toLowerCase();
 if(name)return {name,support:choice==='top support'?'top':choice==='ground support'?'ground':undefined};
}

// BrxHoist has a two-byte prefix before its first string-field entry.
// Offsets still count from the end of the field type list.
function nativeHoistName(d:DataView) {
 const count=d.getUint16(84,little), base=86+count;
 if(count<4 || base+34>d.byteLength)return;
 const field=(i:number)=>{
  const entry=base+2+i*8, length=d.getUint32(entry,little), offset=d.getUint32(entry+4,little);
  return length>0 && length<=512 && offset>=34 ? stringAt(d,base+offset,length) : '';
 };
 if(field(2)==='Hoist')return field(1)||undefined;
}

// The named Spotlight panel record begins with manufacturer, full product
// name and short model. A wall can contain these placed cabinet PIOs even if
// its equipment tags are only attached to internal graphics symbols.
function panelRecordName(d:DataView) {
 if(d.byteLength<89)return;
 const count=d.getUint16(84,little), base=86+count;
 if(count<3||base+24>d.byteLength)return;
 function textField(index:number){
  const size=d.getUint32(base+8*index,little), offset=d.getUint32(base+8*index+4,little);
  return offset>=24?stringAt(d,base+offset,size):'';
 }
 const name=textField(1)||textField(2), manufacturer=textField(0);
 if(!name)return;
 return manufacturer && !name.toLowerCase().startsWith(manufacturer.toLowerCase().split(/\s+/)[0]+' ')?manufacturer+' '+name:name;
}

// The legacy Spotlight LED Screen plug-in stores native extruded tiles and an
// independent authoring record with each field's own string offset/length.
function screenTileCount(d:DataView) {
 if(d.byteLength<104)return;
 const base=86+d.getUint16(84,little);
 if(base+8>d.byteLength)return;
 const stringsOffset=d.getUint32(base+4,little);
 const firstString=base+stringsOffset;
 if(firstString>d.byteLength || stringAt(d,firstString,d.getUint32(base,little))!=='Tile Flat')return;
 for(let i=base+8;i+8<=firstString;i+=2){
  const size=d.getUint32(i,little), pos=d.getUint32(i+4,little);
  if(size<14||size>48||pos<stringsOffset||base+pos+size>d.byteLength)continue;
  const grid=/^(\d+)w\s*x\s*(\d+)h$/i.exec(stringAt(d,base+pos,size));
  if(grid)return Number(grid[1])*Number(grid[2]);
 }
}

function authoredTiles(n:NativeNode, layerId:string):VwxPanel[] {
 if(!n.screen?.count)return [];
 const groups=[...n.screen.tileGroups.values()].filter(tiles=>tiles.length===n.screen!.count);
 if(groups.length!==1)return [];
 return groups[0].map(t=>{
  const pts=corners(t.bounds,t.matrix,n.matrix);
  const width=round(t.bounds[0]-t.bounds[3]), height=round(t.bounds[2]-t.bounds[5]);
  return {id:t.id,layerId,wallId:n.id,classId:n.classId??t.classId,sourceClassId:n.classId&&n.classId!==t.classId?t.classId:undefined,provenance:'screen-grid',
   model:`VWX LED ${width} × ${height} mm`,front:pts.slice(0,4),back:pts.slice(4)};
 });
}

function makeLayer(name: string, id: string) {
 return {info:{name,id} as Layer, pointer:0, groups:new Set<number>(), roofGroups:new Map<number,string>(), screenGroups:new Map<number,NativeNode>(), positionGroups:new Map<number,PositionBranch>(), nodes:new Map<number,NativeNode>(),
  faces:[] as VwxPanel[], layerBounds:undefined as Bounds|undefined, context:[] as VwxObject[], seen:0, seed:73};
}
type LayerData=ReturnType<typeof makeLayer>;

// Keep a repeatable, bounded sample across the whole layer, not just the first
// imported objects (a venue may contain tens of thousands of mesh faces).
function addContext(layer: LayerData, make:()=>VwxObject|undefined) {
 layer.seen++;
 let index=layer.context.length;
 if (index>=contextPerLayer) {
  layer.seed=(Math.imul(1664525,layer.seed)+1013904223)>>>0;
  index=Math.floor((layer.seed/4294967296)*layer.seen);
  if(index>=contextPerLayer)return;
 }
 const item=make();
 if(item)layer.context[index]=item;
}

function contextObject(layer: LayerData, id: string, name: string, points: VwxVec3[], path = false, classId?:string): VwxObject | undefined {
 if (!points.length || !points.every(p=>p.every(sane))) return;
 const center: VwxVec3=[0,0,0];
 for(const p of points) for(const dim of [0,1,2])center[dim]+=p[dim]/points.length;
 return {id,layerId:layer.info.id,classId,kind:'context',name,position:center.map(round) as VwxVec3,...(path ? {vertices:points} : {corners:points})};
}

function nativeContext(d: DataView, type: number, layer: LayerData, offset: number, faceKind?:SolidFaceKind) {
 // Groups have no local transform. Only trace their real placed children, never
 // children of a PIO/symbol that already has a placed transform of its own.
 if(type===25 && d.byteLength>=258) {
  const count=d.getUint16(208,little);
  if(count<2 || count>32 || 210+count*24>d.byteLength)return;
  addContext(layer,()=>{
   const pts=Array.from({length:count},(_,i)=>point(d,210+i*24).map(round) as VwxVec3);
   return contextObject(layer,objectId(d,offset),'3D linija',pts,true,vwxClassId(d));
  });
 } else if([24,40,84].includes(type)) {
  const box=bounds(d), transform=type===40?identity:matrixAt(d,204);
  if(box && transform){
   if(faceKind){
    const face=solidScreenFace(corners(box,transform),faceKind,objectId(d,offset),layer.info.id,vwxClassId(d));
    if(face)layer.faces.push(face);
   }
   addContext(layer,()=>contextObject(layer,objectId(d,offset),'3D objekto gabaritai',corners(box,transform),false,vwxClassId(d)));
  }
 }
}

// Hanging positions contain placed truss PIOs in one or more drawing groups.
// VWX can also store a second editable/display copy with different object IDs.
// Compare whole branches within their own position, preserving multiplicities
// within a branch and preserving independent positions at the same coordinates.
function positionedTrusses(layer:LayerData) {
 const positions=new Map<NativeNode,Map<number,NativeNode[]>>();
 const model=(n:NativeNode)=>n.equipment?.name||n.trussRecordName||n.trussItemName||'Santvara';
 for(const node of layer.nodes.values()){
  if(node.rigRecord!=='Truss' && node.equipment?.kind!=='Truss')continue;
  const branch=layer.positionGroups.get(node.parent);
  const owner=branch?.owner??layer.nodes.get(node.parent);
  if(!owner || owner.rigPositionName===undefined || (owner.parent!==layer.pointer && !layer.groups.has(owner.parent)))continue;
  const group=branch?.group??node.parent;
  let groups=positions.get(owner);
  if(!groups){groups=new Map();positions.set(owner,groups);}
  let segments=groups.get(group);
  if(!segments){segments=[];groups.set(group,segments);}
  segments.push(node);
 }
 const resolved=new Set<string>(), objects:VwxObject[]=[];
 for(const [owner,groups] of positions){
  const signatures=new Set<string>();
  for(const nodes of groups.values()){
   const signature=JSON.stringify(nodes.map(n=>JSON.stringify([model(n),n.matrix,n.bounds])).sort());
   if(signatures.has(signature))continue;
   signatures.add(signature);
   for(const n of nodes){
    const position=apply(owner.matrix,apply(n.matrix,[0,0,0])).map(round) as VwxVec3;
    const box=n.bounds && corners(n.bounds,n.matrix,owner.matrix);
    if(!position.every(sane) || box?.some(p=>!p.every(sane)))continue;
    objects.push({id:n.id,layerId:layer.info.id,kind:'truss',name:model(n),position,
     ...(n.equipment?.product?{trussModel:n.equipment.product}:{}),
     classId:owner.classId??n.classId,sourceClassId:owner.classId && owner.classId!==n.classId?n.classId:undefined,
     rigPositionId:owner.id,...(owner.rigPositionName?{rigPositionName:owner.rigPositionName}:{}),
     ...(box?{corners:box}:{})});
    resolved.add(owner.id);
   }
  }
 }
 return {objects,resolved};
}

function finishLayer(layer: LayerData, scene: VwxScene) {
 const direct=(n:NativeNode)=>n.parent===layer.pointer||layer.groups.has(n.parent);
 const layerId=layer.info.id, before=scene.objects.length;
 const positioned=positionedTrusses(layer);
 for(const face of layer.faces)scene.panels.push(face);
 for(const truss of positioned.objects)scene.objects.push(truss);
 for(const n of layer.nodes.values()){
  const e=n.equipment, owner=layer.nodes.get(n.parent);
  const rigKind=n.rigRecord??e?.kind;
  const placedInWall=owner?.equipment?.kind==='LED Wall' && direct(owner);
  if(placedInWall&&n.accessory)(scene.ledAccessories??=[]).push({layerId,wallId:owner.id,...n.accessory});
  const panelName=e?.kind==='LED Panel'?e.name:(!e && placedInWall?n.panelRecord:undefined);
  if(panelName && n.bounds && (direct(n) || placedInWall)) {
   // Freeform walls also carry an internal edit-group copy. Only take the
   // cabinet directly owned by the authored wall (or directly placed cabinet).
   const pts=corners(n.bounds,n.matrix,owner?.matrix);
   if(pts.every(p=>p.every(sane))) {
    const panel:VwxPanel={id:n.id,layerId,classId:owner?.classId??n.classId,sourceClassId:owner?.classId && owner.classId!==n.classId?n.classId:undefined,wallId:owner?.id||n.id,model:panelName,front:pts.slice(0,4),back:pts.slice(4)};
    scene.panels.push(panel);
   }
  } else if(direct(n) && e?.kind==='LED Screen'){
   const tiles=authoredTiles(n,layerId);
   for(const tile of tiles)scene.panels.push(tile);
   if(!tiles.length&&n.bounds)addContext(layer,()=>contextObject(layer,n.id,'LED ekrano gabaritai',corners(n.bounds!,n.matrix),false,n.classId));
  } else if(direct(n) && (rigKind==='Hoist'||rigKind==='Truss')) {
   const pos=apply(n.matrix,[0,0,0]).map(round) as VwxVec3;
   scene.objects.push({id:n.id,layerId,classId:n.classId,kind:rigKind==='Hoist'?'hoist':'truss',name:e?.tag||n.hoistName||e?.name||(rigKind==='Hoist'?'Kabinimo taškas':'Santvara'),position:pos,
    ...(rigKind==='Truss'&&e?.product?{trussModel:e.product}:{}),
    ...(n.bounds?{corners:corners(n.bounds,n.matrix)}:{})});
  } else if(direct(n) && !e && n.bounds) {
   addContext(layer,()=>contextObject(layer,n.id,'Objekto gabaritai',corners(n.bounds!,n.matrix),false,n.classId));
  }
 }
 // For layers with unsupported symbol/solid graphics, preserve their native
 // overall bounds rather than presenting the layer as a detailed mesh.
 if (!layer.context.length && scene.objects.length===before && !scene.panels.some(p=>p.layerId===layerId) && layer.layerBounds) {
  const item=contextObject(layer,layerId+'-bounds','Sluoksnio gabaritai',corners(layer.layerBounds,identity));
  if(item)layer.context.push(item);
 }
 // Filter after sampling, so unrelated context vertices used in saved measurements keep their IDs.
 const faceIds=new Set(layer.faces.map(p=>p.id));
 const context=layer.context.filter(o=>!positioned.resolved.has(o.id)&&!faceIds.has(o.id));
 if(context.length)scene.contextSimplified=true;
 scene.objects.push(...context);
 scene.layers.push(layer.info);
}

function sceneBuilder(fileName: string,options:VwxReadOptions) {
 const scene: VwxScene={fileName,layers:[],panels:[],objects:[]};
 const classes=createVwxClassIndex();
 const readPositions=options.readPositionTrusses!==false && options.readRigRecords!==false;
 const roofGroups=new Map<string,ReturnType<typeof makeRoofGroup>>();
 const roofClasses=new Map<number,boolean>();
 let mesh:{parent:number,points:VwxVec3[],group:ReturnType<typeof makeRoofGroup>}|undefined;
 let pendingMesh:typeof mesh;
 function roofClass(index:number){
  let result=roofClasses.get(index);
  if(result===undefined){
   result=isRoofStructure(classes.resourceName(index)??'');
   roofClasses.set(index,result);
  }
  return result;
 }
 function roofGroup(layerId:string,classId?:string){
  const key=layerId+'/'+(classId??'');
  let group=roofGroups.get(key);
  if(!group){group=makeRoofGroup(layerId,classId);roofGroups.set(key,group);}
  return group;
 }
 let documentOwner:number|undefined;
 let layer: LayerData|undefined, pending:Pending|undefined;
 function visit(bytes: Uint8Array, offset: number){
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const type=d.getUint16(24,false);
  // The native document name directory and placed design layers share a
  // document owner. Styled resources can contain their own internal layers.
  const parent=d.getUint32(38,little)+4294967296*d.getUint16(42,little);
  if(type===55 && documentOwner===undefined)documentOwner=parent;
  if(type===55||type===94)classes.visit(type,d);
  if(type===55)roofClasses.clear();
  if (type===31){
   if(layer)finishLayer(layer,scene);
   layer=undefined;pending=undefined;mesh=undefined;pendingMesh=undefined;
   if(d.byteLength<680 || d.getUint16(588,little)!==1)return; // Native layer kind: 1 design, 2 sheet.
   const name=stringAt(d,678,d.getUint32(674,little));
   if(!name || (options.readPanelRecords!==false && (name==='__NNA_PrivateLayer'||(documentOwner!==undefined && parent!==documentOwner))))return;
   layer=makeLayer(name,objectId(d,offset)); layer.info.nativeVisibility=vwxLayerVisibility(d); layer.layerBounds=bounds(d);
   pending={parent:-1,layer:true};return;
  }
  if(!layer)return;
  if(pending && pending.parent!==parent) {
   if(pending.layer)layer.pointer=parent;
   else if(pending.group){
    layer.groups.add(parent);
    if(pending.roofGroupClass)layer.roofGroups.set(parent,pending.roofGroupClass);
   }
   else if(pending.node)layer.nodes.set(parent,pending.node);
   if(pending.screenOwner)layer.screenGroups.set(parent,pending.screenOwner);
   if(pending.positionBranch)layer.positionGroups.set(parent,pending.positionBranch);
  }
  pending=undefined;
  const direct=parent===layer.pointer||layer.groups.has(parent);
  if(pendingMesh){
   mesh=pendingMesh.parent!==parent ? {...pendingMesh,parent} : undefined;
   pendingMesh=undefined;
  }
  if(type===41 && mesh?.parent===parent)mesh.group.addMeshFace(d,mesh.points);
  if(type===40)mesh=undefined;
  const classIndex=d.getUint32(32,little);
  const roofClassId=options.readRoofRecords!==false && direct && (type===40||type===25||type===11||type===2)
   ? (roofClass(classIndex)?vwxClassId(d):layer.roofGroups.get(parent)) : undefined;
  if(options.readRoofRecords!==false && direct && (type===40||type===25||type===2) && (roofClassId || isRoofStructure(layer.info.name))){
   const group=roofGroup(layer.info.id,roofClassId??vwxClassId(d));
   if(type===40){
    const points=roofMeshVertices(d);
    if(points)pendingMesh={parent,points,group};
   }else if(type===2 && d.byteLength===140){
    // Native design-plane line endpoints are stored as Y,X pairs. Either
    // direction is legal (the four values are not a sorted bounding box).
    group.addPolyline([[d.getFloat64(112,little),d.getFloat64(104,little),0],
     [d.getFloat64(128,little),d.getFloat64(120,little),0]]);
   }else if(type===25 && d.byteLength>=210){
    const count=d.getUint16(208,little);
    if(count>=2 && 210+count*24<=d.byteLength){
     group.addPolyline(Array.from({length:count},(_,i)=>point(d,210+i*24)));
    }
   }
  }
  if(type===11){
   if(direct)pending={parent,group:true,roofGroupClass:roofClassId};
   else {
    const owner=layer.screenGroups.get(parent)??layer.nodes.get(parent);
    if(owner?.screen)pending={parent,screenOwner:owner};
    if(readPositions){
     // The position record can appear after its children. Follow only ordinary
     // groups below a placed PIO; its identity is checked once the layer ends.
     const placed=layer.nodes.get(parent);
     const branch=layer.positionGroups.get(parent)??(placed && (placed.parent===layer.pointer||layer.groups.has(placed.parent))
      ? {owner:placed,group:offset}:undefined);
     if(branch)pending={...pending,parent,positionBranch:branch};
    }
   }
   return;
  }
  const screenOwner=layer.screenGroups.get(parent)??layer.nodes.get(parent);
  if(type===24 && screenOwner?.screen){
   const box=bounds(d), matrix=matrixAt(d,204);
   if(box && matrix && box[0]>box[3] && box[1]>box[4] && box[2]>box[5]){
    let tiles=screenOwner.screen.tileGroups.get(parent);
    if(!tiles){tiles=[];screenOwner.screen.tileGroups.set(parent,tiles);}
    tiles.push({id:objectId(d,offset),bounds:box,matrix,classId:vwxClassId(d)});
   }
   return;
  }
  if(type===86 && (direct || layer.nodes.has(parent) || layer.positionGroups.has(parent))) {
   const matrix=matrixAt(d,240);
   if(matrix)pending={parent,node:{id:objectId(d,offset),parent,matrix,bounds:bounds(d),classId:vwxClassId(d)}};
  } else if(type===48 && layer.nodes.has(parent)) {
   const n=layer.nodes.get(parent)!;
   const recordName=d.byteLength>=86 ? classes.resourceName(d.getUint32(80,little)) : undefined;
   if(options.readRigRecords!==false && recordName){
    if(/^(BrxHoist|Hoist|House Rigging Point|Rigging Point|Dead Hang Point)$/i.test(recordName)){
     n.rigRecord='Hoist';
     if(recordName==='BrxHoist')n.hoistName=nativeHoistName(d);
    }
    else if(recordName==='TrussItem' && !n.rigRecord){
     n.rigRecord='Truss';
     if(readPositions)n.trussItemName=firstRecordString(d);
    }
    if(readPositions && recordName==='Light Position Obj')n.rigPositionName=firstRecordString(d);
    if(readPositions && recordName==='Truss Record')n.trussRecordName=firstRecordString(d);
   }
   const e=equipment(d);
   if(options.readMountingRecords!==false){
    if(recordName==='Video LED Wall Accessory'){
     const a=wallAccessory(d);
     if(a)n.accessory={...a,name:n.accessory?.name||a.name};
    }
    if(e?.kind==='LED Accessory'&&e.product)n.accessory={...n.accessory,name:e.product};
   }
   if(e && e.kind!=='LED Accessory' && (!n.equipment || (!n.equipment.tag && e.tag))){
    n.equipment=options.readMountingRecords===false?{...e,product:''}:e;
   }
   if(options.readPanelRecords!==false && recordName==='Video LED Wall Panel'){
    n.panelRecord=panelRecordName(d)??n.panelRecord;
   }
   if(n.equipment?.kind==='LED Screen'){
    n.screen??={tileGroups:new Map()};
    const count=screenTileCount(d);
    if(count)n.screen.count=count;
   }
  } else if(direct){
   // Infer surfaces only in placed, visible design layers. Hidden reference
   // drawings can contain a displaced second copy of the complete stage.
   const kind=options.readSolidFaces!==false && layer.info.nativeVisibility!=='hidden' && (type===24||type===84)
    ? solidFaceKind(classes.resourceName(classIndex)??'') : undefined;
   nativeContext(d,type,layer,offset,kind);
  }
 }
 return {visit,finish(){
  if(layer)finishLayer(layer,scene);
  scene.classes=classes.list();
  const knownClasses=new Set(scene.classes.map(c=>c.id));
  for(const item of [...scene.panels,...scene.objects]){
   if(item.classId && !knownClasses.has(item.classId))delete item.classId;
   if(item.sourceClassId && !knownClasses.has(item.sourceClassId))delete item.sourceClassId;
  }
  if(options.readRoofRecords!==false) {
   scene.roofGeometry=[];
   for(const group of roofGroups.values()){
    const geometry=group.finish();
    if(!geometry)continue;
    if(geometry.classId && !knownClasses.has(geometry.classId))delete geometry.classId;
    scene.roofGeometry.push(geometry);
   }
  }
  if(!scene.panels.length&&!scene.objects.length&&!scene.roofGeometry?.length)throw new Error('Šiame VWX faile nerasta palaikomos modelio geometrijos.');
  return scene;
 }};
}

export async function sceneFromVwxBlocks(fileName: string, blocks: AsyncIterable<Uint8Array>,options:VwxReadOptions={}): Promise<VwxScene> {
 const scene=sceneBuilder(fileName,options);
 function recordLimit(b:Uint8Array,i:number) {
  const type=(b[i+24]<<8)|b[i+25];
  if(type===55)return nameTableLimit;
  // Mesh XYZ tables often cross a compression block boundary. Read roof
  // tables in full, while unrelated large images retain a small metadata prefix.
  if(options.readRoofRecords!==false && (type===40||type===41||type===25))return 32*1024*1024;
  return prefixLimit;
 }
 // Most records lie entirely inside a decoded block. Keep at most one short
 // prefix when a record straddles blocks; skip large payload tails in place.
 let prefix=new Uint8Array(prefixLimit);
 let used=0, size=0, start=0, absolute=0;
 const recordLength=(b:Uint8Array, i:number)=>{
  const v=new DataView(b.buffer,b.byteOffset+i,8), n=v.getUint32(0,little);
  if(v.getUint32(4,little)!==0 || n<80)throw invalidRecord();
  return n;
 };
 for await(const block of blocks){
  let i=0;
  while(i<block.length){
   if(!used){
    start=absolute+i;
    if(i+8<=block.length) {
     size=recordLength(block,i);
     if(size<=block.length-i) {
      scene.visit(block.subarray(i,i+Math.min(size,recordLimit(block,i))),start);
      i+=size;size=0;continue;
     }
    }
   }
   if(used<8){
    const take=Math.min(8-used,block.length-i);
    prefix.set(block.subarray(i,i+take),used);i+=take;used+=take;
    if(used<8)continue;
    size=recordLength(prefix,0);
   }
   let take=Math.min(size-used,block.length-i);
   if(used<26)take=Math.min(take,26-used);
   const limit=used<26?prefixLimit:recordLimit(prefix,0);
   if(used===26 && Math.min(size,limit)>prefix.length){
    const larger=new Uint8Array(Math.min(size,limit));
    larger.set(prefix.subarray(0,used));prefix=larger;
   }
   if(used<limit)prefix.set(block.subarray(i,i+Math.min(take,limit-used)),used);
   used+=take;i+=take;
   if(used===size){scene.visit(prefix.subarray(0,Math.min(size,limit)),start);used=0;size=0;}
  }
  absolute+=block.length;
 }
 if(used)throw invalidRecord();
 return scene.finish();
}

export function readVwxScene(file: File, onProgress?: (percent:number)=>void,options:VwxReadOptions={}): Promise<VwxScene> {
 return sceneFromVwxBlocks(file.name, readVwxBlocks(file,onProgress),options);
}

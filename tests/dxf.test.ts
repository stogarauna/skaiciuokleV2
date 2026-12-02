import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cadEntities,createDXF,dxfFilename} from '../src/lib/dxf.ts';
import {makeScreen} from '../src/lib/project.ts';
import {geometry} from '../src/lib/geometry.ts';
const panel={name:'P2 YESTECH',widthM:.5,heightM:.5,resX:192,resY:192,power:145,weightKg:6.7,bendAngleMinDeg:-15,bendAngleMaxDeg:10};
const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-7,`${a} vs ${b}`);
test('mixed elevation exports one measured outline and one number per actual cabinet',()=>{
 const small={...panel,name:'P3/7 Transparent 0.5m x 0.5m',depthM:.08};
 const large={...small,name:'P3/7 Transparent 1m x 0.5m',widthM:1,resX:small.resX*2,depthM:.8};
 const screen={...makeScreen(small),cols:4,rows:1,removed:['0,0'],mixed:{large,anchors:['1,0']}};
 const entities=cadEntities([screen],'Mixed',[small,{...large,depthM:.09}]);
 const panels=entities.filter(e=>e.type==='polyline'&&e.layer==='PANELES');
 assert.deepEqual(panels.map(e=>e.type==='polyline'?[e.points[0].x,e.points[1].x]:[]),[[500,1500],[1500,2000]]);
 const labels=entities.filter(e=>e.type==='text'&&e.layer==='NUMERIAI'&&e.at.y===-250);
 assert.deepEqual(labels.map(e=>e.type==='text'?e.text:''),['1','2']);
 assert.ok(entities.some(e=>e.type==='text'&&e.text.includes('Panelės storis: 90 mm')));
 assert.ok(entities.some(e=>e.type==='text'&&e.text.includes(small.name+' (1 vnt.)')&&e.text.includes(large.name+' (1 vnt.)')));
});
test('CAD panels use full physical millimetres and preserve project position and removed cells',()=>{
 const s=makeScreen(panel);s.cols=2;s.rows=2;s.x=3;s.y=1;s.removed=['1,0'];
 const entities=cadEntities([s],'Test'),panels=entities.filter(e=>e.type==='polyline');
 assert.equal(panels.length,3);
 if(panels[0].type!=='polyline')throw Error('Missing panel');
 assert.deepEqual(panels[0].points,[{x:3000,y:-1000},{x:3500,y:-1000},{x:3500,y:-1500},{x:3000,y:-1500}]);
 assert.equal(entities.filter(e=>e.type==='text'&&e.layer==='NUMERIAI'&&e.text==='2').length,1); // column label only, removed front panel omitted
 assert.ok(entities.some(e=>e.type==='text'&&e.text.replace(/\s/g,'')==='1000mm'));
});
test('top view reuses physical faceted geometry, mirrors bends and preserves empty columns',()=>{
 for(const angle of [-10,0,10]){
 const s=makeScreen(panel);s.cols=4;s.rows=2;s.curvature={angleDeg:angle};s.removed=['1,0','1,1'];
 const g=geometry(s),lines=cadEntities([s],'Test').filter(e=>e.type==='line'&&e.layer==='GEOMETRIJA');
 assert.equal(lines.length,3);
 for(const e of lines)if(e.type==='line')near(Math.hypot(e.b.x-e.a.x,e.b.y-e.a.y),500);
 const e=lines[1];if(e.type!=='line')throw Error('Missing line');
 near(e.b.x-e.a.x,(g.points[3].x-g.points[2].x)*1000);
 near(e.b.y-e.a.y,-(g.points[3].z-g.points[2].z)*1000);
 }
});
test('top view exports closed, measurable cabinet outlines with catalogue depth',()=>{
 for(const angle of [-10,0,10]){
  const s={...makeScreen({...panel,depthM:.0752}),cols:3,rows:2,curvature:{angleDeg:angle},removed:['1,0','1,1']};
  const outlines=cadEntities([s],'Test').filter(e=>e.type==='polyline'&&e.layer==='GEOMETRIJA');
  assert.equal(outlines.length,2);
  for(const outline of outlines){
   assert.equal(outline.type,'polyline');
   assert.ok(outline.closed);
   const [front,end,rearEnd,rear]=outline.points;
   near(Math.hypot(end.x-front.x,end.y-front.y),500);
   near(Math.hypot(rear.x-front.x,rear.y-front.y),75.2);
   near(Math.hypot(rearEnd.x-end.x,rearEnd.y-end.y),75.2);
   near((end.x-front.x)*(rear.x-front.x)+(end.y-front.y)*(rear.y-front.y),0);
   assert.ok(rear.y>front.y,'the cabinet extends behind the LED face');
  }
  if(angle===0)near(geometry(s).depth,.0752);
  assert.match(createDXF([s],'Test'),/0\r\nPOLYLINE\r\n8\r\nGEOMETRIJA\r\n66\r\n1\r\n70\r\n1\r\n/);
 }
});
test('R12 uses ASCII Unicode escapes and physical millimetre coordinates',()=>{
 const s=makeScreen(panel);s.name='Žąsų ekranas\n0\nEOF';const before=JSON.stringify(s);
 const dxf=createDXF([s],'Projektas');
 assert.ok(dxf.includes('visi matmenys mm'));
 assert.ok(!dxf.includes('$INSUNITS'));
 assert.ok(dxf.includes('1\r\nAC1009\r\n'));
 assert.ok(dxf.includes('\\U+017D\\U+0105s\\U+0173 ekranas 0 EOF'));
 assert.equal((dxf.match(/\r\nEOF\r\n/g)||[]).length,1);
 assert.ok(dxf.includes('2\r\nPANELES\r\n'));assert.ok(dxf.endsWith('0\r\nEOF\r\n'));
 assert.equal(JSON.stringify(s),before);
 assert.equal(dxfFilename('Ekranas / 1'),'Ekranas - 1-R12.dxf');
 assert.throws(()=>createDXF([],'Empty'));
});

test('R12 exports closed classic polylines without any modern DXF entity fields',()=>{
 const s=makeScreen(panel);s.cols=2;s.rows=2;
 const dxf=createDXF([s],'R12');
 assert.ok(!/[^\x00-\x7f]/.test(dxf),'file contains ASCII bytes only');
 const lines=dxf.split('\r\n');lines.pop();
 assert.equal(lines.length%2,0);
 const pairs:Array<[number,string]>=[];
 for(let i=0;i<lines.length;i+=2)pairs.push([Number(lines[i]),lines[i+1]]);
 assert.ok(!pairs.some(([code])=>[100,330,90].includes(code)),'no modern entity tags');
 const types=pairs.filter(([code])=>code===0).map(p=>p[1]);
 assert.equal(types.filter(t=>t==='POLYLINE').length,4);
 assert.equal(types.filter(t=>t==='VERTEX').length,16);
 assert.equal(types.filter(t=>t==='SEQEND').length,4);
 assert.ok(!types.includes('LWPOLYLINE'));
 assert.equal(types.at(-1),'EOF');
 const closed=pairs.filter(([code,value])=>code===70&&value==='1');
 assert.ok(closed.length>=4);
});

test('the project revision is a separate Unicode CAD annotation above the drawing',()=>{
 const s={...makeScreen(panel),x:8,y:-3};
 const mark='© Video Projektai · Projekto versija M1–ė';
 const plain=cadEntities([s],'M1');
 const annotated=cadEntities([s],'M1',[],mark);
 assert.deepEqual(annotated.filter(entity=>entity.layer!=='AUTORYSTE'),plain);
 const stamp=annotated.find(entity=>entity.layer==='AUTORYSTE');
 assert.ok(stamp?.type==='text');
 assert.equal(stamp.text,mark);
 const top=Math.max(...plain.flatMap(entity=>entity.type==='text'?[entity.at.y+entity.height]:
  (entity.type==='line'?[entity.a,entity.b]:entity.points).map(point=>point.y)));
 assert.ok(stamp.at.y-stamp.height>top);
 const dxf=createDXF([s],'M1',[],'M1–ė');
 assert.ok(dxf.includes('0\r\nTEXT\r\n8\r\nAUTORYSTE\r\n'));
 assert.ok(dxf.includes('\\U+00A9 Video Projektai \\U+00B7 Projekto versija M1\\U+2013\\U+0117'));
 assert.ok(createDXF([s],'M1').includes('Projekto versija 1.0'));
});

test('catalog depth drives separate thick segments and signed angles for old projects',()=>{
 for(const angle of [-10,10]){
  const s={...makeScreen({...panel,depthM:angle<0?null:.8}),cols:4,rows:2,curvature:{angleDeg:angle}};
  const before=JSON.stringify(s);
  const entities=cadEntities([s],'Old project',[{...panel,depthM:.08}]);
  const outlines=entities.filter(e=>e.type==='polyline'&&e.layer==='GEOMETRIJA');
  assert.equal(outlines.length,4);
  for(const e of outlines){if(e.type!=='polyline')throw Error();assert.ok(e.closed);assert.equal(e.points.length,4);near(Math.hypot(e.points[3].x-e.points[0].x,e.points[3].y-e.points[0].y),80);}
  const angles=entities.filter(e=>e.type==='text'&&e.layer==='KAMPAI');
  assert.equal(angles.length,3);
  assert.ok(angles.every(e=>e.type==='text'&&e.text.replace('−','-')===`${angle}°`));
  const directions=outlines.map(e=>{if(e.type!=='polyline')throw Error();return Math.atan2(e.points[1].y-e.points[0].y,e.points[1].x-e.points[0].x);});
  for(let i=1;i<directions.length;i++)near((directions[i]-directions[i-1])*180/Math.PI,-angle);
  assert.equal(JSON.stringify(s),before);
  assert.ok(!createDXF([s],'Old project',[{...panel,depthM:.08}]).includes('\r\nARC\r\n'));
 }
});
test('joint labels do not bridge removed columns',()=>{
 const s={...makeScreen({...panel,depthM:.073}),cols:4,rows:1,removed:['1,0'],curvature:{angleDeg:10}};
 assert.equal(cadEntities([s],'Test').filter(e=>e.type==='text'&&e.layer==='KAMPAI').length,1);
});

test('top view separates chord-to-face bend depth from total cabinet depth',()=>{
 for(const angle of [-10,10]){
  const screen={...makeScreen({...panel,depthM:.073}),cols:4,rows:2,curvature:{angleDeg:angle}};
  const g=geometry(screen);
  // Four equal cabinets turn by 10° at each join. The middle vertex is deepest.
  const expected=.5*(Math.sin(15*Math.PI/180)+Math.sin(5*Math.PI/180));
  near(g.bendDepth!,expected);
  assert.ok(g.depth>expected);
  const entities=cadEntities([screen],'Depth');
  const dimensions=entities.filter(e=>e.type==='text').filter(e=>e.layer==='MATMENYS'||e.layer==='ISGAUBIMAS');
  assert.ok(dimensions.some(e=>e.text.startsWith('X · Plotis')));
  assert.ok(dimensions.some(e=>e.text.startsWith('Y · Bendras gylis')&&e.rotation===90));
  const label=dimensions.find(e=>e.layer==='ISGAUBIMAS');
  assert.equal(label?.text,`Y · ${angle>0?'Įgaubimo':'Išgaubimo'} gylis 172,99 mm`);
  assert.equal(label?.rotation,90);
 }
 const flat=makeScreen({...panel,depthM:.073});
 const ring={...flat,cols:36,curvature:{angleDeg:10}};
 assert.equal(geometry(flat).bendDepth,0);
 assert.equal(geometry(ring).bendDepth,null);
 assert.ok(!cadEntities([flat],'Flat').some(e=>e.layer==='ISGAUBIMAS'));
 assert.ok(!cadEntities([ring],'Ring').some(e=>e.layer==='ISGAUBIMAS'));
});

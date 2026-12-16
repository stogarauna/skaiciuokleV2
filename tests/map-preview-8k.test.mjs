import {paintMap} from '../src/lib/pixel-map.ts';
import {fitMap,zoomMap,visibleBox} from '../src/lib/map-camera.ts';
import test from 'node:test';
import assert from 'node:assert/strict';

test('8K detail levels and unchanged full output geometry',()=>{
 const port={width:1920,height:1080},size={width:7680,height:4320,style:'test',x:0,y:0};
 const screen={name:'LED 8K',cols:60,rows:33,removed:[],panel:{resX:128,resY:128,widthM:.5,heightM:.5}};
 const item={screen,x:0,y:0,width:7680,height:4224,color:'#00cfea',output:1};
 let calls=[],ctx=new Proxy({measureText:t=>({width:t.length*10})},{get:(t,k)=>t[k]??((...args)=>calls.push([k,...args]))});
 const cam=fitMap(port,size);
 for(const z of [.125,.25,1,4,32]){
  calls=[];
  const c=zoomMap(cam,{x:784,y:528},z);
  paintMap(ctx,[item],size,'output','Test','Test',{scale:z,box:visibleBox(c,port),numbers:true,labels:true,pixels:true,grid:true,moduleX:64,moduleY:64});
  const labels=calls.filter(a=>a[0]==='fillText').map(a=>a[1]);
  const count=labels.filter(l=>l.startsWith('#')).length;
  assert.equal(count>0,z>=1);assert.equal(labels.includes('7680 × 4224 px'),z>=.15);
  assert.ok(calls.flat().every(v=>typeof v!=='number'||Number.isFinite(v)));
  assert.ok(calls.some(a=>a[0]==='arc'&&a[3]===3840));
  if(z===32)assert.equal(count,1);
 }
 calls=[];paintMap(ctx,[item],size,'output','Test','Test');assert.equal(calls.filter(a=>a[0]==='fillRect'&&a[3]===124&&a[4]===124).length,1980);
});

for(const style of ['test','technical'])test('M360 '+style+' split OUT coordinates within each crop',()=>{
 const screen={name:'M360',cols:61,rows:8,removed:[],panel:{resX:256,resY:64,widthM:1,heightM:.5}};
 const items=[0,1,2,3].map(index=>({screen,x:index===3?128:0,y:index*512,width:index===3?3328:4096,height:512,color:'#00cfc4',output:1,part:{index,count:4,sourceX:index*4096,sourceY:0}}));
 let x=0,y=0,stack=[],coords=[],sizes=[];
 const ctx=new Proxy({measureText:t=>({width:t.length*14}),save(){stack.push([x,y])},restore(){[x,y]=stack.pop()},translate(a,b){x+=a;y+=b},fillText(t,a,b,w){if(/^(Dalis|Visas ekranas):/.test(t))sizes.push([t,x+a,y+b]);if(t.startsWith('X '))coords.push([t,x+a,y+b,w])}},{get:(obj,k)=>obj[k]??(()=>{})});
 paintMap(ctx,items,{width:4096,height:2160,style},'output','M360','VP');
 const verify=()=>{
  assert.equal(sizes.length,8);
  items.forEach((p,i)=>{
   const pair=sizes.slice(i*2,i*2+2);
   assert.deepEqual(pair.map(a=>a[0]),['Dalis: '+p.width+' × 512 px','Visas ekranas: 15616 × 512 px']);
   for(const [,a,b] of pair)assert.ok(a>p.x&&a<p.x+p.width&&b>p.y&&b<p.y+p.height);
  });
 };
 verify();
 assert.equal(coords.length,4);
 items.forEach((p,i)=>{const [t,a,b,w]=coords[i];assert.equal(t,'X '+p.x+'   Y '+p.y);assert.ok(a-w/2>=p.x&&a+w/2<=p.x+p.width&&b>p.y&&b<p.y+p.height)});
 for(const scale of [.3,1,4]){
  sizes=[];
  paintMap(ctx,items,{width:4096,height:2160,style},'output','M360','VP',{box:{x:0,y:0,width:4096,height:2160},scale,labels:true,grid:true,numbers:false,pixels:false,moduleX:0,moduleY:0});
  verify();
 }
});

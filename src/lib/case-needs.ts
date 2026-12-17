import {cabinetCounts} from './mixed-panels.ts';
import type {Panel,Screen} from './project.ts';
import {newLine,normalizeScreenLine,validPlan,type Box,type Plan} from './transport.ts';

export type CaseRules={sizes:Record<string,number|null>;links:Record<string,string>};
export const emptyRules=():CaseRules=>({sizes:{},links:{}});
export function validRules(value:CaseRules){
 const dict=(v:unknown)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length<=2000&&Object.keys(v).every(k=>k.startsWith('[')&&k.length<=500);
 return !!value&&!!dict(value.sizes)&&!!dict(value.links)
  &&Object.values(value.sizes).every(n=>n===null||(Number.isSafeInteger(n)&&n>0&&n<=10000))
  &&Object.values(value.links).every(k=>typeof k==='string'&&k.length<=500);
}
export const caseKey=(b:Box)=>JSON.stringify([b.name,b.l,b.w,b.h]);
export const panelKey=(p:Panel)=>JSON.stringify([p.name,p.widthM,p.heightM]);
export function models(screens:Screen[]){
 const groups=new Map<string,{panel:Panel;count:number;id:string}>();
 for(const s of screens){
  const slots=s.cols*s.rows-new Set(s.removed).size;
  for(const {panel,count} of cabinetCounts(s,slots)){
   const id=panelKey(panel);
   const item=groups.get(id)??{id,panel,count:0};
   item.count+=count;groups.set(id,item);
  }
 }
 return [...groups.values()];
}
export function suggested(p:Panel,boxes:Box[]){
 const name=p.name.trim().toLowerCase();
 const sides=[p.widthM,p.heightM].sort((a,b)=>a-b);
 const size=sides[0]===0.5&&[0.5,1].includes(sides[1])?(sides[1]===1?'1.0':'0.5'):'';
 let label=name==='p1 ledtitgo'?'p1':name;
 if(name==='p5 yestech')label='p4 yestech';
 if(size&&/^p3 infi(?:led)?\b/.test(name))label='p3 infiled '+size;
 if(size&&name.startsWith('p3 vidinis'))label='p3 vidinis '+size;
 if(size&&name.includes('transparent'))label=size==='1.0'?'transparent 1x0.5':'transparent 0.5x0.5';
 const hits=boxes.filter(b=>b.name.toLowerCase()===label);
 return hits.length===1?caseKey(hits[0]):'';
}
// Capacities are independent of vehicle geometry. A panel-only entry can
// contribute to the count before a physical case has been identified.
const caseSizes=new Map<string,number>([
 ['P1',10],['P2 XR',8],['P3 Infiled 1.0',6],['P3 Infiled 0.5',10],
 ['P3 Vidinis 0.5',10],['P3 Vidinis 1.0',6],['P4 YESTECH',10],
 ['TRANSPARENT 1x0.5',5],['TRANSPARENT 0.5x0.5',10]
]);
const panelSizes=new Map<string,number>([
 ['P1-S Curved',10],['P2 YESTECH',10],['P5 YESTECH',10],['P7 ROE',12]
]);
export function defaultSizes(panels:Panel[],boxes:Box[]){
 const sizes:CaseRules['sizes']={};
 for(const b of boxes){
  const n=caseSizes.get(b.name);
  if(n)sizes[caseKey(b)]=n;
 }
 for(const p of panels){
  const n=panelSizes.get(p.name);
  if(n)sizes[panelKey(p)]=n;
 }
 return sizes;
}
export function capacityKey(panelId:string,boxId:string,rules:CaseRules){
 return !boxId||Object.hasOwn(rules.sizes,panelId)?panelId:boxId;
}
export function requirements(screens:Screen[],boxes:Box[],rules:CaseRules,trucks:Plan[]){
 const rows=models(screens).map(m=>{
  const id=rules.links[m.id]??suggested(m.panel,boxes);
  const box=boxes.find(b=>caseKey(b)===id);
  const key=capacityKey(m.id,box?id:'',rules);
  const size=rules.sizes[key]??null;
  const needed=size?Math.ceil(m.count/size):null;
  const full=needed!==null&&size?needed*size:null;
  return {...m,box,key,size,needed,full,spare:full===null?null:full-m.count};
 });
 const needs=boxes.flatMap(box=>{
  const id=caseKey(box);
  const needed=rows.reduce((n,r)=>n+(r.box===box?r.needed??0:0),0);
  const assigned=trucks.reduce((n,t)=>n+t.lines.reduce((a,l)=>a+(caseKey(l)===id?l.qty:0),0),0);
  return needed||assigned&&rules.sizes[id]&&rows.some(r=>r.box===box)?[{box,needed,assigned,missing:Math.max(0,needed-assigned)}]:[];
 });
 const used=rows.reduce((n,r)=>n+r.count,0);
 const unknown=rows.filter(r=>r.full===null).reduce((n,r)=>n+r.count,0);
 const full=unknown?null:rows.reduce((n,r)=>n+(r.full??0),0);
 return {rows,needs,used,unknown,full,spare:full===null?null:full-used,missing:needs.reduce((n,r)=>n+r.missing,0),total:rows.reduce((n,r)=>n+(r.needed??0),0)};
}
export function addCases(plan:Plan,needs:ReturnType<typeof requirements>['needs']){
 const lines=plan.lines.slice();
 let room=500-lines.reduce((n,l)=>n+l.qty,0);
 for(const {box,missing} of needs){
  let count=Math.min(room,missing);
  if(!count)continue;
  const i=lines.findIndex(l=>caseKey(l)===caseKey(box)&&l.kg===box.kg&&l.qty<250);
  if(i>=0){
   const extra=Math.min(250-lines[i].qty,count);
   lines[i]=normalizeScreenLine({...lines[i],screenCase:true,qty:lines[i].qty+extra});count-=extra;room-=extra;
  }
  while(count&&lines.length<100){
   const qty=Math.min(250,count);
   lines.push(newLine(box,qty,true));room-=qty;count-=qty;
  }
 }
 const next={...plan,lines,positions:undefined,order:plan.order??'compact' as const};
 return validPlan(next)?next:plan;
}

import {cargoName,type Box} from '../transport.ts';

// Goodloading "My loads", 2026-12-17. Zero stands for an unspecified weight.
// P3 I 0.5 and P3 i 0.5 have identical dimensions and no recorded mass.
const defaults:Box[]=[
 {name:'Variklis',l:60,w:60,h:54,kg:50},
 {name:'Serveris',l:82,w:60,h:96,kg:null},
 {name:'P4 YESTECH',l:111,w:56,h:76,kg:115},
 {name:'P3 Vidinis 0.5',l:114,w:58,h:73,kg:null},
 {name:'TRANSPARENT 1x0.5',l:110,w:64,h:74,kg:85},
 {name:'TRANSPARENT 0.5x0.5',l:122,w:60,h:72,kg:null},
 {name:'120 case',l:120,w:60,h:75,kg:100},
 {name:'P2 XR',l:117,w:57,h:81,kg:null},
 {name:'P1',l:119,w:61,h:78,kg:null},
 {name:'Lazdos',l:116,w:62,h:87,kg:115},
 {name:'P3 Infiled 0.5',l:125,w:63,h:81,kg:null},
 {name:'P3 Infiled 1.0',l:113,w:77,h:80,kg:null},
 {name:'TV65',l:148,w:45,h:106,kg:null},
 {name:'P3 Vidinis 1.0',l:115,w:86,h:74,kg:null},
 {name:'TV75',l:179,w:47,h:122,kg:null},
 {name:'Posteris',l:230,w:57,h:91,kg:null},
 {name:'TV 85',l:201,w:62,h:132,kg:null},
 {name:'Fermos',l:205,w:95,h:200,kg:150}
];

export function cargoLibrary(saved:Box[]=[]):Box[]{
 const result=defaults.map(b=>({...b}));
 for(const entry of saved){
  const box={...entry,name:cargoName(entry.name)};
  // Ignore the retired preset in older shared catalogs without changing project lines.
  if(box.name.toLowerCase()==='p3 vidinis 1x0.5')continue;
  const existing=result.find(b=>b.name.toLowerCase()===box.name.toLowerCase()
   &&b.l===box.l&&b.w===box.w&&b.h===box.h);
  if(!existing)result.push({...box});
  else if(box.kg!==null&&box.kg>0)existing.kg=box.kg;
 }
 return result;
}

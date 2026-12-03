import {catalogWeights,configuredTruss,hangingPlan,mountingSummary,type EquipmentWeights} from './mounting.ts';
import type {Screen} from './project.ts';
import {cabinetPositions} from './mixed-panels.ts';
import {beamReactions} from './beam-reactions.ts';
import {slingLayout,slingPointLoads} from './sling-loads.ts';
// DashMaster.xlsx, “15. Beam Even Load Distribution”, K7:R19.
// Ideal continuous beam: uniform load, constant stiffness, equally spaced level supports,
// end supports at the beam ends, no overhang. Rounded coefficients preserved from the source.
export const supportShares:Record<number,readonly number[]>={
 2:[.5,.5],3:[.1875,.625,.1875],4:[.133,.367,.367,.133],
 5:[.098,.286,.232,.286,.098],6:[.079,.226,.195,.195,.226,.079],
 7:[.066,.189,.16,.17,.16,.189,.066],8:[.056,.162,.138,.144,.144,.138,.162,.056]
};
// Equal-span continuous Euler-Bernoulli beam, with equal uniformly loaded overhangs.
// Clapeyron: M[i-1] + 4 M[i] + M[i+1] = -q h²/2.
// End moments come from each overhang: -q a²/2. Unit total load -> reaction fractions.
export function continuousBeamShares(width:number,count:number,offset:number):number[]{
 if(!Number.isFinite(width)||!Number.isFinite(offset)||width<=0||offset<0||2*offset>=width||!Number.isInteger(count)||count<2||count>8)throw Error('Netinkama kabinimo taškų geometrija.');
 const positions=Array.from({length:count},(_,i)=>offset+(width-2*offset)*i/(count-1));
 return beamReactions(width,positions,[{start:0,end:width,kg:1}]);
}
export function supportLoads(screen:Screen,weights:EquipmentWeights=catalogWeights(),truss=configuredTruss(screen)){
 const source:'manual'|'vwx'=truss.source==='manual'||truss.source==='width'?'manual':'vwx';
 const candidate=screen.mounting?.manualSimulation;
 const simulation=source==='manual'&&candidate?.enabled?candidate:undefined;
 if(simulation&&truss.metres!==simulation.length)truss={...truss,...configuredTruss(screen)};
 const summary=mountingSummary(screen,weights,truss),screenWidth=hangingPlan(screen).width;
 const beam=truss.beam;
 const layout=beam??truss.supportLayout;
 const width=layout?.width??truss.metres??0;
 const count=source==='vwx'?(layout?.points.length??0):(simulation?.points.length??screen.mounting?.supportCount??2);
 const offset=screen.mounting?.supportOffset??0.5;
 const issues:string[]=[];
 if(truss.pointIssue)issues.push(truss.pointIssue);
 if(truss.beamIssue)issues.push(truss.beamIssue);
 if(summary.mode!=='hanging')issues.push('Pasirinkite kabinamą ekraną.');
 if(screenWidth<=0)issues.push('Ekrane nėra aktyvių panelių.');
 if(source==='manual'&&!simulation&&truss.metres!==null&&Math.abs(width-screenWidth)>.001)issues.push('Santvaros ilgis skiriasi nuo ekrano pločio. Taškų apkrovoms reikia ekrano svorio padėties ant santvaros.');
 if(summary.incomplete)issues.push('Trūksta komplektacijos duomenų arba naudojamų dalių svorių.');
 if(screen.removed.length)issues.push('Ekranui su išimtomis panelėmis reikia patikslinti, kuriems stropams tenka jų apkrova.');
 if(screen.mixed&&!screen.removed.length&&!summary.incomplete){
  const columnMass=Array<number>(screen.cols).fill(0);
  for(const cabinet of cabinetPositions(screen)){
   const perColumn=(cabinet.panel.weightKg??0)/cabinet.span;
   for(let i=0;i<cabinet.span;i++)columnMass[cabinet.c+i]+=perColumn;
  }
  if(Math.max(...columnMass)-Math.min(...columnMass)>1e-7)
   issues.push('Skirtingų dydžių panelių svoris per ekrano plotį pasiskirsto netolygiai.');
 }
 if(screen.vwxSource?.folded)issues.push('Ekrano sekcijos VWX modelyje išdėstytos keliomis kryptimis. Tiesios santvaros apkrovų modelis joms netaikomas.');
 if(screen.curvature?.angleDeg)issues.push('Šis tiesios santvaros modelis netaikomas lenktam ekranui.');
 let positions:{name:string;x:number}[]=[],spacing:number|null=null;
 if(source==='vwx'){
  positions=layout?.points??[];
  if(!beam&&!truss.beamIssue&&!truss.pointIssue)issues.push(truss.issue??'Trūksta VWX taškų arba ekrano padėties ant santvaros.');
 }else if(simulation){
  positions=simulation.points.map((x,i)=>({name:`T${i+1}`,x}));
  if(count<2||count>8)issues.push('Įveskite nuo 2 iki 8 pakabinimo taškų.');
  if(!Number.isFinite(simulation.length)||simulation.length<=0||simulation.length>1000)
   issues.push('Modeliuojamos santvaros ilgis turi būti teigiamas ir neviršyti 1000 m.');
  if(!Number.isFinite(simulation.screenStart)||Math.abs(simulation.screenStart)>1000)
   issues.push('Įveskite ekrano pradžios koordinatę nuo −1000 iki 1000 m.');
  for(let i=0;i<positions.length;i++){
   const {name,x}=positions[i];
   if(!Number.isFinite(x)||x<0||x>width)issues.push(`${name} koordinatė turi patekti tarp santvaros pradžios ir pabaigos.`);
   else if(i>0&&x-positions[i-1].x<=64*Number.EPSILON*width)
    issues.push(`${name} koordinatė turi būti didesnė už ${positions[i-1].name} koordinatę.`);
  }
 }else{
  if(!supportShares[count])throw Error('Pasirinkite nuo 2 iki 8 kabinimo taškų.');
  if(Number.isFinite(offset)&&offset>=0&&width>2*offset){
   spacing=(width-2*offset)/(count-1);
   positions=Array.from({length:count},(_,i)=>({name:`T${i+1}`,x:offset+(width-2*offset)*i/(count-1)}));
  }else if(truss.metres!==null)issues.push('Santvara per trumpa pasirinktam atstumui nuo kraštų.');
 }
 const screenStart=source==='vwx'?beam?.screenStart:(simulation?.screenStart??(Math.abs(width-screenWidth)<=.001?0:undefined));
 const slings=screenStart===undefined?{positions:[],issue:undefined}:slingLayout(screen,screenStart,width);
 if(slings.issue)issues.push(slings.issue);
 let reactions:number[]=[];
 if(!issues.length){
  const segments=beam?.segments??[{start:0,end:width,metres:width}];
  try{
   const kgPerMetre=weights[screen.mounting?.truss??'trussF45'];
   if(kgPerMetre===null)throw Error('Nenurodytas santvaros metro svoris.');
   const selfWeight=segments.map(s=>({start:s.start,end:s.end,kg:s.metres*kgPerMetre}));
   const loads=slingPointLoads(screen,weights,slings.positions);
   reactions=beamReactions(width,positions.map(p=>p.x),[...selfWeight,...loads]);
   const computed=reactions.reduce((sum,kg)=>sum+kg,0);
   if(summary.total<=0||Math.abs(computed-summary.total)>1e-8*summary.total)issues.push('Patikrinkite santvaros ir ekrano komplektacijos masę.');
   else if(reactions.some(kg=>kg<=1e-10*summary.total))issues.push('Modeliui reikia neigiamos arba nulinės taško reakcijos. Tikrinkite, ar visi pakabinimo taškai lieka įtempti.');
  }catch(e){issues.push(e instanceof Error?e.message:'Nepavyko apskaičiuoti taškų reakcijų.');}
 }
 const ready=issues.length===0,total=ready?summary.total:null;
 const points=positions.map((p,i)=>({...p,share:total===null?0:reactions[i]/total,kg:total===null?null:reactions[i]}));
 const modelNote=source==='vwx'?vwxModelNote:simulation?manualSimulationNote:supportModelNote;
 return {source,manualSimulation:!!simulation,modelNote,count,width,offset,total,ready,issues,points,slingPositions:slings.positions,peak:total===null?null:Math.max(...reactions),spacing};
}
const slingModelNote='Modeliuojami vertikalūs stropai kas 0,50 m, pirmasis – 0,25 m nuo ekrano krašto. Kiekvienas perduoda 0,50 m pločio ekrano dalies ir jos tvirtinimo įrangos svorį. Santvara tiesi, vienodo standumo, atramos standžios ir vienodo aukščio.';
const vwxModelNote='Viršutinių pakabinimo taškų padėtys ir santvaros segmentai paimti iš VWX. '+slingModelNote;
const manualSimulationNote='Santvaros ilgis, ekrano pradžia ir viršutinių pakabinimo taškų koordinatės įvestos ranka. '+slingModelNote;
export const supportModelNote='Viršutiniai pakabinimo taškai išdėstyti vienodais tarpais. '+slingModelNote;
export const supportScopeNote='Apskaičiuotos statinės apkrovos pagal nurodytą komplektaciją. Variklių, grandinių, kabelių ir kitos neįrašytos įrangos svoris bei dinaminės apkrovos neįtraukti. Tai nėra leistinos apkrovos patikra.';

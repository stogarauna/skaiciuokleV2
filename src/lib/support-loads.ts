import {configuredTruss,hangingPlan,mountingInfo,mountingSummary,type EquipmentWeights} from './mounting.ts';
import type {Screen} from './project.ts';
import {cabinetPositions} from './mixed-panels.ts';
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
 const h=(width-2*offset)/(count-1),q=1/width,end=-q*offset*offset/2;
 const moments=Array<number>(count).fill(end),unknown=count-2;
 if(unknown){
 const diagonal=Array<number>(unknown).fill(4),rhs=Array<number>(unknown).fill(-q*h*h/2);
 rhs[0]-=end;rhs[unknown-1]-=end;
 for(let i=1;i<unknown;i++){const factor=1/diagonal[i-1];diagonal[i]-=factor;rhs[i]-=factor*rhs[i-1];}
 moments[count-2]=rhs[unknown-1]/diagonal[unknown-1];
 for(let i=unknown-2;i>=0;i--)moments[i+1]=(rhs[i]-moments[i+2])/diagonal[i];
 }
 const reactions=Array<number>(count).fill(0);reactions[0]=reactions[count-1]=q*offset;
 for(let i=0;i<count-1;i++){
 const left=q*h/2+(moments[i+1]-moments[i])/h;
 reactions[i]+=left;reactions[i+1]+=q*h-left;
 }
 return reactions;
}
export function supportLoads(screen:Screen,weights?:EquipmentWeights,truss=configuredTruss(screen)){
 const count=mountingInfo(screen,truss).points,offset=screen.mounting?.supportOffset??0.5;
 const supported=!!supportShares[count];
 const summary=mountingSummary(screen,weights,truss),screenWidth=hangingPlan(screen).width,width=truss.metres??0;
 const issues:string[]=[];
 const shared=!!truss.shared||!!screen.mounting?.rigId;
 if(shared&&!truss.pointIssue)issues.push('Projekto santvaros taškų apkrovoms reikia visų jai priskirtų ekranų išdėstymo.');
 if(!supported)issues.push('Vienodų tarpų apkrovų modelis taikomas tik 2–8 taškams.');
 if(truss.pointIssue)issues.push(truss.pointIssue);
 if(summary.mode!=='hanging')issues.push('Pasirinkite kabinamą ekraną.');
 if(screenWidth<=0)issues.push('Ekrane nėra aktyvių panelių.');
 if(truss.metres!==null&&Math.abs(width-screenWidth)>.001)issues.push('Santvaros ilgis skiriasi nuo ekrano pločio. Taškų apkrovoms reikia ekrano svorio padėties ant santvaros.');
 if(summary.incomplete)issues.push('Trūksta komplektacijos duomenų arba naudojamų dalių svorių.');
 if(screen.removed.length)issues.push('Šis tolygios apkrovos modelis netaikomas ekranui su išimtomis panelėmis.');
 if(screen.mixed&&!screen.removed.length&&!summary.incomplete){
  const columnMass=Array<number>(screen.cols).fill(0);
  for(const cabinet of cabinetPositions(screen)){
   const perColumn=(cabinet.panel.weightKg??0)/cabinet.span;
   for(let i=0;i<cabinet.span;i++)columnMass[cabinet.c+i]+=perColumn;
  }
  if(Math.max(...columnMass)-Math.min(...columnMass)>1e-7)
   issues.push('Skirtingų dydžių panelių svoris per ekrano plotį pasiskirsto netolygiai.');
 }
 const folded=(screen.mounting?.source==='drawing'?screen.mounting.drawingWall??screen.vwxSource:screen.vwxSource)?.folded;
 if(folded)issues.push('Ekrano sekcijos VWX modelyje išdėstytos keliomis kryptimis. Tiesios santvaros apkrovų modelis joms netaikomas.');
 if(screen.curvature?.angleDeg)issues.push('Šis tiesios santvaros modelis netaikomas lenktam ekranui.');
 const geometryValid=Number.isFinite(offset)&&offset>=0&&width>2*offset;
 if(truss.metres!==null&&!geometryValid)issues.push('Santvara per trumpa pasirinktam atstumui nuo kraštų. Sumažinkite atstumą arba padidinkite plotį.');
 const shares=!shared&&geometryValid&&supported&&!folded&&!screen.curvature?.angleDeg?continuousBeamShares(width,count,offset):[];
 if(shares.some(v=>v<=1e-10))issues.push('Šiai schemai reikia neigiamos arba nulinės taško reakcijos: ne visi pakabinimo taškai liktų įtempti. Keiskite taškų skaičių arba atstumą nuo kraštų.');
 const ready=issues.length===0,total=ready?summary.total:null;
 const points=shares.map((share,i)=>({name:`T${i+1}`,x:offset+(width-2*offset)*i/(count-1),share,kg:total===null?null:total*share}));
 return {count,width,offset,total,ready,issues,points,peak:total===null?null:total*Math.max(...shares),spacing:shares.length?(width-2*offset)/(count-1):null};
}
export const supportModelNote='Ištisinės sijos modelis (trijų momentų lygtis): tiesi vienodo standumo santvara, tolygi apkrova per visą ilgį ir abi iškyšas, vienodo aukščio taškai vienodais tarpais, vienodas kraštinių taškų atstumas nuo galų.';
export const supportScopeNote='Apskaičiuotos statinės apkrovos pagal nurodytą komplektaciją. Variklių, grandinių, kabelių ir kitos neįrašytos įrangos svoris bei dinaminės apkrovos neįtraukti. Tai nėra leistinos apkrovos patikra.';

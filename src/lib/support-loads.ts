import {configuredTruss,hangingPlan,mountingSummary,type EquipmentWeights} from './mounting.ts';
import type {Screen} from './project.ts';
import {cabinetPositions} from './mixed-panels.ts';
import {beamReactions} from './beam-reactions.ts';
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
 const source:'manual'|'vwx'=truss.source==='manual'||truss.source==='width'?'manual':'vwx';
 const summary=mountingSummary(screen,weights,truss),screenWidth=hangingPlan(screen).width;
 const beam=truss.beam;
 const layout=beam??truss.supportLayout;
 const width=layout?.width??truss.metres??0;
 const count=source==='vwx'?(layout?.points.length??0):(screen.mounting?.supportCount??2);
 const offset=screen.mounting?.supportOffset??0.5;
 const issues:string[]=[];
 if(truss.pointIssue)issues.push(truss.pointIssue);
 if(truss.beamIssue)issues.push(truss.beamIssue);
 if(summary.mode!=='hanging')issues.push('Pasirinkite kabinamą ekraną.');
 if(screenWidth<=0)issues.push('Ekrane nėra aktyvių panelių.');
 if(source==='manual'&&truss.metres!==null&&Math.abs(width-screenWidth)>.001)issues.push('Santvaros ilgis skiriasi nuo ekrano pločio. Taškų apkrovoms reikia ekrano svorio padėties ant santvaros.');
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
 if(screen.vwxSource?.folded)issues.push('Ekrano sekcijos VWX modelyje išdėstytos keliomis kryptimis. Tiesios santvaros apkrovų modelis joms netaikomas.');
 if(screen.curvature?.angleDeg)issues.push('Šis tiesios santvaros modelis netaikomas lenktam ekranui.');
 let positions:{name:string;x:number}[]=[],shares:number[]=[],spacing:number|null=null;
 if(source==='vwx'){
  positions=layout?.points??[];
  if(!beam&&!truss.beamIssue&&!truss.pointIssue)issues.push(truss.issue??'Trūksta VWX taškų arba ekrano padėties ant santvaros.');
  if(beam){
   if(!issues.length){
    const trussLine=summary.lines.find(line=>line.group==='trusses');
    const screenKg=summary.lines.reduce((kg,line)=>kg+(line.group==='trusses'?0:line.quantity*line.kg!),0);
    const loads=beam.segments.map(segment=>({start:segment.start,end:segment.end,kg:segment.metres*(trussLine?.kg??0)}));
    loads.push({start:beam.screenStart,end:beam.screenEnd,kg:screenKg});
    try{
     const reactions=beamReactions(width,positions.map(p=>p.x),loads);
     const computed=reactions.reduce((sum,kg)=>sum+kg,0);
     if(summary.total<=0||Math.abs(computed-summary.total)>1e-8*summary.total)issues.push('Patikrinkite VWX segmentų ir ekrano masę.');
     else shares=reactions.map(kg=>kg/summary.total);
    }catch(e){issues.push(e instanceof Error?e.message:'Nepavyko apskaičiuoti taškų reakcijų.');}
   }
  }
 }else{
  if(!supportShares[count])throw Error('Pasirinkite nuo 2 iki 8 kabinimo taškų.');
  if(Number.isFinite(offset)&&offset>=0&&width>2*offset){
   spacing=(width-2*offset)/(count-1);
   shares=continuousBeamShares(width,count,offset);
   positions=shares.map((_,i)=>({name:`T${i+1}`,x:offset+(width-2*offset)*i/(count-1)}));
  }else if(truss.metres!==null)issues.push('Santvara per trumpa pasirinktam atstumui nuo kraštų.');
 }
 if(shares.some(v=>v<=1e-10))issues.push('Modeliui reikia neigiamos arba nulinės taško reakcijos. Tikrinkite, ar visi taškai lieka įtempti.');
 const ready=issues.length===0,total=ready?summary.total:null;
 const points=positions.map((p,i)=>({...p,share:shares[i]??0,kg:total===null?null:total*shares[i]}));
 return {source,modelNote:source==='vwx'?vwxModelNote:supportModelNote,count,width,offset,total,ready,issues,points,peak:total===null?null:total*Math.max(...shares),spacing};
}
const vwxModelNote='Statinis vertikalių apkrovų įvertis pagal VWX taškų vietas tiesioje, vienodo standumo santvaroje. Atramos laikomos vienodo aukščio ir standžios. Santvaros svoris paskirstytas pagal segmentus, o ekrano, rėmų, stropų ir šekelių svoris – tolygiai per ekrano plotį.';
export const supportModelNote='Ištisinės sijos modelis (trijų momentų lygtis): tiesi vienodo standumo santvara, tolygi apkrova per visą ilgį ir abi iškyšas, vienodo aukščio taškai vienodais tarpais, vienodas kraštinių taškų atstumas nuo galų.';
export const supportScopeNote='Apskaičiuotos statinės apkrovos pagal nurodytą komplektaciją. Variklių, grandinių, kabelių ir kitos neįrašytos įrangos svoris bei dinaminės apkrovos neįtraukti. Tai nėra leistinos apkrovos patikra.';

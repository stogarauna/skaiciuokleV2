import assert from 'node:assert/strict';
import test from 'node:test';
import {makeScreen,type Panel} from '../src/lib/project.ts';
import {detectVwxScreens} from '../src/lib/vwx-screens.ts';
import {exportScreenTable,vwxExportScreens,withAssignedScreens} from '../src/lib/vwx-drawing-export.ts';
import type {VwxPanel,VwxScene,VwxVec3} from '../src/lib/vwx-types.ts';

const panel:Panel={name:'P4',widthM:.5,heightM:.5,resX:104,resY:104,weightKg:5,power:150};
function tile(layerId:string,wallId:string,x:number):VwxPanel{
 const front:VwxVec3[]=[[x,0,0],[x+500,0,0],[x+500,0,500],[x,0,500]];
 return {id:layerId+wallId,layerId,wallId,model:panel.name,front,back:front.map(([a,b,c])=>[a,b+80,c])};
}

test('VWX sheets use visible native panels, linked project names and the selected technical fields',()=>{
 const stage=tile('stage','wall',1000),hidden=tile('alternative','wall',0);
 const scene:VwxScene={fileName:'Test.vwx',layers:[{id:'stage',name:'Scena'},{id:'alternative',name:'Kitas'}],panels:[stage,hidden],objects:[]};
 const groups=detectVwxScreens(scene);
 const linked={...makeScreen(panel),name:'Scenos kairė',cols:2,rows:1,vwxSource:{layerId:'stage',wallIds:['wall']}};
 const assigned={...makeScreen(panel),name:'DJ stalas',cols:1,rows:1};
 const {entries,panelLabels}=vwxExportScreens([stage],groups,[linked,assigned],[panel],{}, {},{},['power','utp']);
 assert.equal(entries.length,1);
 assert.deepEqual([...panelLabels.keys()],[stage.id]);
 assert.match(panelLabels.get(stage.id)!,/Scenos kairė/);
 assert.equal(entries[0].values.power,'0,3 kW');
 assert.match(entries[0].values.utp!,/^2 \(1 pagr\. \+ 1 atsarg\.\)/);
 const legend=withAssignedScreens(entries,[linked,assigned],new Set([linked.id,assigned.id]),['power']);
 assert.deepEqual(legend.map(s=>s.id),[linked.id,assigned.id]);
 const table=exportScreenTable(legend,['power']);
 assert.deepEqual(table.headings,['Ekranas','Galia (kW)']);
 assert.deepEqual(table.rows[1],['DJ stalas','0,15 kW']);
 const geometryOnly=vwxExportScreens([stage],groups,[],[],{}, {},{},['dimensions','power']);
 assert.deepEqual(exportScreenTable(geometryOnly.entries,['dimensions','power']).rows[0].slice(1),['0,5 × 0,5 m','—']);
});

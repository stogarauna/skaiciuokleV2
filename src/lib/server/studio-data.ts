import type {Cookies} from '@sveltejs/kit';
import type {Identity} from './admin-auth';
import type {Catalog} from './catalog';
import {usageEnabled,usagePreference} from './usage';

export function studioData(catalog:Catalog, user:Identity, cookies:Cookies){
 return {
  panels:catalog.panels, equipmentWeights:catalog.equipmentWeights, user,
  usage:usageEnabled()?usagePreference(cookies):null
 } as const;
}

import type {Identity} from './admin-auth';
import type {Catalog} from './catalog';

export function studioData(catalog:Catalog, user:Identity){
 return {panels:catalog.panels, equipmentWeights:catalog.equipmentWeights, user};
}

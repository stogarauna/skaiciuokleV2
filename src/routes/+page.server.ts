import {readDisplayCatalog} from '$lib/server/catalog';
import {studioData} from '$lib/server/studio-data';
import type {PageServerLoad} from './$types';

export const load:PageServerLoad=async ({cookies,fetch,locals})=>{
 const {catalog,catalogNotice}=await readDisplayCatalog(fetch);
 return {...studioData(catalog,locals.user!,cookies),catalogNotice};
};

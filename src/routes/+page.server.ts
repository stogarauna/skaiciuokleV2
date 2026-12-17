import {cargoLibrary} from '$lib/server/cargo-library';
import {canUseBeta} from '$lib/server/admin-auth';
import {canWriteCatalog,readDisplayCatalog} from '$lib/server/catalog';
import {studioData} from '$lib/server/studio-data';
import type {PageServerLoad} from './$types';

export const load:PageServerLoad=async ({fetch,locals})=>{
 const {catalog,catalogNotice}=await readDisplayCatalog(fetch);
 return {...studioData(catalog,locals.user!),catalogNotice,
  caseRules:catalog.caseRules,cargo:cargoLibrary(catalog.cargo),
  canManageCargo:canUseBeta(locals.user)&&!catalogNotice&&canWriteCatalog()
 };
};

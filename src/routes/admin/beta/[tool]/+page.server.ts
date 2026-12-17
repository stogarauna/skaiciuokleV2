import {cargoLibrary} from '$lib/server/cargo-library';
import {error} from '@sveltejs/kit';
import {betaTools} from '$lib/beta-tools';
import {sharedDevices} from '$lib/device-library';
import {canUseBeta} from '$lib/server/admin-auth';
import {canWriteCatalog,readDisplayCatalog} from '$lib/server/catalog';
import {studioData} from '$lib/server/studio-data';
import type {PageServerLoad} from './$types';

export const load:PageServerLoad=async ({params,locals,fetch})=>{
 if(!canUseBeta(locals.user))error(403,'Beta versijos prieinamos tik administratoriams.');
 const tool=betaTools.find(item=>item.id===params.tool);
 if(!tool)error(404,'Įrankis nerastas.');
 const {catalog,revision,catalogNotice}=await readDisplayCatalog(fetch);
 return {
  ...studioData(catalog,locals.user!), tool,catalogNotice,
  cargo:tool.id==='transport'?cargoLibrary(catalog.cargo):[],
  deviceLibrary:tool.id==='foh'?{
   folders:catalog.rentmanFolders, devices:sharedDevices(catalog.signalDevices,catalog.wireflowPresetsInstalled),
   revision, writable:!catalogNotice&&canWriteCatalog()
  }:null
 };
};

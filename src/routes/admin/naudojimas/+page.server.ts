import {redirect} from '@sveltejs/kit';
import {isAdmin} from '$lib/server/admin-auth';
import {loadAccountLoginCounts,loadOpenings,loadVisits,usageEnabled} from '$lib/server/usage';
import {openingDay,summarizeVisits} from '$lib/usage';
import type {PageServerLoad} from './$types';

export const load:PageServerLoad=async ({cookies,setHeaders})=>{
 setHeaders({'cache-control':'private, no-store','x-robots-tag':'noindex'});
 if(!await isAdmin(cookies))redirect(303,'/admin');
 const today=openingDay(Date.now());
 if(!usageEnabled())return {accounts:null,browsers:null,openings:null,today};
 const [browsers,openings,accounts]=await Promise.allSettled([loadVisits(),loadOpenings(),loadAccountLoginCounts(today)]);
 for(const result of [browsers,openings,accounts]){
  if(result.status==='rejected')console.error('Usage read failed',result.reason instanceof Error?result.reason.name:'UnknownError');
 }
 return {
  today,
  accounts:accounts.status==='fulfilled'?accounts.value:null,
  browsers:browsers.status==='fulfilled'?summarizeVisits(browsers.value):null,
  openings:openings.status==='fulfilled'?Object.entries(openings.value).sort(([a],[b])=>b.localeCompare(a)):null
 };
};

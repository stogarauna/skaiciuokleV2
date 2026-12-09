import {redirect} from '@sveltejs/kit';
import {isAdmin} from '$lib/server/admin-auth';
import {loadAccountLoginCounts,usageEnabled} from '$lib/server/usage';
import {openingDay} from '$lib/usage';
import type {PageServerLoad} from './$types';

export const load:PageServerLoad=async ({cookies,setHeaders})=>{
 setHeaders({'cache-control':'private, no-store','x-robots-tag':'noindex'});
 if(!await isAdmin(cookies))redirect(303,'/admin');
 if(!usageEnabled())return {accounts:null};
 try{
  return {accounts:await loadAccountLoginCounts(openingDay(Date.now()))};
 }catch(cause){
  console.error('Unable to read login statistics',cause instanceof Error?cause.name:'UnknownError');
  return {accounts:null};
 }
};

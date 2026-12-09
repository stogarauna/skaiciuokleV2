import {redirect,error} from '@sveltejs/kit';
import {sessionUser} from '$lib/server/admin-auth';
import type {Handle} from '@sveltejs/kit';

export const handle:Handle=async ({event,resolve})=>{
 const {url}=event;
 if(event.cookies.get('led-usage'))event.cookies.delete('led-usage',{path:'/'});
 event.locals.user=await sessionUser(event.cookies);
 if(url.pathname!=='/login'){
  if(!event.locals.user){if(url.pathname.startsWith('/api/'))error(401,'Prisijunkite.');redirect(303,'/login');}
  if((url.pathname==='/admin'||url.pathname.startsWith('/admin/'))&&event.locals.user.role!=='admin')error(403,'Administravimas prieinamas tik administratoriams.');
 }

 const response=await resolve(event);
 response.headers.set('Cache-Control','private, no-store');
 return response;
};

import {error} from '@sveltejs/kit';
import type {RequestHandler} from './$types';

// Tabs opened before visit tracking was retired can still send this callback.
export const POST:RequestHandler=({request,url})=>{
 if(request.headers.get('origin')!==url.origin)error(403);
 return new Response(null,{status:204});
};

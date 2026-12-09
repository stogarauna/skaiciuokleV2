import {BlobPreconditionFailedError,get,put} from '@vercel/blob';
import {createHmac} from 'node:crypto';
import {dev} from '$app/environment';
import {env} from '$env/dynamic/private';
import {distinctLoginCounts, recentAccountLogins, type AccountLogins, openingDay} from '../usage';

export const usageEnabled=()=>dev||Boolean(env.BLOB_READ_WRITE_TOKEN);

async function readUsage<T>(path:string,token:string,empty:T){
 const blob=await get(path,{access:'private',token,useCache:false});
 if(!blob)return {data:empty,etag:undefined};
 if(blob.statusCode!==200)throw Error('Unable to read usage statistics');
 const data:T=await new Response(blob.stream).json();
 return {data,etag:blob.blob.etag};
}

async function updateUsage<T>(path:string,token:string,empty:T,update:(data:T)=>T|null){
 for(let attempt=0;attempt<5;attempt++){
  const {data,etag}=await readUsage(path,token,empty);
  const updated=update(data);
  if(!updated)return;
  try{
   await put(path,JSON.stringify(updated),{
    access:'private',token,contentType:'application/json',addRandomSuffix:false,
    allowOverwrite:Boolean(etag),ifMatch:etag
   });
   return;
  }catch(cause){
   if(!(cause instanceof BlobPreconditionFailedError)&&
     !(!etag&&cause instanceof Error&&cause.message.includes('already exists')))throw cause;
   await new Promise(resolve=>setTimeout(resolve,25*(attempt+1)));
  }
 }
 throw Error('Usage statistics write conflicted');
}

const loginsPath='account-logins-v1.json';
let developmentLogins:AccountLogins={};

export async function recordAccountLogin(username:string,now:number){
 const account=createHmac('sha256',env.LED_ADMIN_SESSION_SECRET!).update('usage-account\0'+username).digest('hex');
 const date=openingDay(now);
 const update=(logins:AccountLogins)=>{
  if(logins[account]>=date)return null;
  return recentAccountLogins({...logins,[account]:date},openingDay(Date.now()));
 };
 const token=env.BLOB_READ_WRITE_TOKEN;
 if(token)await updateUsage<AccountLogins>(loginsPath,token,{},update);
 else if(dev)developmentLogins=update(developmentLogins)??developmentLogins;
}

export async function loadAccountLoginCounts(today:string){
 const token=env.BLOB_READ_WRITE_TOKEN;
 const logins=token?(await readUsage<AccountLogins>(loginsPath,token,{})).data:developmentLogins;
 return distinctLoginCounts(logins,today);
}

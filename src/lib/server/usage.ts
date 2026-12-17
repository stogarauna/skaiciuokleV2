import {BlobPreconditionFailedError,get,put} from '@vercel/blob';
import {createHmac} from 'node:crypto';
import {dev} from '$app/environment';
import {env} from '$env/dynamic/private';
import {addLogin,loginReport,type LoginHistory,type AccountLogins} from '../usage';

import {readUsers} from './users';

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

const loginsPath='account-logins-v2.json';
let developmentLogins:LoginHistory={};

function accountKey(username:string){
 return createHmac('sha256',env.LED_ADMIN_SESSION_SECRET!).update('usage-account\0'+username).digest('hex');
}

export async function recordAccountLogin(username:string,now:number){
 const key=accountKey(username);
 const update=(history:LoginHistory)=>addLogin(history,key,now);
 const token=env.BLOB_READ_WRITE_TOKEN;
 if(token)await updateUsage<LoginHistory>(loginsPath,token,{},update);
 else if(dev)developmentLogins=update(developmentLogins);
}

export async function loadAccountLoginCounts(today:string){
 const token=env.BLOB_READ_WRITE_TOKEN;
 const [{users},history,legacy]=await Promise.all([
  readUsers(),
  token?readUsage<LoginHistory>(loginsPath,token,{}).then(r=>r.data):developmentLogins,
  token?readUsage<AccountLogins>('account-logins-v1.json',token,{}).then(r=>r.data):{}
 ]);
 const names=new Map<string,string>();
 for(const {username} of users)names.set(accountKey(username),username);
 if(env.LED_ADMIN1_PASSWORD)names.set(accountKey('admin1'),'admin1');
 if(env.LED_ADMIN2_PASSWORD)names.set(accountKey('admin2'),'admin2');
 return loginReport(history,legacy,today,names);
}

export const usageDays=90;
const day=24*60*60*1000;

const vilniusDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Vilnius',year:'numeric',month:'2-digit',day:'2-digit'});

export function openingDay(now:number){
 return vilniusDay.format(now);
}

// Each account needs only its latest successful login to count distinct
// accounts in any trailing calendar-day window.
export type AccountLogins=Record<string,string>;

export function recentAccountLogins(logins:AccountLogins,today:string,days=usageDays):AccountLogins{
 const first=new Date(Date.parse(today)-(days-1)*day).toISOString().slice(0,10);
 return Object.fromEntries(Object.entries(logins).filter(([,date])=>date>=first&&date<=today));
}

export function distinctLoginCounts(logins:AccountLogins,today:string){
 const count=(days:number)=>Object.keys(recentAccountLogins(logins,today,days)).length;
 return {today:count(1),week:count(7),period:count(usageDays)};
}

export type LoginHistory=Record<string,Record<string,{count:number,last:number}>>;

function since(today:string,days:number){
 return new Date(Date.parse(today)-(days-1)*day).toISOString().slice(0,10);
}

export function addLogin(history:LoginHistory,key:string,now:number):LoginHistory{
 const date=openingDay(now);
 const first=since(date,usageDays);
 const recent=Object.fromEntries(Object.entries(history).filter(([d])=>d>=first));
 const previous=recent[date]?.[key];
 recent[date]={...recent[date],[key]:{
  count:(previous?.count??0)+1,last:Math.max(now,previous?.last??0)
 }};
 return recent;
}

export function loginReport(history:LoginHistory,legacy:AccountLogins,today:string,names:Map<string,string>){
 const first=since(today,usageDays),week=since(today,7);
 const latest=recentAccountLogins(legacy,today);
 const rows=Array.from(names,([key,username])=>{
  let dayCount=0,weekCount=0,period=0,last=0;
  for(const [date,accounts] of Object.entries(history)){
   const entry=accounts[key];
   if(!entry||date<first||date>today)continue;
   period+=entry.count;
   if(date>=week)weekCount+=entry.count;
   if(date===today)dayCount+=entry.count;
   last=Math.max(last,entry.last);
  }
  return {username,today:dayCount,week:weekCount,period,last,previous:latest[key]??null};
 }).sort((a,b)=>b.period-a.period||b.last-a.last||a.username.localeCompare(b.username,'lt'));
 for(const [date,accounts] of Object.entries(history)){
  if(date<first||date>today)continue;
  for(const key of Object.keys(accounts))if(!latest[key]||latest[key]<date)latest[key]=date;
 }
 return {...distinctLoginCounts(latest,today),rows};
}

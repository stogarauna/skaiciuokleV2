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

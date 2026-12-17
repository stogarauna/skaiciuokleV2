import assert from 'node:assert/strict';
import {test} from 'node:test';
import {distinctLoginCounts,openingDay,addLogin,loginReport} from '../src/lib/usage.ts';

test('login counts use Vilnius calendar days across midnight and summer time',()=>{
 assert.equal(openingDay(Date.UTC(2026,10,14,21,59)),'2026-11-14');
 assert.equal(openingDay(Date.UTC(2026,10,14,22)),'2026-11-15');
 assert.equal(openingDay(Date.UTC(2026,6,14,21)),'2026-07-15');
});

test('distinct logins use Lithuanian calendar days and count accounts once per period',()=>{
 const today=openingDay(Date.parse('2026-11-27T22:30:00Z'));
 assert.deepEqual(distinctLoginCounts({a:today,b:'2026-11-22',c:'2026-11-21',old:'2026-08-01'},today),{today:1,week:2,period:3});
});

test('repeat logins, late writes, legacy dates and inactive accounts',()=>{
 const now=Date.parse('2026-12-17T13:00:00Z');
 const history=addLogin(addLogin({},'a',now),'a',now-1000);
 const report=loginReport(history,{a:'2026-12-16',b:'2026-12-10'},'2026-12-17',new Map([['b','B'],['a','A'],['c','C']]));
 assert.deepEqual(report.rows[0],{username:'A',today:2,week:2,period:2,last:now,previous:'2026-12-16'});
 assert.equal(report.rows.find(r=>r.username==='B')?.period,0);
 assert.equal(report.rows.length,3);
 assert.deepEqual([report.today,report.week,report.period],[1,1,2]);
});

test('windows include today and prune expired dates',()=>{
 const history=[90,89,7,6,0].reduce((h,d)=>addLogin(h,'a',Date.UTC(2026,11,17-d,12)),{});
 assert.equal(Object.keys(history).length,4);
 const [row]=loginReport(history,{},'2026-12-17',new Map([['a','A']])).rows;
 assert.deepEqual([row.today,row.week,row.period],[1,2,4]);
});

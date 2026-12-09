import assert from 'node:assert/strict';
import {test} from 'node:test';
import {distinctLoginCounts,openingDay} from '../src/lib/usage.ts';

test('login counts use Vilnius calendar days across midnight and summer time',()=>{
 assert.equal(openingDay(Date.UTC(2026,10,14,21,59)),'2026-11-14');
 assert.equal(openingDay(Date.UTC(2026,10,14,22)),'2026-11-15');
 assert.equal(openingDay(Date.UTC(2026,6,14,21)),'2026-07-15');
});

test('distinct logins use Lithuanian calendar days and count accounts once per period',()=>{
 const today=openingDay(Date.parse('2026-11-27T22:30:00Z'));
 assert.deepEqual(distinctLoginCounts({a:today,b:'2026-11-22',c:'2026-11-21',old:'2026-08-01'},today),{today:1,week:2,period:3});
});

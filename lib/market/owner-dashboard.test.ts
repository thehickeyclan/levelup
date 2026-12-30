import {describe,it,expect} from 'vitest';
import {ownerAllowed,windows,periodOf,display,change,delta} from './owner-dashboard';
const id='11111111-1111-1111-1111-111111111111';
const now=new Date('2026-12-30T16:30:00Z');
describe('owner dashboard draft',()=>{
 it('fails closed for guest, incorrect role, different owner, other tenant and missing/invalid config',()=>{
   expect(ownerAllowed('guild',id,'admin',id)).toBe(true);
   expect(ownerAllowed('guild',null,'admin',id)).toBe(false);
   expect(ownerAllowed('guild',id,'parent',id)).toBe(false);
   expect(ownerAllowed('other',id,'admin',id)).toBe(false);
   expect(ownerAllowed('guild',id,'admin','')).toBe(false);
   expect(ownerAllowed('guild','22222222-2222-2222-2222-222222222222','admin',id)).toBe(false);
 });
 it('calendar windows use Eastern and Monday, compare equal elapsed time',()=>{
   expect(windows(now,'day')).toMatchObject({start:'2026-12-30T05:00:00.000Z',previousStart:'2026-12-29T05:00:00.000Z',previousEnd:'2026-12-29T16:30:00.000Z'});
   expect(windows(now,'week').start).toBe('2026-12-28T05:00:00.000Z');
   expect(windows(now,'month').start).toBe('2026-12-01T05:00:00.000Z');
   expect(windows(new Date('2026-03-08T18:00:00Z'),'day').start).toBe('2026-03-08T05:00:00.000Z');
   expect(windows(new Date('2026-11-01T18:00:00Z'),'day').start).toBe('2026-11-01T04:00:00.000Z');
   expect(windows(new Date('2026-03-31T20:00:00Z'),'month').previousEnd).toBe('2026-03-01T05:00:00.000Z');
   expect(windows(new Date('2027-01-01T04:59:59Z'),'day').start).toBe('2026-12-31T05:00:00.000Z');
   expect(periodOf('garbage')).toBe('day');
 });
 it('zero distinct from missing, denominator and currency labels',()=>{
  expect(display('views',null)).toBe('—');expect(display('views',0)).toBe('0');expect(display('gmv',22500)).toBe('$225.00');expect(change('offers',4,0)).toBe('From zero');expect(change('offers',null,0)).toBe('No comparison');expect(change('conversion',30,25)).toBe('+5.0 pp');
  expect(delta('offers',4,0)).toMatchObject({label:'From zero · % n/a',absolute:'+4',direction:'up'});
  expect(delta('gmv',22500,10000)).toMatchObject({label:'+125.0%',absolute:'+$125.00'});
  expect(delta('offers',0,4)).toMatchObject({label:'-100.0%',absolute:'-4'});
  expect(delta('offers',null,4)).toMatchObject({absolute:null});
 });
});

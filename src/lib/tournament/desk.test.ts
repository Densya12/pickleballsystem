import {describe,expect,it} from 'vitest';
import {gameWinner,matchWinner,type DeskMatch} from './desk';
import {nextScoreRevision} from './useTournamentDesk';
import {addToOutbox,loadOutbox,patchOutboxItem,removeFromOutbox} from '@/lib/outbox/store';
import {replayOutbox,type OutboxItem} from '@/lib/outbox/rules';
const rules={points:11,margin:2,games:2,format:'side_out'};
describe('D44/T3 game and match distinction',()=>{
 it('requires target and winning margin, including deuce',()=>{
  expect(gameWinner({a:11,b:10},rules)).toBeNull();expect(gameWinner({a:12,b:10},rules)).toBe('a');expect(gameWinner({a:11,b:9},rules)).toBe('a');expect(gameWinner({a:9,b:11},rules)).toBe('b');
 });
 it('counts games, never sums points to determine a match',()=>{
  expect(matchWinner([{a:11,b:0}],rules)).toBeNull();
  expect(matchWinner([{a:11,b:0},{a:9,b:11},{a:9,b:11}],rules)).toBe('b');
 });
});
function item(match:string,revision:number):OutboxItem{return {id:crypto.randomUUID(),sessionId:'t3:test',createdAt:Date.now(),kind:'tournament_score',label:'point',args:{match,revision:String(revision),kind:'point',payload:'{"side":"a","delta":1}'}};}
describe('durable tournament outbox',()=>{
 it('chains expected revisions without changing IDs when retrying',async()=>{
  const a=item('one',4),b=item('one',5);addToOutbox(a);addToOutbox(b);
  expect(nextScoreRevision({id:'one',score_revision:4} as DeskMatch,loadOutbox('t3:test'))).toBe(6);
  const seen:string[]=[];
  const offline=await replayOutbox([a,b],async i=>{seen.push(i.id);throw new TypeError('offline');},()=>{});
  expect(offline.status).toBe('offline');
  const sent=await replayOutbox(loadOutbox('t3:test'),async i=>{seen.push(i.id);return {};},i=>removeFromOutbox(i.sessionId,i.id));
  expect(sent.status).toBe('done');expect(seen).toEqual([a.id,a.id,b.id]);
 });
 it('keeps conflicts durable and preserves actions for other matches',async()=>{
  const a=item('one',1),b=item('one',2),c=item('two',3);[a,b,c].forEach(addToOutbox);
  const seen:string[]=[];const result=await replayOutbox([a,b],async i=>{seen.push(i.id);return {error:'score_stale'};},()=>{});
  expect(result.status).toBe('failed');expect(seen).toEqual([a.id]);
  patchOutboxItem(a.sessionId,a.id,{blocked:'score_stale'});
  expect(loadOutbox(a.sessionId).find(i=>i.id===a.id)?.args.blocked).toBe('score_stale');
  const other=await replayOutbox([c],async()=>({}),i=>removeFromOutbox(i.sessionId,i.id));expect(other.sent).toBe(1);
  [a,b].forEach(i=>removeFromOutbox(i.sessionId,i.id));
 });
});

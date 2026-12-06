import {describe,expect,it} from 'vitest';
import {gameName,gameRules,gameWinner,matchWinner,type DeskMatch,type Rules} from './desk';
import {nextScoreRevision} from './useTournamentDesk';
import {addToOutbox,loadOutbox,patchOutboxItem,removeFromOutbox} from '@/lib/outbox/store';
import {replayOutbox,type OutboxItem} from '@/lib/outbox/rules';
const rules={points:11,margin:2,games:2,format:'side_out'};
describe('D44/T3 game and match distinction',()=>{
 it('requires target and winning margin, including deuce',()=>{
  expect(gameWinner({a:11,b:10},rules,1)).toBeNull();expect(gameWinner({a:12,b:10},rules,1)).toBe('a');expect(gameWinner({a:11,b:9},rules,1)).toBe('a');expect(gameWinner({a:9,b:11},rules,1)).toBe('b');
 });
 it('counts games, never sums points to determine a match',()=>{
  expect(matchWinner([{a:11,b:0}],rules)).toBeNull();
  expect(matchWinner([{a:11,b:0},{a:9,b:11},{a:9,b:11}],rules)).toBe('b');
 });
});
describe('T8 per-game rules (twin of private.t8_game_rules / t8_game_winner)',()=>{
 const bo5:Rules={points:11,margin:2,games:3,format:'side_out',per_game:[{game:1,name:'Open Doubles'},{game:5,name:'Deciding game',points:21,format:'rally',confirm_end:true}]};
 it('merges a game\'s own entry over the top level, only the keys it has',()=>{
  expect(gameRules(bo5,1)).toEqual({points:11,margin:2,format:'side_out',confirm_end:false,name:'Open Doubles'});
  expect(gameRules(bo5,2)).toEqual({points:11,margin:2,format:'side_out',confirm_end:false});
  expect(gameRules(bo5,5)).toEqual({points:21,margin:2,format:'rally',confirm_end:true,name:'Deciding game'});
  expect(gameName(bo5,5)).toBe('Deciding game');expect(gameName(bo5,3)).toBeNull();expect(gameName(null,1)).toBeNull();
 });
 it('judges each game by its own target; a Game over? game counts only once confirmed',()=>{
  expect(gameWinner({a:11,b:5},bo5,1)).toBe('a');
  expect(gameWinner({a:11,b:5},bo5,5)).toBeNull();
  expect(gameWinner({a:21,b:15},bo5,5)).toBeNull();
  expect(gameWinner({a:21,b:15,end:true},bo5,5)).toBe('a');
  expect(gameWinner({a:24,b:21,end:true},bo5,5)).toBe('a');
  expect(matchWinner([{a:11,b:0},{a:0,b:11},{a:11,b:0},{a:0,b:11},{a:9,b:21}],bo5)).toBeNull();
  expect(matchWinner([{a:11,b:0},{a:0,b:11},{a:11,b:0},{a:0,b:11},{a:9,b:21,end:true}],bo5)).toBe('b');
 });
 it('confirm_end at the top level covers every game unless a game says otherwise',()=>{
  const all:Rules={points:11,margin:2,games:2,format:'side_out',confirm_end:true,per_game:[{game:1,confirm_end:false}]};
  expect(gameWinner({a:11,b:3},all,1)).toBe('a');expect(gameWinner({a:11,b:3},all,2)).toBeNull();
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

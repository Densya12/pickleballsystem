import type {GameRule} from '../desk';
/** D44/T4. This is a supported tournament-operations subset, not sanctioning certification. */
export const RULE_SOURCE='https://usapickleball.org/docs/rules/USAP-Official-Rulebook.pdf';
/** T4's five, in the preset's order. */
export const PRESET_TIEBREAKERS=['head_to_head','point_difference','tied_point_difference','next_highest_difference','points_scored'] as const;
/** T8 batch 2 (draft D47, RD-5): also game difference, and head-to-head only when exactly two teams are tied. Up to 7, each once. */
export const TIEBREAKERS=[...PRESET_TIEBREAKERS,'game_difference','head_to_head_pair','point_quotient','game_quotient'] as const;
export type Tiebreaker=typeof TIEBREAKERS[number];
/** T8 batch 3 (RD-8 to RD-12): avoid_same_pool, different_positions and knockout_draw are optional; absent means T4 (see the helpers below). */
export type AdvancementRules={preset:string;version:string;source:string;implemented_rules:string[];verified_on:string;tiebreakers:Tiebreaker[];exceptions:'exclude_entry'|'retain_results';replacement:'next_eligible'|'director';pairing:'cross_pool'|'manual';unequal:'pool_positions';third_place:boolean;stages:Record<string,StageScoring>;avoid_same_pool?:boolean;different_positions?:boolean;knockout_draw?:'fixed'|'each_round'};
/** First knockout round: never two teams from the same pool. Absent: as T4 (cross_pool checks, manual doesn't). */
export const avoidsSamePool=(r:Pick<AdvancementRules,'avoid_same_pool'|'pairing'>)=>r.avoid_same_pool??r.pairing==='cross_pool';
/** First knockout round: never two teams with the same pool finish (with 2 per pool: winners play runners-up). */
export const differentPositions=(r:Pick<AdvancementRules,'different_positions'>)=>r.different_positions??false;
/** Later rounds: the T4 fixed path, or a draw after each round. */
export const drawsEachRound=(r:Pick<AdvancementRules,'knockout_draw'>)=>r.knockout_draw==='each_round';
/** A stage's own scoring (T4); T8 adds "Game over?" for every game and each game's own rules, like the event's. */
export type StageScoring={points:number;margin:number;games:number;format:'side_out'|'rally';confirm_end?:boolean;per_game?:GameRule[]};
export const PRESET:AdvancementRules={preset:'USA Pickleball 2026 — round-robin operations subset',version:'2026-15B4-v1',source:RULE_SOURCE,implemented_rules:['15.B.4.a–f','15.B.5','22.K','23.A.4','23.B.4'],verified_on:'2026-12-02',tiebreakers:[...PRESET_TIEBREAKERS],exceptions:'exclude_entry',replacement:'next_eligible',pairing:'cross_pool',unequal:'pool_positions',third_place:false,stages:{}};
export function differences(r:AdvancementRules):string[]{
 const keys=['tiebreakers','exceptions','replacement','pairing','unequal','third_place','stages'] as const;
 // T8: the knockout options compare by what they do, so an explicit value equal to T4's default isn't a change.
 const knockout=[['avoid_same_pool',avoidsSamePool],['different_positions',differentPositions],['knockout_draw',drawsEachRound]] as const;
 return [...keys.filter(k=>JSON.stringify(r[k])!==JSON.stringify(PRESET[k])),...knockout.filter(([,f])=>f(r)!==f(PRESET)).map(([k])=>k)];
}
export type Qualifier={team:string;pool:number;position:number;seed:number;name:string};
export function bracketSize(n:number){return n>=2&&n<=64?2**Math.ceil(Math.log2(n)):0;}
/** Standard balanced seed positions. Empty slots are explicit byes, never fake scores. */
export function seedPositions(size:number):number[]{
 if(size<2||(size&(size-1)))return [];
 let order=[1,2];while(order.length<size){const next=order.length*2+1;order=order.flatMap(n=>[n,next-n]);}return order;
}
/** Pool mates are placed in different halves first; admins can review/swap every slot. */
export function suggestSlots(qualifiers:Qualifier[]):(string|null)[]{
 const size=bracketSize(qualifiers.length);if(!size)return [];
 const slots=seedPositions(size).map(seed=>qualifiers[seed-1]?.team??null);
 const pool=new Map(qualifiers.map(q=>[q.team,q.pool]));
 const cost=(rows:(string|null)[])=>{let score=0;for(let i=0;i<size;i++)for(let j=i+1;j<size;j++)if(rows[i]&&rows[j]&&pool.get(rows[i]!)===pool.get(rows[j]!)){let span=2;while(Math.floor(i/span)!==Math.floor(j/span))span*=2;score+=size/span;}return score;};
 // Preserve each seed tier's relative strength: swaps are only within the same pool finish position.
 let improved=true;while(improved){improved=false;const before=cost(slots);
 // Cost cannot be negative. A zero-cost seed layout is already optimal; enumerating
 // every swap here needlessly blocks preview for larger, distinct-pool fields.
 if(before===0)break;
 outer:for(let i=0;i<size;i++)for(let j=i+1;j<size;j++){
  const a=qualifiers.find(q=>q.team===slots[i]),b=qualifiers.find(q=>q.team===slots[j]);if(!a||!b||a.position!==b.position)continue;
  [slots[i],slots[j]]=[slots[j],slots[i]];if(cost(slots)<before){improved=true;break outer;}[slots[i],slots[j]]=[slots[j],slots[i]];
 }}return slots;
}
export function validSlots(slots:(string|null)[],qualifiers:Qualifier[]):boolean{
 const ids=slots.filter((x):x is string=>x!==null);return slots.length===bracketSize(qualifiers.length)&&ids.length===qualifiers.length&&new Set(ids).size===ids.length&&ids.every(x=>qualifiers.some(q=>q.team===x))&&slots.every((x,i)=>i%2!==0||x!==null||slots[i+1]!==null);
}

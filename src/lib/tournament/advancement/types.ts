import type {DeskMatch} from '../desk';
import type {AdvancementRules,Qualifier} from './rules';
export type Standing={team:string;name:string;played:number;wins:number;losses:number;scored:number;conceded:number;difference:number;games_won:number;games_lost:number;game_difference:number;eligible:boolean;rank:number|null;metrics:(number | "Infinity")[];unresolved:boolean;decided_by:string;director_position:number|null};
export type StandingPool={id:string;number:number;rows:Standing[];complete:boolean;basis:string};
/** T8 batch 3: a source of a later round in a draw-each-round bracket is {draw:true} until that round is drawn. */
export type BracketSource={seed?:number;bye?:boolean;node?:string;outcome?:string;draw?:boolean};
export type BracketNode={source_a?:BracketSource;source_b?:BracketSource;id:string;round_number:number;position:number;stage:string;team_a:string|null;team_b:string|null;winner:string|null;loser:string|null;bye:boolean;settled:boolean;fixture_id:string|null;director_override:{pending:boolean;reason:string|null;expected:(string|null)[];actual:string[]}|null;match:DeskMatch|null};
export type AdvancementState={qualification_resolution?:{pending:boolean;reason:string|null;expected:Qualifier[];retained:Qualifier[]}|null;event_scoring?:{points:number|null;margin:number|null;games:number|null;format:string|null;confirmed:boolean};id:string;name:string;revision:number;token:string;rules:AdvancementRules;rules_confirmed:boolean;pools:StandingPool[];qualifiers:Qualifier[];qualification_issue:string|null;qualification_pending:boolean;bracket_confirmed:boolean;nodes:BracketNode[];champion:string|null;matches:(DeskMatch & {pool_id?:string|null})[];exceptions:{id:string;team_id:string;fixture_id:string|null;kind:string;reason:string}[];audit:{request_id:string;actor:string|null;payload:{kind:string;args:{reason:string;director?:string}};created_at:string}[]};
export type Impact={before:AdvancementState;after:AdvancementState;token:string};

/** A-10: use the saved standings and qualification rules for a pools-only champion. */
export function poolsOnlyResult(state: AdvancementState | null, poolsOnly: boolean) {
  if (!poolsOnly || !state?.pools[0]?.complete) return undefined;
  const qualifier = state.qualifiers[0];
  if (qualifier) return { winner: qualifier.name };
  // Before advancement rules are confirmed, a unique leader by wins needs no tiebreaker.
  const eligible = state.pools[0].rows.filter((row) => row.eligible);
  const leader = eligible.find((row) => eligible.every((other) => row.team === other.team || row.wins > other.wins));
  return { winner: !state.rules_confirmed ? leader?.name ?? null : null };
}

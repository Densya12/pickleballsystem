/** One game's score. `end` is set once a scorer confirmed a "Game over?" game (T8, D47 draft). */
export type Game = {a:number;b:number;end?:boolean};
/** One game's own settings (T8): only the keys it overrides; `name` is shown on the desk and boards. */
export type GameRule = {game:number;name?:string;points?:number;margin?:number;format?:string;confirm_end?:boolean;lineup?:import('./lineups').LineupKind;rule?:import('./lineups').LineupRule};
export type Rules = {points:number;margin:number;games:number;format:string;confirm_end?:boolean;per_game?:GameRule[]};
/** The settings one game is played under: the top level, then that game's own entry (SQL twin: private.t8_game_rules). */
export type ResolvedGameRules = {points:number;margin:number;format:string;confirm_end:boolean;name?:string};
export type PartialAttendance = { present: number; total: number; missing: string[] };
export type DeskMatch = {stage?:'pool'|'round_64'|'round_32'|'round_16'|'quarterfinal'|'semifinal'|'final'|'third_place';needs_review?:boolean;administrative_kind?:'withdrawal'|'retirement'|'forfeit'|null;administrative_scores?:Game[]|null;id:string;team_a:string;team_b:string;name_a:string;name_b:string;pool_number:number;round_number:number;status:'scheduled'|'called'|'playing'|'finished';court_number:number|null;score_revision:number;games:Game[];scoring_rules:Rules|null;winner:string|null;called_at?:string|null;started_at?:string|null;finished_at:string|null;ineligible:string|null; attendance?: Partial<Record<"a" | "b", PartialAttendance>>};
export type DeskState = {advancement_confirmed?:boolean;id:string;name:string;revision:number;admin:boolean;court_count:number|null;rest:number;points:number|null;margin:number|null;needed:number|null;format:string|null;confirm_end?:boolean;per_game?:GameRule[];confirmed:boolean;teams:{id:string;name:string;arrived:string|null;present_players?:number[]|null}[];assignments:{court:number;user:string;email?:string|null}[];fixtures:DeskMatch[];audit:{request_id:string;actor:string|null;fixture_id:string|null;created_at:string;payload:{kind:string;args:unknown};before_value:DeskMatch|null;after_value:DeskMatch|null}[];lineups?:import('./lineups').DeskLineups|null};
/** Game numbers start at 1. */
export function gameRules(r:Rules,game:number):ResolvedGameRules {
 const own=r.per_game?.find(g=>g.game===game);
 const base:ResolvedGameRules={points:r.points,margin:r.margin,format:r.format,confirm_end:!!r.confirm_end};
 if(!own) return base;
 return {points:own.points??base.points,margin:own.margin??base.margin,format:own.format??base.format,confirm_end:own.confirm_end??base.confirm_end,...(own.name?{name:own.name}:{})};
}
/** Who reached the winning score, confirmed or not. */
export function scoreWinner(g:Game,gr:{points:number;margin:number}):'a'|'b'|null {
 return Math.max(g.a,g.b)>=gr.points && Math.abs(g.a-g.b)>=gr.margin ? g.a>g.b?'a':'b':null;
}
/**
 * The winner of game `game` (1-based) under its own rules, or null while it is played.
 * A confirm-end game counts only once confirmed (SQL twin: private.t8_game_winner).
 */
export function gameWinner(g:Game,r:Rules,game:number):'a'|'b'|null {
 const gr=gameRules(r,game);
 if(gr.confirm_end && !g.end) return null;
 return scoreWinner(g,gr);
}
export function matchWinner(games:Game[],r:Rules):'a'|'b'|null {
 const winners=games.map((g,i)=>gameWinner(g,r,i+1));
 return winners.filter(w=>w==='a').length>=r.games?'a':winners.filter(w=>w==='b').length>=r.games?'b':null;
}
/** A game's name, if the rules give it one. */
export const gameName=(r:Rules|null,game:number)=>r?gameRules(r,game).name??null:null;

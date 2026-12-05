export type Game = {a:number;b:number};
export type Rules = {points:number;margin:number;games:number;format:string};
export type DeskMatch = {stage?:'pool'|'round_64'|'round_32'|'round_16'|'quarterfinal'|'semifinal'|'final'|'third_place';needs_review?:boolean;administrative_kind?:'withdrawal'|'retirement'|'forfeit'|null;administrative_scores?:Game[]|null;id:string;team_a:string;team_b:string;name_a:string;name_b:string;pool_number:number;round_number:number;status:'scheduled'|'called'|'playing'|'finished';court_number:number|null;score_revision:number;games:Game[];scoring_rules:Rules|null;winner:string|null;called_at?:string|null;started_at?:string|null;finished_at:string|null;ineligible:string|null};
export type DeskState = {advancement_confirmed?:boolean;id:string;name:string;revision:number;admin:boolean;court_count:number|null;rest:number;points:number|null;margin:number|null;needed:number|null;format:string|null;confirmed:boolean;teams:{id:string;name:string;arrived:string|null}[];assignments:{court:number;user:string;email?:string|null}[];fixtures:DeskMatch[];audit:{request_id:string;actor:string|null;fixture_id:string;created_at:string;payload:{kind:string;args:unknown};before_value:DeskMatch;after_value:DeskMatch}[]};
export function gameWinner(g:Game,r:Rules):'a'|'b'|null {
 return Math.max(g.a,g.b)>=r.points && Math.abs(g.a-g.b)>=r.margin ? g.a>g.b?'a':'b':null;
}
export function matchWinner(games:Game[],r:Rules):'a'|'b'|null {
 const winners=games.map(g=>gameWinner(g,r));
 return winners.filter(w=>w==='a').length>=r.games?'a':winners.filter(w=>w==='b').length>=r.games?'b':null;
}

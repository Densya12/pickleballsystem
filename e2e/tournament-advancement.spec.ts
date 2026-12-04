import {expect,test,type Page} from '@playwright/test';
import {makePlatformAdmin} from './support/db';
import {signInFrom,uniqueEmail} from './support/organizer';
import {localAdminRpc,sqlLiteral as q} from './support/tournament';
import type {AdvancementState} from '../src/lib/tournament/advancement/types';
import {PRESET} from '../src/lib/tournament/advancement/rules';
import type {DeskState,DeskMatch} from '../src/lib/tournament/desk';
const model=(email:string,id:string)=>localAdminRpc<AdvancementState>(email,`select public.admin_tournament_advancement(${q(id)})`);
const deskState=(email:string,id:string)=>localAdminRpc<DeskState>(email,`select public.tournament_desk_state(${q(id)})`);
async function desk(email:string,id:string,kind:string,args:unknown){const state=await deskState(email,id);return localAdminRpc(email,`select to_jsonb(public.admin_tournament_desk(${q(id)},${state.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);}
async function score(email:string,m:DeskMatch,kind:string,args:unknown={}){return localAdminRpc<DeskMatch>(email,`select public.tournament_score(${q(m.id)},${m.score_revision},gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))}::jsonb)`);}
async function setup(page:Page,qualifiers=1){
 const email=uniqueEmail('t4-admin');makePlatformAdmin(email);await signInFrom(page,'/admin/tournaments',email);
 const id=await localAdminRpc<string>(email,`select to_jsonb(public.admin_create_tournament('T4 dummy review',null,2))`);
 await localAdminRpc(email,`select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,'[{"name":"North","players":["Ana"]},{"name":"South","players":["Ben"]},{"name":"East","players":["Carlo"]},{"name":"West","players":["Dina"]}]'))`);
 await localAdminRpc(email,`select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),${qualifiers},(select jsonb_agg(ids order by bucket) from(select bucket,jsonb_agg(x->>'id')ids from(select x,ntile(2) over(order by x->>'name')bucket from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)a group by bucket)b)))`);
 await desk(email,id,'settings',{courts:2,rest:0,points:2,margin:1,needed:1,format:'rally',confirmed:true});
 for(const team of (await deskState(email,id)).teams)await desk(email,id,'arrival',{team:team.id,arrived:true});
 for(const f of (await deskState(email,id)).fixtures){await desk(email,id,'call',{match:f.id,court:1});let m=(await deskState(email,id)).fixtures.find(m=>m.id===f.id)!;m=await score(email,m,'start');m=await score(email,m,'point',{side:'a',delta:1});m=await score(email,m,'point',{side:'a',delta:1});await score(email,m,'finalize');}
 // T7: the old /advancement URL lands on the desk's Standings tab.
 await page.goto(`/admin/tournaments/${id}/advancement`);await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/standings$`));await expect(page.getByRole('heading',{level:1,name:'Standings'})).toBeVisible();return {email,id};
}
async function confirm(page:Page){const region=page.getByRole('region',{name:'Impact review',exact:true});await expect(region).toBeVisible();await expect(region.getByRole('button',{name:'Confirm reviewed change',exact:true})).toBeDisabled();await region.getByLabel('I reviewed the consequences and confirm this change').check();await region.getByRole('button',{name:'Confirm reviewed change',exact:true}).click();await expect(region).toHaveCount(0);}

test('T4: rules review, manually adjusted two-team final, assigned scorer, synchronized champion and idempotent final retry',async({page,browser})=>{
 test.setTimeout(100_000);await page.setViewportSize({width:390,height:844});const {email,id}=await setup(page);
 await page.getByLabel('Reason / director notes').fill('Dummy organizer rules reviewed');
 await page.getByText('Scoring by stage',{exact:true}).click();await page.getByLabel('Stage',{exact:true}).first().selectOption('final');await page.getByLabel('Points to win',{exact:true}).fill('3');await page.getByLabel('Winning margin',{exact:true}).fill('1');await page.getByLabel('Games needed to win',{exact:true}).fill('1');await page.getByLabel('Point format',{exact:true}).selectOption('rally');await page.getByRole('button',{name:'Set stage scoring'}).click();
 await page.getByRole('button',{name:'Preview rule confirmation'}).click();expect((await model(email,id)).rules_confirmed).toBe(false);await confirm(page);expect((await model(email,id)).rules.stages.final.points).toBe(3);
 await page.getByRole('button',{name:'Suggest cross-pool slots'}).click();const qualifiers=(await model(email,id)).qualifiers;
 await page.getByLabel('Bracket slot 1',{exact:true}).selectOption(qualifiers[1].team);await page.getByRole('button',{name:'Preview knockout bracket'}).click();expect((await model(email,id)).nodes).toHaveLength(0);await confirm(page);
 let state=await model(email,id);expect(state.nodes).toHaveLength(1);expect(state.nodes[0].stage).toBe('final');const f=state.nodes[0].match!;
 const context=await browser.newContext({viewport:{width:390,height:844}});try{
 const scorer=await context.newPage();const scorerEmail=uniqueEmail('t4-scorer');await signInFrom(scorer,'/tournaments',scorerEmail);await desk(email,id,'assign',{court:1,email:scorerEmail});await desk(email,id,'call',{match:f.id,court:1});await scorer.goto(`/tournaments/${id}`);
 const m=(await deskState(email,id)).fixtures.find(m=>m.id===f.id)!;const group=scorer.getByRole('group',{name:`${m.name_a} vs ${m.name_b}`,exact:true});await group.getByRole('button',{name:'Start play',exact:true}).click();
 await expect(group.getByText('Playing',{exact:true})).toBeVisible();expect((await deskState(email,id)).fixtures.find(m=>m.id===f.id)?.scoring_rules?.points).toBe(3);
 for(let n=1;n<=3;n++){await group.getByRole('button',{name:`Add 1 point: ${m.name_a}`,exact:true}).click();await expect(scorer.getByTestId(`score-${m.id}-0`)).toHaveText(`Game 1: ${n} – 0`);}
 await scorer.reload();await expect(scorer.getByTestId(`score-${m.id}-0`)).toHaveText('Game 1: 3 – 0');scorer.once('dialog',d=>d.accept());await scorer.getByRole('button',{name:'Finalize match and release court'}).click();await expect(page.getByText(`Champion: ${m.name_a}`,{exact:true})).toBeVisible();
 state=await model(email,id);expect(state.champion).toBe(m.team_a);
 const audit=await localAdminRpc<{request_id:string;payload:{revision:number;args:unknown}}[]>(email,`select public.tournament_desk_state(${q(id)})->'audit'`);const final=audit.find(a=>(a as unknown as {payload:{kind:string}}).payload.kind==='finalize'&&(a as unknown as {payload:{match:string}}).payload.match===m.id)!;
 const retry=`select public.tournament_score(${q(m.id)},${final.payload.revision},${q(final.request_id)},'finalize',${q(JSON.stringify(final.payload.args))}::jsonb)`;await Promise.all([localAdminRpc(scorerEmail,retry),localAdminRpc(scorerEmail,retry)]);expect((await model(email,id)).nodes).toHaveLength(1);
 await page.getByRole('region',{name:'Knockout bracket',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/t4-bracket-phone.png'});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 const exceptions=page.getByRole('region',{name:'Withdrawals, retirements and forfeits',exact:true});await exceptions.getByLabel('Affected team',{exact:true}).selectOption(m.team_a);await exceptions.getByLabel('Outcome type',{exact:true}).selectOption('forfeit');await exceptions.getByLabel('Affected match',{exact:true}).selectOption(m.id);await page.getByLabel('Reason / director notes').fill('Dummy final forfeit reviewed separately from played scores');await exceptions.getByRole('button',{name:'Preview exceptional outcome'}).click();await confirm(page);
 await expect(page.getByRole('region',{name:'Knockout bracket',exact:true}).getByText('Administrative outcome: Forfeit',{exact:true})).toBeVisible();const forfeited=(await model(email,id)).matches.find(f=>f.id===m.id)!;expect(forfeited.games).toEqual([{a:3,b:0}]);expect(forfeited.administrative_scores).toEqual([{a:0,b:3}]);expect((await model(email,id)).champion).toBe(m.team_b);
 }finally{await context.close();}
});

test('T4: withdrawal impact is editable and atomic; stale reviews and unauthorized access are denied',async({page,browser})=>{
 test.setTimeout(90_000);const {email,id}=await setup(page);await page.getByLabel('Reason / director notes').fill('Dummy preset confirmation');await page.getByRole('button',{name:'Preview rule confirmation'}).click();await confirm(page);
 const before=await model(email,id);const team=before.qualifiers[0].team;await page.getByLabel('Affected team',{exact:true}).selectOption(team);await page.getByLabel('Reason / director notes').fill('Dummy withdrawal reviewed');await page.getByRole('button',{name:'Preview exceptional outcome'}).click();
 const impact=page.getByRole('region',{name:'Impact review',exact:true});await expect(impact.getByText('Not eligible',{exact:true})).toBeVisible();expect((await model(email,id)).exceptions).toHaveLength(0);
 // Editing the reason invalidates the previous acknowledgement and preview.
 await impact.getByLabel('I reviewed the consequences and confirm this change').check();await page.getByLabel('Reason / director notes').fill('Dummy withdrawal corrected reason');await expect(impact).toHaveCount(0);await page.getByRole('button',{name:'Preview exceptional outcome'}).click();await confirm(page);
 const after=await model(email,id);expect(after.exceptions).toHaveLength(1);expect(after.qualifiers.some(q=>q.team===team)).toBe(false);expect(after.matches.map(m=>m.games)).toEqual(before.matches.map(m=>m.games));
 await page.getByRole('button',{name:'Preview rule confirmation'}).click();await desk(email,id,'arrival',{team:after.pools[0].rows.find(r=>r.team!==team)!.team,arrived:false});await expect(impact.getByText('Saved results changed. Generate a fresh impact preview.',{exact:true})).toBeVisible();await expect(impact.getByRole('button',{name:'Confirm reviewed change'})).toBeDisabled();
 const context=await browser.newContext();try{const outsider=await context.newPage();const e=uniqueEmail('t4-no-access');await signInFrom(outsider,'/tournaments',e);await outsider.goto(`/admin/tournaments/${id}/advancement`);await expect(outsider.getByRole('heading',{name:"This page can't be found"})).toBeVisible();await expect(outsider.getByRole('heading',{name:'T4 dummy review'})).toHaveCount(0);}finally{await context.close();}
});


test('T4: concurrent bracket confirmation and semifinal finalization create one downstream contest',async({page})=>{
 test.setTimeout(90_000);const {email,id}=await setup(page,2);
 const args={rules:PRESET,reason:'Dummy concurrent review'};
 const p=await localAdminRpc<ImpactData>(email,`select public.admin_preview_tournament_advancement(${q(id)},'rules',${q(JSON.stringify(args))}::jsonb)`);
 await localAdminRpc(email,`select public.admin_confirm_tournament_advancement(${q(id)},${q(p.token)},gen_random_uuid(),'rules',${q(JSON.stringify(args))}::jsonb,true)`);
 const state=await model(email,id);const bracket={slots:state.qualifiers.map(x=>x.team),reason:'Dummy concurrent bracket'};
 const preview=await localAdminRpc<ImpactData>(email,`select public.admin_preview_tournament_advancement(${q(id)},'bracket',${q(JSON.stringify(bracket))}::jsonb)`);const req=crypto.randomUUID();
 const confirm=`select public.admin_confirm_tournament_advancement(${q(id)},${q(preview.token)},${q(req)},'bracket',${q(JSON.stringify(bracket))}::jsonb,true)`;
 await Promise.all([localAdminRpc(email,confirm),localAdminRpc(email,confirm)]);expect((await model(email,id)).nodes).toHaveLength(3);
 const semis=(await deskState(email,id)).fixtures.filter(m=>m.stage==='semifinal');
 for(let i=0;i<semis.length;i++)await desk(email,id,'call',{match:semis[i].id,court:i+1});
 const playing=await Promise.all(semis.map(async m=>{let f=(await deskState(email,id)).fixtures.find(x=>x.id===m.id)!;f=await score(email,f,'start');f=await score(email,f,'point',{side:'a',delta:1});return score(email,f,'point',{side:'a',delta:1});}));
 await Promise.all(playing.map(m=>score(email,m,'finalize')));
 const after=await model(email,id);const final=after.nodes.find(n=>n.stage==='final')!;expect(final.fixture_id).toBeTruthy();expect([final.team_a,final.team_b].sort()).toEqual(playing.map(m=>m.team_a).sort());expect(after.matches.filter(m=>m.stage==='final')).toHaveLength(1);
});
type ImpactData={token:string};

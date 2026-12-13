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
const plus=(page:Page,name:string,now:number)=>page.getByRole('button',{name:`Add a point for ${name}, now ${now}`,exact:true});
/** PD-11: Reason, then Preview; what changes shows above the reason; the box, then Confirm. */
async function review(scope:Page|ReturnType<Page['locator']>,reason:string,preview:string,confirm:string){
 await scope.getByLabel('Reason',{exact:true}).fill(reason);await scope.getByRole('button',{name:preview,exact:true}).click();
 await expect(scope.getByRole('region',{name:'What changes',exact:true})).toBeVisible();
 await scope.getByRole('button',{name:confirm,exact:true}).click();await expect(scope.getByText('Tick the box to confirm.')).toBeVisible();
 await scope.getByLabel('I checked what changes and confirm it').check();await scope.getByRole('button',{name:confirm,exact:true}).click();
}
/** Standings › Confirm knockout, step 1 (rules): T4 rule confirmation, then on to the seeds. */
async function confirmRules(page:Page,id:string,reason:string,edit?:()=>Promise<void>){
 await stage(page,'confirm_knockout').getByRole('link',{name:'Confirm knockout'}).click();
 await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/standings/knockout\\?step=1$`));await expect(page.getByText('Step 1 of 3')).toBeVisible();
 if(edit){await page.getByRole('button',{name:'Change rules'}).click();await edit();await page.getByRole('dialog',{name:'Rules',exact:true}).getByRole('button',{name:'Done',exact:true}).click();}
 await review(page,reason,'Preview rules','Confirm rules');
 await expect(page).toHaveURL(new RegExp(`knockout\\?step=2$`));await expect(page.getByText('Step 2 of 3')).toBeVisible();
}
/** F-01: Next keeps earlier pages in the DOM, hidden (cacheComponents): only the visible Standings stage card. */
const stage=(page:Page,name:string)=>page.locator(`[data-stage="${name}"]`).filter({visible:true});
const section=(page:Page,name:string)=>page.getByRole('region',{name,exact:true}).filter({visible:true});

test('T4: rules review, manually adjusted two-team final, assigned scorer, synchronized champion and idempotent final retry',async({page,browser})=>{
 test.setTimeout(100_000);await page.setViewportSize({width:390,height:844});const {email,id}=await setup(page);
 await expect(stage(page,'confirm_knockout')).toContainText('Pool play is done.');
 await confirmRules(page,id,'Dummy organizer rules reviewed',async()=>{
  await page.getByText('Different scoring for knockout rounds',{exact:true}).click();await page.getByLabel('Round',{exact:true}).first().selectOption('final');await page.getByLabel('Points to win',{exact:true}).fill('3');await page.getByLabel('Win by',{exact:true}).fill('1');await page.getByLabel('Games needed to win',{exact:true}).fill('1');await page.getByLabel('Scoring type',{exact:true}).selectOption('rally');await page.getByRole('button',{name:'Save for this round'}).click();
 });
 expect((await model(email,id)).rules.stages.final.points).toBe(3);expect((await model(email,id)).rules_confirmed).toBe(true);
 // Step 2: the suggested bracket is filled in; tap two slots to swap them.
 const qualifiers=(await model(email,id)).qualifiers;
 await expect(page.getByRole('button',{name:new RegExp(`^Place 1: ${qualifiers[0].name} `)})).toBeVisible();
 await page.getByRole('button',{name:/^Place 1: /}).click();await expect(page.getByRole('button',{name:/^Place 1: /})).toHaveAttribute('aria-pressed','true');await page.getByRole('button',{name:/^Place 2: /}).click();
 await expect(page.getByRole('button',{name:new RegExp(`^Place 1: ${qualifiers[1].name} `)})).toBeVisible();
 await page.getByRole('button',{name:'Review the matchups'}).click();await expect(page.getByText('Step 3 of 3')).toBeVisible();
 await page.getByLabel('Reason',{exact:true}).fill('Dummy bracket');await page.getByRole('button',{name:'Preview the bracket'}).click();await expect(page.getByRole('region',{name:'What changes'})).toBeVisible();expect((await model(email,id)).nodes).toHaveLength(0);
 await page.getByLabel('I checked what changes and confirm it').check();await page.getByRole('button',{name:'Confirm knockout',exact:true}).click();
 await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/standings\\?done=knockout$`));await expect(page.getByText('Knockout confirmed.')).toBeVisible();
 let state=await model(email,id);expect(state.nodes).toHaveLength(1);expect(state.nodes[0].stage).toBe('final');expect(state.nodes[0].team_a).toBe(qualifiers[1].team);const f=state.nodes[0].match!;
 const context=await browser.newContext({viewport:{width:390,height:844}});try{
 const scorer=await context.newPage();const scorerEmail=uniqueEmail('t4-scorer');await signInFrom(scorer,'/tournaments',scorerEmail);await desk(email,id,'assign',{court:1,email:scorerEmail});await desk(email,id,'call',{match:f.id,court:1});await scorer.goto(`/tournaments/${id}`);
 const m=(await deskState(email,id)).fixtures.find(m=>m.id===f.id)!;await expect(scorer.getByRole('heading',{level:1,name:'Court 1'})).toBeVisible();await scorer.getByRole('button',{name:'Start match',exact:true}).click();
 await expect(plus(scorer,m.name_a,0)).toBeVisible();expect((await deskState(email,id)).fixtures.find(m=>m.id===f.id)?.scoring_rules?.points).toBe(3);
 for(let n=0;n<3;n++){await plus(scorer,m.name_a,n).click();await expect(plus(scorer,m.name_a,n+1)).toBeVisible();}
 await scorer.reload();await expect(plus(scorer,m.name_a,3)).toBeDisabled();await expect(scorer.getByText(`Match to ${m.name_a}, games 1–0`)).toBeVisible();
 await scorer.getByRole('button',{name:'Send final result',exact:true}).click();await scorer.getByRole('dialog',{name:'Send the final result?'}).getByRole('button',{name:'Send final result',exact:true}).click();
 await expect(stage(page,'champion')).toContainText(`Champion: ${m.name_a}`);await expect(section(page,'Bracket').getByText(`Champion: ${m.name_a}`,{exact:true})).toBeVisible();
 state=await model(email,id);expect(state.champion).toBe(m.team_a);
 const audit=await localAdminRpc<{request_id:string;payload:{revision:number;args:unknown}}[]>(email,`select public.tournament_desk_state(${q(id)})->'audit'`);const final=audit.find(a=>(a as unknown as {payload:{kind:string}}).payload.kind==='finalize'&&(a as unknown as {payload:{match:string}}).payload.match===m.id)!;
 const retry=`select public.tournament_score(${q(m.id)},${final.payload.revision},${q(final.request_id)},'finalize',${q(JSON.stringify(final.payload.args))}::jsonb)`;await Promise.all([localAdminRpc(scorerEmail,retry),localAdminRpc(scorerEmail,retry)]);expect((await model(email,id)).nodes).toHaveLength(1);
 await page.getByRole('region',{name:'Bracket rounds',exact:true}).filter({visible:true}).scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/t4-bracket-phone.png'});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 // Standings › Withdrawal, retirement or forfeit: a forfeit keeps the played score and awards the other one.
 await page.getByRole('link',{name:/^Withdrawal, retirement or forfeit/}).filter({visible:true}).click();await expect(page.getByRole('heading',{level:1,name:'Exceptions'})).toBeVisible();
 const outcome=section(page,'Record an outcome');await outcome.getByLabel('Affected team',{exact:true}).selectOption(m.team_a);await outcome.getByLabel('Outcome type',{exact:true}).selectOption('forfeit');await outcome.getByLabel('Affected match',{exact:true}).selectOption(m.id);
 await review(outcome,'Dummy final forfeit reviewed separately from played scores','Preview the outcome','Confirm outcome');
 await expect(section(page,'Recorded outcomes')).toContainText('Administrative outcome: Forfeit');
 const forfeited=(await model(email,id)).matches.find(f=>f.id===m.id)!;expect(forfeited.games).toEqual([{a:3,b:0}]);expect(forfeited.administrative_scores).toEqual([{a:0,b:3}]);expect((await model(email,id)).champion).toBe(m.team_b);
 await page.getByRole('link',{name:'Standings',exact:true}).filter({visible:true}).first().click();await page.getByRole('tab',{name:'Knockout',exact:true}).click();await expect(page.getByRole('region',{name:'Bracket rounds',exact:true}).filter({visible:true}).getByText('Administrative outcome: Forfeit',{exact:true})).toBeVisible();
 }finally{await context.close();}
});

test('T4: withdrawal impact is editable and atomic; stale reviews and unauthorized access are denied',async({page,browser})=>{
 test.setTimeout(90_000);const {email,id}=await setup(page);await confirmRules(page,id,'Dummy preset confirmation');
 await page.goto(`/admin/tournaments/${id}/standings/exceptions`);await expect(page.getByRole('heading',{level:1,name:'Exceptions'})).toBeVisible();
 const before=await model(email,id);const team=before.qualifiers[0];const outcome=section(page,'Record an outcome');
 await outcome.getByLabel('Affected team',{exact:true}).selectOption(team.team);await outcome.getByLabel('Reason',{exact:true}).fill('Dummy withdrawal reviewed');await outcome.getByRole('button',{name:'Preview the outcome'}).click();
 const impact=outcome.getByRole('region',{name:'What changes',exact:true});await expect(impact.getByText(`${team.name}: not eligible`,{exact:true})).toBeVisible();expect((await model(email,id)).exceptions).toHaveLength(0);
 // Editing the reason drops the preview and the tick.
 await outcome.getByLabel('I checked what changes and confirm it').check();await outcome.getByLabel('Reason',{exact:true}).fill('Dummy withdrawal corrected reason');await expect(impact).toHaveCount(0);await expect(outcome.getByLabel('I checked what changes and confirm it')).toHaveCount(0);
 await review(outcome,'Dummy withdrawal corrected reason','Preview the outcome','Confirm outcome');await expect(page.getByText('Saved.',{exact:true})).toBeVisible();
 const after=await model(email,id);expect(after.exceptions).toHaveLength(1);expect(after.qualifiers.some(q=>q.team===team.team)).toBe(false);expect(after.matches.map(m=>m.games)).toEqual(before.matches.map(m=>m.games));
 await expect(section(page,'Recorded outcomes')).toContainText(`${team.name} · Withdrawal · Dummy withdrawal corrected reason`);
 // A preview made before saved results change is stale: it says so and must be previewed again.
 const other=after.pools[0].rows.find(r=>r.team!==team.team)!;await outcome.getByLabel('Affected team',{exact:true}).selectOption(other.team);await outcome.getByLabel('Reason',{exact:true}).fill('Dummy second withdrawal');await outcome.getByRole('button',{name:'Preview the outcome'}).click();await expect(impact).toBeVisible();
 await desk(email,id,'arrival',{team:other.team,arrived:false});
 await expect(outcome.getByText('Saved results changed since this preview. Preview again.',{exact:true})).toBeVisible();await expect(outcome.getByRole('button',{name:'Preview the outcome',exact:true})).toBeVisible();await expect(outcome.getByRole('button',{name:'Confirm outcome'})).toHaveCount(0);
 expect((await model(email,id)).exceptions).toHaveLength(1);
 const context=await browser.newContext();try{const outsider=await context.newPage();const e=uniqueEmail('t4-no-access');await signInFrom(outsider,'/tournaments',e);for(const path of ['standings','standings/exceptions','standings/knockout?step=1']){await outsider.goto(`/admin/tournaments/${id}/${path}`);await expect(outsider.getByRole('heading',{name:"This page can't be found"})).toBeVisible();await expect(outsider.getByRole('heading',{name:'T4 dummy review'})).toHaveCount(0);}}finally{await context.close();}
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

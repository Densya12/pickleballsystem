import {expect,test,type Page} from '@playwright/test';
import {makePlatformAdmin} from './support/db';
import {signInFrom,uniqueEmail} from './support/organizer';
import {localAdminRpc,sqlLiteral as q} from './support/tournament';
import type {DeskState,DeskMatch} from '../src/lib/tournament/desk';
const snapshot=(email:string,id:string)=>localAdminRpc<DeskState>(email,`select public.tournament_desk_state(${q(id)})`);
async function op(email:string,id:string,kind:string,args:unknown){const state=await snapshot(email,id);return localAdminRpc(email,`select to_jsonb(public.admin_tournament_desk(${q(id)},${state.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);}
async function setup(page:Page){
 const email=uniqueEmail('t3-admin');makePlatformAdmin(email);await signInFrom(page,'/admin/tournaments',email);
 const id=await localAdminRpc<string>(email,`select to_jsonb(public.admin_create_tournament('T3 dummy desk'))`);
 await localAdminRpc(email,`select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,'[{"name":"North","players":["Ana"]},{"name":"South","players":["Ben"]},{"name":"East","players":["Carlo"]},{"name":"West","players":["Dina"]}]'))`);
 await localAdminRpc(email,`select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),1,(select jsonb_build_array(jsonb_agg(x->>'id')) from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)))`);
 await page.goto(`/admin/tournaments/${id}/desk`);await expect(page.getByRole('heading',{name:'T3 dummy desk'})).toBeVisible();
 return {email,id};
}
const group=(page:Page,m:DeskMatch)=>page.getByRole('group',{name:`${m.name_a} vs ${m.name_b}`,exact:true});
test('T3: phone desk configures, checks arrival, calls; two scorer devices sync, persist, replay offline, finalize and correct',async({page,browser})=>{
 test.setTimeout(120_000);await page.setViewportSize({width:390,height:844});
 const {email,id}=await setup(page);
 await page.getByLabel('Court count',{exact:true}).fill('2');await page.getByLabel('Minimum rest (seconds)').fill('0');await page.getByLabel('Points to win a game').fill('3');await page.getByLabel('Winning margin',{exact:true}).fill('1');await page.getByLabel('Games to win the match').fill('1');await page.getByLabel('Organizers have confirmed these scoring settings').check();await page.getByRole('button',{name:'Save settings',exact:true}).click();await expect(page.getByText('Saved.',{exact:true})).toBeVisible();
 // Use the arrival UI, waiting for each current revision before the next tap.
 for(let n=0;n<4;n++){await page.getByRole('button',{name:'Mark arrived',exact:true}).first().click();await expect.poll(async()=> (await snapshot(email,id)).teams.filter(t=>t.arrived).length).toBe(n+1);await expect(page.getByRole('button',{name:'Mark arrived',exact:true})).toHaveCount(3-n);}
 let state=await snapshot(email,id);const [one,two]=state.fixtures.filter(f=>f.round_number===1);
 await page.getByTestId(`fixture-${one.id}`).getByRole('button',{name:'Call match · Court 1',exact:true}).click();await expect(group(page,one).getByText('Called',{exact:true})).toBeVisible();
 await page.getByLabel('Court',{exact:true}).selectOption('2');await page.getByTestId(`fixture-${two.id}`).getByRole('button',{name:'Call match · Court 2',exact:true}).click();await expect(group(page,two).getByText('Called',{exact:true})).toBeVisible();
 const context1=await browser.newContext({viewport:{width:390,height:844}}),context2=await browser.newContext({viewport:{width:390,height:844}});
 try{
 const p1=await context1.newPage(),p2=await context2.newPage();const e1=uniqueEmail('t3-scorer1'),e2=uniqueEmail('t3-scorer2');
 await Promise.all([signInFrom(p1,'/tournaments',e1),signInFrom(p2,'/tournaments',e2)]);
 await op(email,id,'assign',{court:1,email:e1});await op(email,id,'assign',{court:2,email:e2});
 await p1.goto(`/admin/tournaments/${id}/desk`);await expect(p1.getByRole('heading',{name:'T3 dummy desk'})).toHaveCount(0);
 await Promise.all([p1.goto(`/tournaments/${id}`),p2.goto(`/tournaments/${id}`)]);
 await Promise.all([group(p1,one).getByRole('button',{name:'Start play',exact:true}).click(),group(p2,two).getByRole('button',{name:'Start play',exact:true}).click()]);
 await expect(group(p1,one).getByText('Playing',{exact:true})).toBeVisible();await expect(group(p2,two).getByText('Playing',{exact:true})).toBeVisible();
 expect(await group(p1,two).count()).toBe(0);expect(await p1.getByRole('region',{name:'Arrival check-in'}).count()).toBe(0);
 await Promise.all([group(p1,one).getByRole('button',{name:`Add 1 point: ${one.name_a}`,exact:true}).click(),group(p2,two).getByRole('button',{name:`Add 1 point: ${two.name_b}`,exact:true}).click()]);
 await expect(page.getByTestId(`score-${one.id}-0`)).toHaveText('Game 1: 1 – 0');await expect(page.getByTestId(`score-${two.id}-0`)).toHaveText('Game 1: 0 – 1');
 await Promise.all([p1.reload(),p2.reload()]);await expect(p1.getByTestId(`score-${one.id}-0`)).toHaveText('Game 1: 1 – 0');await expect(p2.getByTestId(`score-${two.id}-0`)).toHaveText('Game 1: 0 – 1');
 await context1.setOffline(true);await group(p1,one).getByRole('button',{name:`Add 1 point: ${one.name_a}`,exact:true}).click();await group(p1,one).getByRole('button',{name:`Add 1 point: ${one.name_b}`,exact:true}).click();await expect(group(p1,one).getByRole('status')).toContainText('Pending actions: 2');
 state=await snapshot(email,id);expect(state.fixtures.find(f=>f.id===one.id)?.games).toEqual([{a:1,b:0}]);
 await context1.setOffline(false);await expect(p1.getByTestId(`score-${one.id}-0`)).toHaveText('Game 1: 2 – 1');await expect(group(p1,one).getByRole('status')).toHaveCount(0);
 await group(p1,one).getByRole('button',{name:`Correct −1 point: ${one.name_b}`,exact:true}).click();await expect(p1.getByTestId(`score-${one.id}-0`)).toHaveText('Game 1: 2 – 0');
 await group(p1,one).getByRole('button',{name:`Add 1 point: ${one.name_a}`,exact:true}).click();await expect(p1.getByTestId(`score-${one.id}-0`)).toHaveText('Game 1: 3 – 0');
 p1.once('dialog',dialog=>dialog.accept());await group(p1,one).getByRole('button',{name:'Finalize match and release court',exact:true}).click();await expect(group(page,one).getByText('Finished',{exact:true})).toBeVisible();
 const finished=(await snapshot(email,id)).fixtures.find(f=>f.id===one.id)!;expect(finished.winner).toBe(one.team_a);expect(finished.finished_at).toBeTruthy();
 await group(page,one).getByRole('button',{name:'Correct final result',exact:true}).click();await group(page,one).getByLabel('Game scores (A, B)',{exact:true}).fill('0, 3');await group(page,one).getByLabel('Reason for correction').fill('Dummy exercise: wrong side');await group(page,one).getByRole('button',{name:'Save corrected result'}).click();await expect(p1.getByTestId(`score-${one.id}-0`)).toHaveText('Game 1: 0 – 3');
 const corrected=(await snapshot(email,id)).fixtures.find(f=>f.id===one.id)!;expect(corrected.winner).toBe(one.team_b);expect(corrected.finished_at).toBe(finished.finished_at);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 await page.getByRole('region',{name:'Courts and calls'}).scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/t3-desk-phone.png'});
 await p2.screenshot({path:'test-results/t3-scorer-phone.png'});
 // Revocation while a device is offline stops replay, including after reconnect.
 await context2.setOffline(true);await group(p2,two).getByRole('button',{name:`Add 1 point: ${two.name_b}`,exact:true}).click();await op(email,id,'assign',{court:2,email:''});await context2.setOffline(false);
 await expect(p2.getByText('Access is unavailable or was revoked. Pending score actions have stopped.')).toBeVisible();
 expect((await snapshot(email,id)).fixtures.find(f=>f.id===two.id)?.games).toEqual([{a:0,b:1}]);
 }finally{await context1.close();await context2.close();}
});

test('T3: competing calls and score revisions are serialized; conflicts stop offline replay without losing saved score',async({page,browser})=>{
 test.setTimeout(90_000);const {email,id}=await setup(page);
 await op(email,id,'settings',{courts:2,rest:0,points:3,margin:1,needed:1,format:'rally',confirmed:true});
 for(const team of (await snapshot(email,id)).teams)await op(email,id,'arrival',{team:team.id,arrived:true});
 const state=await snapshot(email,id);const [one,two]=state.fixtures.filter(f=>f.round_number===1);
 const calls=await Promise.allSettled([one,two].map(m=>localAdminRpc(email,`select to_jsonb(public.admin_tournament_desk(${q(id)},${state.revision},'call',${q(JSON.stringify({match:m.id,court:1}))}::jsonb))`)));
 expect(calls.filter(r=>r.status==='fulfilled')).toHaveLength(1);
 let m=(await snapshot(email,id)).fixtures.find(f=>f.status==='called')!;
 const req=crypto.randomUUID();await localAdminRpc(email,`select public.tournament_score(${q(m.id)},${m.score_revision},${q(req)},'start','{}')`);
 m=(await snapshot(email,id)).fixtures.find(f=>f.id===m.id)!;
 const pointReq=crypto.randomUUID(),args=`${q(m.id)},${m.score_revision},${q(pointReq)},'point','{"side":"a","delta":1}'`;
 await Promise.all([localAdminRpc(email,`select public.tournament_score(${args})`),localAdminRpc(email,`select public.tournament_score(${args})`)]);
 expect((await snapshot(email,id)).fixtures.find(f=>f.id===m.id)?.games).toEqual([{a:1,b:0}]);
 // A second admin device changes the same score while the first has queued offline edits.
 await page.reload();await expect(page.getByTestId(`score-${m.id}-0`)).toHaveText('Game 1: 1 – 0');await page.context().setOffline(true);
 await group(page,m).getByRole('button',{name:`Add 1 point: ${m.name_a}`,exact:true}).click();await group(page,m).getByRole('button',{name:`Add 1 point: ${m.name_a}`,exact:true}).click();
 const current=(await snapshot(email,id)).fixtures.find(f=>f.id===m.id)!;
 await localAdminRpc(email,`select public.tournament_score(${q(m.id)},${current.score_revision},gen_random_uuid(),'point','{"side":"b","delta":1}')`);
 await page.context().setOffline(false);await expect(group(page,m).getByText('Not sent. Review the latest saved score. Replay has stopped for this match.')).toBeVisible();await expect(page.getByTestId(`score-${m.id}-0`)).toHaveText('Game 1: 1 – 1');
 await page.reload();await expect(group(page,m).getByText('Not sent. Review the latest saved score. Replay has stopped for this match.')).toBeVisible();await group(page,m).getByRole('button',{name:'Discard this match’s pending actions and reload'}).click();await expect(group(page,m).getByRole('status')).toHaveCount(0);
 const context=await browser.newContext();try{const outsider=await context.newPage();const user=uniqueEmail('t3-no-access');await signInFrom(outsider,'/tournaments',user);await outsider.goto(`/tournaments/${id}`);await expect(outsider.getByRole('heading',{name:'T3 dummy desk'})).toHaveCount(0);}finally{await context.close();}
});

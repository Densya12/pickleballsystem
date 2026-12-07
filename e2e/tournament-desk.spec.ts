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
 await page.goto(`/admin/tournaments/${id}/desk`);await expect(page.getByRole('heading',{level:1,name:'Courts'})).toBeVisible();
 return {email,id};
}
const tab=(page:Page,name:string)=>page.getByRole('navigation',{name:'Desk'}).filter({visible:true}).getByRole('link',{name,exact:true});
/** Next keeps earlier pages in the DOM, hidden (cacheComponents): look at what is on screen. */
const court=(page:Page,n:number)=>page.getByRole('region',{name:`Court ${n}`,exact:true}).filter({visible:true});
/** The scorer screen's big buttons are named by team and current score (T7 step 11). */
const plus=(page:Page,name:string,now:number)=>page.getByRole('button',{name:`Add a point for ${name}, now ${now}`,exact:true});
/** T7: the desk's settings live in Setup, one short form each (pattern C). */
async function configure(page:Page){
 await tab(page,'Setup').click();await page.getByRole('link',{name:/^Courts (Not set yet|\d)/}).filter({visible:true}).click();
 await page.getByRole('button',{name:'More courts'}).click();await page.getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Courts saved.'})).toBeVisible();
 await page.getByRole('link',{name:'Setup',exact:true}).click();await page.getByRole('link',{name:/^Rest between matches/}).click();
 await page.getByRole('radio',{name:'No rest'}).check();await page.getByRole('button',{name:'Save',exact:true}).click();await expect(page.getByRole('status').filter({hasText:'Rest time saved.'})).toBeVisible();
 await page.getByRole('link',{name:'Setup',exact:true}).click();await page.getByRole('link',{name:/^Scoring rules/}).click();
 await page.getByRole('radio',{name:/Custom/}).check();await page.getByLabel('Points to win a game').fill('3');await page.getByLabel('Win by',{exact:true}).fill('1');await page.getByLabel('Games to win the match').fill('1');
 await page.getByLabel('Organizers confirmed these rules').check();await page.getByRole('button',{name:'Save',exact:true}).click();
 await expect(page.getByRole('button',{name:'Saved'})).toBeVisible();await expect(page.getByRole('status').filter({hasText:'Scoring rules saved.'})).toBeVisible();
 await page.getByRole('link',{name:'Setup',exact:true}).click();await expect(page.getByRole('link',{name:/^Scoring rules.*1 game to 3 · win by 1 · Side-out.*Confirmed/})).toBeVisible();
}
test('T3: phone desk configures, checks arrival, calls; two scorer devices sync, persist, replay offline, finalize and correct',async({page,browser})=>{
 test.setTimeout(150_000);await page.setViewportSize({width:390,height:844});
 const {email,id}=await setup(page);
 await configure(page);
 const saved=await snapshot(email,id);expect([saved.court_count,saved.rest,saved.points,saved.margin,saved.needed,saved.format,saved.confirmed]).toEqual([2,0,3,1,1,'side_out',true]);
 await tab(page,'Arrivals').click();await expect(page.getByRole('heading',{level:1,name:'Arrivals'})).toBeVisible();await expect(page.getByText('0 of 4 teams are here')).toBeVisible();
 // Use the arrival checkboxes, waiting for each saved revision before the next tap (T7 step 10).
 for(let n=0;n<4;n++){const off=page.getByRole('checkbox',{name:/^Here: /,checked:false}).first();const name=(await off.getAttribute('aria-label'))!.replace('Here: ','');await off.check();await expect.poll(async()=> (await snapshot(email,id)).teams.filter(t=>t.arrived).length).toBe(n+1);await expect(page.getByText(`${name} marked here`)).toBeVisible();await expect(page.getByText(`${n+1} of 4 teams are here`)).toBeVisible();}
 let state=await snapshot(email,id);const [one,two]=state.fixtures.filter(f=>f.round_number===1);
 // Each free court suggests a different match; Call puts it on that court (PD-2).
 await tab(page,'Courts').click();
 for (const [index, match] of [one, two].entries()) {
  await expect(court(page,index+1).getByText(match.name_a,{exact:true})).toBeVisible();
  await expect(court(page,index+1).getByText(match.name_b,{exact:true})).toBeVisible();
 }
 await court(page,1).getByRole('button',{name:'Call to Court 1',exact:true}).click();await expect(court(page,1)).toHaveAttribute('data-state','called');
 await court(page,2).getByRole('button',{name:'Call to Court 2',exact:true}).click();await expect(court(page,2)).toHaveAttribute('data-state','called');
 state=await snapshot(email,id);expect(state.fixtures.find(f=>f.id===one.id)?.court_number).toBe(1);expect(state.fixtures.find(f=>f.id===two.id)?.court_number).toBe(2);
 const context1=await browser.newContext({viewport:{width:390,height:844}}),context2=await browser.newContext({viewport:{width:390,height:844}});
 try{
 const p1=await context1.newPage(),p2=await context2.newPage();const e1=uniqueEmail('t3-scorer1'),e2=uniqueEmail('t3-scorer2');
 await Promise.all([signInFrom(p1,'/tournaments',e1),signInFrom(p2,'/tournaments',e2)]);
 await op(email,id,'assign',{court:1,email:e1});await op(email,id,'assign',{court:2,email:e2});
 // PD-9: each court names its scorer by email, never a user ID.
 await expect(court(page,1)).toContainText(`Scorer: ${e1}`);await expect(court(page,2)).toContainText(`Scorer: ${e2}`);
 await p1.goto(`/admin/tournaments/${id}/desk`);await expect(p1.getByRole('heading',{name:"This page can't be found"})).toBeVisible();
 // The scorer screen opens on the scorer's own court (T7 step 11).
 await Promise.all([p1.goto(`/tournaments/${id}`),p2.goto(`/tournaments/${id}`)]);
 await expect(p1.getByRole('heading',{level:1,name:'Court 1'})).toBeVisible();await expect(p2.getByRole('heading',{level:1,name:'Court 2'})).toBeVisible();
 await expect(p1.getByRole('link',{name:'My tournaments'})).toHaveAttribute('href','/tournaments');
 await Promise.all([p1.getByRole('button',{name:'Start match',exact:true}).click(),p2.getByRole('button',{name:'Start match',exact:true}).click()]);
 await expect(plus(p1,one.name_a,0)).toBeVisible();await expect(plus(p2,two.name_b,0)).toBeVisible();
 expect(await p1.getByText(two.name_a,{exact:true}).count()).toBe(0);expect(await p1.getByRole('switch').count()).toBe(0);
 await Promise.all([plus(p1,one.name_a,0).click(),plus(p2,two.name_b,0).click()]);
 await expect(page.getByTestId(`court-score-${one.id}`)).toHaveText(`${one.name_a}1${one.name_b}0`);await expect(page.getByTestId(`court-score-${two.id}`)).toHaveText(`${two.name_a}0${two.name_b}1`);
 await Promise.all([p1.reload(),p2.reload()]);await expect(plus(p1,one.name_a,1)).toBeVisible();await expect(plus(p2,two.name_b,1)).toBeVisible();
 // PD-6: offline taps show on the score at once, drawn differently and counted; nothing is saved until online.
 await context1.setOffline(true);await plus(p1,one.name_a,1).click();await plus(p1,one.name_b,0).click();
 await expect(p1.getByText('2 points not sent yet')).toBeVisible();await expect(plus(p1,one.name_a,2)).toHaveAttribute('data-unsent','true');
 await expect(p1.locator('[data-top-bar]').getByRole('status')).toHaveText('Offline · 2 waiting');
 state=await snapshot(email,id);expect(state.fixtures.find(f=>f.id===one.id)?.games).toEqual([{a:1,b:0}]);
 await context1.setOffline(false);await expect(p1.getByText('2 points not sent yet')).toHaveCount(0);await expect(plus(p1,one.name_a,2)).not.toHaveAttribute('data-unsent');await expect(plus(p1,one.name_b,1)).toBeVisible();
 expect((await snapshot(email,id)).fixtures.find(f=>f.id===one.id)?.games).toEqual([{a:2,b:1}]);
 // Fix score (−1) and Undo last point (PD-5).
 await p1.getByRole('button',{name:'Fix score'}).click();await p1.getByRole('button',{name:`Remove a point from ${one.name_b}`}).click();await expect(plus(p1,one.name_b,0)).toBeVisible();
 await plus(p1,one.name_b,0).click();await expect(plus(p1,one.name_b,1)).toBeVisible();await p1.getByRole('button',{name:'Undo last point'}).click();await expect(plus(p1,one.name_b,0)).toBeVisible();
 await plus(p1,one.name_a,2).click();await expect(p1.getByText(`Match to ${one.name_a}, games 1–0`)).toBeVisible();await expect(plus(p1,one.name_a,3)).toBeDisabled();
 // PD-8: a summary sheet, not the browser's confirm.
 await p1.getByRole('button',{name:'Send final result',exact:true}).click();const sheet=p1.getByRole('dialog',{name:'Send the final result?'});await expect(sheet).toContainText('Game 1: 3 – 0');
 await sheet.getByRole('button',{name:'Send final result',exact:true}).click();await expect(court(page,1)).toHaveAttribute('data-state','free');
 const finished=(await snapshot(email,id)).fixtures.find(f=>f.id===one.id)!;expect(finished.winner).toBe(one.team_a);expect(finished.finished_at).toBeTruthy();
 // The desk fixes the result on the Match screen with number steppers (T3 correction rules unchanged).
 await page.getByRole('region',{name:'Latest results'}).filter({visible:true}).getByRole('link',{name:new RegExp(`^${one.name_a} vs ${one.name_b}`)}).click();
 await expect(page.getByRole('heading',{level:1,name:`${one.name_a} vs ${one.name_b}`})).toBeVisible();await expect(page.locator('[data-top-bar]').filter({visible:true}).getByRole('link',{name:'Courts'})).toBeVisible();
 for(let n=0;n<3;n++){await page.getByRole('button',{name:`Fewer points for ${one.name_a}, game 1`}).click();await page.getByRole('button',{name:`More points for ${one.name_b}, game 1`}).click();}
 await page.getByRole('button',{name:'Save fixed result'}).click();await expect(page.getByText('Enter a reason.')).toBeVisible();await expect(page.getByLabel('Reason')).toBeFocused();
 await page.getByLabel('Reason').fill('Dummy exercise: wrong side');await page.getByRole('button',{name:'Save fixed result'}).click();
 await expect(page.getByTestId(`score-${one.id}-0`)).toHaveText('Game 1: 0 – 3');await expect(page.getByRole('region',{name:'Score history'})).toContainText('Final-result correction');
 const corrected=(await snapshot(email,id)).fixtures.find(f=>f.id===one.id)!;expect(corrected.winner).toBe(one.team_b);expect(corrected.finished_at).toBe(finished.finished_at);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 await page.goto(`/admin/tournaments/${id}/desk`);await page.screenshot({path:'test-results/t3-desk-phone.png'});
 await p2.screenshot({path:'test-results/t3-scorer-phone.png'});
 // Revocation while a device is offline stops replay, including after reconnect.
 await context2.setOffline(true);await plus(p2,two.name_b,1).click();await op(email,id,'assign',{court:2,email:''});await context2.setOffline(false);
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
 let m:DeskMatch=(await snapshot(email,id)).fixtures.find(f=>f.status==='called')!;
 const req=crypto.randomUUID();await localAdminRpc(email,`select public.tournament_score(${q(m.id)},${m.score_revision},${q(req)},'start','{}')`);
 m=(await snapshot(email,id)).fixtures.find(f=>f.id===m.id)!;
 const pointReq=crypto.randomUUID(),args=`${q(m.id)},${m.score_revision},${q(pointReq)},'point','{"side":"a","delta":1}'`;
 await Promise.all([localAdminRpc(email,`select public.tournament_score(${args})`),localAdminRpc(email,`select public.tournament_score(${args})`)]);
 expect((await snapshot(email,id)).fixtures.find(f=>f.id===m.id)?.games).toEqual([{a:1,b:0}]);
 // A platform admin scores from the desk's Score button; a second device changes the same score meanwhile.
 await court(page,1).getByRole('link',{name:'Score Court 1'}).click();await expect(page).toHaveURL(new RegExp(`/tournaments/${id}\\?court=1$`));
 await expect(plus(page,m.name_a,1)).toBeVisible();await page.context().setOffline(true);
 await plus(page,m.name_a,1).click();await plus(page,m.name_a,2).click();
 const current=(await snapshot(email,id)).fixtures.find(f=>f.id===m.id)!;
 await localAdminRpc(email,`select public.tournament_score(${q(m.id)},${current.score_revision},gen_random_uuid(),'point','{"side":"b","delta":1}')`);
 // PD-6: the conflict says in plain words what happened; the score shown is the saved one.
 const words='2 points from this phone weren’t saved because the desk changed the score. The score shown is the saved one. Check it and add the points again if they’re missing.';
 await page.context().setOffline(false);await expect(page.getByText(words)).toBeVisible();await expect(plus(page,m.name_b,1)).toBeVisible();await expect(plus(page,m.name_a,1)).toBeDisabled();
 // T7-QA-03: the top chip counts the same two stopped points as the explanation.
 await expect(page.locator('[data-sync]').filter({visible:true})).toHaveText('2 not sent');
 await page.reload();await expect(page.getByText(words)).toBeVisible();await page.getByRole('button',{name:'Show the saved score'}).click();await expect(page.getByText(words)).toHaveCount(0);await expect(plus(page,m.name_a,1)).toBeEnabled();
 const context=await browser.newContext();try{const outsider=await context.newPage();const user=uniqueEmail('t3-no-access');await signInFrom(outsider,'/tournaments',user);await outsider.goto(`/tournaments/${id}`);await expect(outsider.getByRole('heading',{name:"This page can't be found"})).toBeVisible();}finally{await context.close();}
});

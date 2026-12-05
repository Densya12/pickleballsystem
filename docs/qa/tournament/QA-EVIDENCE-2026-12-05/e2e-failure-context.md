# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: tournament-advancement.spec.ts >> T4: rules review, manually adjusted two-team final, assigned scorer, synchronized champion and idempotent final retry
- Location: e2e/tournament-advancement.spec.ts:41:1

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('[data-stage="confirm_knockout"]')
Expected substring: "Pool play is done."
Error: strict mode violation: locator('[data-stage="confirm_knockout"]') resolved to 2 elements:
    1) <div data-stage="confirm_knockout" class="flex flex-col gap-3 rounded-group bg-surface p-4">…</div> aka getByRole('main').getByText('Pool play is done.Confirm')
    2) <div data-stage="confirm_knockout" class="flex flex-col gap-3 rounded-group bg-surface p-4">…</div> aka getByText('Pool play is done.Confirm').nth(1)

Call log:
  - Expect "toContainText" locator('[data-stage="confirm_knockout"]') with timeout 5000ms
  - waiting for locator('[data-stage="confirm_knockout"]')

```

# Page snapshot

```yaml
- generic [active] [ref=f2e1]:
  - generic [ref=f2e3]:
    - generic [ref=f2e7]:
      - link "T4 dummy review" [ref=f2e8] [cursor=pointer]:
        - /url: /admin/tournaments/04a7c476-73d8-4887-882a-7175e6bb4ad6
      - status [ref=f2e12]: Saved
    - banner [ref=f2e15]:
      - heading "Standings" [level=1] [ref=f2e17]
    - main [ref=f2e18]:
      - generic [ref=f2e19]:
        - generic [ref=f2e20]:
          - paragraph [ref=f2e21]: Pool play is done.
          - link "Confirm knockout" [ref=f2e22] [cursor=pointer]:
            - /url: /admin/tournaments/04a7c476-73d8-4887-882a-7175e6bb4ad6/standings/knockout?step=1
        - region "Pools" [ref=f2e23]:
          - heading "Pools" [level=2] [ref=f2e24]
          - group "Pools" [ref=f2e25]:
            - button "All pools" [pressed] [ref=f2e26]
            - button "Pool A" [ref=f2e27]
            - button "Pool B" [ref=f2e28]
          - generic [ref=f2e29]:
            - generic [ref=f2e30]:
              - heading "Pool A" [level=3] [ref=f2e31]
              - table "Pool A" [ref=f2e32]:
                - caption [ref=f2e33]: Pool A
                - rowgroup [ref=f2e34]:
                  - row [ref=f2e35]:
                    - columnheader "Rank" [ref=f2e36]
                    - columnheader "Team" [ref=f2e37]
                    - columnheader "W–L" [ref=f2e38]
                    - columnheader "±" [ref=f2e39]
                - rowgroup [ref=f2e40]:
                  - row [ref=f2e41]:
                    - cell "1" [ref=f2e42]
                    - cell [ref=f2e43]:
                      - button "Tiebreak detail for East" [ref=f2e44]:
                        - generic [ref=f2e45]: East
                    - cell "1–0" [ref=f2e46]
                    - cell "+2" [ref=f2e47]
                  - row [ref=f2e48]:
                    - cell "2" [ref=f2e49]
                    - cell [ref=f2e50]:
                      - button "Tiebreak detail for North" [ref=f2e51]:
                        - generic [ref=f2e52]: North
                    - cell "0–1" [ref=f2e53]
                    - cell "-2" [ref=f2e54]
            - generic [ref=f2e55]:
              - heading "Pool B" [level=3] [ref=f2e56]
              - table "Pool B" [ref=f2e57]:
                - caption [ref=f2e58]: Pool B
                - rowgroup [ref=f2e59]:
                  - row [ref=f2e60]:
                    - columnheader "Rank" [ref=f2e61]
                    - columnheader "Team" [ref=f2e62]
                    - columnheader "W–L" [ref=f2e63]
                    - columnheader "±" [ref=f2e64]
                - rowgroup [ref=f2e65]:
                  - row [ref=f2e66]:
                    - cell "1" [ref=f2e67]
                    - cell [ref=f2e68]:
                      - button "Tiebreak detail for South" [ref=f2e69]:
                        - generic [ref=f2e70]: South
                    - cell "1–0" [ref=f2e71]
                    - cell "+2" [ref=f2e72]
                  - row [ref=f2e73]:
                    - cell "2" [ref=f2e74]
                    - cell [ref=f2e75]:
                      - button "Tiebreak detail for West" [ref=f2e76]:
                        - generic [ref=f2e77]: West
                    - cell "0–1" [ref=f2e78]
                    - cell "-2" [ref=f2e79]
        - region "Bracket" [ref=f2e80]:
          - heading "Bracket" [level=2] [ref=f2e81]
          - paragraph [ref=f2e82]: The bracket appears once the knockout is confirmed.
        - list [ref=f2e83]:
          - listitem [ref=f2e84]:
            - link "Withdrawal, retirement or forfeit Tie order, replacements and the decisions log are there too." [ref=f2e85] [cursor=pointer]:
              - /url: /admin/tournaments/04a7c476-73d8-4887-882a-7175e6bb4ad6/standings/exceptions
              - generic [ref=f2e86]:
                - generic [ref=f2e87]: Withdrawal, retirement or forfeit
                - generic [ref=f2e88]: Tie order, replacements and the decisions log are there too.
        - generic:
          - status
    - navigation "Desk" [ref=f2e91]:
      - link "Courts" [ref=f2e92] [cursor=pointer]:
        - /url: /admin/tournaments/04a7c476-73d8-4887-882a-7175e6bb4ad6/desk
      - link "Arrivals" [ref=f2e99] [cursor=pointer]:
        - /url: /admin/tournaments/04a7c476-73d8-4887-882a-7175e6bb4ad6/desk/arrivals
      - link "Standings" [ref=f2e104] [cursor=pointer]:
        - /url: /admin/tournaments/04a7c476-73d8-4887-882a-7175e6bb4ad6/standings
      - link "Setup" [ref=f2e108] [cursor=pointer]:
        - /url: /admin/tournaments/04a7c476-73d8-4887-882a-7175e6bb4ad6/setup
  - alert [ref=f2e113]
```

# Test source

```ts
  1   | import {expect,test,type Page} from '@playwright/test';
  2   | import {makePlatformAdmin} from './support/db';
  3   | import {signInFrom,uniqueEmail} from './support/organizer';
  4   | import {localAdminRpc,sqlLiteral as q} from './support/tournament';
  5   | import type {AdvancementState} from '../src/lib/tournament/advancement/types';
  6   | import {PRESET} from '../src/lib/tournament/advancement/rules';
  7   | import type {DeskState,DeskMatch} from '../src/lib/tournament/desk';
  8   | const model=(email:string,id:string)=>localAdminRpc<AdvancementState>(email,`select public.admin_tournament_advancement(${q(id)})`);
  9   | const deskState=(email:string,id:string)=>localAdminRpc<DeskState>(email,`select public.tournament_desk_state(${q(id)})`);
  10  | async function desk(email:string,id:string,kind:string,args:unknown){const state=await deskState(email,id);return localAdminRpc(email,`select to_jsonb(public.admin_tournament_desk(${q(id)},${state.revision},${q(kind)},${q(JSON.stringify(args))}::jsonb))`);}
  11  | async function score(email:string,m:DeskMatch,kind:string,args:unknown={}){return localAdminRpc<DeskMatch>(email,`select public.tournament_score(${q(m.id)},${m.score_revision},gen_random_uuid(),${q(kind)},${q(JSON.stringify(args))}::jsonb)`);}
  12  | async function setup(page:Page,qualifiers=1){
  13  |  const email=uniqueEmail('t4-admin');makePlatformAdmin(email);await signInFrom(page,'/admin/tournaments',email);
  14  |  const id=await localAdminRpc<string>(email,`select to_jsonb(public.admin_create_tournament('T4 dummy review',null,2))`);
  15  |  await localAdminRpc(email,`select to_jsonb(public.admin_import_tournament_teams(${q(id)},0,'[{"name":"North","players":["Ana"]},{"name":"South","players":["Ben"]},{"name":"East","players":["Carlo"]},{"name":"West","players":["Dina"]}]'))`);
  16  |  await localAdminRpc(email,`select to_jsonb(public.admin_confirm_tournament_draw(${q(id)},1,gen_random_uuid(),${qualifiers},(select jsonb_agg(ids order by bucket) from(select bucket,jsonb_agg(x->>'id')ids from(select x,ntile(2) over(order by x->>'name')bucket from public.admin_get_tournament(${q(id)}),jsonb_array_elements(teams)x)a group by bucket)b)))`);
  17  |  await desk(email,id,'settings',{courts:2,rest:0,points:2,margin:1,needed:1,format:'rally',confirmed:true});
  18  |  for(const team of (await deskState(email,id)).teams)await desk(email,id,'arrival',{team:team.id,arrived:true});
  19  |  for(const f of (await deskState(email,id)).fixtures){await desk(email,id,'call',{match:f.id,court:1});let m=(await deskState(email,id)).fixtures.find(m=>m.id===f.id)!;m=await score(email,m,'start');m=await score(email,m,'point',{side:'a',delta:1});m=await score(email,m,'point',{side:'a',delta:1});await score(email,m,'finalize');}
  20  |  // T7: the old /advancement URL lands on the desk's Standings tab.
  21  |  await page.goto(`/admin/tournaments/${id}/advancement`);await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/standings$`));await expect(page.getByRole('heading',{level:1,name:'Standings'})).toBeVisible();return {email,id};
  22  | }
  23  | const plus=(page:Page,name:string,now:number)=>page.getByRole('button',{name:`Add a point for ${name}, now ${now}`,exact:true});
  24  | /** PD-11: Reason, then Preview; what changes shows above the reason; the box, then Confirm. */
  25  | async function review(scope:Page|ReturnType<Page['locator']>,reason:string,preview:string,confirm:string){
  26  |  await scope.getByLabel('Reason',{exact:true}).fill(reason);await scope.getByRole('button',{name:preview,exact:true}).click();
  27  |  await expect(scope.getByRole('region',{name:'What changes',exact:true})).toBeVisible();
  28  |  await scope.getByRole('button',{name:confirm,exact:true}).click();await expect(scope.getByText('Tick the box to confirm.')).toBeVisible();
  29  |  await scope.getByLabel('I checked what changes and confirm it').check();await scope.getByRole('button',{name:confirm,exact:true}).click();
  30  | }
  31  | /** Standings › Confirm knockout, step 1 (rules): T4 rule confirmation, then on to the seeds. */
  32  | async function confirmRules(page:Page,id:string,reason:string,edit?:()=>Promise<void>){
  33  |  await page.locator('[data-stage="confirm_knockout"]').getByRole('link',{name:'Confirm knockout'}).click();
  34  |  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/standings/knockout\\?step=1$`));await expect(page.getByText('Step 1 of 3')).toBeVisible();
  35  |  if(edit){await page.getByRole('button',{name:'Change rules'}).click();await edit();}
  36  |  await review(page,reason,'Preview rules','Confirm rules');
  37  |  await expect(page).toHaveURL(new RegExp(`knockout\\?step=2$`));await expect(page.getByText('Step 2 of 3')).toBeVisible();
  38  | }
  39  | const section=(page:Page,name:string)=>page.getByRole('region',{name,exact:true}).filter({visible:true});
  40  | 
  41  | test('T4: rules review, manually adjusted two-team final, assigned scorer, synchronized champion and idempotent final retry',async({page,browser})=>{
  42  |  test.setTimeout(100_000);await page.setViewportSize({width:390,height:844});const {email,id}=await setup(page);
> 43  |  await expect(page.locator('[data-stage="confirm_knockout"]')).toContainText('Pool play is done.');
      |                                                                ^ Error: expect(locator).toContainText(expected) failed
  44  |  await confirmRules(page,id,'Dummy organizer rules reviewed',async()=>{
  45  |   await page.getByText('Scoring by stage',{exact:true}).click();await page.getByLabel('Stage',{exact:true}).first().selectOption('final');await page.getByLabel('Points to win',{exact:true}).fill('3');await page.getByLabel('Winning margin',{exact:true}).fill('1');await page.getByLabel('Games needed to win',{exact:true}).fill('1');await page.getByLabel('Point format',{exact:true}).selectOption('rally');await page.getByRole('button',{name:'Set stage scoring'}).click();
  46  |  });
  47  |  expect((await model(email,id)).rules.stages.final.points).toBe(3);expect((await model(email,id)).rules_confirmed).toBe(true);
  48  |  // Step 2: the suggested bracket is filled in; tap two slots to swap them.
  49  |  const qualifiers=(await model(email,id)).qualifiers;
  50  |  await expect(page.getByRole('button',{name:new RegExp(`^Slot 1: ${qualifiers[0].name} `)})).toBeVisible();
  51  |  await page.getByRole('button',{name:/^Slot 1: /}).click();await expect(page.getByRole('button',{name:/^Slot 1: /})).toHaveAttribute('aria-pressed','true');await page.getByRole('button',{name:/^Slot 2: /}).click();
  52  |  await expect(page.getByRole('button',{name:new RegExp(`^Slot 1: ${qualifiers[1].name} `)})).toBeVisible();
  53  |  await page.getByRole('button',{name:'Review bracket'}).click();await expect(page.getByText('Step 3 of 3')).toBeVisible();
  54  |  await page.getByLabel('Reason',{exact:true}).fill('Dummy bracket');await page.getByRole('button',{name:'Preview the bracket'}).click();await expect(page.getByRole('region',{name:'What changes'})).toBeVisible();expect((await model(email,id)).nodes).toHaveLength(0);
  55  |  await page.getByLabel('I checked what changes and confirm it').check();await page.getByRole('button',{name:'Confirm knockout',exact:true}).click();
  56  |  await expect(page).toHaveURL(new RegExp(`/admin/tournaments/${id}/standings\\?done=knockout$`));await expect(page.getByText('Knockout confirmed.')).toBeVisible();
  57  |  let state=await model(email,id);expect(state.nodes).toHaveLength(1);expect(state.nodes[0].stage).toBe('final');expect(state.nodes[0].team_a).toBe(qualifiers[1].team);const f=state.nodes[0].match!;
  58  |  const context=await browser.newContext({viewport:{width:390,height:844}});try{
  59  |  const scorer=await context.newPage();const scorerEmail=uniqueEmail('t4-scorer');await signInFrom(scorer,'/tournaments',scorerEmail);await desk(email,id,'assign',{court:1,email:scorerEmail});await desk(email,id,'call',{match:f.id,court:1});await scorer.goto(`/tournaments/${id}`);
  60  |  const m=(await deskState(email,id)).fixtures.find(m=>m.id===f.id)!;await expect(scorer.getByRole('heading',{level:1,name:'Court 1'})).toBeVisible();await scorer.getByRole('button',{name:'Start match',exact:true}).click();
  61  |  await expect(plus(scorer,m.name_a,0)).toBeVisible();expect((await deskState(email,id)).fixtures.find(m=>m.id===f.id)?.scoring_rules?.points).toBe(3);
  62  |  for(let n=0;n<3;n++){await plus(scorer,m.name_a,n).click();await expect(plus(scorer,m.name_a,n+1)).toBeVisible();}
  63  |  await scorer.reload();await expect(plus(scorer,m.name_a,3)).toBeDisabled();await expect(scorer.getByText(`Match to ${m.name_a}, games 1–0`)).toBeVisible();
  64  |  await scorer.getByRole('button',{name:'Send final result',exact:true}).click();await scorer.getByRole('dialog',{name:'Send the final result?'}).getByRole('button',{name:'Send final result',exact:true}).click();
  65  |  await expect(page.locator('[data-stage="champion"]')).toContainText(`Champion: ${m.name_a}`);await expect(section(page,'Bracket').getByText(`Champion: ${m.name_a}`,{exact:true})).toBeVisible();
  66  |  state=await model(email,id);expect(state.champion).toBe(m.team_a);
  67  |  const audit=await localAdminRpc<{request_id:string;payload:{revision:number;args:unknown}}[]>(email,`select public.tournament_desk_state(${q(id)})->'audit'`);const final=audit.find(a=>(a as unknown as {payload:{kind:string}}).payload.kind==='finalize'&&(a as unknown as {payload:{match:string}}).payload.match===m.id)!;
  68  |  const retry=`select public.tournament_score(${q(m.id)},${final.payload.revision},${q(final.request_id)},'finalize',${q(JSON.stringify(final.payload.args))}::jsonb)`;await Promise.all([localAdminRpc(scorerEmail,retry),localAdminRpc(scorerEmail,retry)]);expect((await model(email,id)).nodes).toHaveLength(1);
  69  |  await page.getByRole('region',{name:'Bracket rounds',exact:true}).filter({visible:true}).scrollIntoViewIfNeeded();await page.screenshot({path:'test-results/t4-bracket-phone.png'});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  70  |  // Standings › Withdrawal, retirement or forfeit: a forfeit keeps the played score and awards the other one.
  71  |  await page.getByRole('link',{name:/^Withdrawal, retirement or forfeit/}).filter({visible:true}).click();await expect(page.getByRole('heading',{level:1,name:'Exceptions'})).toBeVisible();
  72  |  const outcome=section(page,'Record an outcome');await outcome.getByLabel('Affected team',{exact:true}).selectOption(m.team_a);await outcome.getByLabel('Outcome type',{exact:true}).selectOption('forfeit');await outcome.getByLabel('Affected match',{exact:true}).selectOption(m.id);
  73  |  await review(outcome,'Dummy final forfeit reviewed separately from played scores','Preview the outcome','Confirm outcome');
  74  |  await expect(section(page,'Recorded outcomes')).toContainText('Administrative outcome: Forfeit');
  75  |  const forfeited=(await model(email,id)).matches.find(f=>f.id===m.id)!;expect(forfeited.games).toEqual([{a:3,b:0}]);expect(forfeited.administrative_scores).toEqual([{a:0,b:3}]);expect((await model(email,id)).champion).toBe(m.team_b);
  76  |  await page.getByRole('link',{name:'Standings',exact:true}).filter({visible:true}).first().click();await expect(page.getByRole('region',{name:'Bracket rounds',exact:true}).filter({visible:true}).getByText('Administrative outcome: Forfeit',{exact:true})).toBeVisible();
  77  |  }finally{await context.close();}
  78  | });
  79  | 
  80  | test('T4: withdrawal impact is editable and atomic; stale reviews and unauthorized access are denied',async({page,browser})=>{
  81  |  test.setTimeout(90_000);const {email,id}=await setup(page);await confirmRules(page,id,'Dummy preset confirmation');
  82  |  await page.goto(`/admin/tournaments/${id}/standings/exceptions`);await expect(page.getByRole('heading',{level:1,name:'Exceptions'})).toBeVisible();
  83  |  const before=await model(email,id);const team=before.qualifiers[0];const outcome=section(page,'Record an outcome');
  84  |  await outcome.getByLabel('Affected team',{exact:true}).selectOption(team.team);await outcome.getByLabel('Reason',{exact:true}).fill('Dummy withdrawal reviewed');await outcome.getByRole('button',{name:'Preview the outcome'}).click();
  85  |  const impact=outcome.getByRole('region',{name:'What changes',exact:true});await expect(impact.getByText(`${team.name}: not eligible`,{exact:true})).toBeVisible();expect((await model(email,id)).exceptions).toHaveLength(0);
  86  |  // Editing the reason drops the preview and the tick.
  87  |  await outcome.getByLabel('I checked what changes and confirm it').check();await outcome.getByLabel('Reason',{exact:true}).fill('Dummy withdrawal corrected reason');await expect(impact).toHaveCount(0);await expect(outcome.getByLabel('I checked what changes and confirm it')).toHaveCount(0);
  88  |  await review(outcome,'Dummy withdrawal corrected reason','Preview the outcome','Confirm outcome');await expect(page.getByText('Saved.',{exact:true})).toBeVisible();
  89  |  const after=await model(email,id);expect(after.exceptions).toHaveLength(1);expect(after.qualifiers.some(q=>q.team===team.team)).toBe(false);expect(after.matches.map(m=>m.games)).toEqual(before.matches.map(m=>m.games));
  90  |  await expect(section(page,'Recorded outcomes')).toContainText(`${team.name} · Withdrawal · Dummy withdrawal corrected reason`);
  91  |  // A preview made before saved results change is stale: it says so and must be previewed again.
  92  |  const other=after.pools[0].rows.find(r=>r.team!==team.team)!;await outcome.getByLabel('Affected team',{exact:true}).selectOption(other.team);await outcome.getByLabel('Reason',{exact:true}).fill('Dummy second withdrawal');await outcome.getByRole('button',{name:'Preview the outcome'}).click();await expect(impact).toBeVisible();
  93  |  await desk(email,id,'arrival',{team:other.team,arrived:false});
  94  |  await expect(outcome.getByText('Saved results changed since this preview. Preview again.',{exact:true})).toBeVisible();await expect(outcome.getByRole('button',{name:'Preview the outcome',exact:true})).toBeVisible();await expect(outcome.getByRole('button',{name:'Confirm outcome'})).toHaveCount(0);
  95  |  expect((await model(email,id)).exceptions).toHaveLength(1);
  96  |  const context=await browser.newContext();try{const outsider=await context.newPage();const e=uniqueEmail('t4-no-access');await signInFrom(outsider,'/tournaments',e);for(const path of ['standings','standings/exceptions','standings/knockout?step=1']){await outsider.goto(`/admin/tournaments/${id}/${path}`);await expect(outsider.getByRole('heading',{name:"This page can't be found"})).toBeVisible();await expect(outsider.getByRole('heading',{name:'T4 dummy review'})).toHaveCount(0);}}finally{await context.close();}
  97  | });
  98  | 
  99  | 
  100 | test('T4: concurrent bracket confirmation and semifinal finalization create one downstream contest',async({page})=>{
  101 |  test.setTimeout(90_000);const {email,id}=await setup(page,2);
  102 |  const args={rules:PRESET,reason:'Dummy concurrent review'};
  103 |  const p=await localAdminRpc<ImpactData>(email,`select public.admin_preview_tournament_advancement(${q(id)},'rules',${q(JSON.stringify(args))}::jsonb)`);
  104 |  await localAdminRpc(email,`select public.admin_confirm_tournament_advancement(${q(id)},${q(p.token)},gen_random_uuid(),'rules',${q(JSON.stringify(args))}::jsonb,true)`);
  105 |  const state=await model(email,id);const bracket={slots:state.qualifiers.map(x=>x.team),reason:'Dummy concurrent bracket'};
  106 |  const preview=await localAdminRpc<ImpactData>(email,`select public.admin_preview_tournament_advancement(${q(id)},'bracket',${q(JSON.stringify(bracket))}::jsonb)`);const req=crypto.randomUUID();
  107 |  const confirm=`select public.admin_confirm_tournament_advancement(${q(id)},${q(preview.token)},${q(req)},'bracket',${q(JSON.stringify(bracket))}::jsonb,true)`;
  108 |  await Promise.all([localAdminRpc(email,confirm),localAdminRpc(email,confirm)]);expect((await model(email,id)).nodes).toHaveLength(3);
  109 |  const semis=(await deskState(email,id)).fixtures.filter(m=>m.stage==='semifinal');
  110 |  for(let i=0;i<semis.length;i++)await desk(email,id,'call',{match:semis[i].id,court:i+1});
  111 |  const playing=await Promise.all(semis.map(async m=>{let f=(await deskState(email,id)).fixtures.find(x=>x.id===m.id)!;f=await score(email,f,'start');f=await score(email,f,'point',{side:'a',delta:1});return score(email,f,'point',{side:'a',delta:1});}));
  112 |  await Promise.all(playing.map(m=>score(email,m,'finalize')));
  113 |  const after=await model(email,id);const final=after.nodes.find(n=>n.stage==='final')!;expect(final.fixture_id).toBeTruthy();expect([final.team_a,final.team_b].sort()).toEqual(playing.map(m=>m.team_a).sort());expect(after.matches.filter(m=>m.stage==='final')).toHaveLength(1);
  114 | });
  115 | type ImpactData={token:string};
  116 | 
```
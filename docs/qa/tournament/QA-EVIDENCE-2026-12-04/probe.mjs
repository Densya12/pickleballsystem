// Standalone QA evidence collector. Does not modify application code, migrations or repository tests.
import { chromium, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const base='http://localhost:3114', out='QA-EVIDENCE-2026-12-04';
const vars=Object.fromEntries(readFileSync('.env.local','utf8').trim().split('\n').map(l=>{const i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1)];}));
if(new URL(vars.NEXT_PUBLIC_SUPABASE_URL).hostname!=='127.0.0.1')throw Error('Only local Supabase permitted');
const key=vars.NEXT_PUBLIC_SUPABASE_ANON_KEY, url=vars.NEXT_PUBLIC_SUPABASE_URL;
const browser=await chromium.launch({headless:true});
const results={head:'a1879e7',started:new Date().toISOString(),observations:[],roles:[],matrix:[],counts:[],screenshots:[],states:{}};
const note=(name,data)=>{results.observations.push({name,data});console.log(name,JSON.stringify(data));save();};
function save(){writeFileSync(`${out}/probe-results.json`,JSON.stringify(results,null,2));}
const sql=q=>execFileSync('docker',['exec','supabase_db_PickleBallSystem','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-qAt','-c',q],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
const literal=s=>`'${s.replaceAll("'","''")}'`;
async function login(prefix,admin=false){
 const email=`qa04-${prefix}-${Date.now()}@example.com`;
 if(admin)sql(`insert into private.platform_admins(email) values(${literal(email)})`);
 const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1}); const page=await context.newPage();
 await page.goto(base+'/login'); await page.getByRole('button',{name:'Use email instead',exact:true}).click();
 await page.getByLabel('Email',{exact:true}).fill(email);await page.getByRole('button',{name:'Email me a sign-in link',exact:true}).click();
 let link;
 for(let i=0;i<60;i++){const r=await fetch('http://127.0.0.1:54324/api/v1/search?query='+encodeURIComponent(`to:"${email}"`)+'&limit=1');const j=await r.json();if(j.messages?.length){const m=await(await fetch('http://127.0.0.1:54324/api/v1/message/'+j.messages[0].ID)).json();link=/href="([^"]*token_hash=[^"]*)"/.exec(m.HTML)?.[1]?.replaceAll('&amp;','&');if(link)break;}await new Promise(r=>setTimeout(r,250));}
 if(!link||new URL(link).hostname!=='localhost')throw Error('Local magic link unavailable');
 await page.goto(link);await page.waitForURL(u=>!u.pathname.startsWith('/auth'));
 const cookies=await context.cookies();const chunks=cookies.filter(c=>/^sb-.+-auth-token(?:\.\d+)?$/.test(c.name)).sort((a,b)=>a.name.localeCompare(b.name));
 const raw=decodeURIComponent(chunks.map(c=>c.value).join(''));
 let session; try { session=JSON.parse(raw.startsWith('base64-')?Buffer.from(raw.slice(7),'base64url').toString():raw); } catch { throw new Error('Could not decode local QA session (credential details omitted)'); }
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});await db.auth.setSession({access_token:session.access_token,refresh_token:session.refresh_token});
 return{page,context,db,email,user:session.user.id};
}
async function call(db,name,args={}){const r=await db.rpc(name,args);if(r.error)throw Error(name+': '+r.error.message);return r.data;}
async function shot(page,name){await page.screenshot({path:`${out}/${name}.png`,fullPage:false,animations:'disabled'});results.screenshots.push(name+'.png');save();}
const admin=await login('admin',true), p=admin.page, db=admin.db;
let id;
try{
 await p.goto(base+'/admin/tournaments');await p.getByLabel('Tournament name',{exact:true}).fill(`QA04 dummy tournament ${Date.now()}`);await p.getByRole('button',{name:'Create draft',exact:true}).click();await p.waitForURL(/\/admin\/tournaments\/[a-f0-9-]+$/);id=new URL(p.url()).pathname.split('/').at(-1);results.states.event=id;save();
 await p.getByRole('button',{name:'Add entry',exact:true}).click();
 await p.getByLabel('Team or barangay name',{exact:true}).fill('QA 00 '+ 'Ñ'.repeat(80));await p.getByLabel('Player names',{exact:true}).fill('QA Player ñ 00\nQA Player 00B');await p.getByRole('button',{name:'Save entry',exact:true}).click();
 await expect(p.getByRole('region',{name:'Confirmed roster · 1 entries',exact:true})).toBeVisible();
 await p.getByLabel('Roster text',{exact:true}).fill('\nQA 01 Niño | QA Player 01\n\n');await p.getByRole('button',{name:'Preview roster',exact:true}).click();await p.getByRole('button',{name:'Save import',exact:true}).click();
 await expect(p.getByRole('region',{name:'Confirmed roster · 2 entries',exact:true})).toBeVisible();
 await p.getByLabel('Roster file',{exact:true}).setInputFiles({name:'qa04.csv',mimeType:'text/csv',buffer:Buffer.from('Team / Barangay,Player 1,Player 2\nQA 02 CSV,QA Player 02,\nQA 03 CSV,QA Player 03,QA Player 03B\n')});
 await p.getByRole('button',{name:'Extract preview',exact:true}).click();await expect(p.getByRole('region',{name:'Review uploaded roster',exact:true})).toBeVisible();await p.getByRole('button',{name:'Import reviewed entries',exact:true}).click();
 await expect(p.getByRole('region',{name:'Confirmed roster · 4 entries',exact:true})).toBeVisible();await p.reload();await shot(p,'01-draft-manual-paste-file-390');note('manual_paste_file_reload',{teams:(await call(db,'admin_get_tournament',{p_id:id}))[0].teams.length});
 const draftPath=new URL(p.url()).pathname;
 await p.getByLabel('Roster text',{exact:true}).fill('   qa 01   niño  | QA New Dummy');await p.getByRole('button',{name:'Preview roster',exact:true}).click();note('case_spacing_duplicate',{warning:await p.getByText('Possible duplicate team or player name. Check this entry.',{exact:true}).count(),saveDisabled:await p.getByRole('button',{name:'Save import',exact:true}).isDisabled()});await shot(p,'02-duplicate-warning');
 await p.reload();await p.getByRole('link',{name:'Pool draw',exact:true}).click();await p.getByLabel('Number of pools',{exact:true}).fill('1');await p.getByLabel('Teams advancing per pool',{exact:true}).fill('2');await p.getByRole('button',{name:'Manual preview',exact:true}).click();await shot(p,'03-draw-preview');await p.getByRole('button',{name:'Review and confirm draw',exact:true}).click();await p.getByRole('dialog').getByRole('button',{name:'Confirm and lock draw',exact:true}).click();await expect(p.getByText('The draw is confirmed. The roster and pool assignments are locked.',{exact:true})).toBeVisible();await p.reload();note('draw_reload',{state:(await call(db,'admin_get_tournament_state',{p_id:id}))[0].status});
 const state=()=>call(db,'tournament_desk_state',{p_id:id});
 const op=async(kind,args)=>{const s=await state();return call(db,'admin_tournament_desk',{p_id:id,p_revision:s.revision,p_kind:kind,p_args:args});};
 const score=async(mid,kind,args={})=>{const m=(await state()).fixtures.find(f=>f.id===mid);return call(db,'tournament_score',{p_match:mid,p_revision:m.score_revision,p_request:crypto.randomUUID(),p_kind:kind,p_args:args});};
 await p.goto(base+`/admin/tournaments/${id}/desk`);await p.getByLabel('Court count',{exact:true}).fill('2');await p.getByLabel('Minimum rest (seconds)',{exact:true}).fill('0');await p.getByLabel('Points to win a game',{exact:true}).fill('3');await p.getByLabel('Winning margin',{exact:true}).fill('1');await p.getByLabel('Games to win the match',{exact:true}).fill('1');await p.getByLabel('Organizers have confirmed these scoring settings').check();await p.getByRole('button',{name:'Save settings',exact:true}).click();await expect(p.getByText('Saved.',{exact:true})).toBeVisible();
 let s=await state();let m=s.fixtures[0];const deniedArrival=await db.rpc('admin_tournament_desk',{p_id:id,p_revision:s.revision,p_kind:'call',p_args:{match:m.id,court:1}});note('not_arrived_call',{error:deniedArrival.error?.message,reason:m.ineligible});
 for(let i=0;i<4;i++){await p.getByRole('button',{name:'Mark arrived',exact:true}).first().click();await expect(p.getByRole('button',{name:'Mark arrived',exact:true})).toHaveCount(3-i);}
 const scorer1=await login('scorer1'),scorer2=await login('scorer2');
 await op('assign',{court:1,email:scorer1.email});await op('assign',{court:2,email:scorer2.email});await p.reload();await p.getByRole('region',{name:'Court scorers',exact:true}).scrollIntoViewIfNeeded();await shot(p,'04-scorer-identities-390');
 s=await state();m=s.fixtures[0];await p.getByLabel('Court',{exact:true}).selectOption('1');await p.getByTestId('fixture-'+m.id).getByRole('button',{name:'Call match · Court 1',exact:true}).click();
 await scorer1.page.goto(base+`/tournaments/${id}`);await scorer1.page.getByRole('button',{name:'Start play',exact:true}).click();await expect(scorer1.page.getByText('Playing',{exact:true})).toBeVisible();await scorer1.page.getByRole('button',{name:`Add 1 point: ${m.name_a}`,exact:true}).click();await expect(scorer1.page.getByTestId(`score-${m.id}-0`)).toHaveText('Game 1: 1 – 0');await scorer1.page.reload();await expect(scorer1.page.getByTestId(`score-${m.id}-0`)).toHaveText('Game 1: 1 – 0');
 const organizer=await login('organizer');sql(`insert into private.organizer_allowlist(email,note) values(${literal(organizer.email)},'QA04 dummy') on conflict do nothing`);await organizer.page.goto(base+'/club/new');await organizer.page.getByLabel('Club name',{exact:true}).fill('QA04 Dummy Club');await organizer.page.getByRole('button',{name:'Create club',exact:true}).click();await expect(organizer.page.getByRole('heading',{level:1,name:'QA04 Dummy Club'})).toBeVisible();
 const anon=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});await anon.auth.signInAnonymously();
 const fresh=await state(), revision=fresh.revision, team=fresh.teams[0].id, match=fresh.fixtures.find(f=>f.id===m.id);
 const actions={admin_list_tournaments:{},admin_get_tournament:{p_id:id},admin_get_tournament_state:{p_id:id},admin_create_tournament:{p_name:'QA forbidden draft'},admin_update_tournament:{p_id:id,p_revision:revision,p_name:'QA forbidden'},admin_save_tournament_team:{p_tournament_id:id,p_revision:revision,p_name:'QA forbidden',p_players:['QA dummy']},admin_remove_tournament_team:{p_tournament_id:id,p_revision:revision,p_team_id:team},admin_import_tournament_teams:{p_tournament_id:id,p_revision:revision,p_rows:[{name:'QA forbidden',players:['QA dummy']}]},admin_confirm_tournament_draw:{p_id:id,p_revision:revision,p_request_id:crypto.randomUUID(),p_qualifiers:1,p_pools:[[team]]},admin_tournament_desk:{p_id:id,p_revision:revision,p_kind:'arrival',p_args:{team,arrived:false}},admin_tournament_advancement:{p_id:id},admin_preview_tournament_advancement:{p_id:id,p_kind:'rules',p_args:{reason:'QA denied'}},admin_confirm_tournament_advancement:{p_id:id,p_kind:'rules',p_args:{reason:'QA denied'},p_expected:'invalid',p_request:crypto.randomUUID(),p_confirm:true},admin_get_tournament_publication:{p_id:id},admin_set_tournament_publication:{p_id:id,p_revision:0,p_enabled:true,p_show_players:false},tournament_score:{p_match:m.id,p_revision:match.score_revision,p_request:crypto.randomUUID(),p_kind:'point',p_args:{side:'a',delta:1}}};
 for(const [role,client,page]of[['organizer',organizer.db,organizer.page],['anonymous player',anon,null],['other-court scorer',scorer2.db,scorer2.page]]){
  for(const[name,args]of Object.entries(actions)){const r=await client.rpc(name,args);results.roles.push({role,rpc:name,denied:!!r.error,error:r.error?.message??null,code:r.error?.code??null});}
  if(page)for(const suffix of['','/draw','/desk','/advancement','/board']){await page.goto(base+`/admin/tournaments/${id}${suffix}`);await page.getByRole('heading',{name:"This page can't be found",exact:true}).waitFor();results.roles.push({role,route:suffix||'details',denied:true});}
 }
 note('actual_session_authorization',{attempts:results.roles.length,unexpected:results.roles.filter(r=>!r.denied)});
 await p.goto(base+`/admin/tournaments/${id}/board`);await p.getByLabel('Public board enabled',{exact:true}).check();await p.getByRole('button',{name:'Save publication settings',exact:true}).click();const publicPath=new URL(await p.getByRole('link',{name:'Open phone board',exact:true}).getAttribute('href')).pathname;
 const spectator=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1}),board=await spectator.newPage();await board.goto(base+publicPath);await shot(board,'05-public-live-390');
 const data=await(await fetch(base+publicPath+'/data')).json();writeFileSync(`${out}/public-snapshot.json`,JSON.stringify(data,null,2));const text=JSON.stringify(data);note('public_privacy',{emailLeak:/@/.test(text),internalIdLeaks:[id,admin.user,scorer1.user,scorer2.user,...fresh.teams.map(t=>t.id)].filter(v=>text.includes(v)),keys:Object.keys(data.board)});
 // Offline scoring: server value is retained, then replayed once after reconnect.
 await scorer1.context.setOffline(true);await scorer1.page.getByRole('button',{name:`Add 1 point: ${m.name_a}`,exact:true}).click();await expect(scorer1.page.getByRole('status').filter({hasText:/^Pending actions:/})).toContainText('1');const before=(await state()).fixtures.find(f=>f.id===m.id).games;await scorer1.context.setOffline(false);await expect(scorer1.page.getByTestId(`score-${m.id}-0`)).toHaveText('Game 1: 2 – 0');note('offline_replay',{before,after:(await state()).fixtures.find(f=>f.id===m.id).games});
 await score(m.id,'point',{side:'a',delta:1});await score(m.id,'finalize');
 const prior=(await state()).fixtures.find(f=>f.id===m.id);
 await op('settings',{courts:2,rest:60,points:3,margin:1,needed:1,format:'rally',confirmed:true});
 const restState=await state(), next=restState.fixtures.find(f=>f.status==='scheduled'&&[f.team_a,f.team_b].some(t=>[m.team_a,m.team_b].includes(t)));const rest=await db.rpc('admin_tournament_desk',{p_id:id,p_revision:restState.revision,p_kind:'call',p_args:{match:next.id,court:1}});note('rest_call',{error:rest.error?.message,reason:next.ineligible});
 await op('settings',{courts:2,rest:0,points:3,margin:1,needed:1,format:'rally',confirmed:true});
 for(const f of(await state()).fixtures.filter(f=>f.status==='scheduled')){await op('call',{match:f.id,court:1});await score(f.id,'start');const winning=(f.name_a.localeCompare(f.name_b)<0?'a':'b');for(let n=0;n<3;n++)await score(f.id,'point',{side:winning,delta:1});await score(f.id,'finalize');}
 await p.goto(base+`/admin/tournaments/${id}/advancement`);await p.getByLabel('Reason / director notes').fill('QA04 dummy test rules: game to 3, zero rest, not event rules');await p.getByRole('button',{name:'Preview rule confirmation',exact:true}).click();const impact=p.getByRole('region',{name:'Impact review',exact:true});await impact.getByLabel('I reviewed the consequences and confirm this change').check();await impact.getByRole('button',{name:'Confirm reviewed change',exact:true}).click();await expect(impact).toHaveCount(0);
 await p.getByRole('button',{name:'Suggest cross-pool slots',exact:true}).click();await p.getByRole('button',{name:'Preview knockout bracket',exact:true}).click();await impact.getByLabel('I reviewed the consequences and confirm this change').check();await impact.getByRole('button',{name:'Confirm reviewed change',exact:true}).click();await expect(impact).toHaveCount(0);await p.reload();await shot(p,'06-standings-bracket-390');
 const postDraw=await db.rpc('admin_save_tournament_team',{p_tournament_id:id,p_revision:(await state()).revision,p_name:'QA forbidden postdraw',p_players:['QA dummy']});note('roster_lock',{error:postDraw.error?.message});
 const routes=[['draft',draftPath],['draw',`/admin/tournaments/${id}/draw`],['desk',`/admin/tournaments/${id}/desk`],['standings',`/admin/tournaments/${id}/advancement`],['publish',`/admin/tournaments/${id}/board`],['public',publicPath],['tv',publicPath+'/tv']];
 for(const lang of['en','fil'])for(const theme of['light','dark']){
  await admin.context.addCookies([{name:'opq-lang',value:lang,domain:'localhost',path:'/'}]);await p.evaluate(theme=>localStorage.setItem('pilaball-theme',theme),theme);
  for(const[width,height]of[[320,568],[360,800],[390,844],[430,932],[844,390],[768,1024],[1440,900]]){
   await p.setViewportSize({width,height});
   for(const[label,path]of routes){await p.goto(base+path);await p.locator('main:visible').last().waitFor();await p.waitForTimeout(250);const layout=await p.evaluate(()=>{const bad=[];for(const el of document.querySelectorAll('main button,main a,main select')){const r=el.getBoundingClientRect(),css=getComputedStyle(el);if(!r.width||!r.height||css.visibility==='hidden'||el.closest('details:not([open])'))continue;if(r.right>innerWidth+1||r.left< -1||el.scrollWidth>el.clientWidth+2)bad.push({text:(el.innerText||el.getAttribute('aria-label')||el.tagName).slice(0,100),x:r.x,right:r.right,width:r.width,scroll:el.scrollWidth,client:el.clientWidth});}return{overflow:document.documentElement.scrollWidth-innerWidth,bad,lang:document.documentElement.lang,theme:document.documentElement.dataset.theme};});results.matrix.push({label,width,height,lang,theme,...layout});if(layout.overflow>0||layout.bad.length){await shot(p,`layout-${label}-${width}-${lang}-${theme}`);}}
  }
 }
 // Teams 4/30/32/64 and uneven/byes: checked RPC fixture invariants using this admin's real session.
 for(const[n,k,q]of[[4,1,1],[30,8,2],[32,8,2],[64,16,2],[6,3,1]]){
  const eid=await call(db,'admin_create_tournament',{p_name:`QA04 edge ${n} ${Date.now()}`});
  await call(db,'admin_import_tournament_teams',{p_tournament_id:eid,p_revision:0,p_rows:Array.from({length:n},(_,i)=>({name:`QA edge ${String(i).padStart(2,'0')} ñ`,players:[`QA dummy ${i}`]}))});
  const teams=(await call(db,'admin_get_tournament',{p_id:eid}))[0].teams;const groups=Array.from({length:k},(_,i)=>teams.slice(i*Math.floor(n/k)+Math.min(i,n%k),(i+1)*Math.floor(n/k)+Math.min(i+1,n%k)).map(t=>t.id));
  await call(db,'admin_confirm_tournament_draw',{p_id:eid,p_revision:1,p_request_id:crypto.randomUUID(),p_qualifiers:q,p_pools:groups});const s=(await call(db,'admin_get_tournament_state',{p_id:eid}))[0];results.counts.push({teams:n,pools:k,sizes:s.draw.pools.map(p=>p.team_ids.length),fixtures:s.draw.fixtures.length,expected:groups.reduce((a,g)=>a+g.length*(g.length-1)/2,0)});
 }
 await p.setViewportSize({width:390,height:844});await admin.context.addCookies([{name:'opq-lang',value:'en',domain:'localhost',path:'/'}]);await p.goto(base+`/admin/tournaments/${id}/board`);await p.getByLabel('Public board enabled',{exact:true}).uncheck();await p.getByRole('button',{name:'Save publication settings',exact:true}).click();await expect(board.getByRole('heading',{name:'This board is not available',exact:true})).toBeVisible();note('unpublished',{status:(await fetch(base+publicPath+'/data')).status});await shot(board,'07-unpublished');
 results.finished=new Date().toISOString();save();
}catch(error){note('PROBE_STOPPED',{message:error.message,stack:error.stack});await shot(p,'probe-stopped').catch(()=>{});process.exitCode=1;}finally{await browser.close();save();}

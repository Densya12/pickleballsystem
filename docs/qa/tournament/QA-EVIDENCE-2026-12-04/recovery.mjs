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
function save(){writeFileSync(`${out}/recovery-results.json`,JSON.stringify(results,null,2));}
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

const admin=await login('recovery-admin',true),p=admin.page,db=admin.db;
try{
 const id=JSON.parse(readFileSync(`${out}/probe-results.json`)).states.event;
 const context2=await browser.newContext({viewport:{width:390,height:844},storageState:await admin.context.storageState()}),p2=await context2.newPage();
 await p.goto(base+`/admin/tournaments/${id}/desk`);await p2.goto(base+`/admin/tournaments/${id}/desk`);
 let state=await call(db,'tournament_desk_state',{p_id:id}),team=state.teams[0];
 await call(db,'admin_tournament_desk',{p_id:id,p_revision:state.revision,p_kind:'arrival',p_args:{team:team.id,arrived:false}});
 await expect(p2.getByRole('region',{name:'Arrival check-in',exact:true}).getByText('Not arrived',{exact:true})).toHaveCount(1,{timeout:15000});await shot(p2,'12-second-desk-synchronized-arrival');
 state=await call(db,'tournament_desk_state',{p_id:id});await call(db,'admin_tournament_desk',{p_id:id,p_revision:state.revision,p_kind:'arrival',p_args:{team:team.id,arrived:true}});await expect(p2.getByRole('region',{name:'Arrival check-in',exact:true}).getByText('Not arrived',{exact:true})).toHaveCount(0,{timeout:15000});note('two_phone_desk',{sharedUser:true,arrivalRefresh:true});
 for(const suffix of['','/draw','/desk','/advancement','/board']){const path=`/admin/tournaments/${id}${suffix}`;await p.goto(base+path);await p.locator('main:visible').last().waitFor();await p.goto(base+'/admin/tournaments');await p.getByLabel('Tournament name',{exact:true}).waitFor();await p.goBack();await p.waitForURL(base+path);await p.reload();await p.locator('main:visible').last().waitFor();results.observations.push({name:'back_reload',data:{path,restored:true}});}
 const eid=await call(db,'admin_create_tournament',{p_name:'QA04 actual-session conflict dummy'});await call(db,'admin_import_tournament_teams',{p_tournament_id:eid,p_revision:0,p_rows:[0,1,2,3].map(i=>({name:`QA Conflict Team ${i}`,players:[`QA Dummy Player ${i}`]}))});const teams=(await call(db,'admin_get_tournament',{p_id:eid}))[0].teams;
 await call(db,'admin_confirm_tournament_draw',{p_id:eid,p_revision:1,p_request_id:crypto.randomUUID(),p_qualifiers:2,p_pools:[teams.map(t=>t.id)]});
 const op=async(kind,args)=>{const s=await call(db,'tournament_desk_state',{p_id:eid});return call(db,'admin_tournament_desk',{p_id:eid,p_revision:s.revision,p_kind:kind,p_args:args});};
 await op('settings',{courts:2,rest:0,points:3,margin:1,needed:1,format:'rally',confirmed:true});for(const t of teams)await op('arrival',{team:t.id,arrived:true});
 const scorer=await login('race-scorer'),other=await login('other-court');await op('assign',{court:1,email:scorer.email});await op('assign',{court:2,email:other.email});
 let m=(await call(db,'tournament_desk_state',{p_id:eid})).fixtures[0];await op('call',{match:m.id,court:1});m=(await call(db,'tournament_desk_state',{p_id:eid})).fixtures.find(f=>f.id===m.id);
 await call(scorer.db,'tournament_score',{p_match:m.id,p_revision:m.score_revision,p_request:crypto.randomUUID(),p_kind:'start',p_args:{}});m=(await call(db,'tournament_desk_state',{p_id:eid})).fixtures.find(f=>f.id===m.id);
 const args=[0,1].map(()=>({p_match:m.id,p_revision:m.score_revision,p_request:crypto.randomUUID(),p_kind:'point',p_args:{side:'a',delta:1}}));const clients=[db,scorer.db],race=await Promise.all(clients.map((c,i)=>c.rpc('tournament_score',args[i])));if(race.filter(r=>!r.error).length!==1||!race.some(r=>r.error?.message.includes('score_stale')))throw Error('Unexpected actual-session race');const winner=race.findIndex(r=>!r.error);await call(clients[winner],'tournament_score',args[winner]);
 note('actual_session_concurrent_duplicate',{outcomes:race.map(r=>r.error?.message??'accepted'),afterRetry:(await call(db,'tournament_desk_state',{p_id:eid})).fixtures.find(f=>f.id===m.id).games});
 for(const kind of['start','point','next','finalize','correct']){const r=await other.db.rpc('tournament_score',{p_match:m.id,p_revision:m.score_revision,p_request:crypto.randomUUID(),p_kind:kind,p_args:{side:'a',delta:1}});results.roles.push({role:'other-court scorer',kind,error:r.error?.message,denied:!!r.error});if(!r.error?.message.includes('tournament_forbidden'))throw Error('Cross-court action not denied by assignment');}
 await scorer.page.goto(base+`/tournaments/${eid}`);await expect(scorer.page.getByTestId(`score-${m.id}-0`)).toHaveText('Game 1: 1 – 0');await scorer.page.goto(base+'/tournaments');await scorer.page.goBack();await scorer.page.reload();await expect(scorer.page.getByTestId(`score-${m.id}-0`)).toHaveText('Game 1: 1 – 0');await shot(scorer.page,'13-actual-session-race-saved-score');note('scorer_back_reload',{savedScore:'1–0'});results.finished=new Date().toISOString();save();
}catch(e){note('STOPPED',{message:e.message});process.exitCode=1;}finally{await browser.close();save();}

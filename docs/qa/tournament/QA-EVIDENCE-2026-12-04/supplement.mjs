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
function save(){writeFileSync(`${out}/supplement-results.json`,JSON.stringify(results,null,2));}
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

const admin=await login('focus-admin',true),p=admin.page,db=admin.db;
try {
 const id=JSON.parse(readFileSync(`${out}/probe-results.json`)).states.event;
 await p.goto(base+`/admin/tournaments/${id}/desk`);await p.getByRole('region',{name:'Arrival check-in',exact:true}).waitFor();
 const long=p.getByRole('region',{name:'Arrival check-in',exact:true}).getByText('QA 00 '+'Ñ'.repeat(80),{exact:true});await long.scrollIntoViewIfNeeded();await shot(p,'08-long-name-arrival-390');
 note('long_name_layout',await p.evaluate(()=>({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth,offenders:[...document.querySelectorAll('main p')].map(e=>({text:e.innerText.slice(0,100),right:e.getBoundingClientRect().right,width:e.getBoundingClientRect().width})).filter(e=>e.right>innerWidth+1)})));
 await p.setViewportSize({width:320,height:568});const correction=p.getByRole('link',{name:'Result correction and qualification impact',exact:true}).first();await correction.scrollIntoViewIfNeeded();await shot(p,'09-correction-label-320');
 note('correction_control',await correction.evaluate(e=>({text:e.innerText,client:e.clientWidth,scroll:e.scrollWidth,whiteSpace:getComputedStyle(e).whiteSpace})));
 // Diagnostic DOM-only isolation: replace long team text after recording the shipped screen.
 await p.evaluate(()=>{const w=document.createTreeWalker(document.querySelector('main'),NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode())if(n.textContent.includes('Ñ'.repeat(80)))n.textContent=n.textContent.replaceAll('QA 00 '+'Ñ'.repeat(80),'QA Short');});
 note('dom_only_short_name_control',await p.evaluate(()=>({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth})));
 const did=await call(db,'admin_create_tournament',{p_name:'QA04 singular dummy draft'});await call(db,'admin_save_tournament_team',{p_tournament_id:did,p_revision:0,p_name:'QA Dummy Team',p_players:['QA Dummy Player']});await p.setViewportSize({width:390,height:844});await p.goto(base+`/admin/tournaments/${did}`);await p.getByRole('region',{name:'Confirmed roster · 1 entries',exact:true}).scrollIntoViewIfNeeded();await shot(p,'10-singular-roster-copy');note('singular_copy',{text:'Confirmed roster · 1 entries'});
 const anon=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});const ar=await anon.auth.signInAnonymously();if(ar.error)throw ar.error;
 const cookieJar=[];const {createServerClient}=await import('@supabase/ssr');const ssr=createServerClient(url,key,{cookies:{getAll:()=>cookieJar,setAll:values=>{for(const v of values){const i=cookieJar.findIndex(c=>c.name===v.name);if(i>=0)cookieJar[i]=v;else cookieJar.push(v);}}}});await ssr.auth.setSession({access_token:ar.data.session.access_token,refresh_token:ar.data.session.refresh_token});
 const ctx=await browser.newContext({viewport:{width:390,height:844}});await ctx.addCookies(cookieJar.map(c=>({name:c.name,value:c.value,domain:'localhost',path:'/'})));const ap=await ctx.newPage();
 for(const path of['/admin/tournaments',`/admin/tournaments/${id}`,`/admin/tournaments/${id}/draw`,`/admin/tournaments/${id}/desk`,`/admin/tournaments/${id}/advancement`,`/admin/tournaments/${id}/board`,`/tournaments/${id}`]){await ap.goto(base+path);await ap.waitForURL(u=>u.pathname==='/login');results.roles.push({role:'anonymous player',path,redirect:'login'});}
 await shot(ap,'11-anonymous-admin-and-scorer-login');note('anonymous_ui',{denials:results.roles.length});results.finished=new Date().toISOString();save();
}catch(e){note('STOPPED',{message:e.message});process.exitCode=1;}finally{await browser.close();save();}

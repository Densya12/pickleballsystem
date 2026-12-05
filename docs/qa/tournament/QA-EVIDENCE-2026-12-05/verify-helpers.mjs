// Standalone QA evidence collector. Does not modify application code, migrations or repository tests.
import { chromium, expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const base='http://localhost:3114', out='docs/qa/tournament/QA-EVIDENCE-2026-12-05';
const vars=Object.fromEntries(readFileSync('.env.local','utf8').trim().split('\n').map(l=>{const i=l.indexOf('=');return[l.slice(0,i),l.slice(i+1)];}));
if(new URL(vars.NEXT_PUBLIC_SUPABASE_URL).hostname!=='127.0.0.1')throw Error('Only local Supabase permitted');
const key=vars.NEXT_PUBLIC_SUPABASE_ANON_KEY, url=vars.NEXT_PUBLIC_SUPABASE_URL;
const browser=await chromium.launch({headless:true});
const results={head:'93f1b7d',started:new Date().toISOString(),observations:[],roles:[],matrix:[],counts:[],screenshots:[],states:{}};
const note=(name,data)=>{results.observations.push({name,data});console.log(name,JSON.stringify(data));save();};
function save(){writeFileSync(`${out}/verification-results.json`,JSON.stringify(results,null,2));}
const sql=q=>execFileSync('docker',['exec','supabase_db_PickleBallSystem','psql','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1','-qAt','-c',q],{encoding:'utf8',stdio:['ignore','pipe','pipe']});
const literal=s=>`'${s.replaceAll("'","''")}'`;
async function login(prefix,admin=false){
 const email=`qa05-${prefix}-${Date.now()}@example.com`;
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

export {browser,base,out,results,note,save,sql,literal,login,call,shot,expect,createClient};

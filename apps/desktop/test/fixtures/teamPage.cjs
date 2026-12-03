// The Team page (renderer/team/teamPage.ts), drawn in Chromium with the app's real CSS and a
// scripted window.adcode.team: from a plain folder to GitHub, starting the team, a teammate's
// AI working, a note, a conflict, and a narrow window. Prints what was on screen; exits 1 if
// any check failed. Screenshots go to <repo>/output.
const {app,BrowserWindow}=require('electron');
const {readFileSync,mkdtempSync,writeFileSync,mkdirSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const esbuild=require('esbuild');
app.setPath('userData',mkdtempSync(join(tmpdir(),'adcode-team-page-')));
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false,width:1140,height:900,webPreferences:{backgroundThrottling:false}});
 const out=resolve(__dirname,'../../../../output');
 mkdirSync(out,{recursive:true});
 // Screenshots are evidence, not checks: a GPU-less display (Linux CI under xvfb) can fail
 // capturePage with UnknownVizError, which must not fail the on-screen checks themselves.
 const shot=async name=>{ await new Promise(r=>setTimeout(r,500)); win.webContents.invalidate(); await new Promise(r=>setTimeout(r,200)); try { writeFileSync(join(out,name),(await win.webContents.capturePage()).toPNG()); } catch(error){ console.log(`screenshot ${name} skipped: ${error?.message||error}`); } };
 try {
  await win.loadURL('about:blank');
  const renderer=resolve(__dirname,'../../src/renderer');
  const css=[...readFileSync(join(renderer,'main.ts'),'utf8').matchAll(/import "\.\/styles\/([^"]+)"/g)].map(m=>readFileSync(join(renderer,'styles',m[1]),'utf8')).join('\n');
  const script=esbuild.buildSync({stdin:{contents:"export {createTeamPage} from './team/teamPage.ts'",resolveDir:renderer,loader:'ts'},bundle:true,write:false,format:'iife',globalName:'Fixture'}).outputFiles[0].text;
  const step=code=>win.webContents.executeJavaScript(`(async()=>{${code}})()`);
  const now=Date.now();
  await step(`
   ${script}
   document.head.append(Object.assign(document.createElement('style'),{textContent:${JSON.stringify(css)}+'*,*::before{animation:none!important}'}));
   document.documentElement.dataset.theme='dark';
   const t=window.T={calls:[],asked:[],snapshot:null,listeners:[]};
   const readiness=(state)=>state==='not-repo'
     ?{state:'not-repo',folder:'site-demo',message:'"site-demo" isn\\'t tracked by Git yet, so it has no GitHub repository to share. Press Start tracking, then connect it to a repository on GitHub.'}
     :{state:'no-remote',folder:'site-demo',message:'"site-demo" isn\\'t connected to GitHub yet. Make an empty repository on GitHub, then paste its address here and press Connect.'};
   const me={id:'alex-1a2b3c4d',name:'Alex'};
   const base={state:'team',repository:'demo-owner/site-demo',exists:false,joined:false,me,people:[],feed:[],branch:'main',live:false,keepInStep:true,syncing:false,lastSync:null,conflict:null,error:null,checkedAt:${now}};
   t.snapshot={state:'not-github',readiness:readiness('not-repo')};
   const answer=async()=>structuredClone(t.snapshot);
   window.open=(url)=>{t.calls.push('open:'+url);return null;};
   window.adcode={
     git:{init:async()=>{t.calls.push('init');t.snapshot={state:'not-github',readiness:readiness('no-remote')};return {ok:true,message:'ok'};},trust:async()=>({ok:true,message:'ok'})},
     settings:{write:async(id,value)=>{t.calls.push('setting:'+id+'='+value);t.snapshot={...t.snapshot,keepInStep:value};return {};}},
     team:{
       state:answer, refresh:answer,
       enter:async()=>{t.calls.push('enter');t.snapshot={...base,exists:true,joined:true,people:[{id:me.id,name:'Alex',me:true,presence:'here',stale:false,doing:'',branch:'main',files:[],at:${now},last:''}],feed:[{at:${now},kind:'joined',who:'Alex',whoId:me.id,text:'',files:[],toMe:false}]};return answer();},
       leave:answer,
       note:async(text,to)=>{t.calls.push('note:'+text+':'+to);return answer();},
       sync:async()=>{t.calls.push('sync');return answer();},
       connectGitHub:async(address)=>{t.calls.push('connect:'+address);t.snapshot=structuredClone(base);return answer();},
       clone:async()=>null,
       onChanged:(listener)=>{t.listeners.push(listener);return ()=>{};},
     },
   };
   window.BASE=base;
   const page=Fixture.createTeamPage({confirm:async()=>true,openProject:()=>t.calls.push('openProject'),openFolder:async()=>{},ask:(prompt)=>t.asked.push(prompt),run:(command)=>t.calls.push('run:'+command),copy:async(text)=>{t.calls.push('copy');t.copied=text;},setKeepInStep:(on)=>window.adcode.settings.write('adcode.team.keepInStep',on)});
   window.P=page;
   const host=document.createElement('main');host.style.cssText='height:100vh;background:var(--bg-app)';
   host.append(page.element);document.body.append(host);
   page.shown();
   await new Promise(r=>setTimeout(r,200));
  `);
  const pause='await new Promise(r=>setTimeout(r,150));';
  const visible="el=>!!el&&el.isConnected&&!el.hidden&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'";
  const byText="(text,root=document)=>[...root.querySelectorAll('button')].find(b=>b.textContent.trim()===text)";
  const result={};
  // 1. Not on GitHub: the steps, with the one to do now.
  Object.assign(result,await step(`
   const card=document.querySelector('.team-connect');
   const current=card?.querySelector('.team-step[data-status="current"] button');
   return {connectSteps:card?.dataset.state==='not-repo'&&current?.textContent.trim()==='Start tracking'&&document.querySelector('.team-lead h2')?.textContent==='Put this project on GitHub'};
  `));
  await shot('team-1-not-on-github.png');
  // 2. Start tracking, then a wrong address is refused on screen, then the right one connects.
  Object.assign(result,await step(`
   document.querySelector('.team-step[data-status="current"] button').click(); ${pause}
   const steps=[...document.querySelectorAll('.team-step')].map(s=>s.dataset.status);
   const box=document.querySelector('.team-connect .team-input'); box.value='https://gitlab.com/me/site';
   (${byText})('Connect').click(); ${pause}
   const status=document.querySelector('.team-status');
   const refused=(${visible})(status)&&status.textContent.startsWith("That isn't a github.com repository address")&&!T.calls.some(c=>c.startsWith('connect:'));
   const box2=document.querySelector('.team-connect .team-input'); box2.value='https://github.com/demo-owner/site-demo.git';
   (${byText})('Connect').click(); ${pause}
   return {tracked:T.calls.includes('init')&&steps.join()==='done,current,current',wrongAddressOnScreen:refused,
     connected:T.calls.includes('connect:https://github.com/demo-owner/site-demo.git')&&document.querySelector('.team-subtitle').textContent==='github.com/demo-owner/site-demo · main'};
  `));
  // 3. No team yet: one button to start it, and what it adds to GitHub.
  Object.assign(result,await step(`
   const start=(${byText})('Start the team');
   const said=document.querySelector('.team-body').textContent.includes('Adds an adcode-team branch to github.com/demo-owner/site-demo');
   return {startOffered:(${visible})(start)&&said};
  `));
  await shot('team-2-start.png');
  // 4. Started: you alone, with the way to bring teammates in.
  Object.assign(result,await step(`
   (${byText})('Start the team').click(); ${pause}
   const rows=[...document.querySelectorAll('.team-person')];
   const alone=document.querySelector('.team-alone');
   (${byText})('Copy invite',alone).click(); ${pause}
   return {started:T.calls.includes('enter')&&rows.length===1&&rows[0].textContent.includes('you')&&(${visible})(alone),
     inviteCopied:T.calls.includes('copy')&&T.copied.includes('https://github.com/demo-owner/site-demo')};
  `));
  // 5. A teammate's AI working on two files, a note to you, and finished work.
  Object.assign(result,await step(`
   const s=T.snapshot;
   T.snapshot={...s,live:true,people:[s.people[0],{id:'sam-5e6f7a8b',name:'Sam Lee',me:false,presence:'working',stale:false,doing:'Add the pricing page',branch:'main',files:['src/pricing.tsx','src/styles.css'],at:${now}-60000,last:''},{id:'bo-9a8b7c6d',name:'Bo',me:false,presence:'away',stale:false,doing:'',branch:'bo/footer',files:[],at:${now}-3*3600000,last:'Fixed the footer links'}],
     feed:[{at:${now}-120000,kind:'note',who:'Sam Lee',whoId:'sam-5e6f7a8b',text:'Leave src/pricing.tsx to me until I push',files:[],toMe:true,toName:'Alex'},{at:${now}-3*3600000,kind:'done',who:'Bo',whoId:'bo-9a8b7c6d',text:'Fixed the footer links',files:['src/footer.tsx'],toMe:false},...s.feed],
     lastSync:{at:${now}-60000,pulled:1,pushed:2,left:['.env']}};
   T.listeners.forEach(l=>l('root')); await new Promise(r=>setTimeout(r,250));
   const rows=[...document.querySelectorAll('.team-person')];
   const sam=rows.find(r=>r.textContent.includes('Sam Lee'));
   const line=sam?.querySelector('.team-person-line')?.textContent;
   const dot=sam&&getComputedStyle(sam.querySelector('.team-dot')).backgroundColor;
   const options=[...document.querySelectorAll('.team-note-box option')].map(o=>o.textContent);
   const feed=[...document.querySelectorAll('.team-feed-item')].map(i=>[...i.querySelector('.team-feed-top').children].map(c=>c.textContent).join(' '));
   return {teammateWorking:line==='Working on “Add the pricing page” · changing src/pricing.tsx, src/styles.css'&&sam.dataset.presence==='working'&&dot!=='rgba(0, 0, 0, 0)',
     otherBranchShown:rows.find(r=>r.textContent.includes('Bo'))?.querySelector('.team-branch')?.textContent==='bo/footer',
     live:document.querySelector('.team-live').textContent==='Live',
     noteTargets:options.join()==='Everyone,Sam Lee,Bo',
     feedRead:feed[0].startsWith('Sam Lee to you')&&feed[1].startsWith('Bo finished')&&feed.length===3,
     syncLine:document.querySelector('.team-copy .team-muted').textContent==='Shared 2, brought in 1 · 1 min ago'&&document.querySelector('.team-copy-left')?.textContent.includes('.env')};
  `));
  await shot('team-3-working.png');
  // 6. A note to one person, Sync, and the Keep in step switch.
  Object.assign(result,await step(`
   const typing=document.querySelector('.team-note-box .team-input'); typing.focus(); typing.value='Login API is'; typing.dispatchEvent(new Event('input'));
   // A teammate saves while the person types: the page redraws, the words and the caret stay.
   T.listeners.forEach(l=>l('root')); await new Promise(r=>setTimeout(r,250));
   const kept=document.activeElement?.matches('.team-note-box .team-input')&&document.activeElement.value==='Login API is'&&document.activeElement!==typing;
   const box=document.querySelector('.team-note-box .team-input'); box.value='Login API is done: POST /api/session'; box.dispatchEvent(new Event('input'));
   const to=document.querySelector('.team-note-box select'); to.value='sam-5e6f7a8b'; to.dispatchEvent(new Event('change'));
   document.querySelector('.team-note-box').requestSubmit(); ${pause}
   const noted=T.calls.includes('note:Login API is done: POST /api/session:sam-5e6f7a8b')&&document.querySelector('.team-status').textContent==='Noted on GitHub.'&&document.querySelector('.team-note-box .team-input').value==='';
   (${byText})('Sync').click(); ${pause}
   const keep=document.querySelector('.team-switch input'); keep.click(); ${pause}
   return {typingSurvivesUpdates:kept,noteSent:noted,
     synced:T.calls.includes('sync'), keepInStepSwitch:T.calls.includes('setting:adcode.team.keepInStep=false')};
  `));
  // 7. A conflict: nothing lost, and one button that asks the AI to combine.
  Object.assign(result,await step(`
   T.snapshot={...T.snapshot,conflict:{files:['src/app.ts'],branch:'main'}};
   T.listeners.forEach(l=>l('root')); await new Promise(r=>setTimeout(r,250));
   const card=document.querySelector('.team-conflict');
   (${byText})('Ask the AI to combine them',card).click();
   return {conflictCard:(${visible})(card)&&card.textContent.includes('src/app.ts')&&T.asked.length===1&&T.asked[0].includes('src/app.ts')};
  `));
  await shot('team-4-conflict.png');
  // 8. Narrow window: nothing runs off the side.
  win.setContentSize(420,860);
  Object.assign(result,await step(`
   await new Promise(r=>setTimeout(r,250));
   const page=document.querySelector('.team-page');
   const wide=[...page.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>window.innerWidth+1).map(e=>e.className).slice(0,5);
   return {narrowFits:wide.length===0&&page.scrollWidth<=page.clientWidth};
  `));
  await shot('team-5-narrow.png');
  console.log(JSON.stringify(result));
  app.exit(Object.values(result).every(Boolean)?0:1);
 }catch(error){console.error(error);app.exit(1);}
});

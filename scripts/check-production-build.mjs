import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';
import {inspectLiveBuild} from './hh-live-release.mjs';
const html=fs.readFileSync('dist/index.html','utf8');
const script=html.match(/src="\.\/assets\/([^" ]+\.js)"/);
assert(script,'Built application script missing');
// Both environment fallbacks are intentionally present in the shared source.
// Verify the environment actually embedded in the bundle, not string absence.
const assetDirectory='dist/assets';
const configuredChunks=fs.readdirSync(assetDirectory).filter(name=>name.endsWith('.js'))
 .flatMap(name=>[...fs.readFileSync(assetDirectory+'/'+name,'utf8').matchAll(/=\s*(\{BASE_URL:[^}]+\})/g)])
 .filter(match=>match[1].includes('VITE_APP_ENV'));
assert.equal(configuredChunks.length,1,'One built environment object is required');
const env=vm.runInNewContext('('+configuredChunks[0][1]+')');
assert.equal(env.VITE_APP_ENV,'production');
const context={exports:{},location:{hostname:'zethhummel-rgb.github.io',pathname:'/hh-family/'}};
const source=fs.readFileSync('src/config.ts','utf8').replace('import.meta.env',JSON.stringify(env));
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,context);
assert.equal(context.exports.testEnvironment,false);
assert.equal(context.exports.authNamespace,'');
assert.equal(context.exports.publicConfig.url,'https://njpdqiwrwgoothkstoql.supabase.co');
assert.equal(context.exports.publicConfig.key,'sb_publishable_Ok3ZhlQo6hYLRWcl68Z_Zw_qKEauTkq');
const configCode=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const custom={exports:{},location:{hostname:'app.hhfamily.ca',pathname:'/'}};
vm.runInNewContext(configCode,custom);
assert.equal(custom.exports.publicConfig.url,context.exports.publicConfig.url);
assert.equal(custom.exports.authNamespace,context.exports.authNamespace);
assert.throws(()=>vm.runInNewContext(configCode,{exports:{},location:{hostname:'test.hhfamily.ca',pathname:'/'}}));
const testSource=fs.readFileSync('src/config.ts','utf8').replace('import.meta.env',JSON.stringify({VITE_APP_ENV:'test'}));
const testCode=ts.transpileModule(testSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
assert.throws(()=>vm.runInNewContext(testCode,{exports:{},location:custom.location}));
const oldOrigin='https://zethhummel-rgb.github.io',newOrigin='https://app.hhfamily.ca';
const handlers=['admin-households','event-addresses','event-guests','event-reminders','google-calendar','invitation-email',
 'invitation-registration','request-pilot-invitation','self-service-deletion','send-feedback'];
const transpile=content=>ts.transpileModule(content,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const helper={exports:{},Response,fetch};
vm.runInNewContext(transpile(fs.readFileSync('supabase/functions/event-addresses/handler.ts','utf8')),helper);
for(const name of handlers){
 let handle;
 const mock={URL,Response,Request,exports:{},require:id=>id==='./handler.ts'?helper.exports:{createClient:()=>({}),validMailAddress:()=>true},
  Deno:{env:{get:key=>key==='SUPABASE_URL'?context.exports.publicConfig.url:''},serve:fn=>{handle=fn}}};
 vm.runInNewContext(transpile(fs.readFileSync('supabase/functions/'+name+'/index.ts','utf8')),mock);
 for(const origin of [oldOrigin,newOrigin,'https://test.hhfamily.ca','https://app.hhfamily.ca.example.invalid']){
  const response=await handle(new Request(context.exports.publicConfig.url+'/functions/v1/'+name,{method:'OPTIONS',headers:{Origin:origin}}));
  const allowed=origin===oldOrigin||origin===newOrigin;
  assert.equal(response.ok,allowed,name+' '+origin);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),allowed?origin:null,name+' '+origin);
 }
}
assert(fs.readFileSync('src/main.tsx','utf8').includes('testEnvironment&&<aside className="test-environment-banner"'),'TEST banner must be gated by the selected environment');
assert(!/HH Test|(?:Hummel Home|Humble Home App) TEST/.test(html),'TEST branding in production HTML');
for(const file of ['manifest.webmanifest','icon.svg','favicon.svg'])assert(fs.readFileSync('dist/'+file).equals(fs.readFileSync('public/'+file)),file+' changed during production build');
assert(!fs.existsSync('dist/test-guide.html'),'TEST guide in production output');
for (const file of ['home.html','about.html','request-invitation.html']) {
 const page=fs.readFileSync('dist/'+file,'utf8');
 assert(!/TEST preview|test-guide\.html|Family TEST|TEST%20invitation/.test(page),file+' includes TEST content');
}
const requestPage=fs.readFileSync('dist/request-invitation.html','utf8');
assert(requestPage.includes('data-endpoint="'+context.exports.publicConfig.url+'/functions/v1/request-pilot-invitation"'),'Invitation form must use the production backend');
assert(fs.existsSync('dist/homepage/request-invitation.js'),'Invitation form script missing from production output');
const home=fs.readFileSync('dist/home.html','utf8');
const integrations=home.match(/<ul class="calendar-integrations"[^>]*>[\s\S]*?<\/ul>/)?.[0]||'';
assert(home.includes('id="google"')&&integrations.includes('<strong>Google Calendar</strong>')&&integrations.includes('<strong>Microsoft Outlook</strong>'),'Homepage identifies both supported calendar providers');
assert(!/<img\b/i.test(integrations)&&home.includes('./privacy.html#calendar-sharing'),'Calendar section uses text labels and links to the sharing policy');
const about=fs.readFileSync('dist/about.html','utf8');
assert(about.includes('<noscript><meta http-equiv="refresh" content="0; url=./home.html">'),'Older About links must reach the homepage when JavaScript is disabled');
const offlineShell=fs.readFileSync('dist/sw.js','utf8');
assert(!offlineShell.includes("version:'dev'"),'Offline shell was not built');
assert(html.includes('href="./icons/hh-apple-touch-v2.png"'),'The live app must use the centered iPhone icon');
assert(offlineShell.includes('icons/hh-apple-touch-v2.png'),'The updated iPhone icon is missing from the installed app cache');
const version=fs.readFileSync('src/releaseVersion.ts','utf8').match(/^export const appReleaseVersion = '([^']+)';$/m)?.[1];
inspectLiveBuild('dist',{id:'11111111-1111-4111-8111-111111111111',version,commit_sha:'a'.repeat(40)});
console.log('Production build verified: selected HH backend/key, existing login namespace, production mode, branding, offline shell and no TEST guide.');

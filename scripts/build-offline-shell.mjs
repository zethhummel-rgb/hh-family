import fs from 'node:fs';
// Cache only assets reachable from the family app, never Admin-only chunks.
const graph=JSON.parse(fs.readFileSync('dist/.vite/manifest.json','utf8'));
const visited=new Set(), familyFiles=new Set();
function visit(key){
 if(visited.has(key))return;
 visited.add(key);
 const entry=graph[key];
 for(const file of [entry.file,...(entry.css??[])])familyFiles.add(file);
 for(const dep of [...(entry.imports??[]),...(entry.dynamicImports??[])])visit(dep);
}
visit('index.html');
const assets=[...familyFiles].sort();
fs.unlinkSync('dist/.vite/manifest.json');
const files=['index.html','icon.svg','favicon.svg','manifest.webmanifest','icons/hh-180.png','icons/hh-apple-touch-v2.png','icons/hh-192.png','icons/hh-512.png',...assets];
const {createHash}=await import('node:crypto');
const hash=createHash('sha256');
for(const file of files)hash.update(fs.readFileSync('dist/'+file));
const version=hash.digest('hex').slice(0,16);
const worker=fs.readFileSync('dist/sw.js','utf8').replace("/* shopping-shell */ {version:'dev',files:[]}",JSON.stringify({version,files}));
fs.writeFileSync('dist/sw.js',worker);

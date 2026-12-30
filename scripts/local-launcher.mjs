/** Single-user portable launcher. Never binds the database/API/web to non-loopback. */
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, open, rm, readdir, stat } from "node:fs/promises";
import { existsSync, unlinkSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const root=resolve(dirname(fileURLToPath(import.meta.url)),"..");
const state=process.env.SINKUR_DATA_DIR;
if(!state) throw new Error("Open Sinkur using the Start-Sinkur launcher.");
const pnpm=process.argv[2];
if(!pnpm||!existsSync(pnpm))throw new Error("Package installer missing; run the launcher again.");
await mkdir(state,{recursive:true,mode:0o700});
const lockPath=join(state,"running.json");
let lock,pg,api,web,stopping=false;
const startedAt=Date.now();
const env={...process.env,NEXT_TELEMETRY_DISABLED:"1"};
delete env.PORT;
const child=(cwd,script,args=[],childEnv=env,options={})=>spawn(process.execPath,[script,...args],{cwd,env:childEnv,stdio:options.capture?["ignore","pipe","inherit"]:"inherit",windowsHide:true});
function run(cwd,script,args=[],childEnv=env,capture=false){return new Promise((ok,fail)=>{const p=child(cwd,script,args,childEnv,{capture});let data="";if(capture)p.stdout.on("data",c=>data+=c);p.on("error",fail);p.on("exit",code=>code===0?ok(data):fail(new Error(`Setup command failed (exit ${code}).`)));});}
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function port(preferred=0){return new Promise((ok,fail)=>{const s=createServer();s.once("error",fail);s.listen(preferred,"127.0.0.1",()=>{const p=s.address().port;s.close(err=>err?fail(err):ok(p));});});}
async function ready(url){try{const r=await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(3000)});return r.status>=200&&r.status<400;}catch{return false;}}
async function healthReady(url){try{const r=await fetch(url,{signal:AbortSignal.timeout(3000)});return r.ok&&(await r.json()).db==="connected";}catch{return false;}}
function openBrowser(url){if(process.env.SINKUR_NO_BROWSER==="1")return;const cmd=process.platform==="win32"?"explorer.exe":process.platform==="darwin"?"open":"xdg-open";try{const p=spawn(cmd,[url],{stdio:"ignore",detached:true,windowsHide:true});p.on("error",()=>{});p.unref();}catch{}}
async function acquire(){
 try{lock=await open(lockPath,"wx",0o600);await lock.writeFile(JSON.stringify({pid:process.pid,startedAt}));return true;}
 catch(e){
  if(e.code!=="EEXIST")throw e;
  try{const old=JSON.parse(await readFile(lockPath,"utf8"));if(old.url&&await ready(old.url)){console.log("Sinkur is already running at "+old.url);openBrowser(old.url);return false;}const databaseActive=existsSync(join(state,"postgres","postmaster.pid"));
  // A completed shutdown can leave a stale launcher lock (for example on a forced window close).
  // A ready URL is checked first; if its database is stopped, allow the next launch even on PID reuse.
  const starting=!old.url&&Date.now()-(old.startedAt??0)<15*60*1000;
  if(old.pid!==process.pid&&(starting||databaseActive)&&Number.isInteger(old.pid)){
    try{process.kill(old.pid,0);console.log("Sinkur is already starting or stopping. Wait for the other window.");return false;}catch(err){if(err.code!=="ESRCH")throw err;}
  }}catch(err){if(err.code&&err.code!=="ENOENT")throw err;}
  await rm(lockPath,{force:true});lock=await open(lockPath,"wx",0o600);await lock.writeFile(JSON.stringify({pid:process.pid,startedAt}));return true;
 }
}
async function stop(code=0){
 if(stopping)return;stopping=true;
 for(const p of [web,api])if(p&&p.exitCode===null)try{p.kill();}catch{}
 if(pg)try{await pg.stop();}catch{}
 if(lock){await lock.close().catch(()=>{});await rm(lockPath,{force:true}).catch(()=>{});}
 process.exitCode=code;
}
process.on("SIGINT",()=>void stop());process.on("SIGTERM",()=>void stop());
process.on("exit",()=>{if(lock)try{unlinkSync(lockPath);}catch{}});
async function sourceHash(){
 const hash=createHash("sha256");
 async function walk(dir){for(const ent of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){if(["node_modules",".next",".git","dist","test-results","playwright-report","e2e","test"].includes(ent.name))continue;const p=join(dir,ent.name);if(ent.isDirectory())await walk(p);else if(ent.isFile()&&/\.(tsx?|mjs|css|json|yaml|sql)$/.test(ent.name)){hash.update(p.slice(root.length));hash.update(await readFile(p));}}}
 for(const d of ["apps","packages"])await walk(join(root,d));hash.update(await readFile(join(root,"pnpm-lock.yaml")));return hash.digest("hex");
}
try{
 if(await acquire()){
  console.log("Preparing Sinkur. The first launch may take a few minutes.");
  const lockHash=createHash("sha256").update(await readFile(join(root,"pnpm-lock.yaml"))).digest("hex");
  const stamp=join(root,".sinkur-install");
  let installed="";try{installed=await readFile(stamp,"utf8");}catch{}
  if(installed!==lockHash||!existsSync(join(root,"apps","web","node_modules","next"))){
    await run(root,pnpm,["install","--frozen-lockfile","--store-dir",join(state,"pnpm-store")]);
    await writeFile(stamp,lockHash);
  }
  const buildStamp=join(root,".sinkur-build");
  const source=await sourceHash();let previous="";try{previous=await readFile(buildStamp,"utf8");}catch{}
  if(previous!==source||!existsSync(join(root,"apps/web/.next/BUILD_ID"))){
    console.log("Building the local dashboard...");
    await run(join(root,"apps/web"),join(root,"apps/web/node_modules/next/dist/bin/next"),["build"]);
    await writeFile(buildStamp,source);
  }
  const pwFile=join(state,"database-password");let password;
  try{password=(await readFile(pwFile,"utf8")).trim();}catch(e){if(e.code!=="ENOENT")throw e;password=randomBytes(32).toString("hex");await writeFile(pwFile,password,{flag:"wx",mode:0o600});}
  const dbPort=await port();let apiPort=await port();while(apiPort===dbPort)apiPort=await port();let webPort=await port(3000).catch(()=>port());while([dbPort,apiPort].includes(webPort))webPort=await port();
  const databaseDir=join(state,"postgres");
  const moduleRequire=createRequire(join(resolve(dirname(pnpm),"../../.."),"package.json"));
  const embeddedPath=moduleRequire.resolve("embedded-postgres");
  const {default:EmbeddedPostgres}=await import(pathToFileURL(embeddedPath).href);
  pg=new EmbeddedPostgres({databaseDir,user:"sinkur",password,port:dbPort,authMethod:"scram-sha-256",persistent:true,autoRehydrateSymlinks:true,initdbFlags:["--encoding=UTF8","--locale=C"],postgresFlags:["-c","listen_addresses=127.0.0.1","-c","unix_socket_directories="],onLog:()=>{},onError:console.error});
  const initial=!existsSync(join(databaseDir,"PG_VERSION"));
  if(initial)await pg.initialise();
  await pg.start();
  const client=pg.getPgClient("postgres","127.0.0.1");await client.connect();
  try{const res=await client.query("SELECT datname FROM pg_database WHERE datname='sinkur'");if(!res.rowCount)await client.query("CREATE DATABASE sinkur");}finally{await client.end();}
  Object.assign(env,{DATABASE_URL:`postgresql://sinkur:${password}@127.0.0.1:${dbPort}/sinkur`,API_PORT:String(apiPort),API_HOST:"127.0.0.1",API_URL:`http://127.0.0.1:${apiPort}`,WEB_ORIGIN:`http://127.0.0.1:${webPort}`,SINKUR_FIRST_RUN_WIZARD:"1",TENANT_BOOTSTRAP_SECRET:randomBytes(32).toString("hex")});
  console.log("Migrating your local workspace...");
  await run(join(root,"packages/db"),join(root,"packages/db/node_modules/drizzle-kit/bin.cjs"),["migrate"]);
  const output=await run(join(root,"packages/db"),"--import",["tsx","scripts/bootstrap-tenant.ts"],env,true);
  const row=output.split(/\r?\n/).find(line=>line.startsWith("{"));
  if(!row)throw new Error("Tenant initialization failed.");
  env.DEV_TENANT_ID=JSON.parse(row).tenantId;
  api=child(join(root,"apps/api"),"--import",["tsx","src/main.ts"]);
  web=child(join(root,"apps/web"),join(root,"apps/web/node_modules/next/dist/bin/next"),["start","--hostname","127.0.0.1","--port",String(webPort)]);
  api.on("exit",code=>{if(!stopping){console.error("Sinkur API stopped.");void stop(code??1);}});
  web.on("exit",code=>{if(!stopping){console.error("Sinkur dashboard stopped.");void stop(code??1);}});
  const url=`http://127.0.0.1:${webPort}/setup`;
  for(let i=0;i<90&&!stopping;i++){if(await healthReady(env.API_URL+"/health")&&await ready(url)){await writeFile(lockPath,JSON.stringify({pid:process.pid,startedAt,url}),{mode:0o600});console.log("Sinkur is ready: "+url+"\nKeep this window open while working. Press Ctrl+C to stop.");openBrowser(url);break;}if(i===89)throw new Error("Sinkur did not start. Check the logs and retry.");await sleep(1000);}
 }
}catch(error){console.error("Sinkur setup error:",error instanceof Error?error.message:error);await stop(1);}

import {describe,it,expect} from "vitest";
import {scanAllFolders,type ScanClient} from "../../src/lib/mailbox-scan.js";
describe("full IMAP history scan",()=>{
 it("processes all UID batches, sent and archive; skips junk, tracks duplicates and big messages",async()=>{
  let current="";let releaseCount=0;const visited:string[]=[],sizes:{path:string;count:number}[]=[];
  const ids=(n:number)=>Array.from({length:n},(_,i)=>i+1);
  const fake={
   list:async()=>[{path:"INBOX",flags:new Set()},{path:"Sent",specialUse:"\\Sent",flags:new Set()},{path:"Archive",specialUse:"\\Archive",flags:new Set()},{path:"Junk",specialUse:"\\Junk",flags:new Set()},{path:"Drafts",specialUse:"\\Drafts",flags:new Set()}],
   getMailboxLock:async(folder:string,options:{readOnly:boolean})=>{expect(options.readOnly).toBe(true);visited.push(folder);current=folder;return{release(){releaseCount++;}};},
   search:async(query:unknown,options:{uid:boolean})=>{expect(query).toEqual({all:true});expect(options.uid).toBe(true);return ids(current==="INBOX"?301:2);},
   fetchAll:async(uids:number[],fields:{size?:boolean;source?:boolean},options:{uid:boolean})=>{expect(options.uid).toBe(true);expect(uids.length).toBeLessThanOrEqual(20);sizes.push({path:current,count:uids.length});return uids.map(uid=>({uid,size:current==="INBOX"&&uid===1?5000000:50,source:fields.source?Buffer.from(current+" "+uid):undefined}));}
  } as unknown as ScanClient;
  const seen=new Set<string>();
  const result=await scanAllFolders(fake,()=>false,async(folder,bytes)=>{const k=folder==="Archive"?"Sent "+bytes.toString().split(" ").at(-1):bytes.toString();if(seen.has(k))return{added:0,documentsWarning:false};seen.add(k);return{added:1,documentsWarning:false};},async()=>{});
  expect(visited).toEqual(["INBOX","Sent","Archive"]);expect(releaseCount).toBe(3);
  expect(result).toMatchObject({foldersTotal:3,foldersDone:3,scanned:305,added:302,duplicates:2,skipped:1,errors:[]});
  expect(sizes.length).toBeGreaterThan(20);
 });
});

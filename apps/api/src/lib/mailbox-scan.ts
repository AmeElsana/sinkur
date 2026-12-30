import type { ImapFlow } from "imapflow";
import { mailboxMaxFile } from "./mailbox-analysis.js";
export type ScanProgress={foldersTotal:number;foldersDone:number;currentFolder:string|null;scanned:number;added:number;duplicates:number;skipped:number;errors:string[]};
export type ScanClient=Pick<ImapFlow,"list"|"getMailboxLock"|"search"|"fetchAll">;
const rejected=(folder:{path:string;flags:Set<string>;specialUse?:string})=>folder.flags.has("\\Noselect")||["\\Junk","\\Trash","\\Drafts"].includes(folder.specialUse??"")||/(?:^|[./])(?:spam|junk|trash|deleted items|drafts)$/i.test(folder.path);
export async function scanAllFolders(client:ScanClient,canceled:()=>boolean,ingest:(folder:string,bytes:Buffer)=>Promise<{added:number;documentsWarning:boolean}>,progress:(state:ScanProgress)=>Promise<unknown>){
 const state:ScanProgress={foldersTotal:0,foldersDone:0,currentFolder:null,scanned:0,added:0,duplicates:0,skipped:0,errors:[]};
 const warn=(s:string)=>{if(state.errors.length<30)state.errors.push(s);};
 const report=()=>progress({...state,errors:[...state.errors]});
 const folders=(await client.list()).filter(f=>!rejected(f));
 state.foldersTotal=folders.length;await report();
 for(const folder of folders){
  if(canceled())break;
  state.currentFolder=folder.path;await report();
  try{
   const lock=await client.getMailboxLock(folder.path,{readOnly:true});
   try{
    const ids=await client.search({all:true},{uid:true});
    if(!Array.isArray(ids))throw new Error("UID search did not return a snapshot");
    for(let i=0;i<ids.length&&!canceled();i+=20){
     const batch=ids.slice(i,i+20);
     const metadata=await client.fetchAll(batch,{uid:true,size:true},{uid:true});
     const valid=metadata.filter(m=>m.size!==undefined&&m.size<=mailboxMaxFile);
     state.scanned+=batch.length;state.skipped+=batch.length-valid.length;
     if(valid.length){
      const messages=await client.fetchAll(valid.map(m=>m.uid),{uid:true,source:true},{uid:true});
      state.skipped+=valid.length-messages.length;
      for(const message of messages){
       if(canceled())break;
       if(!message.source||message.source.length>mailboxMaxFile){state.skipped++;continue;}
       try{const result=await ingest(folder.path,message.source);state.added+=result.added;state.duplicates+=1-result.added;if(result.documentsWarning)warn("A document attachment could not be staged; message analysis retained.");}catch{state.skipped++;}
      }
     }
     await report();
    }
   }finally{lock.release();}
   if(!canceled())state.foldersDone++;
  }catch{if(!canceled())warn("Could not finish folder: "+folder.path.slice(0,150));}
  await report();
 }
 state.currentFolder=null;await report();return state;
}

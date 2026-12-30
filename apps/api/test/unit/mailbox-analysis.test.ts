import {describe,expect,it} from "vitest";
import {analyzeMailbox,parseMailboxMessage,freshText,type MailRecord} from "../../src/lib/mailbox-analysis.js";
const account="office@trade.example";
const m=(id:string,subject:string,body:string,from="alice@customer.example",to=account,at="2025-01-01T10:00:00Z",references:string[]=[]):MailRecord=>({id,mailKey:"id:"+id,messageId:id,threadRefs:references,subject,body,mailboxAddress:account,senderEmail:from,senderName:from.split("@")[0]!,recipients:[{email:to,name:to.split("@")[0]!}],sentAt:new Date(at),sourceFolder:from===account?"Sent":"INBOX",attachmentNames:[],publishedJobId:null});
describe("whole-mailbox reconstruction",()=>{
 it("reconstructs ordinary job threads with no work-order number, uses sent completion, ignores reply subject regressions",()=>{
  const messages=[m("a","Leaking kitchen pipe","Could you send a plumber? The pipe under our kitchen sink is leaking."),m("b","Re: Leaking kitchen pipe","We will be there tomorrow.",account,"alice@customer.example","2025-01-02T10:00:00Z",["a"]),m("c","Re: Leaking kitchen pipe","We finished the repair. The pipe is fixed.",account,"alice@customer.example","2025-01-03T10:00:00Z",["a","b"]),m("d","Re: Leaking kitchen pipe","Thank you!", "alice@customer.example",account,"2025-01-04T10:00:00Z",["a","c"])];
  const result=analyzeMailbox(messages);expect(result).toHaveLength(1);expect(result[0]).toMatchObject({status:"completed",orderRef:null,customer:{email:"alice@customer.example"},messageCount:4});expect(result[0]!.evidence.at(-1)?.messageId).toEqual("c");expect(result[0]!.localRef).toMatch(/^MAIL-/);
 });
 it("reopens a previously completed conversation when a fault returns",()=>{
  const req=m("a","AC stopped working","Can you repair our air conditioner?");
  const done=m("b","Re: AC stopped working","The repair is complete.",account,"alice@customer.example","2025-01-03T10:00:00Z",["a"]);
  const reopen=m("c","Re: AC stopped working","The problem has returned. It is still not working.","alice@customer.example",account,"2025-01-05T10:00:00Z",["b"]);
  expect(analyzeMailbox([req,done,reopen])[0]!.status).toBe("in_progress");
 });
 it("does not confuse future or negated completion with completed work",()=>{
  const req=m("a","Replace heater","Please replace our water heater.");
  const wait=m("b","Re: Replace heater","We will finish the repair tomorrow. Waiting on parts.",account,"alice@customer.example","2025-01-02T10:00:00Z",["a"]);
  expect(analyzeMailbox([req,wait])[0]!.status).toBe("blocked");
  const notDone=m("c","Re: Replace heater","The job is not completed.",account,"alice@customer.example","2025-01-03T10:00:00Z",["a"]);
  expect(analyzeMailbox([req,wait,notDone])[0]!.status).toBe("in_progress");
 });
 it("doesn't merge unrelated generic subjects or treat marketing/email receipts as completion",()=>{
  const result=analyzeMailbox([m("a","Service request","Please repair my furnace."),m("b","Service request","Can you inspect my boiler?","bob@other.example",account),m("x","Newsletter","Please schedule a webinar for your plumbing company."),m("y","Receipt","Receipt. Total USD 100.00")]);
  expect(result).toHaveLength(2);expect(result.every(r=>r.status==="requested")).toBe(true);
 });
 it("discovers standalone completed work from sent archive and strips quoted messages",async()=>{
  expect(freshText("We finished the repair.\nOn Tue, January 1, Bob wrote:\n> Can you come?")).toBe("We finished the repair.");
  const raw=Buffer.from(["From: Office <office@trade.example>","To: Alice <alice@customer.example>","Subject: Repair completed","Message-ID: <Done@trade.example>","Date: Mon, 03 Feb 2025 12:00:00 -0500","Content-Type: text/plain","","The repair is completed.",""].join("\r\n"));
  const parsed=await parseMailboxMessage(account,"Sent",raw);
  expect(parsed.mailKey).toBe("id:done@trade.example");
  expect(analyzeMailbox([{...parsed,id:"done",publishedJobId:null}])[0]?.status).toBe("completed");
 });
});

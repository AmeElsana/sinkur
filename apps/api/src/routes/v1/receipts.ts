import type { FastifyInstance } from "fastify";
import { sql } from "drizzle-orm";
import { type Db, payments, paymentAttempts } from "@sinkur/db";
import { requireAdmin, requireDispatcher, requirePermission } from "../../plugins/tenant-auth.js";
import { invoicePaidCents, invoiceTotalCents, refreshInvoicePaymentStatus } from "../../lib/invoice-balance.js";
import { orphanSettlementForInvoice } from "../../lib/processor-lookup.js";
import { recordTimeline } from "../../lib/timeline.js";
import { statement, validDay, type Deposit } from "../../lib/statement.js";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Allocation = { invoiceId: string; cents: number };
type Params = { tenantId: string };
type Body = Record<string,unknown>;
type Receipt = Deposit & { id:string; state:string; source:string; method:string };
const clean = (value:unknown,max=150): value is string =>
  typeof value==="string" && !!value.trim() && value.length<=max && !value.includes("\0");
const uuid = (v:unknown): v is string => typeof v==="string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const money = (v:unknown): v is number => typeof v==="number" && Number.isInteger(v) && v>0 && v<=2147483647;
const remittance = sql`(subject || ' ' || body) ~* '(remittance|payment (sent|confirmation|issued|made)|ACH (payment|transfer)|check (number|#))'`;

export async function referenceUsed(tx:Tx, tenant:string, ref:string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${tenant} || lower(btrim(${ref})), 0))`);
  const [prior] = await tx.execute(sql`select 1 from payment_attempts where tenant_id=${tenant}
    and lower(btrim(receipt_reference))=lower(btrim(${ref}))
    union all select 1 from bank_receipts where tenant_id=${tenant}
    and lower(btrim(reference))=lower(btrim(${ref})) limit 1`);
  return Boolean(prior);
}

async function addReceipt(tx:Tx, tenant:string, actor:string, source:string, d:Deposit) {
  const [receipt] = await tx.execute<Receipt>(sql`insert into bank_receipts
    (tenant_id,created_by,source,reference,received,amount,memo)
    values(${tenant},${actor},${source},${d.reference},${d.received},${d.amount},${d.memo}) returning *`);
  return receipt!;
}

function mentions(text:string, code:string) {
  if (!code) return false;
  const escaped = code.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
  return new RegExp("(^|[^a-z0-9])"+escaped+"($|[^a-z0-9])","i").test(text);
}

export function registerReceipts(app:FastifyInstance,db:Db) {
  const root="/v1/tenants/:tenantId/receipts";
  app.get<{Params:Params}>(root+"/instructions",async(req,reply)=>{
    if (!requireDispatcher(req.auth)) return reply.code(403).send({error:"forbidden"});
    const [row]=await db.execute(sql`select instructions from receipt_directions where tenant_id=${req.params.tenantId}`);
    return row??{instructions:""};
  });
  app.get<{Params:Params}>(root,async(req,reply)=>{
    const auth=req.auth, t=req.params.tenantId;
    if (!auth || !requireDispatcher(auth) || !requirePermission(auth,"billing.finalize",requireDispatcher))
      return reply.code(403).send({error:"forbidden"});
    reply.header("Cache-Control","no-store");
    const invoices=await db.execute<{id:string; number:string; balance:number; customer:string; owner:string}>(sql`
      select i.id, coalesce(i.number,i.legacy_invoice_ref,left(i.id::text,8)) as number,
        c.name customer,c.id owner,
        (coalesce((select sum(amount_cents) from invoice_lines where tenant_id=${t} and invoice_id=i.id),0)
         -i.opening_paid_cents-coalesce((select sum(amount_cents) from payments where tenant_id=${t}
            and invoice_id=i.id and status='succeeded'),0))::int balance
      from invoices i join customers c on c.id=i.customer_id and c.tenant_id=i.tenant_id
      where i.tenant_id=${t} and i.status in ('issued','partially_paid') and upper(i.currency)='USD'
      order by i.created_at desc`);
    const receipts=await db.execute(sql`select r.id,reference,received::text,amount,memo,source,state,r.method,payer,reason,
      posted_by,posted_at,reversed_by,reversed_at,evidence,
      (select json_agg(json_build_object('id',p.invoice_id,'cents',p.amount_cents,'number',
        coalesce(i.number,i.legacy_invoice_ref,left(i.id::text,8)))) from payments p
        join invoices i on i.id=p.invoice_id and i.tenant_id=p.tenant_id where p.tenant_id=${t} and p.receipt_id=r.id) allocations
      from bank_receipts r where r.tenant_id=${t} order by r.created_at desc`);
    const mail=requirePermission(auth,"records.review",requireDispatcher)
      ? await db.execute<{id:string;subject:string;sender:string;body:string}>(sql`select id,subject,sender_email sender,left(body,12000) body
        from mailbox_messages where tenant_id=${t} and duplicate_of_id is null and ${remittance} order by imported_at desc limit 100`) : [];
    const advice=mail.map(({id,subject,sender,body})=>({
      id,subject,sender,invoiceIds:invoices.filter(i=>mentions(subject+" "+body,i.number)).map(i=>i.id)
    })).filter(m=>m.invoiceIds.length);
    const [directions]=await db.execute(sql`select instructions from receipt_directions where tenant_id=${t}`);
    return {invoices,receipts,advice,admin:auth.role==="admin"&&requireAdmin(auth),instructions:directions?.instructions??""};
  });

  for (const action of ["instructions","import","post","reverse"]) {
    app.post<{Params:Params;Body:Body}>(root+"/"+action,{bodyLimit:1200000},async(req,reply)=>{
      const auth=req.auth,t=req.params.tenantId,b=req.body??{};
      if (!auth || !requireDispatcher(auth) || !requirePermission(auth,"billing.finalize",requireDispatcher) ||
          (["instructions","reverse"].includes(action) && (auth.role!=="admin"||!requireAdmin(auth)))) {
        if(auth) await recordTimeline(db,{tenantId:t,aggregateId:t,aggregateType:"tenant",actorSubject:auth.clerkUserId,eventType:"receipt_access_denied",payload:{action}});
        return reply.code(403).send({error:"forbidden"});
      }
      const actor=auth.clerkUserId;
      if(action==="instructions"){
        const value=b.instructions;
        if(typeof value!=="string" || value.length>1000 || value.includes("\0") || /\d{8,}/.test(value))
          return reply.code(400).send({error:"Use public instructions only. Share banking details separately."});
        await db.transaction(async tx=>{
          await tx.execute(sql`insert into receipt_directions(tenant_id,instructions) values(${t},${value.trim()})
            on conflict(tenant_id) do update set instructions=excluded.instructions`);
          await recordTimeline(tx,{tenantId:t,aggregateType:"tenant",aggregateId:t,eventType:"receipt_directions_updated",actorSubject:actor});
        });
        return {saved:true};
      }
      if(action==="import"){
        const source=b.source;
        if(!clean(source)||!clean(b.file,1000000))return reply.code(400).send({error:"Provide an account alias and a statement up to 1 MB."});
        let parsed;
        try { parsed=statement(b.file); }
        catch(err){return reply.code(400).send({error:(err as Error).message});}
        return db.transaction(async tx=>{
          let imported=0,duplicates=0;
          await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"import:"+t},0))`);
          for(const d of parsed.deposits){
            if(await referenceUsed(tx,t,d.reference)){
              const [existing]=await tx.execute(sql`select amount,received::text,source from bank_receipts
                where tenant_id=${t} and lower(btrim(reference))=lower(btrim(${d.reference}))`);
              if (existing && (existing.amount!==d.amount || existing.received!==d.received || existing.source!==source.trim())) {
                throw Object.assign(new Error("Existing reference conflicts with statement. Check date, amount and bank alias."),{statusCode:409});
              }
              duplicates++;
              continue;
            }
            await addReceipt(tx,t,actor,source.trim(),d);
            imported++;
          }
          return {imported,duplicates,skipped:parsed.skipped};
        });
      }
      const reverse=action==="reverse";
      const conflict=(error:string)=>{reply.code(409);return {error};};
      return db.transaction(async tx=>{
        let receipt:Receipt|undefined;
        if (b.evidence != null && typeof b.evidence !== "string") return conflict("Invalid email reference.");
        if(b.id!==undefined){
          if(!uuid(b.id))return conflict("Invalid receipt.");
          [receipt]=await tx.execute<Receipt>(sql`select * from bank_receipts where tenant_id=${t} and id=${b.id} for update`);
          if(!receipt)return conflict("Receipt unavailable.");
        }
        let allocations:Allocation[];
        if(reverse){
          if(!receipt || receipt.state!=="posted" || !clean(b.reason,500))return conflict("Select a posted receipt and supply the reason.");
          allocations=await tx.execute<Allocation>(sql`select invoice_id as "invoiceId",amount_cents cents from payments
            where tenant_id=${t} and receipt_id=${receipt.id} and status='succeeded'`);
        }else{
          if(receipt && receipt.state!=="pending")return conflict("Deposit already processed.");
          if(b.verified!==true || !clean(b.payer) || !clean(b.method) || !["cash","ach","wire","check"].includes(b.method)
            || (receipt && b.method==="cash") || !Array.isArray(b.allocations))return conflict("Verify receipt, method, payer and allocations.");
          if(!receipt){
            if(!clean(b.reference)||!clean(b.source)||!clean(b.received)||!validDay(b.received)||!money(b.amount))
              return conflict("Enter a unique reference, source, valid date and positive USD amount.");
            if(await referenceUsed(tx,t,b.reference.trim()))return conflict("Duplicate reference. Review the existing receipt.");
          }
          allocations=b.allocations;
        }
        if(!allocations.length||allocations.length>200||allocations.some(a=>!uuid(a?.invoiceId)||!money(a.cents))||
          new Set(allocations.map(a=>a.invoiceId.toLowerCase())).size!==allocations.length||
          allocations.reduce((s,a)=>s+a.cents,0)!==(receipt?.amount??b.amount))
          return conflict("Allocate the exact receipt total across distinct invoices.");
        const connection=tx as unknown as Db;
        let owner="";
        for(const a of allocations.sort((a,b)=>a.invoiceId.toLowerCase().localeCompare(b.invoiceId.toLowerCase()))){
          const [i]=await tx.execute<{customer_id:string;status:string}>(sql`select customer_id,status from invoices where tenant_id=${t} and id=${a.invoiceId} and upper(currency)='USD' for update`);
          if(!i || (owner&&owner!==i.customer_id) || !(reverse?["paid","partially_paid"]:["issued","partially_paid"]).includes(i.status))
            return conflict("Use eligible invoices from one customer.");
          owner=i.customer_id;
          const [held]=await tx.execute(sql`select 1 from payment_attempts where tenant_id=${t} and invoice_id=${a.invoiceId}
            and status not in ('succeeded','failed','reversed','canceled') limit 1`);
          if(held||await orphanSettlementForInvoice(connection,t,a.invoiceId))return conflict("Resolve outstanding settlements first.");
          if(!reverse && a.cents>await invoiceTotalCents(connection,t,a.invoiceId)-await invoicePaidCents(connection,t,a.invoiceId))
            return conflict("Allocation exceeds the current balance. Review the deposit.");
        }
        if(!reverse && b.evidence){
          if(!uuid(b.evidence)||!requirePermission(auth,"records.review",requireDispatcher))return conflict("Evidence unavailable.");
          const [mail]=await tx.execute<{content:string}>(sql`select subject || ' ' || body content from mailbox_messages
            where tenant_id=${t} and id=${b.evidence} and duplicate_of_id is null and ${remittance}`);
          const labels=await tx.execute<{label:string}>(sql`select coalesce(number,legacy_invoice_ref,left(id::text,8)) label from invoices
            where tenant_id=${t} and id in (${sql.join(allocations.map(a=>sql`${a.invoiceId}`),sql`,`)})`);
          if(!mail||!labels.every(l=>mentions(mail.content,l.label)))return conflict("Email must reference every allocated invoice.");
        }
        if(!receipt)receipt=await addReceipt(tx,t,actor,String(b.source).trim(),{
          reference:String(b.reference).trim(),received:String(b.received),amount:Number(b.amount),memo:""
        });
        const id=receipt.id;
        if(reverse){
          await tx.execute(sql`update bank_receipts set state='reversed',reversed_by=${actor},reversed_at=now(),reason=${b.reason} where tenant_id=${t} and id=${id}`);
          await tx.execute(sql`update payment_attempts set status='reversed' where tenant_id=${t} and payment_id in
            (select id from payments where tenant_id=${t} and receipt_id=${id})`);
          await tx.execute(sql`update payments set status='reversed' where tenant_id=${t} and receipt_id=${id}`);
        }else{
          await tx.execute(sql`update bank_receipts set state='posted',method=${b.method},payer=${b.payer},posted_by=${actor},
            posted_at=now(),evidence=${b.evidence||null} where tenant_id=${t} and id=${id}`);
        }
        for(const {invoiceId,cents} of allocations){
          if(!reverse){
            const [payment]=await tx.insert(payments).values({tenantId:t,invoiceId,amountCents:cents,method:String(b.method),status:"succeeded",receiptId:id}).returning();
            await tx.insert(paymentAttempts).values({tenantId:t,invoiceId,paymentId:payment!.id,amountCents:cents,status:"succeeded",receiptReference:receipt.reference});
          }
          await refreshInvoicePaymentStatus(connection,t,invoiceId,actor);
          await recordTimeline(tx,{tenantId:t,aggregateType:"customer",aggregateId:owner,actorSubject:actor,
            eventType:reverse?"receipt_reversed":"receipt_posted",payload:{id,invoiceId,cents,reference:receipt.reference,method:reverse?receipt.method:b.method,reason:reverse?b.reason:undefined}});
        }
        return {id,state:reverse?"reversed":"posted"};
      });
    });
  }
}

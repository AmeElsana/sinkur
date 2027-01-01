import { describe,it,expect } from "vitest";
import { digestFile,extract } from "../../src/lib/email-digest.js";
const source={sourceName:"example.txt",subject:"Work order",sender:"",fingerprint:"x",text:"Work order: WO-123\nVendor: Demo Co\nStatus: In progress"};
describe("email digestion",()=>{
 it("keeps labeled document references when filenames also contain numbers",()=>{
   expect(extract({...source,subject:"historic-job-2026.txt"}).orderRef).toBe("WO-123");
   expect(extract({...source,subject:"historic-invoice-2026.txt",text:"Invoice: INV-021\nWork order: WO-123"}))
     .toMatchObject({invoiceRef:"INV-021",orderRef:"WO-123"});
 });
 it("extracts explicit work-order reference and status",()=>{
   expect(extract(source)).toMatchObject({kind:"work_order",orderRef:"WO-123",vendor:"Demo Co",progress:"in_progress",amountCents:null});
 });
 it("keeps amounts in cents and does not guess currency",()=>{
   expect(extract({...source,subject:"Receipt",text:"Receipt\nProject: WO-123\nTotal: CAD 1,234.56"})).toMatchObject({kind:"receipt",orderRef:"WO-123",amountCents:123456,currency:"CAD",progress:null});
   expect(extract({...source,subject:"Receipt",text:"Receipt\nTotal: 20.00"})).toMatchObject({amountCents:2000,currency:null});
 });
 it("does not infer a completion from arbitrary prose",()=>{
   expect(extract({...source,text:"Work order: WO-123\nWe hope to be completed tomorrow."}).progress).toBeNull();
 });
 it("parses MIME and inherits work-order reference for attachment",async()=>{
   const eml=["From: tech@example.invalid","To: office@example.invalid","Subject: Work order: WO-123","Date: Tue, 29 Dec 2026 14:00:00 -0500","MIME-Version: 1.0","Content-Type: multipart/mixed; boundary=demo","","--demo","Content-Type: text/plain","","Work order: WO-123\nStatus: Completed","--demo","Content-Type: text/plain; name=receipt.txt","Content-Disposition: attachment; filename=receipt.txt","","Receipt\nVendor: Supplier\nTotal: USD 42.50","--demo--"].join("\r\n");
   const docs=await digestFile("test.eml",Buffer.from(eml));expect(docs).toHaveLength(2);expect(docs[0]).toMatchObject({kind:"work_order",progress:"completed"});expect(docs[1]).toMatchObject({kind:"receipt",orderRef:"WO-123",amountCents:4250,currency:"USD"});
   expect((await digestFile("renamed.eml",Buffer.from(eml)))[0]!.fingerprint).toEqual(docs[0]!.fingerprint);
 });
 it("flags unsupported attachments",async()=>{expect((await digestFile("receipt.png",Buffer.from("invalid")))[0]!.warning).toMatch(/Unsupported/);});
});

describe("invoice extraction",()=>{
 it("extracts invoice total separately from prior payment and balance",()=>{
  const doc=extract({...source,subject:"Invoice: INV-55",text:"Invoice: INV-55\nWork order: WO-12\nInvoice date: 2025-12-02\nInvoice total: USD 750.00\nAmount paid: USD 150.00\nBalance due: USD 600.00"});
  expect(doc).toMatchObject({kind:"invoice",invoiceRef:"INV-55",orderRef:"WO-12",amountCents:75000,balanceDueCents:60000,currency:"USD"});
 });
 it("does not invent an unknown balance or confuse a receipt with an invoice",()=>{
  expect(extract({...source,subject:"Invoice: INV-123",text:"Invoice total: USD 50.00"}).balanceDueCents).toBeNull();
  expect(extract({...source,subject:"Receipt for Invoice: INV-123",text:"Receipt\nTotal: USD 12.00"}).kind).toBe("receipt");
 });
});

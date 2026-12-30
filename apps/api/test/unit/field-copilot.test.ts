import {describe,it,expect} from "vitest";
import {parseReport,invoicePreview} from "../../src/lib/field-copilot.js";
const source={submissionKey:"abc123456789",confirmed:true,notes:"Replaced filter",lines:[{kind:"part",description:"Filter",quantity:2,unitPriceCents:2500},{kind:"labor",description:"Install",quantity:1.5,unitPriceCents:8000}],photos:[]};
describe("field copilot",()=>{
 it("makes a deterministic preview using only explicitly supplied prices",()=>{
  const report=parseReport(source);
  expect(invoicePreview(report.lines)).toEqual({items:[{description:"Part: Filter (× 2)",amountCents:5000},{description:"Labor: Install (× 1.5)",amountCents:12000}],totalCents:17000});
 });
 it("requires factual confirmation, known prices, valid quantity and captioned real image format",()=>{
  expect(()=>parseReport({...source,confirmed:false})).toThrow();
  expect(()=>parseReport({...source,lines:[{...source.lines[0],unitPriceCents:undefined}]})).toThrow();
  expect(()=>parseReport({...source,lines:[{...source.lines[0],quantity:1.123}]})).toThrow();
  expect(()=>parseReport({...source,photos:[{mime:"image/jpeg",data:Buffer.from("<script>").toString("base64"),caption:"x"}]})).toThrow();
  expect(()=>parseReport({...source,photos:[{mime:"image/svg+xml",data:"aGVsbG8=",caption:"x"}]})).toThrow();
 });
});

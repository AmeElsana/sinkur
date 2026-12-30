import {describe,it,expect} from "vitest";
import {invoiceRecoveryState,estimateRecoveryState,isDateOnly} from "../../src/lib/revenue-recovery.js";
describe("revenue recovery",()=>{
 it("counts prior paid and actual payments once, never invents due dates",()=>{
  expect(invoiceRecoveryState(10000,2500,1500,null,false,"2026-12-28")).toEqual({balanceCents:6000,state:"due_date_unknown"});
  expect(invoiceRecoveryState(10000,2500,1500,"2026-12-27",true,"2026-12-28").state).toBe("overdue");
  expect(invoiceRecoveryState(10000,2500,1500,"2026-12-28",true,"2026-12-28").state).toBe("outstanding");
  expect(invoiceRecoveryState(10000,10000,500,null,false,"2026-12-28").balanceCents).toBe(0);
  expect(isDateOnly("2026-02-30")).toBe(false);expect(isDateOnly("2026-02-28")).toBe(true);
 });
 it("uses actual send/followup date, not estimate creation",()=>{
  const now=new Date("2026-12-28T00:00:00Z");
  expect(estimateRecoveryState(null,null,now,7).state).toBe("sent_date_unknown");
  expect(estimateRecoveryState(new Date("2026-12-21"),null,now,7).state).toBe("follow_up_due");
  expect(estimateRecoveryState(new Date("2026-12-21"),new Date("2026-12-27"),now,7).state).toBe("recent");
 });
});

import {describe,it,expect} from "vitest";
import {rankDispatch,type RankInput} from "../../src/lib/dispatch-ranking.js";
const fixture:RankInput={
 jobId:"target",start:new Date("2027-01-10T15:00:00Z"),durationMinutes:90,requirement:{requiredSkills:["HVAC"],urgency:"urgent",durationMinutes:90},city:"Fairfax",postal:"22030",
 technicians:["one","two","three"],profiles:[
 {technicianClerkUserId:"one",displayName:"A",skills:["hvac"],servicePostals:["22030"],serviceCities:[],dispatchable:true},
 {technicianClerkUserId:"two",displayName:"B",skills:["electrical"],servicePostals:[],serviceCities:["Fairfax"],dispatchable:true},
 {technicianClerkUserId:"three",displayName:"C",skills:["HVAC"],servicePostals:["22030"],serviceCities:[],dispatchable:false}
 ],assignments:[]
};
describe("dispatch ranking",()=>{
 it("prefers verified skills and territory and excludes unavailable technicians",()=>{
  const rankings=rankDispatch(fixture);expect(rankings[0]?.technicianClerkUserId).toBe("one");
  expect(rankings[1]?.unknown).toContain("Some required skills are not verified");
  expect(rankings[2]?.eligible).toBe(false);
 });
 it("moves a known overlapping technician below selectable alternatives",()=>{
  const ranks=rankDispatch({...fixture,assignments:[{jobId:"other",technicianClerkUserId:"one",scheduledAt:new Date("2027-01-10T14:30:00Z"),durationMinutes:60,status:"scheduled"}]});
  expect(ranks[0]?.technicianClerkUserId).toBe("two");expect(ranks.find(r=>r.technicianClerkUserId==="one")?.conflicts).toBe(1);
 });
 it("warns about unknown durations and avoids fake travel or availability",()=>{
  const ranks=rankDispatch({...fixture,profiles:[],assignments:[{jobId:"earlier",technicianClerkUserId:"one",scheduledAt:new Date("2027-01-10T12:00:00Z"),durationMinutes:null,status:"scheduled"}]});
  expect(ranks.find(r=>r.technicianClerkUserId==="one")?.unknown).toContain("An earlier active assignment has no expected duration");
  expect(ranks[0]?.unknown).toContain("Technician skills not entered");
 });
 it("ignores terminal assignments and the target job",()=>{
  const ranks=rankDispatch({...fixture,assignments:[
    {jobId:"target",technicianClerkUserId:"one",scheduledAt:fixture.start,durationMinutes:90,status:"scheduled"},
    {jobId:"completed",technicianClerkUserId:"one",scheduledAt:fixture.start,durationMinutes:90,status:"completed"}
  ]});
  expect(ranks[0]?.eligible).toBe(true);expect(ranks[0]?.conflicts).toEqual(0);
 });
});

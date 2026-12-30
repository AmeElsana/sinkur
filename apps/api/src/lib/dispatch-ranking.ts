export type Profile = {technicianClerkUserId:string;displayName:string;skills:string[];servicePostals:string[];serviceCities:string[];dispatchable:boolean};
export type Requirement = {requiredSkills:string[];urgency:string;durationMinutes:number|null};
export type Assignment={jobId:string;technicianClerkUserId:string;scheduledAt:Date|null;durationMinutes:number|null;status:string};
export type RankInput={jobId:string;start:Date;durationMinutes:number;requirement:Requirement|null;city:string|null;postal:string|null;technicians:string[];profiles:Profile[];assignments:Assignment[]};
const normalize=(s:string)=>s.trim().toLowerCase();
const same=(a:string|null,b:string[])=>a!==null&&b.some(x=>normalize(x)===normalize(a));
export function rankDispatch(input:RankInput) {
  const start=input.start.getTime(), end=start+input.durationMinutes*60_000;
  const urgency=input.requirement?.urgency??"normal";
  const availabilityWeight=urgency==="urgent"?60:urgency==="priority"?50:40;
  return input.technicians.map(id=>{
    const profile=input.profiles.find(p=>p.technicianClerkUserId===id);
    const reasons:string[]=[];
    let score=0;
    const unknown:string[]=[];
    const required=input.requirement?.requiredSkills??[];
    if(!required.length)unknown.push("Job skill requirements not entered");
    else if(!profile?.skills.length)unknown.push("Technician skills not entered");
    else{
      const matched=required.filter(s=>same(s,profile.skills));
      score+=Math.round(45*matched.length/required.length);
      reasons.push(`Skills matched: ${matched.length}/${required.length} (${matched.join(", ")||"none"})`);
      if(matched.length!==required.length)unknown.push("Some required skills are not verified");
    }
    if(!input.postal&&!input.city)unknown.push("Job property location is missing");
    else if(!profile?.servicePostals.length&&!profile?.serviceCities.length)unknown.push("Service territory not entered");
    else if(same(input.postal,profile.servicePostals)){score+=25;reasons.push("Exact service postal-code match");}
    else if(same(input.city,profile.serviceCities)){score+=15;reasons.push("Exact service city match (not a travel-time estimate)");}
    else unknown.push("No recorded territory match");
    let conflicts=0;
    for(const a of input.assignments.filter(x=>x.jobId!==input.jobId&&x.technicianClerkUserId===id&&!["completed","canceled"].includes(x.status))){
      if(!a.scheduledAt){unknown.push("An active assignment has no visit time");continue;}
      const time=a.scheduledAt.getTime();
      if(a.durationMinutes===null){
        if(time>=start&&time<end)conflicts++;
        else if(time<start)unknown.push("An earlier active assignment has no expected duration");
      }else if(time<end&&time+a.durationMinutes*60_000>start)conflicts++;
      else if((a.status==="en_route"||a.status==="on_site"||a.status==="on_hold")&&time<start)unknown.push("A prior visit is still active; actual finish not recorded");
    }
    if(conflicts)reasons.push(`${conflicts} known assignment conflict(s)`);
    else{score+=Math.round(availabilityWeight*(unknown.some(x=>x.includes("assignment")||x.includes("visit is"))?0.25:1));reasons.push("No confirmed overlap in recorded assignments");}
    if(!profile)unknown.push("Technician profile not entered");
    const eligible=profile?.dispatchable!==false&&!conflicts;
    if(profile?.dispatchable===false)reasons.push("Technician marked unavailable by dispatcher");
    return {technicianClerkUserId:id,displayName:profile?.displayName??id,score,eligible,reasons,unknown:[...new Set(unknown)],conflicts,urgency};
  }).sort((a,b)=>Number(b.eligible)-Number(a.eligible)||b.score-a.score||a.displayName.localeCompare(b.displayName));
}

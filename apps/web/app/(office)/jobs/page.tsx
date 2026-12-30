import Link from "next/link";
import { apiGet } from "@/lib/server-api";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { CursorPager } from "@/components/cursor-pager";
import { shortId } from "@/lib/display";
export const dynamic="force-dynamic";
type RecordRow={id:string;status:string;customerId:string;legacyWorkOrderRef:string|null;legacyServiceDate:string|null;legacyHistorical:boolean;legacyDescription:string|null};
const statuses=["","unscheduled","scheduled","en_route","on_site","on_hold","completed","canceled"];
export default async function JobsPage({searchParams}:{searchParams:Promise<{status?:string;cursor?:string}>}){
 const {status,cursor}=await searchParams,tenant=process.env.DEV_TENANT_ID;
 const qs=new URLSearchParams({limit:"25"});if(status)qs.set("status",status);if(cursor)qs.set("cursor",cursor);
 const data=tenant?await apiGet<{items:RecordRow[];nextCursor?:string|null}>(`/v1/tenants/${tenant}/jobs?${qs}`).catch(()=>null):null;
 return <><PageHeader title="Jobs" lead="All active and historical jobs; imported work orders retain their original reference."/><Link className="btn" href="/setup?import=clients">Import job history</Link><div className="btn-group" style={{margin:"var(--space-4) 0"}}>{statuses.map(s=><Link key={s||"all"} className={"btn "+((status??"")===s?"btn-primary":"btn-secondary")} href={s?"/jobs?status="+s:"/jobs"}>{s?s.replaceAll("_"," "):"All"}</Link>)}</div>{!data?<p className="alert alert--error">Job history unavailable.</p>:<><table className="data-table"><thead><tr><th>Work order / job</th><th>Status</th><th>Service date</th><th>Customer</th></tr></thead><tbody>{data.items.map(j=><tr key={j.id}><td><Link href={"/jobs/"+j.id}>{j.legacyWorkOrderRef??shortId(j.id)}</Link>{j.legacyDescription&&<small style={{display:"block"}}>{j.legacyDescription}</small>}</td><td><StatusBadge status={j.status}/></td><td>{j.legacyServiceDate?.slice(0,10)??"—"}</td><td><Link href={"/customers/"+j.customerId}>{shortId(j.customerId)}</Link></td></tr>)}</tbody></table>{!data.items.length&&<p className="alert alert--muted">No jobs for this filter.</p>}<CursorPager basePath="/jobs" searchParams={{status}} nextCursor={data.nextCursor}/></>}</>;
}

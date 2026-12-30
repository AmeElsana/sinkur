import {apiGet} from "@/lib/server-api";
import {PageHeader} from "@/components/page-header";
import {DispatchWorkspace,type DispatchData} from "./workspace";
export const dynamic="force-dynamic";
export default async function DispatchAssistantPage(){
 const tenant=process.env.DEV_TENANT_ID;
 const data=tenant?await apiGet<DispatchData>(`/v1/tenants/${tenant}/dispatch-assistant`).catch(()=>null):null;
 return <><PageHeader title="Intelligent dispatch" lead="Rank your real technicians by recorded expertise, territory and visit availability. You decide before any scheduling changes."/>
 {data?<DispatchWorkspace data={data}/>:<p className="alert alert--error">Dispatch assistant unavailable. Verify the tenant and API are running.</p>}</>;
}

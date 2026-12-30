import { apiGet } from "@/lib/server-api";
import { Profitability,type Report } from "./report";
export const dynamic="force-dynamic";
export default async function Page(){
 const tenant=process.env.DEV_TENANT_ID;
 const data=tenant?await apiGet<Report>(`/v1/tenants/${tenant}/profitability`).catch(()=>null):null;
 return <Profitability data={data}/>;
}

"use server";
import { apiPost, ApiClientError } from "@/lib/api-mutate";
import { apiGet } from "@/lib/server-api";

export type Notice = {event:string;body:string;recipient:string;attempts:number};
export async function decide(id:string,action:string,body:Record<string,unknown>): Promise<{message:string;link?:string;notices?:Notice[]}> {
  if (process.env.SINKUR_VISIT_PREVIEW!=="1" || process.env.SINKUR_LAN==="1" || !process.env.DEV_TENANT_ID ||
      !/^[a-f0-9-]{36}$/.test(id) || !["confirm","decline","cancel","accept-change","decline-change","reschedule","issue-access","revoke-access","retry-delivery","delivery-preview"].includes(action))
    return {message:"Unavailable."};
  const path = "/v1/tenants/"+process.env.DEV_TENANT_ID+"/booking-requests/"+id+"/"+action;
  try {
    if (action==="delivery-preview") {
      const {items} = await apiGet<{items:Notice[]}>(path);
      return {message:"Local previews only. No email sent.",notices:items};
    }
    const {secret} = await apiPost<{secret?:string}>(path,body);
    const port = new URL(process.env.API_URL ?? "http://127.0.0.1:3001").port;
    if (secret) return {message:"Copy this 24-hour link now. Earlier links are invalid.",link:"http://127.0.0.1:"+port+"/visit#booking="+secret};
    return {message:"Saved. No email was sent."};
  } catch (e) {
    return {message:e instanceof ApiClientError ? e.message : "Couldn’t verify the change. Refresh before retrying."};
  }
}

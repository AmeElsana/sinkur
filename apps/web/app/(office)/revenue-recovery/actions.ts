"use server";
import { apiPatch, apiPost } from "@/lib/api-mutate";
import { revalidatePath } from "next/cache";
const base=()=>"/v1/tenants/"+process.env.DEV_TENANT_ID+"/revenue-recovery";
export async function saveDueDate(invoiceId:string,form:FormData){
 const raw=String(form.get("dueDate")??"").trim();
 await apiPatch(base()+"/invoices/"+encodeURIComponent(invoiceId)+"/due-date",{dueDate:raw||null});
 revalidatePath("/revenue-recovery");
}
export async function recordFollowUp(estimateId:string,form:FormData){
 if(form.get("confirm")!=="on")return;
 await apiPost(base()+"/estimates/"+encodeURIComponent(estimateId)+"/follow-up",{followedUp:true});
 revalidatePath("/revenue-recovery");
}

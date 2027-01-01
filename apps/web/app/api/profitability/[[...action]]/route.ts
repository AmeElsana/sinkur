import { apiHeaders } from "@/lib/api-mutate";
const base=process.env.API_URL??"http://127.0.0.1:3001";
type Context={params:Promise<{action?:string[]}>};
async function forward(request:Request,ctx:Context){
 const {action=[]}=await ctx.params,tenant=process.env.DEV_TENANT_ID;
 if(!tenant)return Response.json({error:"tenant_not_configured"},{status:503});
 if(!(request.method==="POST"&&action.length===1&&["costs","coverage"].includes(action[0]!)||request.method==="PATCH"&&action.length===2&&action[0]==="costs"&&/^[0-9a-f-]{36}$/i.test(action[1]!)))return Response.json({error:"not_found"},{status:404});
 const origin=request.headers.get("origin");if(origin&&new URL(origin).host!==request.headers.get("host"))return Response.json({error:"origin_mismatch"},{status:403});
 try{const body=await request.text();if(Buffer.byteLength(body)>32768)return Response.json({error:"too_large"},{status:413});const res=await fetch(`${base}/v1/tenants/${tenant}/profitability/${action.join("/")}`,{method:request.method,body,headers:(await apiHeaders()),cache:"no-store"});return new Response(await res.text(),{status:res.status,headers:{"content-type":"application/json"}});}catch{return Response.json({error:"api_unavailable"},{status:502});}
}
export const POST=forward;export const PATCH=forward;

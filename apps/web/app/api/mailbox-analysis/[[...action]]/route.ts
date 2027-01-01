import { apiHeaders } from "@/lib/api-mutate";
const base=process.env.API_URL??"http://127.0.0.1:3001";
type Context={params:Promise<{action?:string[]}>};
async function forward(request:Request,ctx:Context){
 const {action=[]}=await ctx.params;const tenant=process.env.DEV_TENANT_ID;
 if(!tenant)return Response.json({error:"tenant_not_configured"},{status:503});
 const post=request.method==="POST"&&((action.length===1&&["import","scan","publish"].includes(action[0]!))||(action.length===3&&action[0]==="scans"&&/^[0-9a-f-]{36}$/i.test(action[1]!)&&action[2]==="cancel"));
 const get=request.method==="GET"&&action.length===1&&action[0]==="status";
 if(!post&&!get)return Response.json({error:"not_found"},{status:404});
 if(post){const origin=request.headers.get("origin");try{if(origin&&new URL(origin).host!==request.headers.get("host"))return Response.json({error:"origin_mismatch"},{status:403});}catch{return Response.json({error:"origin_mismatch"},{status:403});}}
 try{
  const body=post?await request.text():undefined;
  if(body&&Buffer.byteLength(body)>32*1024*1024)return Response.json({error:"too_large"},{status:413});
  const query=get?new URLSearchParams({account:new URL(request.url).searchParams.get("account")??""}).toString():"";
  const res=await fetch(`${base}/v1/tenants/${tenant}/mailbox-analysis/${action.join("/")}${query?"?"+query:""}`,{method:request.method,headers:(await apiHeaders("admin")),body:post?body||"{}":undefined,cache:"no-store"});
  return new Response(await res.text(),{status:res.status,headers:{"content-type":"application/json"}});
 }catch{return Response.json({error:"api_unavailable"},{status:502});}
}
export const GET=forward;
export const POST=forward;

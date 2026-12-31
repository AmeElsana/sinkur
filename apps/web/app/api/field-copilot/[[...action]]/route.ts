import { apiHeaders } from "@/lib/api-mutate";
const base=process.env.API_URL??"http://127.0.0.1:3001";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Context={params:Promise<{action?:string[]}>};
async function forward(request:Request,ctx:Context){
 const {action=[]}=await ctx.params;
 const tenant=process.env.DEV_TENANT_ID;
 if(!tenant)return Response.json({error:"Tenant unavailable"},{status:503});
 const role=new URL(request.url).searchParams.get("view")==="office"?"dispatcher":"technician";
 const read=request.method==="GET"&&action[0]==="jobs"&&(action.length===1||action.length===2&&uuid.test(action[1]!));
 const write=request.method==="POST"&&action[0]==="jobs"&&uuid.test(action[1]??"")&&action[2]==="reports"&&(action.length===3||action.length===5&&uuid.test(action[3]??"")&&action[4]==="draft-invoice"&&role==="dispatcher");
 if(!read&&!write)return Response.json({error:"Unsupported request"},{status:404});
 const origin=request.headers.get("origin");
 if(origin&&new URL(origin).host!==request.headers.get("host"))return Response.json({error:"origin_mismatch"},{status:403});
 try{
  const body=write?await request.text():undefined;
  if(body&&Buffer.byteLength(body)>7*1024*1024)return Response.json({error:"Report too large"},{status:413});
  const res=await fetch(`${base}/v1/tenants/${tenant}/field-copilot/${action.join("/")}`,{method:request.method,headers:(await apiHeaders(role)),body,cache:"no-store"});
  return new Response(await res.text(),{status:res.status,headers:{"content-type":"application/json","cache-control":"no-store"}});
 }catch{return Response.json({error:"API unavailable"},{status:502});}
}
export const GET=forward;
export const POST=forward;

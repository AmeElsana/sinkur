import {apiHeaders} from "@/lib/api-mutate";
export async function POST(request:Request,{params}:{params:Promise<{action:string}>}){
 const {action}=await params,tenant=process.env.DEV_TENANT_ID;
 if(!tenant)return Response.json({error:"tenant_not_configured"},{status:503});
 if(!["profile","requirements","recommend","confirm","technicians"].includes(action))return Response.json({error:"not_found"},{status:404});
 const origin=request.headers.get("origin");
 if(origin&&new URL(origin).host!==request.headers.get("host"))return Response.json({error:"origin_mismatch"},{status:403});
 try{
  const body=await request.text();
  if(Buffer.byteLength(body)>64*1024)return Response.json({error:"request_too_large"},{status:413});
  const res=await fetch(`${process.env.API_URL??"http://127.0.0.1:3001"}/v1/tenants/${tenant}/dispatch-assistant/${action}`,{method:"POST",headers:(await apiHeaders()),body,cache:"no-store"});
  return new Response(await res.text(),{status:res.status,headers:{"content-type":"application/json"}});
 }catch{return Response.json({error:"api_unavailable"},{status:502});}
}

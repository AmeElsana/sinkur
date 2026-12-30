// MBOX is an archive of RFC 822 messages separated by unescaped envelope "From " lines.
// Parse in bounded chunks and retain original bytes rather than decoding binary MIME parts.
const MAX=4*1024*1024;
const ascii=new TextDecoder("utf-8");
const envelope=(line:Uint8Array)=>/^From \S+\s+(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/.test(ascii.decode(line.subarray(0,200)));
function join(parts:Uint8Array[],size:number){const out=new Uint8Array(size);let offset=0;for(const p of parts){out.set(p,offset);offset+=p.length;}return out;}
export async function* streamMbox(file:Blob):AsyncGenerator<Uint8Array|null>{
 const reader=file.stream().getReader();let carry=new Uint8Array(0),parts:Uint8Array[]=[],length=0,started=false,oversized=false,discardLine=false;
 function take(line:Uint8Array):Uint8Array|null|undefined{
  if(envelope(line)){
   const previous=started?(oversized?null:join(parts,length)):undefined;
   started=true;parts=[];length=0;oversized=false;return previous;
  }
  if(!started)return undefined;
  if(!oversized){
   if(/^>+From /.test(ascii.decode(line.subarray(0,100))))line=line.subarray(1);
   length+=line.length;if(length>MAX){oversized=true;parts=[];}else parts.push(line.slice());
  }
  return undefined;
 }
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   let bytes=value;
   if(discardLine){const nl=bytes.indexOf(10);if(nl<0)continue;bytes=bytes.subarray(nl+1);discardLine=false;}
   const combined=new Uint8Array(carry.length+bytes.length);combined.set(carry);combined.set(bytes,carry.length);
   let offset=0;for(let i=0;i<combined.length;i++)if(combined[i]===10){const previous=take(combined.subarray(offset,i+1));if(previous!==undefined)yield previous;offset=i+1;}
   carry=combined.slice(offset);
   if(carry.length>MAX){oversized=true;parts=[];carry=new Uint8Array(0);discardLine=true;}
  }
  if(carry.length){const previous=take(carry);if(previous!==undefined)yield previous;}
  if(!started)throw new Error("No MBOX message boundaries found. Export the mailbox as standard MBOX or use .eml files.");
  yield oversized?null:join(parts,length);
 }finally{reader.releaseLock();}
}
export const maxMailMessage=MAX;
export function encodeMail(bytes:Uint8Array){let s="";for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));return btoa(s);}

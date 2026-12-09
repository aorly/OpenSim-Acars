export interface AiracAirport {
  icao: string;
  name: string;
  lat: number;
  lon: number;
  elev_ft: number;
}

export interface LocalAiracPack {
  cycle: string;
  generated_at: string;
  source: string;
  airports: AiracAirport[];
}

const key=(base:string)=>'opensim_airac_v2:'+new URL(base).origin;
const compressedLimit=16*1024*1024,expandedLimit=48*1024*1024;
export function loadCachedAiracPack(base:string):LocalAiracPack|null {
  try{return JSON.parse(localStorage.getItem(key(base))||'null')?.pack??null;}catch{return null;}
}
async function bounded(stream:ReadableStream<Uint8Array>,limit:number){
  const reader=stream.getReader(), chunks:ArrayBuffer[]=[];
  let size=0;
  try{
    for(;;){
      const {done,value}=await reader.read();if(done)break;
      size+=value.length;
      if(size>limit){await reader.cancel();throw Error('AIRAC pack too large');}
      chunks.push(new Uint8Array(value).buffer);
    }
    return new Blob(chunks);
  }finally{reader.releaseLock();}
}
export async function syncAiracPackIfNeeded(cycle:string,packUrl:string|null,apiKey:string,base:string,hash:string|null,expectedSize:number){
  const cached=loadCachedAiracPack(base);
  if(!packUrl)return cached;
  try{
    const origin=new URL(base).origin,url=new URL(packUrl,origin);
    const digest=(hash||'').replace(/^sha256:/i,'').toLowerCase();
    if(url.protocol!=='https:' || url.username || url.password || (digest && !/^[0-9a-f]{64}$/.test(digest)))return cached;
    const internal=url.origin===origin;
    if(!internal && !digest)return cached;
    if(cached?.cycle===cycle && digest && JSON.parse(localStorage.getItem(key(base))||'null')?.digest===digest)return cached;
    if(expectedSize>compressedLimit)return cached;
    const response=await fetch(url,{headers:internal?{'X-API-Key':apiKey}:{},redirect:'error',credentials:'omit',signal:AbortSignal.timeout(20000)});
    if(!response.ok || !response.body)return cached;
    const bytes=await bounded(response.body,compressedLimit);
    if(expectedSize>0 && bytes.size!==expectedSize)return cached;
    if(digest){
      const actual=new Uint8Array(await crypto.subtle.digest('SHA-256',await bytes.arrayBuffer()));
      if(Array.from(actual,b=>b.toString(16).padStart(2,'0')).join('')!==digest)return cached;
    }
    const magic=new Uint8Array(await bytes.slice(0,2).arrayBuffer());
    const decoded=magic[0]===31 && magic[1]===139?await bounded(bytes.stream().pipeThrough(new DecompressionStream('gzip')),expandedLimit):bytes;
    const pack:LocalAiracPack=JSON.parse(await decoded.text());
    if(pack.cycle!==cycle || !Array.isArray(pack.airports) || pack.airports.length>150000 || !pack.airports.every(a=>a && typeof a.icao==='string' && a.icao.length<=8 && Number.isFinite(a.lat) && Number.isFinite(a.lon) && Math.abs(a.lat)<=90 && Math.abs(a.lon)<=180))return cached;
    try{localStorage.setItem(key(base),JSON.stringify({digest,pack}));}catch{/* Still usable for this session. */}
    return pack;
  }catch{return cached;}
}

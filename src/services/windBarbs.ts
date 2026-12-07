export const windLevels = [
  {value:0,label:"Surface · 10 m AGL"}, {value:850,label:"850 hPa · ~5,000 ft"},
  {value:700,label:"700 hPa · ~10,000 ft"}, {value:500,label:"500 hPa · ~18,000 ft"},
  {value:300,label:"300 hPa · ~30,000 ft"}, {value:250,label:"250 hPa · ~34,000 ft"},
  {value:200,label:"200 hPa · ~39,000 ft"},
];
export interface WindPoint {longitude:number;latitude:number;speed:number;direction:number}
export interface WindField {level:number;points:WindPoint[];valid:number;retrieved:string;missing:number}
export function windGrid(west:number,south:number,east:number,north:number):[number,number][] {
  if(![west,south,east,north].every(Number.isFinite)||north<=south)throw new Error("Invalid map area.");
  while(east<west)east+=360;
  east=Math.min(east,west+360);south=Math.max(-85,south);north=Math.min(85,north);
  return Array.from({length:25},(_,i)=>{
    const lon=west+(east-west)*(i%5+.5)/5,lat=south+(north-south)*(Math.floor(i/5)+.5)/5;
    return [Math.round((((lon+180)%360+360)%360-180)*1000)/1000,Math.round(lat*1000)/1000];
  });
}
export function barbParts(speed:number) {
  const rounded=Math.round(Math.max(0,Math.min(300,speed))/5)*5;
  return {calm:rounded===0,flags:Math.floor(rounded/50),full:Math.floor(rounded%50/10),half:rounded%10===5};
}
/** Shaft points toward the direction the wind comes FROM, not its travel direction. */
export function windBarbSvg(speed:number,southern=false):string {
  const {calm,flags,full,half}=barbParts(speed);
  if(calm)return '<svg viewBox="0 0 44 48" aria-hidden="true"><circle cx="22" cy="30" r="4" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
  const sign=southern?-1:1,step=Math.min(5,34/(flags*2+full+Number(half)));let y=4,shapes='<path d="M22 43V4" fill="none" stroke="currentColor" stroke-width="2"/>';
  for(let i=0;i<flags;i++){shapes+=`<path d="M22 ${y}L${22+sign*13} ${y+step}L22 ${y+step*2}Z" fill="currentColor"/>`;y+=step*2;}
  for(let i=0;i<full;i++){shapes+=`<path d="M22 ${y}l${sign*13} 6" stroke="currentColor" stroke-width="2"/>`;y+=step;}
  if(half){if(!flags&&!full)y+=step;shapes+=`<path d="M22 ${y}l${sign*7} 3" stroke="currentColor" stroke-width="2"/>`;}
  return `<svg viewBox="0 0 44 48" aria-hidden="true">${shapes}</svg>`;
}
const cache=new Map<string,{time:number;value:Promise<WindField>}>();
export function fetchWindField(grid:[number,number][],level:number,valid:number):Promise<WindField> {
  if(!windLevels.some(l=>l.value===level)||grid.length!==25||!grid.every(p=>p.length===2&&Number.isFinite(p[0])&&Math.abs(p[0])<=180&&Number.isFinite(p[1])&&Math.abs(p[1])<=85)||!Number.isFinite(valid))return Promise.reject(new Error("Unsupported wind request."));
  const suffix=level?`${level}hPa`:'10m',speedKey=`wind_speed_${suffix}`,directionKey=`wind_direction_${suffix}`;
  const params=new URLSearchParams({latitude:grid.map(p=>p[1]).join(','),longitude:grid.map(p=>p[0]).join(','),hourly:`${speedKey},${directionKey},surface_pressure`,wind_speed_unit:'kn',timeformat:'unixtime',forecast_hours:'26',models:'gfs_global',cell_selection:'nearest'});
  const url='https://api.open-meteo.com/v1/forecast?'+params,key=url+'|'+valid,old=cache.get(key);
  if(old&&Date.now()-old.time<1800000)return old.value;
  const value=(async()=>{
    let body:string,status:number;
    if(typeof window!=="undefined"&&"__TAURI_INTERNALS__" in window){const {invoke}=await import("@tauri-apps/api/core");const r=await invoke<{status:number;body:string}>("native_http_request",{req:{url,method:"GET",headers:{Accept:"application/json"},body:null}});body=r.body;status=r.status;}
    else{const r=await fetch(url,{signal:AbortSignal.timeout(25000)});status=r.status;body=await r.text();}
    if(status!==200)throw new Error(`Wind provider returned ${status}.`);
    if(body.length>2_000_000)throw new Error("Wind response is too large.");
    const data=JSON.parse(body);if(!Array.isArray(data)||data.length!==grid.length)throw new Error("Incomplete wind response.");
    const points:WindPoint[]=[];
    for(const row of data){
      const h=row?.hourly,units=row?.hourly_units;if(!h||units?.[speedKey]!=="kn"||units?.surface_pressure!=="hPa"||units?.time!=="unixtime"||units?.[directionKey]!=="°")continue;
      const i=Array.isArray(h.time)?h.time.indexOf(valid/1000):-1;if(i<0)continue;
      const speed=h[speedKey]?.[i],direction=h[directionKey]?.[i],pressure=h.surface_pressure?.[i];
      if(typeof speed!=="number"||!Number.isFinite(speed)||speed<0||speed>300||typeof direction!=="number"||!Number.isFinite(direction)||direction<0||direction>360||typeof row.longitude!=="number"||!Number.isFinite(row.longitude)||Math.abs(row.longitude)>180||typeof row.latitude!=="number"||!Number.isFinite(row.latitude)||Math.abs(row.latitude)>90)continue;
      if(level&&(!(typeof pressure==='number'&&Number.isFinite(pressure))||level>pressure))continue;
      points.push({longitude:row.longitude,latitude:row.latitude,speed,direction});
    }
    if(!points.length)throw new Error("No usable winds at this level and time (including below-terrain levels).");
    return {level,points,valid,retrieved:new Date().toISOString(),missing:grid.length-points.length};
  })();cache.set(key,{time:Date.now(),value});if(cache.size>12)cache.delete(cache.keys().next().value!);
  void value.catch(()=>cache.delete(key));return value;
}

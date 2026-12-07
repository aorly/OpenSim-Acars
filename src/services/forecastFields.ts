export const forecastFields=[
 {id:'cloud_cover',label:'Cloud cover',unit:'%',range:[0,100]},
 {id:'cloud_cover_low',label:'Low cloud cover',unit:'%',range:[0,100]},
 {id:'cloud_cover_mid',label:'Middle cloud cover',unit:'%',range:[0,100]},
 {id:'cloud_cover_high',label:'High cloud cover',unit:'%',range:[0,100]},
 {id:'visibility',label:'Visibility',unit:'km',range:[0,30]},
 {id:'pressure_msl',label:'MSL pressure',unit:'hPa',range:[980,1040]},
 {id:'isa',label:'ISA temperature deviation',unit:'°C',range:[-20,20]},
 {id:'vertical',label:'Vertical air velocity',unit:'m/s',range:[-2,2]},
];
export interface ForecastField {field:string;level:number;points:{longitude:number;latitude:number;value:number}[];valid:number;retrieved:string;missing:number}
export function isaTemperature(heightM:number){return heightM<=11000?15-.0065*heightM:-56.5;}
export function normalizeField(data:unknown,field:string,level:number,valid:number,expected:number):ForecastField {
 if(!Array.isArray(data)||data.length!==expected)throw new Error('Incomplete forecast response.');
 const points:ForecastField['points']=[],key=field==='isa'?`temperature_${level}hPa`:field==='vertical'?`vertical_velocity_${level}hPa`:field;
 const units=field==='isa'?'°C':field==='vertical'?'m/s':field==='visibility'?'m':field==='pressure_msl'?'hPa':'%';
 for(const row of data){const h=row?.hourly,u=row?.hourly_units;if(!h||u?.time!=='unixtime'||u?.[key]!==units||!Array.isArray(h.time))continue;const i=h.time.indexOf(valid/1000);if(i<0)continue;let value=h[key]?.[i];
  if(typeof value!=='number'||!Number.isFinite(value)||typeof row.latitude!=='number'||Math.abs(row.latitude)>90||!Number.isFinite(row.latitude)||typeof row.longitude!=='number'||Math.abs(row.longitude)>180||!Number.isFinite(row.longitude))continue;
  if(field==='isa'||field==='vertical'){const pressure=h.surface_pressure?.[i];if(u.surface_pressure!=='hPa'||typeof pressure!=='number'||!Number.isFinite(pressure)||pressure<level)continue;}
  if(field==='isa'){const height=h[`geopotential_height_${level}hPa`]?.[i];if(u[`geopotential_height_${level}hPa`]!=='m'||typeof height!=='number'||!Number.isFinite(height)||height<0||height>20000)continue;value-=isaTemperature(height);}
  if(field==='visibility'){if(value<0)continue;value/=1000;}
  if(field.startsWith('cloud_cover')&&(value<0||value>100))continue;
  if(field==='pressure_msl'&&(value<800||value>1100))continue;
  points.push({longitude:row.longitude,latitude:row.latitude,value});
 }if(!points.length)throw new Error('No usable forecast samples at this level and time.');
 return {field,level,points,missing:expected-points.length,valid,retrieved:new Date().toISOString()};
}
const cache=new Map<string,{time:number;promise:Promise<ForecastField>}>();
export async function fetchForecastField(grid:[number,number][],field:string,level:number,valid:number):Promise<ForecastField>{
 if(!forecastFields.some(f=>f.id===field)||![850,700,500,300,250,200].includes(level)||grid.length!==25||!grid.every(([lon,lat])=>Number.isFinite(lon)&&Math.abs(lon)<=180&&Number.isFinite(lat)&&Math.abs(lat)<=85)||!Number.isFinite(valid))throw new Error('Unsupported forecast request.');
 const variables=field==='isa'?`temperature_${level}hPa,geopotential_height_${level}hPa,surface_pressure`:field==='vertical'?`vertical_velocity_${level}hPa,surface_pressure`:field;
 const params=new URLSearchParams({latitude:grid.map(p=>p[1]).join(','),longitude:grid.map(p=>p[0]).join(','),hourly:variables,forecast_hours:'26',timeformat:'unixtime',models:'gfs_global',cell_selection:'nearest'});
 const url='https://api.open-meteo.com/v1/forecast?'+params,key=url+'|'+valid,old=cache.get(key);if(old&&Date.now()-old.time<1800000)return old.promise;
 const promise=(async()=>{let body:string,status:number;
  if(typeof window!=='undefined'&&'__TAURI_INTERNALS__' in window){const {invoke}=await import('@tauri-apps/api/core');const r=await invoke<{status:number;body:string}>('native_http_request',{req:{url,method:'GET',headers:{Accept:'application/json'},body:null}});body=r.body;status=r.status;}
  else{const r=await fetch(url,{signal:AbortSignal.timeout(25000)});status=r.status;body=await r.text();}
  if(status!==200||body.length>2000000)throw new Error('Forecast provider unavailable.');return normalizeField(JSON.parse(body),field,level,valid,grid.length);
 })();cache.set(key,{time:Date.now(),promise});if(cache.size>12)cache.delete(cache.keys().next().value!);try{return await promise;}catch(e){cache.delete(key);throw e;}
}

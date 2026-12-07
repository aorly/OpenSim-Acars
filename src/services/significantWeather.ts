import type {Feature,FeatureCollection,Geometry} from "geojson";
export type WeatherProduct="sigmet"|"airmet"|"sigwx"|"tfr";
export interface WeatherData {collection:FeatureCollection;retrieved:string;issue?:string;valid?:string;notice:string}
const origin="https://aviationweather.gov";
interface ResponseData {payload:unknown;retrieved:string}
const cache=new Map<string,{time:number;value:Promise<ResponseData>}>();
async function request(path:string,ttl:number,provider:"awc"|"faa"="awc"):Promise<ResponseData>{
 const url=(provider==="faa"?"https://tfr.faa.gov":origin)+path,old=cache.get(url);if(old&&Date.now()-old.time<ttl)return old.value;
 const value=(async()=>{let text:string,status:number;
 if(typeof window!=="undefined"&&"__TAURI_INTERNALS__" in window){const {invoke}=await import("@tauri-apps/api/core");const response=await invoke<{status:number;body:string}>("native_http_request",{req:{url,method:"GET",headers:{Accept:"application/geo+json, application/json"},body:null}});text=response.body;status=response.status;}
 else {const target=import.meta.env?.DEV?(provider==='faa'?'/faa-weather':'/awc-weather')+path:url;const response=await fetch(target,{cache:'no-store',signal:AbortSignal.timeout(25000)});status=response.status;text=await response.text();}
 if(status===204)return {payload:{type:"FeatureCollection",features:[]},retrieved:new Date().toISOString()};if(status<200||status>=300)throw new Error(`AWC returned ${status}.`);if(text.length>8_000_000)throw new Error("Weather response exceeds the size limit.");return {payload:JSON.parse(text),retrieved:new Date().toISOString()};
 })();cache.set(url,{time:Date.now(),value});if(cache.size>80)cache.delete(cache.keys().next().value!);try{return await value;}catch(error){cache.delete(url);throw error;}
}
function oldestFetch(parts:PromiseSettledResult<ResponseData>[],fallback:string){const times=parts.flatMap(p=>p.status==='fulfilled'?[p.value.retrieved]:[]).sort();return times[0]??fallback;}
function time(value:unknown):number|null {const n=typeof value==='number'?value*1000:typeof value==='string'?Date.parse(value):NaN;return Number.isFinite(n)?n:null;}
function rawFeatures(value:unknown):Feature[]{const v=value as FeatureCollection;if(!v||v.type!=="FeatureCollection"||!Array.isArray(v.features))throw new Error("Weather feed has an unsupported format.");return v.features;}
function validCoordinates(value:unknown):boolean {if(!Array.isArray(value)||!value.length)return false;if(typeof value[0]==='number')return value.length>=2&&Number.isFinite(value[0])&&Math.abs(value[0])<=540&&typeof value[1]==='number'&&Number.isFinite(value[1])&&Math.abs(value[1])<=90;return value.every(validCoordinates);}
function sequence(value:unknown,min:number):boolean{return Array.isArray(value)&&value.length>=min&&value.every(p=>Array.isArray(p)&&typeof p[0]==='number'&&typeof p[1]==='number'&&validCoordinates(p));}
function unwrap(points:number[][]):number[][] {let previous=points[0][0];return points.map(point=>{let lon=point[0];while(lon-previous>180)lon-=360;while(lon-previous< -180)lon+=360;previous=lon;return [lon,point[1]];});}
export function weatherGeometry(value:Geometry):Geometry|null {if(!value||!('coordinates' in value)||!validCoordinates(value.coordinates))return null;
 switch(value.type){case 'LineString':if(!sequence(value.coordinates,2))return null;return {...value,coordinates:unwrap(value.coordinates)};case 'MultiLineString':if(!value.coordinates.every(c=>sequence(c,2)))return null;return {...value,coordinates:value.coordinates.map(unwrap)};case 'Polygon':if(!value.coordinates.every(c=>sequence(c,4)))return null;return {...value,coordinates:value.coordinates.map(unwrap)};case 'MultiPolygon':if(!value.coordinates.every(p=>p.every(c=>sequence(c,4))))return null;return {...value,coordinates:value.coordinates.map(p=>p.map(unwrap))};case 'Point':case 'MultiPoint':return value;default:return null;}
}
function text(value:unknown):string {return typeof value==='string'||typeof value==='number'?String(value).slice(0,6000):'';}
export function normalizeWeather(value:unknown,product:WeatherProduct,now=Date.now(),phenomenon='',valid?:string):FeatureCollection{
 const features:Feature[]=[];
 for(const source of rawFeatures(value)){const geometry=weatherGeometry(source.geometry);if(!geometry)continue;const p=source.properties??{};const end=time(p.validTimeTo),start=time(p.validTimeFrom);
 if(product==='sigmet'&&(end===null||start===null))continue;
 if(product!=='sigwx'&&((end!==null&&end<=now)||(start!==null&&start>now)))continue;
 const hazard=phenomenon||text(p.hazard)||text(p.product)||'Advisory';const description=[text(p.firName)||text(p.zone),text(p.qualifier)||text(p.severity),p.height!=null?`Tropopause: ${text(p.height)} (source units)`:'',p.base!=null?`Base: ${p.base==='XXX'?'not specified (XXX)':p.base}${product==='sigwx'&&p.base!=='XXX'?' FL':product!=='sigwx'?' (source units)':''}`:'',p.top!=null?`Top: ${p.top}${product==='sigwx'?' FL':' (source units)'}`:''].filter(Boolean).join(' · ');
 features.push({type:'Feature',geometry,properties:{product,hazard,title:`${product.toUpperCase()} · ${hazard}`,description,validFrom:text(p.validTimeFrom)||text(p.validTime)||valid||'Not provided',validTo:text(p.validTimeTo)||'',issued:text(p.issueTime)||'',raw:text(p.rawSigmet)||text(p.rawAirSigmet)||text(p.rawAirmet)||text(p.dueTo),color:product==='sigmet'?'#e83151':product==='airmet'?'#ffbf46':hazard==='JET'?'#84c959':hazard==='ICING'?'#55b7ff':hazard==='TROP'?'#b6a2ff':hazard==='TURB'?'#ffbf46':'#e83151'}});
 }
 return {type:'FeatureCollection',features};
}
export function sigwxTiming(now=Date.now(),lead?:number){const six=6*3600000,issued=Math.floor((now-six)/six)*six;const hours=lead??Math.max(6,Math.min(48,(Math.ceil(now/(3*3600000))*3*3600000-issued)/3600000));if(!Number.isInteger(hours)||hours<6||hours>48||hours%3!==0)throw new Error('Unsupported SIGWX forecast step.');const date=new Date(issued),stamp=date.toISOString().replaceAll('-','').slice(0,8),cycle=String(date.getUTCHours()).padStart(2,'0');return {issue:date.toISOString(),valid:new Date(issued+hours*3600000).toISOString(),lead:hours,prefix:`/data/products/autosigwx/${stamp}/${stamp}_${cycle}_F${String(hours).padStart(2,'0')}_sigwx_hi_`};}
export async function fetchSignificantWeather(product:WeatherProduct,lead?:number):Promise<WeatherData>{
 const now=Date.now(),retrieved=new Date(now).toISOString();
 if(product==='tfr'){
  const data=await request('/geoserver/TFR/ows?service=WFS&version=1.1.0&request=GetFeature&typeName=TFR:V_TFR_LOC&maxFeatures=1000&outputFormat=application/json&srsname=EPSG:4326',300000,'faa');
  const features=rawFeatures(data.payload).flatMap(f=>{const geometry=weatherGeometry(f.geometry);if(!geometry)return [];const p=f.properties??{};return [{type:'Feature' as const,geometry,properties:{product:'tfr',title:'FAA TFR · '+text(p.NOTAM_KEY),description:text(p.TITLE)+' · '+text(p.LEGAL),validFrom:'Consult NOTAM (validity not supplied in geometry feed)',raw:'Source modified: '+text(p.LAST_MODIFICATION_DATETIME),color:'#e83151'}}];});
  return {collection:{type:'FeatureCollection',features},retrieved:data.retrieved,notice:'FAA published US TFR geometry. Includes scheduled/long-running notices; this feed does not establish active validity. Consult the NOTAM. Not global airspace coverage.'};
 }

 if(product==='sigmet'){const data=await request('/api/data/sigmet?format=geojson',300000);return {collection:normalizeWeather(data.payload,product,now),retrieved:data.retrieved,notice:'AWC worldwide SIGMET feed. Only advisories with unexpired validity are drawn; reporting coverage varies.'};}
 if(product==='airmet'){
 const parts=await Promise.allSettled([request('/api/data/airmet?format=geojson',300000),request('/api/data/gairmet?format=geojson',300000)]);const collections:FeatureCollection[]=[];let valid:string|undefined;
 if(parts[0].status==='fulfilled')collections.push(normalizeWeather(parts[0].value.payload,product,now));
 if(parts[1].status==='fulfilled'){const fs=rawFeatures(parts[1].value.payload),times=[...new Set(fs.map(f=>time(f.properties?.validTime)).filter((v):v is number=>v!==null))];const nearest=times.sort((a,b)=>Math.abs(a-now)-Math.abs(b-now))[0];if(nearest!==undefined&&Math.abs(nearest-now)<=3*3600000){valid=new Date(nearest).toISOString();collections.push(normalizeWeather({type:'FeatureCollection',features:fs.filter(f=>time(f.properties?.validTime)===nearest)},product,now));}}
 if(!collections.length)throw new Error('AWC AIRMET feeds are unavailable.');return {collection:{type:'FeatureCollection',features:collections.flatMap(c=>c.features)},retrieved:oldestFetch(parts,retrieved),valid,notice:`US/Alaska coverage only. US G-AIRMETs are forecasts at the nearest available valid time; not global AIRMET coverage.${parts.some(p=>p.status==='rejected')?' Partial feed failure.':''}`};
 }
 const timing=sigwxTiming(now,lead),kinds=['CB','TURB','ICING','JET','TROP','TC','VOLC','RAD'];const parts=await Promise.allSettled(kinds.map(kind=>request(timing.prefix+kind+'.geojson',1800000)));const collections=parts.flatMap((part,index)=>part.status==='fulfilled'?[normalizeWeather(part.value.payload,product,now,kinds[index],timing.valid)]:[]);if(!collections.length){const failure=parts.find(p=>p.status==='rejected') as PromiseRejectedResult|undefined;throw new Error(`The selected SIGWX forecast is not available (${timing.issue} T+${timing.lead}; ${failure?.reason instanceof Error?failure.reason.message:'source unavailable'}). Try a later forecast step.`);}
 return {collection:{type:'FeatureCollection',features:collections.flatMap(c=>c.features)},retrieved:oldestFetch(parts,retrieved),issue:timing.issue,valid:timing.valid,notice:`AWC high-level SIGWX forecast: CB, turbulence, icing, jets, tropopause and selected hazards. Published forecast geometry, not current observations.${parts.some(p=>p.status==='rejected')?' Some forecast layers are unavailable.':''}`};
}

export interface Preferences {
 theme:"dark"|"light";autoStart:boolean;autoFile:boolean;audioEnabled:boolean;simProvider:"msfs"|"xplane";discordRpcEnabled:boolean;sceneryFolder:string;showMap:boolean;tabletMode:boolean;alwaysOnTop:boolean;rememberKey:boolean;
}
export const preferencesKey="opensim_acars_preferences_v1";
export const credentialsKey="jgo_acars_creds_v1";
export const defaultPreferences:Preferences={theme:"dark",autoStart:false,autoFile:false,audioEnabled:true,simProvider:"msfs",discordRpcEnabled:true,sceneryFolder:"",showMap:true,tabletMode:true,alwaysOnTop:false,rememberKey:true};
type StorageReader=Pick<Storage,"getItem">;
export function loadPreferences(storage:StorageReader):Preferences {
 try {const value=JSON.parse(storage.getItem(preferencesKey)??"null");const result={...defaultPreferences};if(!value||typeof value!=="object")return result;
 for(const field of Object.keys(result) as (keyof Preferences)[]){const candidate=value[field];if(field==="theme"){if(candidate==="dark"||candidate==="light")result.theme=candidate;}else if(field==="simProvider"){if(candidate==="msfs"||candidate==="xplane")result.simProvider=candidate;}else if(field==="sceneryFolder"){if(typeof candidate==="string"&&candidate.length<=4096)result.sceneryFolder=candidate;}else if(typeof candidate==="boolean"){Object.assign(result,{[field]:candidate});}}
 return result;}catch{return {...defaultPreferences};}
}
export function savePreferences(storage:Pick<Storage,"setItem">,value:Preferences){storage.setItem(preferencesKey,JSON.stringify(value));}
export interface AirlineConnection {apiBaseUrl:string;apiKey:string;rememberKey:boolean}
export function normalizeApiUrl(value:string):string {
 let url:URL;try{url=new URL(value.trim());}catch{throw new Error("Enter a full HTTPS airline URL.");}
 const local=["localhost","127.0.0.1","[::1]"].includes(url.hostname);
 if(url.protocol!=="https:"&&!(local&&url.protocol==="http:"))throw new Error("Use HTTPS for the airline connection.");
 if(url.username||url.password||url.search||url.hash)throw new Error("Remove credentials, query parameters and fragments from the URL.");
 url.pathname=url.pathname.replace(/\/+$/,"")||"/api/v1/acars";
 return url.toString().replace(/\/+$/,"");
}
export function loadConnection(storage:StorageReader,fallback:string,rememberKey:boolean):AirlineConnection {
 try {const value=JSON.parse(storage.getItem(credentialsKey)??"null");return {apiBaseUrl:typeof value?.apiBaseUrl==="string"?normalizeApiUrl(value.apiBaseUrl):fallback,apiKey:rememberKey&&typeof value?.apiKey==="string"?value.apiKey:"",rememberKey};}catch{return {apiBaseUrl:fallback,apiKey:"",rememberKey};}
}
export function saveConnection(storage:Pick<Storage,"setItem">,value:AirlineConnection){storage.setItem(credentialsKey,JSON.stringify({apiBaseUrl:normalizeApiUrl(value.apiBaseUrl),...(value.rememberKey?{apiKey:value.apiKey.trim()}:{})}));}

/** Commit credentials only after all airline validation has succeeded. */
export async function verifyAndSaveConnection<T>(storage:Pick<Storage,"setItem">,connection:AirlineConnection,verify:()=>Promise<T>):Promise<T>{
 const result=await verify();saveConnection(storage,connection);return result;
}

import {useState} from "react";
import {Link,RefreshCw} from "lucide-react";
import {normalizeApiUrl,type AirlineConnection} from "../services/preferences";
export function ConnectionSettings({connection,blocked,busy=false,onSave}:{connection:AirlineConnection;blocked:boolean;busy?:boolean;onSave:(value:AirlineConnection)=>Promise<boolean>}){
 const [url,setUrl]=useState(connection.apiBaseUrl),[key,setKey]=useState(connection.apiKey),[remember,setRemember]=useState(connection.rememberKey),[saving,setSaving]=useState(false),[message,setMessage]=useState(""),[failed,setFailed]=useState(false);
 let host=connection.apiBaseUrl;try{host=new URL(host).host;}catch{}
 async function save(event:React.FormEvent){event.preventDefault();if(blocked||busy||saving)return;setMessage("");setFailed(false);
 try{const apiBaseUrl=normalizeApiUrl(url);if(!key.trim())throw new Error("Enter your pilot API key.");setSaving(true);const ok=await onSave({apiBaseUrl,apiKey:key.trim(),rememberKey:remember});if(!ok)throw new Error("Connection could not be verified. Your previous connection was kept.");setUrl(apiBaseUrl);setMessage(remember?"Connected. URL and API key saved on this PC.":"Connected. URL saved; the API key is kept only for this session.");}catch(error){setFailed(true);setMessage(error instanceof Error?error.message:"Could not save this connection.");}finally{setSaving(false);}
 }
 return <details className="settings-airline-connection"><summary><Link size={17} aria-hidden="true"/><span><strong>Airline connection</strong><small>{host} · Edit URL and API key</small></span></summary><form onSubmit={save} className="stack">
 <p className="muted">The new connection is verified before it replaces your current one. Your key is sent to the airline URL you enter.</p>
 {blocked&&<p className="connection-feedback" role="status">Finish or recover your flight before changing the connection.</p>}
 <div className="field"><label htmlFor="settings-api-url">Airline URL / ACARS endpoint</label><input id="settings-api-url" type="url" required value={url} disabled={blocked||busy||saving} onChange={event=>setUrl(event.target.value)} autoComplete="url" spellCheck={false} aria-describedby="settings-api-url-help"/><small id="settings-api-url-help" className="muted">A site URL uses /api/v1/acars. Keep the full path for a custom endpoint.</small></div>
 <div className="field"><label htmlFor="settings-api-key">Pilot API key</label><input id="settings-api-key" type="password" required value={key} disabled={blocked||busy||saving} onChange={event=>setKey(event.target.value)} autoComplete="off" spellCheck={false}/></div>
 <label className="settings-toggle-row"><span>Remember API key on this PC</span><input type="checkbox" checked={remember} disabled={blocked||busy||saving} onChange={event=>setRemember(event.target.checked)}/></label>
 <button className="btn btn-primary" type="submit" disabled={blocked||busy||saving}><RefreshCw size={15} aria-hidden="true"/>{saving?"Verifying connection…":"Save & reconnect"}</button>
 {message&&<p className={`connection-feedback ${failed?"error":""}`} role={failed?"alert":"status"}>{message}</p>}
 </form></details>;
}

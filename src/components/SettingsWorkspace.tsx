import {useState,type ReactNode} from "react";
import {ArrowLeft,Plane,SlidersHorizontal,Monitor,Radio,MapPin,LifeBuoy} from "lucide-react";
const icons={connection:Plane,flight:SlidersHorizontal,appearance:Monitor,integrations:Radio,airports:MapPin,support:LifeBuoy};
export interface SettingsSection {id:keyof typeof icons;label:string;description:string;content:ReactNode}
export function SettingsWorkspace({sections,context,onClose,notice}:{sections:SettingsSection[];context:string;onClose:()=>void;notice?:string|null}){
 const [selected,setSelected]=useState<SettingsSection['id']>('connection');
 const active=sections.find(s=>s.id===selected)??sections[0];
 return <section className="settings-workspace" aria-labelledby="settings-title">
  <header className="settings-workspace-head"><div><h1 id="settings-title">Settings</h1><p>{context} · Preferences save on this PC</p></div><button type="button" className="btn btn-secondary" onClick={onClose}><ArrowLeft size={16} aria-hidden="true"/>Back to flight</button></header>
  {notice&&<p className="connection-feedback error" role="alert">{notice}</p>}
  <div className="settings-layout"><nav className="settings-nav" aria-label="Settings sections">{sections.map(section=>{const Icon=icons[section.id];return <button key={section.id} type="button" aria-current={section.id===active.id?'page':undefined} aria-controls="settings-content" onClick={()=>setSelected(section.id)}><Icon size={18} aria-hidden="true"/><span>{section.label}</span></button>;})}</nav>
  <div className="settings-content" id="settings-content" key={active.id} tabIndex={0} aria-labelledby={'settings-'+active.id}><header className="workspace-page-heading"><h2 id={'settings-'+active.id}>{active.label}</h2><p>{active.description}</p></header><div className="settings-section-body">{active.content}</div></div></div>
 </section>;
}

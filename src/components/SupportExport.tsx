import {useState} from 'react';
import {Download} from 'lucide-react';
import {exportSupportPackage,supportPackage} from '../services/supportPackage';
export function SupportExport({getReport}:{getReport:()=>ReturnType<typeof supportPackage>}) {
  const [notice,setNotice] = useState(''), [busy,setBusy] = useState(false);
  return <section className="support-export"><h2>Support package</h2><p>Save app version, profile, connection health and recent diagnostic events as JSON. Credentials, pilot identity, locations, cockpit messages, raw errors and flight journals are excluded. Nothing is uploaded.</p><button type="button" className="btn btn-secondary" disabled={busy} onClick={async()=>{setBusy(true);try {const name=await exportSupportPackage(getReport());setNotice('Exported: '+name);}catch {setNotice('Export failed. Check your Downloads folder is writable and try again.');}finally {setBusy(false);}}}><Download size={16}/>{busy?'Exporting…':'Export support package'}</button><p className="connection-feedback" role="status">{notice}</p></section>;
}

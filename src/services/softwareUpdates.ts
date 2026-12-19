export interface SoftwareUpdateStatus {
  beta:boolean;
  phase:"idle"|"checking"|"current"|"downloading"|"ready"|"installing"|"error";
  version:string|null;notes:string|null;downloaded:number;total:number|null;error:string|null;deferred:string|null;
}
export const initialUpdateStatus:SoftwareUpdateStatus={beta:false,phase:"idle",version:null,notes:null,downloaded:0,total:null,error:null,deferred:null};
export function updateInstallBlocked(state:{active:boolean;starting:boolean;interrupted:boolean;submissionPending:boolean}) {
  return state.active||state.starting||state.interrupted||state.submissionPending;
}
export function updateProgress(status:SoftwareUpdateStatus):number|null {
  if(!status.total||!Number.isFinite(status.total)||status.total<=0||!Number.isFinite(status.downloaded))return null;
  return Math.min(100,Math.max(0,Math.floor(status.downloaded/status.total*100)));
}
export async function nativeFlightStart(command:"reserve_flight_start"|"finish_flight_start",active=false) {
  if(typeof window!=="undefined"&&"__TAURI_INTERNALS__" in window) {
    const {invoke}=await import("@tauri-apps/api/core");await invoke(command,command==="finish_flight_start"?{active}:{});
  }
}

import React,{useState} from "react";
import {createRoot} from "react-dom/client";
import {TabletEfbView} from "../../src/components/TabletEfbView";
import {DemoApiAdapter} from "../../src/services/acarsApi";
import "../../src/styles/tokens.css";
const dispatch=(await new DemoApiAdapter().getActiveDispatch()).dispatch;
const noop=()=>{};const asyncNoop=async()=>{};
function Preview(){
 const [dark,setDark]=useState(true),[phase,setPhase]=useState("taxi_out");
 document.documentElement.dataset.theme=dark?"dark":"light";
 const sim={connected:true,simulator:"Preview",aircraft_title:"Fixture aircraft",aircraft_profile_id:"msfs_default",lat:dispatch!.departure.lat,lon:dispatch!.departure.lon,altitude_msl_ft:100,altitude_agl_ft:0,ias_kt:0,gs_kt:0,vs_fpm:0,heading_true:0,pitch_deg:0,bank_deg:0,g_force:1,fuel_kg:3000,on_ground:true,parking_brake:true,engines_running:false,landing_lights_on:false};
 return <main className="app-shell tablet-mode"><header style={{height:48,display:"flex",alignItems:"center",gap:16,padding:"0 16px"}}><strong>Development fixture · synthetic data</strong><button onClick={()=>setDark(v=>!v)}>Toggle theme</button><select aria-label="Preview phase" value={phase} onChange={e=>setPhase(e.target.value)}><option>taxi_out</option><option>cruise</option><option>descent</option><option>taxi_in</option></select></header><TabletEfbView {...({workspaceKey:"preview-only",ownPilotId:0,ownPirepId:null,siteContact:{success:Date.now()-40000,failed:true},lastSimSample:Date.now(),theme:dark?"dark":"light",view:"active",phase,sim,dispatch,siteDispatchUrl:"",preflight:null,interrupted:null,oooi:{out:null,off:null,on:null,in:null},liveScore:100,detectedStand:null,ruleEvents:[],actionEvents:[],metars:[],hoppieMessages:[],departureMetrics:null,landingMetrics:null,trackCoords:[],airacCycle:"Fixture",airacAirports:[],pmtilesUrl:null,apiBaseUrl:"",apiKey:"",busy:false,onRefreshDispatch:noop,onOpenSiteDispatch:noop,onResumeInterrupted:noop,onDiscardInterrupted:noop,onStartFlight:noop,onFinishFlight:noop,onCancelFlight:noop,onRefreshMetars:asyncNoop,hoppieLogon:"",onPollHoppie:asyncNoop,onRequestDatis:asyncNoop,onSendLoadsheetTelex:asyncNoop,onSendCpdlcReply:asyncNoop,onSendTelex:asyncNoop,onExitToCompact:noop,onSwitchToMini:noop,onOpenApproach:noop,approachSamples:0} as any)}/></main>;
}
createRoot(document.getElementById("root")!).render(<Preview/>);

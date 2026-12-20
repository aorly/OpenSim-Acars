import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import ts from 'typescript';

const root=new URL('../',import.meta.url);
async function load(path,transform=s=>s){
 const source=transform(await readFile(new URL(path,root),'utf8'));
 const {outputText}=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
 return import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
}
const profiles={};
for(const name of await readdir(new URL('src/data/aircraft-profiles/',root)))if(name.endsWith('.json'))profiles['../data/aircraft-profiles/'+name]=JSON.parse(await readFile(new URL('src/data/aircraft-profiles/'+name,root),'utf8'));
const {normalizeAircraftSnapshot,AircraftActionMonitor,describeAircraftCompatibility}=await load('src/engine/aircraftProfiles.ts',source=>source
 .replace(/import defaultMsfs[^;]+;/,'const defaultMsfs='+JSON.stringify(profiles['../data/aircraft-profiles/_default_msfs.json'])+';')
 .replace(/const rawModules = import.meta.glob\([\s\S]+?as Record<string, unknown>;/,'const rawModules='+JSON.stringify(profiles)+';'));
const {FlightEngine,TRACE_COLUMNS}=await load('src/engine/flightEngine.ts');
const raw={connected:true,simulator:'msfs2024 (simconnect)',aircraft_title:'Fenix Airbus A320',lat:40,lon:0,altitude_msl_ft:1500,altitude_agl_ft:1200,gs_kt:150,ias_kt:145,vs_fpm:-700,heading_true:180,pitch_deg:2,bank_deg:0,g_force:1,fuel_kg:4200,on_ground:false,parking_brake:false,engines_running:true,landing_lights_on:false,sim_rate:1,is_paused:false,
 flaps_index:3,flaps_pct:40,gear_down:true,spoilers_armed:true,spoilers_pct:0,autobrake_level:2,reversers_engaged:false,engine1_n1_pct:45,engine2_n1_pct:46,altitude_true_msl_ft:1480,altitude_indicated_ft:1500,lvar_status:'ready'};
const time=Date.parse('2026-12-03T12:00:00Z');
const rule={id:'lights',name:'Lights',enabled:true,phases:['approach'],condition:{all:[{metric:'landing_lights_on',op:'eq',value:false}]},min_duration_sec:0,cooldown_sec:86400,severity:'penalty',points:-2};
function engine(rules=[]){const e=new FlightEngine(180,{version:'test',base_score:100,rules});e.restore({phase:'approach',oooi:{out_utc:null,off_utc:'2026-12-03T11:00:00Z',on_utc:null,in_utc:null},initialFuelKg:4300,distanceFlownNm:20,ruleEvents:[],departureMetrics:e.departureMetrics,landingMetrics:e.landingMetrics});return e;}
function known(overrides={}){return {...raw,lvars:Object.fromEntries(Object.keys(profiles['../data/aircraft-profiles/fenix-a320.json'].features).flatMap(()=>[])),...overrides};}

test('all bundled profile L-Vars are subscribed in the native bridge',async()=>{
 const source=await readFile(new URL('src-tauri/src/sim/simconnect.rs',root),'utf8');const names=new Set([...source.split('pub const SUBSCRIBED_LVARS:')[1].split('];')[0].matchAll(/"([^"]+)"/g)].map(m=>m[1]));
 function check(v){if(v&&typeof v==='object'){if(v.kind==='lvar')assert.ok(names.has(v.address),v.address);Object.values(v).forEach(check);}}
 Object.values(profiles).forEach(check);
});
test('mapped aircraft lights drive both action events and rule evaluation',()=>{
 const s=normalizeAircraftSnapshot(known({lvars:{S_OH_EXT_LT_LANDING_L:2,S_OH_EXT_LT_LANDING_R:2}}));
 assert.equal(s.landing_lights_on,true);assert.equal(s.metric_sources.landing_lights_on,'aircraft_lvar');
 const e=engine([rule]);assert.equal(e.tick(s,time).newEvents.length,0);
 const monitor=new AircraftActionMonitor(raw.aircraft_title);monitor.update(normalizeAircraftSnapshot(known({lvars:{S_OH_EXT_LT_LANDING_L:0,S_OH_EXT_LT_LANDING_R:0}})),new Date(time).toISOString());
 assert.ok(monitor.update(s,new Date(time+1000).toISOString()).some(x=>x.feature==='LandingLights'&&x.value.startsWith('ON')));
});
test('missing aircraft L-Vars are unknown, while genuine measured OFF remains scoreable',()=>{
 const missing=normalizeAircraftSnapshot(known({lvars:{}}));assert.equal(missing.metric_availability.landing_lights_on,false);
 assert.equal(engine([rule]).tick(missing,time).newEvents.length,0);
 const off=normalizeAircraftSnapshot(known({lvars:{S_OH_EXT_LT_LANDING_L:0,S_OH_EXT_LT_LANDING_R:0}}));
 assert.equal(off.landing_lights_on,false);assert.equal(off.metric_availability.landing_lights_on,true);assert.equal(engine([rule]).tick(off,time).newEvents.length,1);
});
test('versioned recording retains system values, missing states, L-Var changes and truthful cadence',async()=>{
 const e=engine();const s=normalizeAircraftSnapshot(known({lvars:{S_OH_EXT_LT_LANDING_L:2,S_OH_EXT_LT_LANDING_R:2,FSDT_GSX_NUMPASSENGERS_BOARDING_TOTAL:120}}));
 e.tick(s,time);e.tick({...s,fuel_kg:4199},time+250);
 const payload=e.buildFinishPayload();const trace=payload.phase_traces, row=trace.approach_landing.samples[0];
 assert.equal(trace.recording_schema,2);assert.equal(row.length,TRACE_COLUMNS.length);assert.equal(trace.approach_landing.sample_hz,4);
 assert.equal(row[TRACE_COLUMNS.indexOf('spoilers_pct')],0);assert.equal(row[TRACE_COLUMNS.indexOf('baro_std')],null);assert.equal(row[TRACE_COLUMNS.indexOf('alt_true_msl_ft')],1480);
 assert.equal(trace.lvar_events[0].values.FSDT_GSX_NUMPASSENGERS_BOARDING_TOTAL,120);
 const restored=engine();restored.restore({phase:e.phase,oooi:e.oooi,initialFuelKg:e.initialFuelKg,distanceFlownNm:e.distanceFlownNm,ruleEvents:e.ruleEvents,departureMetrics:e.departureMetrics,landingMetrics:e.landingMetrics,recording:JSON.parse(JSON.stringify(e.checkpointRecording()))});
 restored.tick(s,time+500);assert.deepEqual(restored.approachTrace.samples.slice(0,2),e.approachTrace.samples);assert.equal(restored.checkpointRecording().lvar_events.length,1);
 if(process.env.ACARS_FIXTURE_OUTPUT)await writeFile(process.env.ACARS_FIXTURE_OUTPUT,JSON.stringify(payload));
});
test('restoring cooldowns does not repeat a penalty; action log state survives recovery',()=>{
 const off=normalizeAircraftSnapshot(known({lvars:{S_OH_EXT_LT_LANDING_L:0,S_OH_EXT_LT_LANDING_R:0}}));const e=engine([rule]);e.tick(off,time);
 const next=engine([rule]);next.restore({phase:e.phase,oooi:e.oooi,initialFuelKg:e.initialFuelKg,distanceFlownNm:e.distanceFlownNm,ruleEvents:e.ruleEvents,departureMetrics:e.departureMetrics,landingMetrics:e.landingMetrics,recording:JSON.parse(JSON.stringify(e.checkpointRecording()))});
 assert.equal(next.tick(off,time+1000).newEvents.length,0);assert.equal(next.ruleEvents.length,1);
 const monitor=new AircraftActionMonitor(raw.aircraft_title);monitor.update(off,new Date(time).toISOString());const checkpoint=JSON.parse(JSON.stringify(monitor.checkpoint()));
 const restored=new AircraftActionMonitor(raw.aircraft_title);restored.restore(checkpoint);assert.deepEqual(restored.checkpoint(),checkpoint);
});

test('unsupported X-Plane switches are not treated as measured OFF for penalties',()=>{
 const s=normalizeAircraftSnapshot({...raw,simulator:'xplane (udp)',aircraft_title:'',lvars:{}});
 assert.equal(s.metric_availability.landing_lights_on,false);assert.equal(engine([rule]).tick(s,time).newEvents.length,0);
});

test('rollout includes the first sample below five knots, then ends without recording subsequent taxi',()=>{
 const e=engine();e.tick(normalizeAircraftSnapshot(known()),time);
 e.tick(normalizeAircraftSnapshot(known({on_ground:true,gs_kt:40,altitude_agl_ft:0,vs_fpm:0})),time+250);
 e.tick(normalizeAircraftSnapshot(known({on_ground:true,gs_kt:4,altitude_agl_ft:0,vs_fpm:0})),time+500);
 const count=e.approachTrace.samples.length;assert.equal(e.approachTrace.samples.at(-1)[TRACE_COLUMNS.indexOf('gs_kt')],4);
 e.tick(normalizeAircraftSnapshot(known({on_ground:true,gs_kt:12,altitude_agl_ft:0,vs_fpm:0})),time+750);assert.equal(e.approachTrace.samples.length,count);
});


test('compatibility separates GSX transport activity from missing aircraft switches',()=>{
 const s=normalizeAircraftSnapshot(known({lvars:{FSDT_GSX_BOARDING_STATE:1}}));
 const m=describeAircraftCompatibility(s);assert.equal(m.profile.meta.id,'fenix_a320');assert.equal(m.receivedLvars,0);assert.ok(m.expectedLvars>0);assert.equal(m.gsxLvars,1);
 assert.equal(m.rows.find(r=>r.id==='feature:LandingLights').available,false);assert.equal(m.diagnostics,null);
});
test('compatibility retains measured OFF and excludes disconnected/demo readings',()=>{
 const s=normalizeAircraftSnapshot(known({lvars:{S_OH_EXT_LT_LANDING_L:0,S_OH_EXT_LT_LANDING_R:0}}));
 const row=describeAircraftCompatibility(s).rows.find(r=>r.id==='feature:LandingLights');assert.equal(row.available,true);assert.equal(row.value,false);
 assert.equal(describeAircraftCompatibility({...s,connected:false}).available,0);assert.equal(describeAircraftCompatibility(s,true).available,0);
});
test('profile-disabled features are unavailable for scoring, events and compatibility',()=>{
 const p=profiles['../data/aircraft-profiles/tbm930-msfs24.json'];
 const s=normalizeAircraftSnapshot(known({beacon_lights_on:false}),p);assert.equal(s.metric_availability.beacon_lights_on,false);assert.equal(describeAircraftCompatibility(s).rows.find(r=>r.id==='feature:BeaconLights').disabled,true);
 const monitor=new AircraftActionMonitor();monitor.profile=p;assert.equal(monitor.update(s,new Date(time).toISOString()).some(e=>e.feature==='BeaconLights'),false);
});

test('main MSFS add-on profiles match configured titles and expose missing inputs honestly',()=>{
 for(const name of ['fenix-a320','pmdg-737-msfs','pmdg-777-msfs','ifly-b38m-msfs','inibuilds-a350','synaptic-a220','flybywire-a320n']) {
  const p=profiles['../data/aircraft-profiles/'+name+'.json'];
  const title=p.match[0].map(c=>c.keyword).join(' ');
  const s=normalizeAircraftSnapshot(known({aircraft_title:title,lvars:{}}));const m=describeAircraftCompatibility(s);
  assert.equal(m.profile.meta.id,p.meta.id,name+' title match');assert.equal(m.receivedLvars,0,name+' missing vars are not invented');
  for(const row of m.rows.filter(r=>r.source==='Aircraft variable'))assert.equal(row.available,false,name+' unknown switch');
 }
});

test('compatibility includes approach systems and does not hide a missing barometer L-Var',()=>{
 const s=normalizeAircraftSnapshot(known({lvars:{}}));const m=describeAircraftCompatibility(s);
 for(const id of ['flaps_index','gear_down','spoilers_armed','baro_std'])assert.ok(m.rows.some(r=>r.id===id));
 assert.equal(m.rows.find(r=>r.id==='baro_std').available,false);
 const received=describeAircraftCompatibility(normalizeAircraftSnapshot(known({lvars:{S_FC_CAPT_EFIS_BARO_STD:0,S_PED_SPOILER_ARM:0}})));
 assert.equal(received.rows.find(r=>r.id==='baro_std').available,true);assert.equal(received.rows.find(r=>r.id==='baro_std').value,false);assert.equal(received.receivedLvars,2);
});

test('A220 sign uses explicit selector positions and the simulator indication in automatic mode',()=>{
  for(const [selector,standard,expected,source] of [[0,true,false,'aircraft_lvar'],[2,false,true,'aircraft_lvar'],[1,false,false,'simulator'],[undefined,true,true,'simulator'],[undefined,undefined,undefined,'unavailable']]){
    const s=normalizeAircraftSnapshot({...raw,aircraft_title:'Synaptic A220',seatbelts_on:standard,lvars:{'A22X Seat Belt Lights':selector,'A22X APU Door':0}});
    assert.equal(s.seatbelts_on,expected);assert.equal(s.metric_sources.seatbelts_on,source);assert.equal(s.lvars['A22X APU Door'],0);
  }
});
test('recorder writes turbulence after warmup and excludes paused readings',()=>{
  const e=engine(), s=normalizeAircraftSnapshot(raw);
  for(let i=0;i<6;i++)e.tick({...s,g_force:i===3?1.4:1,is_paused:i===5},time+i*250);
  const index=TRACE_COLUMNS.indexOf('turbulence_active');
  assert.deepEqual(e.approachTrace.samples.map(row=>row[index]),[null,null,null,1,1,null]);
});

test('live profile aliases select the configured aircraft and ignore unrelated variables',()=>{
 for(const [title,profile] of [['FNX_320_CFM','fenix_a320'],['FBW A32NX','flybywire_a320n'],['iniBuilds A350-900','inibuilds_a350'],['PMDG B738','pmdg_737_msfs'],['PMDG B77W','pmdg_777_msfs'],['Synaptic BCS3','synaptic_a220']]){
   const s=normalizeAircraftSnapshot({...raw,aircraft_title:title,lvars:{'A22X NLG Door':0,A32NX_AIRLINER_VR_SPEED:139}});
   const m=describeAircraftCompatibility(s);
   assert.equal(m.profile.meta.id,profile);
   assert.equal(s.lvars['A22X NLG Door'],profile==='synaptic_a220'?0:undefined);
   if(profile==='flybywire_a320n')assert.equal(m.signals.find(x=>x.name==='A32NX_AIRLINER_VR_SPEED').value,139);
 }
});
test('unavailable simulator readings stay unavailable and stale values are hidden',()=>{
 const s=normalizeAircraftSnapshot({...raw,metric_availability:{gear_down:false},aircraft_title:'Synaptic A220',lvars:{'A22X NLG Door':0}});
 assert.equal(s.metric_availability.gear_down,false);
 assert.equal(describeAircraftCompatibility(s).signals.find(x=>x.name==='A22X NLG Door').value,0);
 assert.ok(describeAircraftCompatibility({...s,connected:false}).signals.every(x=>x.value===null));
});

test("unobserved systems and derived values cannot trigger penalties",()=>{
 for(const metric of ["seatbelts_on","autopilot_on","turbulence_active","tailstrike","abs_bank_deg","touchdown_vs_fpm"]){
   const r={...rule,condition:{all:[{metric,op:"eq",value:metric==="abs_bank_deg"||metric==="touchdown_vs_fpm"?0:false}]}};
   const e=engine([r]);
   assert.equal(e.tick({...raw,metric_availability:{bank_deg:false,pitch_deg:false}},time).newEvents.length,0,metric);
 }
 const e=engine();
 e.tick({...raw,altitude_agl_ft:850,metric_availability:{vs_fpm:false}},time);
 assert.equal(e.landingMetrics.stabilized_1000ft,null);
});

test("repeated light motion registers for cabin and trace without a scoring flag",()=>{
 const e=engine(),s=normalizeAircraftSnapshot(raw);
 for(let i=0;i<60;i++)e.tick({...s,g_force:i%2?1.04:.96},time+i*250);
 assert.ok(e.cabin.rough>10000);
 assert.equal(e.cabin.events.filter(v=>v.text==="Bumpy air detected").length,1);
 assert.equal(e.approachTrace.samples.at(-1)[TRACE_COLUMNS.indexOf("turbulence_active")],1);
 assert.equal(e.turbulenceActive,false);
});
test("MSFS frame jolts are visible even when each final frame reads 1g",()=>{
 const e=engine(),s=normalizeAircraftSnapshot(raw);
 for(let i=0;i<48;i++)e.tick({...s,g_force:1,ride_g_range:[.94,1.06]},time+i*250);
 assert.ok(e.cabin.rough>9000);
 assert.equal(e.turbulenceActive,false);
 for(let i=48;i<120;i++)e.tick({...s,g_force:1},time+i*250);
 assert.equal(e.cabin.rideState,"monitoring");
 for(let i=120;i<200;i++)e.tick({...s,g_force:1},time+i*250);
 assert.equal(e.cabin.rideState,"calm");
});
test("minor G noise, steady load and a single gentle pitch change stay quiet",()=>{
 const e=engine(),s=normalizeAircraftSnapshot(raw);
 for(let i=0;i<60;i++)e.tick({...s,g_force:1+(i%2?.01:-.01)+Math.min(.12,i*.004)},time+i*250);
 assert.equal(e.cabin.rough,0);
 assert.equal(e.cabin.rideEpisode,undefined);
});

import type {FlightPhase, RuleEvent, SimSnapshot} from '../types/acars';
const phases = new Set(['boarding','pushback','taxi_out','takeoff','climb','cruise','descent','approach','go_around','landing','taxi_in','shutdown']);
const metrics = ['gear_down','flaps_pct','flaps_index','spoilers_armed','spoilers_pct','autobrake_level','baro_std','altitude_indicated_ft','heading_magnetic','wind_dir_deg','wind_speed_kt','engine1_n1_pct','engine2_n1_pct','battery_on','external_power_on','packs_on','seatbelts_on'];
const kinds = new Set(['phase','simulator','submission','error']);
const values = new Set([...phases,'connected','disconnected','idle','submitting','failed','recording','network','authentication','storage','other']);
export interface DiagnosticEvent {at: string; kind: string; value: string}
export function diagnosticError(error: string) {
  if (/401|403|unauthori|authentic|api key/i.test(error)) return 'authentication';
  if (/network|fetch|timeout|http|connect/i.test(error)) return 'network';
  if (/disk|storage|checkpoint|journal|save/i.test(error)) return 'storage';
  return 'other';
}
export function diagnosticEvent(kind: string, value: string, at = new Date().toISOString()): DiagnosticEvent | null {
  return kinds.has(kind) && values.has(value) && Number.isFinite(Date.parse(at)) ? {at: new Date(at).toISOString(), kind, value} : null;
}
interface SupportInput {
  version: string; provider: 'msfs' | 'xplane'; sim: SimSnapshot; profileId: string;
  authenticated: boolean; connectionConfigured: boolean; phase: FlightPhase;
  uploadStep?:string; attempts?:number; pendingSubmission: boolean; interrupted: boolean; departureSamples: number; approachSamples: number;
  events: DiagnosticEvent[]; rules: RuleEvent[]; error: string | null; demo: boolean;
}
export function supportPackage(input: SupportInput) {
  const sim = input.sim;
  const count = (n: unknown) => typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.min(100000, Math.floor(n))) : 0;
  // Deliberate allowlist: never spread dispatch, settings, errors, rule contexts or simulator objects.
  return {
    schema: 1, created_at: new Date().toISOString(), app_version: /^\d+\.\d+\.\d+(?:[-.][a-zA-Z0-9.]+)?$/.test(input.version) ? input.version : 'unknown',
    demo: !!input.demo, platform: typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window ? 'tauri-windows' : 'browser',
    connection: {configured: !!input.connectionConfigured, authenticated: !!input.authenticated, last_error_category: input.error ? diagnosticError(input.error) : null},
    simulator: {provider: input.provider === 'xplane' ? 'xplane' : 'msfs', connected: !!sim.connected,
      profile_id: /^[a-zA-Z0-9_-]{1,80}$/.test(input.profileId) ? input.profileId : 'unknown',
      bridge: ['opensim_read_only','mobiflight','none'].includes(sim.lvar_diagnostics?.source ?? '') ? sim.lvar_diagnostics!.source : 'unknown',
      configured_lvars: count(sim.lvar_diagnostics?.configured_count), received_lvars: count(Object.keys(sim.lvars ?? {}).length),
      availability: Object.fromEntries(metrics.map(key => [key, typeof sim.metric_availability?.[key] === 'boolean' ? sim.metric_availability[key] : null]))},
    recording: {phase: phases.has(input.phase) ? input.phase : 'unknown', schema: 2, upload_attempts:count(input.attempts), upload_step:/^(Uploading |Retry needed · )(departure|whole flight|approach landing|lvar events)$|^Verifying airline receipt$/.test(input.uploadStep??"")?input.uploadStep:null, departure_samples: count(input.departureSamples), approach_samples: count(input.approachSamples), pending_submission: !!input.pendingSubmission, interrupted_flight: !!input.interrupted},
    recent_events: input.events.slice(-100).map(e => diagnosticEvent(e.kind, e.value, e.at)).filter(Boolean),
    recent_rule_events: input.rules.slice(-50).map(r => ({at: Number.isFinite(Date.parse(r.triggered_at)) ? new Date(r.triggered_at).toISOString() : null, phase: phases.has(r.phase) ? r.phase : 'unknown', severity: ['info','warning','penalty','reject'].includes(r.severity) ? r.severity : 'unknown', points: typeof r.points === 'number' && Number.isFinite(r.points) ? Math.max(-10000, Math.min(10000, r.points)) : null})),
    exclusions: ['credentials','URLs','pilot identity','locations','dispatch/OFP','cockpit messages','raw errors','rule contexts','local file paths','raw flight journals'],
    log_scope: 'Current app session only. Structured diagnostic events; not a raw console or crash dump.',
  };
}
export async function exportSupportPackage(report: ReturnType<typeof supportPackage>) {
  const json = JSON.stringify(report, null, 2);
  if (typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window) {
    const {invoke} = await import('@tauri-apps/api/core');
    return await invoke<string>('export_support_package', {json});
  }
  const blob = new Blob([json], {type:'application/json'}), url = URL.createObjectURL(blob);
  const name = 'OpenSim-ACARS-support-' + new Date().toISOString().replace(/[:.]/g,'-') + '.json';
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  return name;
}

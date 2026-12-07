import type {DepartureMetrics, LandingMetrics, RuleEvent} from '../types/acars';
export interface CoachingInput {
  departure: DepartureMetrics | null;
  landing: LandingMetrics | null;
  rules: RuleEvent[];
  approachSamples: number;
}
export function flightCoaching({departure, landing, rules, approachSamples}: CoachingInput) {
  const good: string[] = [], attention: string[] = [], missing: string[] = [];
  // These existing ACARS gates only screen bank and descent rate, not full approach stability.
  for (const [label, value] of [['1,000 ft', landing?.stabilized_1000ft], ['500 ft', landing?.stabilized_500ft]] as const) {
    if (value === true) good.push(`${label} bank/descent-rate screen passed.`);
    else if (value === false) attention.push(`${label} bank/descent-rate screen was outside the ACARS limits.`);
    else missing.push(`${label} bank/descent-rate screen`);
  }
  if (departure?.qnh_match === true) good.push('Pushback altimeter setting matched the recorded METAR QNH.');
  if (departure?.qnh_match === false) attention.push('Review the pushback QNH mismatch in the flight log.');
  if (landing && landing.bounce_count > 0) attention.push(`${landing.bounce_count} landing bounce(s) detected; review the touchdown sequence.`);
  const penalties = rules.filter(r => r.severity === 'penalty' || r.severity === 'reject');
  const warnings = rules.filter(r => r.severity === 'warning');
  if (penalties.length) attention.push(`${penalties.length} penalty/reject event(s) recorded. Open the debrief for the rule details.`);
  else if (warnings.length) attention.push(`${warnings.length} warning event(s) recorded. Review their context in the log.`);
  if (landing?.touchdown_vs_fpm == null) missing.push('touchdown vertical speed');
  if (landing?.touchdown_g_force == null) missing.push('touchdown G-force');
  if (!landing?.runway) missing.push('detected landing runway');
  if (!approachSamples) missing.push('detailed approach samples');
  return {
    good: good.slice(0, 3), attention: attention.slice(0, 3), missing,
    touchdown: landing?.touchdown_vs_fpm != null ? Math.round(landing.touchdown_vs_fpm) : null,
    gForce: landing?.touchdown_g_force ?? null,
  };
}

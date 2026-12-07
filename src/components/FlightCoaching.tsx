import {CheckCircle2,Search,ClipboardList} from 'lucide-react';
import {flightCoaching,type CoachingInput} from '../services/flightCoaching';
export function FlightCoaching({input,demo=false}:{input:CoachingInput;demo?:boolean}) {
  const review = flightCoaching(input);
  if (!input.landing || (input.landing.touchdown_vs_fpm == null && !input.landing.landing_count)) return null;
  return <section className="flight-coaching" aria-label="Post-flight coaching"><header><h2>Landing review</h2><p>{demo?'Demo · ':''}Recorded facts from this flight. Use the local recorded-flight replay to review samples. The website debrief retains the full report and detailed analysis.</p></header>
    <p className="coaching-touchdown">ACARS touchdown record <strong>{review.touchdown!==null?review.touchdown+' ft/min':'not recorded'}</strong> · G-force <strong>{review.gForce!==null?review.gForce.toFixed(2)+' G':'not recorded'}</strong></p>
    <div className="coaching-columns"><section><h3><CheckCircle2 size={17}/>What went well</h3>{review.good.length?<ul>{review.good.map(t=><li key={t}>{t}</li>)}</ul>:<p>No positive conclusion is supported by the available checks.</p>}</section>
    <section><h3><Search size={17}/>Review next</h3>{review.attention.length?<ul>{review.attention.map(t=><li key={t}>{t}</li>)}</ul>:<p>No issue was identified by these recorded checks. This is not a complete assessment.</p>}</section>
    <section><h3><ClipboardList size={17}/>Not recorded</h3>{review.missing.length?<ul>{review.missing.map(t=><li key={t}>{t}</li>)}</ul>:<p>The listed approach and touchdown fields were recorded.</p>}</section></div>
    <small>The recorded touchdown rate can use the last airborne sample when a native touchdown reading is unavailable; this record does not distinguish that source. Approach gates screen only bank and descent rate. They do not assess VREF, configuration, localizer/glideslope capture or airline stability criteria.</small>
  </section>;
}

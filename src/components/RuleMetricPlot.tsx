import {useMemo} from "react";
import type {RecordingCheckpoint,RuleEvent} from "../types/acars";
import {ruleReplaySeries} from "../services/localReplay";
export function RuleMetricPlot({recording,event}:{recording:RecordingCheckpoint|null;event:RuleEvent}){
 const plot=useMemo(()=>{
  const data=ruleReplaySeries(recording,event);if(!data)return null;
  const values=data.points.flatMap(p=>p.value===null?[]:[p.value]);if(!values.length)return {...data,path:'',low:0,high:0,thresholdY:0};
  const low=Math.min(data.threshold,...values),high=Math.max(data.threshold,...values),span=Math.max(1,high-low),pad=span*.15;
  const y=(n:number)=>110-(n-low+pad)/(span+2*pad)*90;
  let path='',previous:number|null=null;
  for(const point of data.points){if(point.value===null){previous=null;continue;}path+=`${previous===null||point.time-previous>15000?'M':'L'}${(40+(point.time-data.eventTime+60000)/120000*920).toFixed(1)},${y(point.value).toFixed(1)} `;previous=point.time;}
  return {...data,path,low,high,thresholdY:y(data.threshold)};
 },[recording,event]);
 if(!plot)return <p className="brief-observation">No corresponding recorded metric column is available for this rule.</p>;
 const label=plot.metric.replaceAll('_',' ');
 return <figure className="rule-metric-plot"><figcaption>Recorded {label} · one minute either side of the event</figcaption>{plot.path?<><svg viewBox="0 0 1000 140" preserveAspectRatio="none" role="img" aria-label={`${label} recorded samples around the rule event; dashed line is its original threshold, vertical marker is event time. Missing values and gaps over 15 seconds break the line.`}><path d={plot.path} className="replay-altitude"/><line x1="40" x2="960" y1={plot.thresholdY} y2={plot.thresholdY} className="rule-plot-threshold"/><line x1="500" x2="500" y1="16" y2="120" className="replay-cursor"/></svg><div className="replay-profile-times"><time>{new Date(plot.eventTime-60000).toISOString().slice(11,19)} UTC</time><span>Event · dashed threshold {plot.threshold}</span><time>{new Date(plot.eventTime+60000).toISOString().slice(11,19)} UTC</time></div><p>Recorded range {Number(plot.low.toFixed(2))}–{Number(plot.high.toFixed(2))}. Missing samples stay missing; a chart gap is not a continuous match.</p></>:<p>No samples of this metric were recorded near the event.</p>}</figure>;
}

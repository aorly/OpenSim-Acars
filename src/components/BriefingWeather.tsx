import { Cloud, CloudSun, Eye, Gauge, RefreshCw, Thermometer, Wind } from "lucide-react";
import { decodeMetar, type MetarEntry } from "../services/metarService";
import { metarObservation } from "./flightOverview";
interface Props { airport:string;entry:MetarEntry|null;mode:"raw"|"decode";onRefresh:()=>void;refreshing:boolean; }
export function BriefingWeather({airport,entry,mode,onRefresh,refreshing}:Props) {
  const decoded=entry ? decodeMetar(entry.raw) : null;
  const observation=entry ? metarObservation(entry.raw) : null;
  const valid=!!entry && !!observation;
  const source=entry?.source==="vatsim" ? "VATSIM METAR" : entry?.source==="simbrief" ? "Saved SimBrief report" : "Source unspecified";
  const tafSource=entry?.tafSource==="aviationweather" ? "Aviation Weather Center" : entry?.tafSource==="simbrief" ? "Saved SimBrief forecast" : "Forecast source unspecified";
  const fields=decoded ? [["Wind",decoded.wind,Wind],["Visibility",decoded.visibility,Eye],["Altimeter",decoded.qnh,Gauge],["Cloud cover",decoded.clouds,Cloud],["Temperature / dew point",decoded.tempDew,Thermometer]] as const : [];
  const forecast=entry?.taf?.trim();
  return <div className="brief-weather-layout">
    <section className="brief-weather-now" aria-label={`${airport} current weather`}>
      <div className="brief-section-heading"><h2>Current conditions</h2><CloudSun size={24}/></div>
      <div className="brief-observation"><span>{valid ? source : "Weather unavailable"}</span>{observation && <span className={observation.stale?"brief-stale":""}>{new Date(observation.iso).toLocaleString("en-GB",{day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",timeZone:"UTC"})} UTC{observation.stale?" · older than 90 min":""}</span>}</div>
      {!valid ? <div className="brief-empty"><p>{entry ? "This report has no usable observation time. Read the original text below or retry the weather request." : "Load the airport weather to see the latest available report."}</p><button type="button" className="efb-pill-btn" disabled={refreshing} onClick={onRefresh}><RefreshCw size={15}/>{refreshing?"Checking weather…":"Load airport weather"}</button>{entry && <pre className="brief-raw">{entry.raw}</pre>}</div>
      : mode==="raw" ? <pre className="brief-raw">{entry.raw}</pre>
      : <><div className="brief-weather-grid">{fields.map(([label,value,Icon])=><div key={label} className="brief-weather-fact"><Icon size={20}/><span>{label}</span><strong>{value}</strong></div>)}</div><details className="brief-original"><summary>Original METAR</summary><pre className="brief-raw">{entry.raw}</pre></details></>}
      {decoded && valid && <p className="brief-category"><span className={`wx-dot ${decoded.flightCategory}`}/>{decoded.flightCategory==="UNK" ? "Category unavailable · report incomplete" : `${decoded.flightCategory} · derived from reported visibility and ceiling`}</p>}
    </section>
    <section className="brief-forecast" aria-label={`${airport} forecast`}><div className="brief-section-heading"><h2>Forecast</h2><span>TAF</span></div>{forecast ? <><p className="brief-observation">{tafSource} · issued/valid times in report</p><pre className="brief-taf">{forecast.replace(/\s+(?=(?:TEMPO|BECMG|FM\d{6}|PROB\d{2})\b)/g,"\n\n")}</pre></> : <div className="brief-empty"><Cloud size={28}/><strong>No forecast available</strong><p>A live TAF could not be retrieved and no saved forecast is available. You can retry independently of the flight plan.</p><button type="button" className="efb-pill-btn" disabled={refreshing} onClick={onRefresh}><RefreshCw size={14}/>{refreshing?"Checking…":"Retry weather"}</button></div>}</section>
  </div>;
}

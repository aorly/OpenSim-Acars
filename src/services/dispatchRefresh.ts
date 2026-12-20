import type {ActiveDispatch} from '../types/acars';
const sameAirport=(a:string,b:string)=>a.trim().toUpperCase()===b.trim().toUpperCase();
const absent=(v:unknown)=>v==null||v===''||(Array.isArray(v)&&v.length===0);
export function needsBriefingRefresh(dispatch:ActiveDispatch|null) {
  return !!dispatch && (!dispatch.simbrief.ofp_id || !dispatch.simbrief.route || !dispatch.simbrief.ofp_text || !dispatch.simbrief.loadsheet);
}
/** An active recording can gain missing documents, never another booking/tail or a replacement OFP. */
export function refreshFlightDispatch(current:ActiveDispatch|null,incoming:ActiveDispatch|null,active:boolean):ActiveDispatch|null {
  if(!active) {
    if(current && incoming && current.flight_id===incoming.flight_id && current.bid_id===incoming.bid_id && current.aircraft?.id===incoming.aircraft?.id && sameAirport(current.departure.icao,incoming.departure.icao) && sameAirport(current.arrival.icao,incoming.arrival.icao) && current.simbrief.ofp_id && !incoming.simbrief.ofp_id) return {...incoming,simbrief:current.simbrief};
    return incoming;
  }
  if(!current || !incoming || current.flight_id!==incoming.flight_id || current.bid_id!==incoming.bid_id || current.aircraft?.id!==incoming.aircraft?.id || !sameAirport(current.departure.icao,incoming.departure.icao) || !sameAirport(current.arrival.icao,incoming.arrival.icao))return current;
  // Backfill older checkpoints only for this exact bid and tail, including flights without an OFP.
  if(current.aircraft?.id && !current.aircraft.cabin_layout && incoming.aircraft?.cabin_layout)
    current={...current,aircraft:{...current.aircraft,cabin_layout:incoming.aircraft.cabin_layout}};
  if(current.simbrief.ofp_id && current.simbrief.ofp_id!==incoming.simbrief.ofp_id)return current;
  if(!incoming.simbrief.ofp_id)return current;
  const simbrief=current.simbrief.ofp_id?{...current.simbrief}:{...incoming.simbrief};
  if(current.simbrief.ofp_id)for(const key of Object.keys(incoming.simbrief) as Array<keyof ActiveDispatch['simbrief']>)if(absent(simbrief[key])&&!absent(incoming.simbrief[key]))Object.assign(simbrief,{[key]:incoming.simbrief[key]});
  return {...current,simbrief,departure:{...current.departure,runways:current.departure.runways?.length?current.departure.runways:incoming.departure.runways},arrival:{...current.arrival,runways:current.arrival.runways?.length?current.arrival.runways:incoming.arrival.runways},alternate_icao:current.alternate_icao??incoming.alternate_icao,alternate:current.alternate??incoming.alternate};
}

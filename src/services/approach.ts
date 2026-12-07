import type {RunwayEnd, SimSnapshot} from '../types/acars';

const rad = Math.PI / 180;
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const position = (lat: number, lon: number) => finite(lat) && finite(lon) && Math.abs(lat) < 85 && Math.abs(lon) <= 180;
const deltaLon = (a: number, b: number) => ((a - b + 540) % 360) - 180;
export const runwayId = (id: string) => id.toUpperCase().replace(/^RWY?\s*/, '').replace(/^0(?=\d)/, '');

/** Local runway-relative geometry, bounded to 30 NM and away from polar singularities. */
export function runwayGeometry(runway: RunwayEnd, aircraft?: {lat: number; lon: number}) {
  if (!position(runway.lat, runway.lon) || !position(runway.end_lat, runway.end_lon)) return null;
  const east = deltaLon(runway.end_lon, runway.lon) * Math.cos(runway.lat * rad) * 111320;
  const north = (runway.end_lat - runway.lat) * 111320;
  const lengthM = Math.hypot(east, north);
  if (lengthM < 100 || lengthM > 10000) return null;
  const bearingTrue = (Math.atan2(east, north) / rad + 360) % 360;
  if (!aircraft || !position(aircraft.lat, aircraft.lon)) return {lengthM, bearingTrue, alongM: null, rightM: null};
  const x = deltaLon(aircraft.lon, runway.lon) * Math.cos(runway.lat * rad) * 111320;
  const y = (aircraft.lat - runway.lat) * 111320;
  if (Math.hypot(x, y) > 30 * 1852) return {lengthM, bearingTrue, alongM: null, rightM: null};
  return {lengthM, bearingTrue, alongM: (x * east + y * north) / lengthM, rightM: (x * north - y * east) / lengthM};
}
export function approachWind(sim: SimSnapshot, bearingTrue: number) {
  const known = sim.connected && sim.metric_availability?.wind_dir_deg !== false && sim.metric_availability?.wind_speed_kt !== false;
  if (!known || !finite(sim.wind_dir_deg) || !finite(sim.wind_speed_kt) || sim.wind_speed_kt < 0 || sim.wind_speed_kt > 250) return null;
  const angle = (sim.wind_dir_deg - bearingTrue) * rad;
  return {headwind: sim.wind_speed_kt * Math.cos(angle), fromRight: sim.wind_speed_kt * Math.sin(angle)};
}
export function configurationReading(sim: SimSnapshot, metric: keyof SimSnapshot, on: string, off: string) {
  if (!sim.connected || sim.metric_availability?.[metric] === false || typeof sim[metric] !== 'boolean') return 'Not recorded';
  return sim[metric] ? on : off;
}

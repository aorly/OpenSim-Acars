import { invoke } from '@tauri-apps/api/core';
import type { BackendAdapter } from './acarsApi';

export type AtisNetwork='IVAO'|'VATSIM';
export type AtisReport={network:AtisNetwork;icao:string;text:string;received:string};
export async function detectAtisNetwork(adapter:BackendAdapter):Promise<AtisNetwork>{
  const ids=await adapter.networkIds?.().catch(()=>null);
  const candidates:[AtisNetwork,string][]=[];
  if(ids?.ivao_id)candidates.push(['IVAO',String(ids.ivao_id)]);
  if(ids?.vatsim_id)candidates.push(['VATSIM',String(ids.vatsim_id)]);
  const results=await Promise.allSettled(candidates.map(([network,id])=>invoke<boolean>('network_presence',{network,id})));
  const matches=candidates.filter((_,i)=>results[i].status==='fulfilled' && results[i].value).map(([name])=>name);
  if(matches.length>1)throw new Error('Active on '+matches.join(' and ')+'. Choose a source for this flight.');
  if(!ids || results.some(r=>r.status==='rejected'))throw new Error('Network detection incomplete. Retry or choose a source.');
  if(matches.length===1)return matches[0];
  throw new Error(candidates.length===0?'Add your IVAO VID or VATSIM CID to your airline profile or select a source.':'No active pilot connection found. Connect, retry, or select a source.');
}

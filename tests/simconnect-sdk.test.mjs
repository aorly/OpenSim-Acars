import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import path from 'node:path';

const candidates=[process.env.MSFS_SDK&&path.join(process.env.MSFS_SDK,'SimConnect SDK/include/SimConnect.h'),'C:/MSFS 2024 SDK/SimConnect SDK/include/SimConnect.h','C:/MSFS SDK/SimConnect SDK/include/SimConnect.h'].filter(Boolean);
let header;
for(const name of candidates){try{await access(name);header=await readFile(name,'utf8');break;}catch{}}
function enumeration(name){
 const start=header.indexOf('SIMCONNECT_ENUM '+name);assert.ok(start>=0,name+' enum in installed SDK');
 const block=header.slice(header.indexOf('{',start)+1,header.indexOf('}',start)).replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\n]*/g,'');
 let next=0;const values={};
 for(const raw of block.split(',')){const match=raw.trim().match(/^(SIMCONNECT_[A-Z0-9_]+)(?:\s*=\s*(\d+))?$/);if(!match)continue;if(match[2])next=Number(match[2]);values[match[1]]=next++;}
 return values;
}
test('native SimConnect IDs match the installed Microsoft SDK header',{skip:!header},async()=>{
 const source=await readFile(new URL('../src-tauri/src/sim/simconnect.rs',import.meta.url),'utf8');
 for(const [group,keys] of [['SIMCONNECT_DATATYPE',['SIMCONNECT_DATATYPE_FLOAT64','SIMCONNECT_DATATYPE_STRING256']],['SIMCONNECT_RECV_ID',['SIMCONNECT_RECV_ID_SIMOBJECT_DATA','SIMCONNECT_RECV_ID_CLIENT_DATA']],['SIMCONNECT_PERIOD',['SIMCONNECT_PERIOD_SIM_FRAME','SIMCONNECT_PERIOD_SECOND']]]){
  const expected=enumeration(group);
  for(const key of keys){const match=source.match(new RegExp('const '+key+':\\s*u32\\s*=\\s*(\\d+)'));assert.ok(match,key+' in reader');assert.equal(Number(match[1]),expected[key],key+' agrees with SDK');}
 }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const root=new URL('../msfs-bridge/',import.meta.url);
const module=new WebAssembly.Module(fs.readFileSync(new URL('package/opensim-acars-telemetry/modules/OpenSimAcarsTelemetry.wasm',root)));
test('compiled simulator module reads real zeros, marks missing vars and never controls aircraft',()=>{
 const allowed=['SimConnect_Open','SimConnect_MapClientDataNameToID','SimConnect_CreateClientData','SimConnect_AddToClientDataDefinition','SimConnect_SubscribeToSystemEvent','SimConnect_CallDispatch','SimConnect_Close','check_named_variable','get_named_variable_value','SimConnect_SetClientData'];
 for(const imp of WebAssembly.Module.imports(module))assert.ok(allowed.includes(imp.name),'unexpected simulator import '+imp.name);
 let instance,callback,packet,readCount=0,existsCount=0;
 const string=p=>{const b=new Uint8Array(instance.exports.memory.buffer);let end=p;while(b[end])end++;return new TextDecoder().decode(b.slice(p,end));};
 const env=Object.fromEntries(allowed.map(name=>[name,()=>0]));
 env.SimConnect_Open=p=>{new DataView(instance.exports.memory.buffer).setBigUint64(p,1n,true);return 0;};
 env.SimConnect_CallDispatch=(_,fn)=>{callback=fn;return 0;};
 env.check_named_variable=p=>{existsCount++;return string(p)==='S_MIP_PARKING_BRAKE'?42:-1;};
 env.get_named_variable_value=id=>{assert.equal(id,42);readCount++;return 0;};
 env.SimConnect_MapClientDataNameToID=(_,p,id)=>{assert.equal(string(p),"OpenSimACARS.ReadOnly.LVars.V1");assert.equal(id,1);return 0;};
 env.SimConnect_SetClientData=(_,channel,definition,flags,reserved,size,p)=>{assert.equal(channel,1);assert.equal(definition,1);packet=new Uint8Array(instance.exports.memory.buffer).slice(p,p+size);return 0;};
 instance=new WebAssembly.Instance(module,{env});instance.exports.module_init();
 assert.equal(typeof callback,'number');
 const ptr=8192,view=new DataView(instance.exports.memory.buffer);
 view.setUint32(ptr,32,true);view.setUint32(ptr+8,7,true);view.setFloat32(ptr+24,60,true);view.setFloat32(ptr+28,1,true);
 const dispatch=instance.exports.__indirect_function_table.get(callback);
 for(let i=0;i<16;i++)dispatch(ptr,32,0);
 assert.ok(packet);const wire=new DataView(packet.buffer,packet.byteOffset,packet.byteLength);
 const header=fs.readFileSync(new URL('variables.h',root),'utf8');const names=[...header.matchAll(/^    "([^"]+)",/gm)].map(m=>m[1]);
 const reader=fs.readFileSync(new URL('../src-tauri/src/sim/simconnect.rs',root),'utf8');
 const nativeNames=[...reader.split('pub const SUBSCRIBED_LVARS: &[&str] = &[')[1].split('];')[0].matchAll(/"([^"\n]+)"/g)].map(m=>m[1]);
 assert.deepEqual(names,nativeNames,'rebuild the WASM companion after changing native subscriptions');
 assert.equal(new Set(names).size,names.length,'subscription names must be unique');
 const hash=names.reduce((h,n)=>[...new TextEncoder().encode(n+'\0')].reduce((v,b)=>Math.imul(v^b,16777619)>>>0,h),2166136261);
 assert.equal(wire.getUint32(12,true),hash,'compiled WASM matches the current native subscription schema');
 assert.equal(wire.getUint32(0,true),1);assert.equal(wire.getUint32(4,true),names.length);
 assert.equal(wire.getUint32(12,true),Number(header.match(/schema_hash = (\d+)/)[1]));
 assert.equal(existsCount,names.length);assert.equal(readCount,1);
 for(let i=0;i<names.length;i++){const value=wire.getFloat64(16+8*i,true);if(names[i]==='S_MIP_PARKING_BRAKE')assert.equal(value,0);else assert.ok(Number.isNaN(value));}
 instance.exports.module_deinit();
});

// Guard the native bridge boundary as well as the compiled companion above.
test('native simulator readers import only the telemetry API surface',()=>{
 const allowed=new Set(['SimConnect_Open','SimConnect_Close','SimConnect_AddToDataDefinition','SimConnect_RequestDataOnSimObject','SimConnect_RequestDataOnSimObjectType','SimConnect_GetNextDispatch','SimConnect_RequestFacilitiesList_EX1','SimConnect_AddToFacilityDefinition','SimConnect_RequestFacilityData','SimConnect_MapClientDataNameToID','SimConnect_AddToClientDataDefinition','SimConnect_RequestClientData','SimConnect_SetClientData']);
 for(const name of ['simconnect.rs','read_only_lvars.rs','mobiflight.rs']){
  const source=fs.readFileSync(new URL('../src-tauri/src/sim/'+name,root),'utf8');
  const imports=[...source.matchAll(/b"(SimConnect_[^"]+)"/g)].map(m=>m[1]);
  assert.ok(imports.length,'reader imports must be found');
  for(const api of imports)assert.ok(allowed.has(api),`${name}: review unexpected simulator API ${api}`);
 }
});

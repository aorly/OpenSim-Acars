import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir,stat} from 'node:fs/promises';
import {MessageChannel} from 'node:worker_threads';
import vm from 'node:vm';
const root=new URL('../dist/assets/',import.meta.url);
test('production build ships and references a real MapLibre worker that initializes without a CDN',async()=>{
 const files=await readdir(root);const workers=files.filter(name=>/^maplibre-gl-worker-.*\.js$/.test(name));
 assert.equal(workers.length,1,'Build must contain exactly one bundled worker');
 const worker=workers[0],source=await readFile(new URL(worker,root),'utf8');
 assert.ok((await stat(new URL(worker,root))).size>100000,'Worker must be executable code, not SPA fallback HTML');
 assert.ok(!source.trimStart().startsWith('<'));
 const appName=files.find(name=>/^index-.*\.js$/.test(name));assert.ok(appName);
 const app=await readFile(new URL(appName,root),'utf8');assert.ok(app.includes(worker),'Main app must reference the emitted worker');
 const listeners=[],channels=[];class WorkerGlobalScope {}
 const self=Object.assign(new WorkerGlobalScope(),{addEventListener:(type,fn)=>listeners.push([type,fn]),removeEventListener(){},postMessage(){}});
 class TrackedChannel extends MessageChannel {constructor(){super();channels.push(this);}}
 const context={self,WorkerGlobalScope,MessageChannel:TrackedChannel,console,performance:{now:()=>0},setTimeout,clearTimeout,TextDecoder,TextEncoder,URL,Blob,AbortController,fetch};
 try {vm.runInNewContext(source,context,{timeout:5000,filename:worker});
 assert.ok(listeners.some(([type])=>type==='message'),'Worker must register its real message handler');
 } finally {for(const channel of channels){channel.port1.close();channel.port2.close();}}
});

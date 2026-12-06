import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const src=fs.readFileSync(new URL('../src/services/softwareUpdates.ts',import.meta.url),'utf8');
const {outputText}=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {updateInstallBlocked,updateProgress,initialUpdateStatus}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
test('active, starting, interrupted and unsubmitted flights defer installation',()=>{
 const clean={active:false,starting:false,interrupted:false,submissionPending:false};assert.equal(updateInstallBlocked(clean),false);
 for(const field of Object.keys(clean))assert.equal(updateInstallBlocked({...clean,[field]:true}),true,field);
});
test('download progress handles unknown size, clamps bounds and never reports fake completion',()=>{
 assert.equal(updateProgress(initialUpdateStatus),null);assert.equal(updateProgress({...initialUpdateStatus,downloaded:50,total:100}),50);
 assert.equal(updateProgress({...initialUpdateStatus,downloaded:300,total:100}),100);assert.equal(updateProgress({...initialUpdateStatus,downloaded:50,total:Infinity}),null);
 assert.equal(updateProgress({...initialUpdateStatus,downloaded:NaN,total:100}),null);
});
test('release build requires signed/version-bound update artifacts without an unguarded frontend install capability',()=>{
 const config=JSON.parse(fs.readFileSync(new URL('../src-tauri/tauri.conf.json',import.meta.url),'utf8'));
 assert.equal(config.bundle.createUpdaterArtifacts,true);assert.equal(config.plugins.updater.requireSignedVersion,true);
 assert.ok(config.plugins.updater.pubkey.length>50);assert.equal(Buffer.from(config.plugins.updater.pubkey,'base64').toString('utf8').replace(/\r\n/g,'\n'),fs.readFileSync(new URL('fixtures/updater-public.pub',import.meta.url),'utf8').replace(/\r\n/g,'\n'));assert.ok(config.plugins.updater.endpoints.every(u=>u.startsWith('https://github.com/')));
 const capability=JSON.parse(fs.readFileSync(new URL('../src-tauri/capabilities/default.json',import.meta.url),'utf8'));
 assert.ok(capability.permissions.every(p=>!String(p).startsWith('updater:')),'installation must go through the native flight guard');
});

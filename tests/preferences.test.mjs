import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
const {outputText}=ts.transpileModule(fs.readFileSync(new URL('../src/services/preferences.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
const {defaultPreferences,preferencesKey,credentialsKey,loadPreferences,savePreferences,loadConnection,saveConnection,normalizeApiUrl,verifyAndSaveConnection}=await import('data:text/javascript;base64,'+Buffer.from(outputText).toString('base64'));
function memory(){const data=new Map();return {getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k),data};}
test('preferences survive restart and remain independent of the installed app version',()=>{
 const store=memory();const settings={...defaultPreferences,theme:'light',autoStart:true,autoFile:true,audioEnabled:false,simProvider:'xplane',discordRpcEnabled:false,sceneryFolder:'D:/Scenery',alwaysOnTop:true,rememberKey:false};savePreferences(store,settings);assert.deepEqual(loadPreferences(store),settings);assert.equal(preferencesKey,'opensim_acars_preferences_v1');assert.equal(store.data.size,1);
});
test('legacy compact settings are ignored without losing other preferences',()=>{
 const store=memory();
 store.setItem(preferencesKey,JSON.stringify({tabletMode:false,showMap:true,alwaysOnTop:true,theme:'light'}));
 assert.deepEqual(loadPreferences(store),{...defaultPreferences,alwaysOnTop:true,theme:'light'});
});
test('missing, corrupt and wrong-type values recover with safe defaults',()=>{
 const store=memory();assert.deepEqual(loadPreferences(store),defaultPreferences);store.setItem(preferencesKey,'{broken');assert.deepEqual(loadPreferences(store),defaultPreferences);store.setItem(preferencesKey,JSON.stringify({theme:'neon',autoStart:'true',simProvider:'other',sceneryFolder:3,audioEnabled:false}));assert.deepEqual(loadPreferences(store),{...defaultPreferences,audioEnabled:false});
});
test('existing saved connection and Hoppie value are read without clearing or renaming them',()=>{
 const store=memory();store.setItem(credentialsKey,JSON.stringify({apiBaseUrl:'https://airline.test/api/v1/acars',apiKey:'fixture-only-key'}));store.setItem('jgo_acars_hoppie_logon','fixture-only-hoppie');const before=new Map(store.data);assert.equal(loadConnection(store,'https://fallback.test/api',true).apiKey,'fixture-only-key');assert.deepEqual(store.data,before);
});
test('forget-key choice preserves URL without persisting or restoring the API key',()=>{
 const store=memory();saveConnection(store,{apiBaseUrl:'https://airline.test',apiKey:'fixture-only-key',rememberKey:true});assert.equal(loadConnection(store,'',true).apiKey,'fixture-only-key');assert.equal(loadConnection(store,'',false).apiKey,'');saveConnection(store,{apiBaseUrl:'https://airline.test',apiKey:'fixture-only-key',rememberKey:false});assert.equal(store.getItem(credentialsKey).includes('fixture-only-key'),false);assert.equal(loadConnection(store,'',false).apiBaseUrl,'https://airline.test/api/v1/acars');
});
test('URL normalization supports site URLs, legacy API and custom endpoints',()=>{
 assert.equal(normalizeApiUrl(' https://airline.test/ '),'https://airline.test/api/v1/acars');assert.equal(normalizeApiUrl('https://airline.test/api/'),'https://airline.test/api');assert.equal(normalizeApiUrl('https://airline.test/custom/acars'),'https://airline.test/custom/acars');assert.equal(normalizeApiUrl('http://127.0.0.1:8080/'),'http://127.0.0.1:8080/api/v1/acars');
 for(const value of ['not-url','javascript:alert(1)','http://airline.test','https://user:pass@airline.test','https://airline.test?key=secret','https://airline.test/#x'])assert.throws(()=>normalizeApiUrl(value));
});
test('storage errors do not erase data or claim a successful save',()=>{
 const broken={getItem(){throw new Error('denied');},setItem(){throw new Error('full');}};assert.deepEqual(loadPreferences(broken),defaultPreferences);assert.throws(()=>savePreferences(broken,defaultPreferences),/full/);assert.throws(()=>saveConnection(broken,{apiBaseUrl:'https://airline.test',apiKey:'fixture',rememberKey:true}),/full/);
});

test('failed authentication or saved-flight validation keeps the previous credentials untouched',async()=>{
 const store=memory();const old={apiBaseUrl:'https://old-airline.test',apiKey:'old-fixture',rememberKey:true};saveConnection(store,old);const before=store.getItem(credentialsKey);
 await assert.rejects(verifyAndSaveConnection(store,{...old,apiBaseUrl:'https://new-airline.test',apiKey:'new-fixture'},async()=>{throw new Error('Rejected by airline');}),/Rejected/);
 assert.equal(store.getItem(credentialsKey),before);
});
test('successful connection is saved only after verification completes',async()=>{
 const store=memory();const connection={apiBaseUrl:'https://airline.test',apiKey:'fixture-only',rememberKey:true};let finish;const pending=verifyAndSaveConnection(store,connection,()=>new Promise(resolve=>{finish=resolve;}));assert.equal(store.getItem(credentialsKey),null);finish({pilot:'fixture'});assert.deepEqual(await pending,{pilot:'fixture'});assert.equal(loadConnection(store,'',true).apiKey,'fixture-only');
});

test('application identity stays stable so updates reuse the same saved-settings location',()=>{
 const config=JSON.parse(fs.readFileSync(new URL('../src-tauri/tauri.conf.json',import.meta.url),'utf8'));assert.equal(config.identifier,'org.opensim.acars');
});

import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync,spawnSync} from 'node:child_process';
const root=path.resolve(import.meta.dirname,'..');
const env={...process.env};
try {
 if(!env.TAURI_SIGNING_PRIVATE_KEY){
  const folder=path.join(os.homedir(),'.tauri','opensim-acars');
  const key=path.join(folder,'update-signing.key'),password=path.join(folder,'update-signing.password.dpapi');
  if(!fs.existsSync(key)||!fs.existsSync(password))throw new Error('Provide TAURI_SIGNING_PRIVATE_KEY and TAURI_SIGNING_PRIVATE_KEY_PASSWORD, or configure the protected local signing backup.');
  const script="Add-Type -AssemblyName System.Security; [Convert]::ToBase64String([System.Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes('"+password.replaceAll("'","''")+"'),$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser))";
  env.TAURI_SIGNING_PRIVATE_KEY=key;
  env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD=Buffer.from(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],{encoding:'utf8',windowsHide:true}).trim(),'base64').toString('utf8');
 }
 const result=spawnSync(process.execPath,[path.join(root,'node_modules/@tauri-apps/cli/tauri.js'),'build',...process.argv.slice(2)],{cwd:root,env,stdio:'inherit',windowsHide:true});
 process.exitCode=result.status??1;
}catch(error){console.error(error instanceof Error?error.message:'Signed build failed.');process.exitCode=1;}

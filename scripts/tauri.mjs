import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
export function commandSpec(args){return args[0]==='build'?{script:path.join(root,'scripts/build-signed.mjs'),args:args.slice(1)}:{script:path.join(root,'node_modules/@tauri-apps/cli/tauri.js'),args};}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===import.meta.url){const spec=commandSpec(process.argv.slice(2));const result=spawnSync(process.execPath,[spec.script,...spec.args],{cwd:root,env:process.env,stdio:'inherit',windowsHide:true});process.exitCode=result.status??1;}

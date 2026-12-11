import { readdir,writeFile,mkdir } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const files=[];
for (const folder of ['tests','server/account-approvals/tests','server/ask-name-validator']) {
  for (const file of (await readdir(folder)).sort()) {
    if ((folder==='tests' ? /\.(cjs|mjs|py)$/ : /\.test\.(cjs|mjs)$/).test(file)) files.push(path.join(folder,file));
  }
}
const results=[];
async function worker(){
  for (let file; (file=files.shift());) {
    const python=file.endsWith('.py');
    const command=python?(process.env.PYTHON || (process.platform==='win32'?'python':'python3')):process.execPath;
    const result=await new Promise(resolve=>{
      const child=spawn(command,python?['-B',file]:[file],{stdio:['ignore','pipe','pipe'],env:{...process.env,PYTHONUTF8:'1'}});
      let output='';for(const stream of [child.stdout,child.stderr]) stream.on('data',chunk=>{output=(output+chunk).slice(-10000);});
      child.on('error',e=>resolve({code:1,output:e.message}));child.on('close',code=>resolve({code,output}));
    });
    console.log((result.code===0?'PASS ':'FAIL ')+file);
    if(result.code!==0)console.error(result.output);
    results.push({file,passed:result.code===0});
  }
}
await Promise.all(Array.from({length:3},worker));
await mkdir('.build',{recursive:true});await writeFile('.build/test-results.json',JSON.stringify(results,null,2)+'\n');
console.log(results.filter(x=>x.passed).length+' / '+results.length+' suites passed');
if(results.some(x=>!x.passed))process.exitCode=1;

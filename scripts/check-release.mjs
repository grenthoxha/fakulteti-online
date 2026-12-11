import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
const html=await readFile('index.html','utf8');
assert.equal(html,await readFile('fakulteti-online.html','utf8'));
const source=await readFile('sw-static.js','utf8');
const {urls}=JSON.parse(source.slice('self.FakultetiStatic='.length).trim().replace(/;$/,''));
const hashes=new Map();
for(const url of urls){
  const [file,revision]=url.split('?v=');
  const bytes=await readFile(file);
  assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,16),revision,file);
  hashes.set(file,bytes);
}
const size=chunk=>gzipSync(chunk).length;
let initialJs=0;
for(const tag of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)){
  const url=tag[1].match(/src="([^"]+)"/)?.[1];
  if(url) {assert.ok(url.startsWith('./'),'startup scripts must be first party');initialJs+=size(await readFile(url.split('?')[0]));}
  else initialJs+=size(tag[2]);
}
assert.ok(initialJs<=250*1024,'initial compressed JavaScript '+initialJs);
const manifest=JSON.parse(await readFile('manifest.webmanifest','utf8'));
for(const rel of [manifest.id,manifest.start_url,manifest.scope,...manifest.icons.map(x=>x.src)])assert.ok(rel.startsWith('./'));
console.log(JSON.stringify({entryGzipBytes:size(html),initialJavascriptGzipBytes:initialJs,workspaceGzipBytes:size(hashes.get('./assets/web-workspace.min.js')),academyGzipBytes:size(hashes.get('./assets/web-academy.min.js'))}));

import {build,transform} from 'esbuild';
import postcss from 'postcss';
import tailwind from 'tailwindcss';
import config from '../src/styles/tailwind.cjs';
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
const read = async file => (await readFile(file,'utf8')).replace(/\r\n/g,'\n');
const publicBundles=[];
async function asset(name, extension, bytes) {
  const filename = 'web-'+name+'.min.'+extension;
  await writeFile('assets/'+filename,bytes);
  const url='./assets/'+filename+'?v='+createHash('sha256').update(bytes).digest('hex').slice(0,16);
  publicBundles.push(url);
  return url;
}
const js=async source=>(await transform(source,{target:'es2020',minify:true,legalComments:'inline',charset:'utf8'})).code;
const shared = await Promise.all(['react-hooks','error-boundary','modal','student-name','registration','installation'].map(n=>read('src/'+n+'.js')));
let html=await read('src/shell.html');
const runtime=await read('src/runtime.js');
const app=await read('src/app.js');
const academy=await asset('academy','js',await js((await read('src/features/story-rail.js'))+'\n'+(await read('src/features/academy.js'))+'\nwindow.FakultetiAcademyComponent=AcademyApp;'));
const deferred = [];
const early = [];
// Body libraries keep their original order and currentScript directory for PDF and catalog URLs.
html=html.replace(/(<body\b[\s\S]*?)<!-- application -->/,(_,body)=>{
  const remaining=body.replace(/<script src="\.\/(assets\/[\w-]+\.js)(?:\?[^"]*)?"><\/script>/g,(_,file)=>{
    (/\/(local-auth-ui|account-approvals|account-alerts|admin-alerts|admin-access|cloud-account-ui)\.js$/.test(file)?early:deferred).push(file);return '';
  });
  return remaining+'<!-- application -->';
});
const joined=async files=>(await Promise.all(files.map(read))).join('\n;\n');
const lazyAcademy = `const AcademyComponent=React.lazy(async()=>{
  const url=new URL(${JSON.stringify(academy)},document.baseURI);
  if(location.protocol==='file:') await classic(url.href); else await import(url.href);
  return {default:window.FakultetiAcademyComponent};
});
function AcademyApp(props){return React.createElement(React.Suspense,{fallback:launchMark()},React.createElement(AcademyComponent,props));}`;
const markdown=(await build({stdin:{contents:"import {marked} from 'marked';import purify from 'dompurify';window.marked=marked;window.DOMPurify=purify;",resolveDir:process.cwd()},format:'iife',bundle:true,treeShaking:true,minify:true,write:false,legalComments:'inline'})).outputFiles[0].text;
const core=await asset('workspace','js',markdown+'\n'+await js([await joined(deferred),runtime,lazyAcademy,app,'window.FakultetiWorkspaceApp=App;'].join('\n;\n')));
const vendor=await asset('react','js',await joined(['node_modules/react/umd/react.production.min.js','node_modules/react-dom/umd/react-dom.production.min.js']));
html=html.replace('<!-- vendor scripts -->','<script src="'+vendor+'"></script>');
const mount='function mountEntry(App){'+await read('src/mount.js')+'}';
const entry=(await transform(await read('src/entry.ts'),{loader:'ts',target:'es2020',define:{CORE_URL:JSON.stringify(core)}})).code;
const entryURL=await asset('entry','js',await js([await joined(early),...shared,mount,entry].join('\n;\n')));
html=html.replace('<!-- application -->','<script src="'+entryURL+'"></script>');
const utilities=(await postcss([tailwind(config)]).process('@tailwind base;@tailwind components;@tailwind utilities;',{from:undefined})).css;
await mkdir('assets/fonts',{recursive:true});
let fonts='';
for(const [name,family,axis,weights] of [['inter','Inter','wght','300 900'],['literata','Literata','standard','400 600']]){
  const base='node_modules/@fontsource-variable/'+name;
  await copyFile(base+'/LICENSE','assets/fonts/'+name+'-LICENSE.txt');
  for(const subset of ['latin-ext','latin']){
    const file=name+'-'+subset+'-'+axis+'-normal.woff2';
    await copyFile(base+'/files/'+file,'assets/fonts/'+file);
    const range=JSON.parse(await read(base+'/unicode.json'))[subset];
    fonts+="@font-face{font-family:'"+family+"';font-weight:"+weights+";font-style:normal;font-display:swap;src:url('./fonts/"+file+"') format('woff2');unicode-range:"+range+"}\n";
  }
}
const styles=[];
html=html.replace(/<!-- vendor styles -->|<style(?:\s[^>]*)?>([\s\S]*?)<\/style>|<link rel="stylesheet" href="\.\/(assets\/[\w-]+\.css)(?:\?[^"]*)?">/g,(tag,css,file)=>{
  const first=styles.length===0;
  styles.push(file?read(file):css!==undefined?css.replaceAll('./assets/','./'):fonts+utilities);
  return first?'<!-- stylesheet -->':'';
});
const css=(await transform((await Promise.all(styles)).join('\n'),{loader:'css',target:'es2020',minify:true})).code;
html=html.replace('<!-- stylesheet -->','<link rel="stylesheet" href="'+await asset('styles','css',css)+'">');
html=html.replace(/\n[ \t]*\n(?:[ \t]*\n)+/g,'\n\n');
// Pages supports a meta policy. Hash the existing bridge scripts and the fixed print callback.
const inline = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)].map(m=>m[1]).filter(Boolean);
const printCallback = (await read('src/features/academy.js')).match(/<script>([^<]+)<\\\/script>/)?.[1];
if(!printCallback) throw Error('Missing ID-card print callback');
const hashes = [...inline,printCallback].map(code=>"'sha256-"+createHash('sha256').update(code).digest('base64')+"'");
const scriptPolicy = ["'self'", "'wasm-unsafe-eval'", ...hashes, 'https://cdn.sheetjs.com','https://cdnjs.cloudflare.com','https://cdn.jsdelivr.net','https://www.youtube.com','https://s.ytimg.com','https://grenthoxha.github.io/fakulteti-online/assets/vendor/pdfjs/'].join(' ');
html=html.replace("object-src 'none';", "script-src "+scriptPolicy+"; worker-src 'self' blob: https://cdnjs.cloudflare.com https://grenthoxha.github.io/fakulteti-online/assets/vendor/pdfjs/; object-src 'none';");
for(const alias of ['index.html','fakulteti-online.html']) await writeFile(alias,html);


const version=createHash('sha256').update(html+publicBundles.join('|')).digest('hex').slice(0,16);
await writeFile('sw-static.js','self.FakultetiStatic='+JSON.stringify({version,urls:publicBundles})+';\n');

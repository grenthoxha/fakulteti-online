import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
export async function serve(dir) {
  const root = path.resolve(dir);
  const prefix = '/fakulteti-online/';
  const mime = {html:'text/html',css:'text/css',js:'text/javascript',mjs:'text/javascript',json:'application/json',woff2:'font/woff2',png:'image/png',webmanifest:'application/manifest+json'};
  const server = createServer(async (request, response) => {
    try {
      const pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      const file = path.resolve(root, '.' + pathname.slice(prefix.length-1), pathname.endsWith('/') ? 'index.html' : '');
      if (!pathname.startsWith(prefix) || !file.startsWith(root+path.sep)) throw Error();
      const bytes = await readFile(file);
      const type = mime[path.extname(file).slice(1)] || 'application/octet-stream';
      const compress = /text|json|javascript|manifest/.test(type) && /gzip/.test(request.headers['accept-encoding'] || '');
      const body = compress ? gzipSync(bytes) : bytes;
      response.writeHead(200, {'Content-Type':type,'Content-Length':body.length,...compress && {'Content-Encoding':'gzip'}}).end(body);
    } catch { response.writeHead(404).end(); }
  });
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const url = 'http://127.0.0.1:'+server.address().port+prefix;
  return {server,url};
}

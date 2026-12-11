const invalid = (code,status) => Object.assign(new Error(code),{code,status});

export async function readLimitedText(request,limit) {
  if (Number(request.headers.get('Content-Length')) > limit) throw invalid('REQUEST_TOO_LARGE',413);
  if (!request.body) return '';
  const reader = request.body.getReader(), decoder = new TextDecoder('utf-8',{fatal:true});
  let size = 0, result = '';
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) return result + decoder.decode();
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(()=>{});
        throw invalid('REQUEST_TOO_LARGE',413);
      }
      result += decoder.decode(value,{stream:true});
    }
  } catch(error) {
    if (error.status === 413) throw error;
    throw invalid('BODY_INVALID',400);
  } finally { reader.releaseLock(); }
}

export function parseObject(body) {
  if (!body) return {};
  let value;
  try { value=JSON.parse(body); } catch { throw invalid('BODY_INVALID',400); }
  if (!value || typeof value!=='object' || Array.isArray(value)) throw invalid('BODY_INVALID',400);
  return value;
}

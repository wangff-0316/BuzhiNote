const UPSTREAM = 'https://i.weread.qq.com/api/agent/gateway';
const ALLOWED = new Map([
  ['/shelf/sync', []],
  ['/user/notebooks', ['count', 'lastSort']],
  ['/book/bookmarklist', ['bookId']],
  ['/review/list/mine', ['bookid', 'count', 'synckey']],
  ['/readdata/detail', ['mode', 'baseTime']]
]);
const REQUEST_LIMIT = 8192;
const RESPONSE_LIMIT = 12 * 1024 * 1024;
const KEY_MAX_LENGTH = 512;
const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
const cursor = value => integer(value, 0, Number.MAX_SAFE_INTEGER) || (typeof value === 'string' && /^\d{1,16}$/.test(value) && integer(Number(value), 0, Number.MAX_SAFE_INTEGER));
const bookId = value => typeof value === 'string' && value.length > 0 && value.length <= 256 && !/[\s\u0000-\u001f\u007f]/u.test(value);
function validFields(body) {
  const count = !Object.hasOwn(body,'count') || integer(body.count,1,100);
  switch (body.api_name) {
    case '/user/notebooks': return count && (!Object.hasOwn(body,'lastSort') || cursor(body.lastSort));
    case '/book/bookmarklist': return bookId(body.bookId);
    case '/review/list/mine': return bookId(body.bookid) && count && (!Object.hasOwn(body,'synckey') || cursor(body.synckey));
    case '/readdata/detail': return ['weekly','monthly','annually','overall'].includes(body.mode) && body.baseTime===0;
    case '/shelf/sync': return true;
    default: return false;
  }
}
const tooMany = (retry='60') => {
  const response = jsonError(429, '同步请求过于频繁，请稍后重试。已保存的阅读数据不受影响。');
  response.headers.set('Retry-After', retry);
  return response;
};

// Bound memory by bytes while reading, not after buffering an entire body.
async function readBoundedText(stream, limit) {
  if (!stream) return '';
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let size = 0, result = '';
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        await reader.cancel().catch(() => {});
        return null;
      }
      result += decoder.decode(value, {stream:true});
    }
    return result + decoder.decode();
  } finally { reader.releaseLock(); }
}
const noStore = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const jsonError = (status, msg) => new Response(JSON.stringify({ errcode: -1, errmsg: msg }), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', ...noStore }
});

// A deployment guard: use a non-reversible credential digest, never the raw API Key.
async function rateLimitKey(key) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
}
async function checkRateLimit(key, limiter) {
  try {
    const result = await limiter.limit({key:await rateLimitKey(key)});
    if (result?.success === true) return null;
    if (result?.success === false) {
      return tooMany();
    }
  } catch { /* Fail closed without logging the credential. */ }
  return jsonError(503, '同步保护服务暂不可用，请稍后重试');
}

export async function proxyWeRead(request, upstreamFetch = fetch, limiter = null) {
  if (request.method !== 'POST') return jsonError(405, '仅支持 POST 请求');
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return jsonError(403, '仅允许同源请求');
  const key = request.headers.get('X-WeRead-Key') || '';
  if (key.length > KEY_MAX_LENGTH || !/^wrk-[\w-]{6,}$/.test(key)) return jsonError(401, '请输入有效格式的微信读书 API Key');
  const len = Number(request.headers.get('Content-Length') || 0);
  if (len > REQUEST_LIMIT) return jsonError(413, '请求过大');
  let body;
  try {
    const raw = await readBoundedText(request.body, REQUEST_LIMIT);
    if (raw === null) return jsonError(413, '请求过大');
    body = JSON.parse(raw);
  } catch { return jsonError(400, '请求内容必须是 JSON'); }
  if (!body || typeof body !== 'object' || Array.isArray(body) || !ALLOWED.has(body.api_name)) return jsonError(400, '不允许调用此接口');
  if (!validFields(body)) return jsonError(400,'接口参数格式或范围不正确');
  // Only forward fields the current client actually uses; never trust caller-supplied version.
  const fields = ALLOWED.get(body.api_name);
  const payload = {api_name:body.api_name, skill_version:'1.0.6'};
  for (const field of fields) {
    if (Object.hasOwn(body, field)) payload[field] = ['lastSort','synckey'].includes(field) ? Number(body[field]) : body[field];
  }
  if (limiter !== null) {
    const limited = await checkRateLimit(key, limiter);
    if (limited) return limited;
  }
  try {
    const upstream = await upstreamFetch(UPSTREAM, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${key}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(payload),
      redirect: 'manual',
      signal: AbortSignal.timeout(25000)
    });
    // Cloudflare Workers 不支持 redirect: 'error'；手动处理重定向，避免密钥被转发到其他域名。
    if (upstream.status >= 300 && upstream.status < 400) {
      return jsonError(502, '微信读书接口发生重定向，已停止请求以保护 API Key');
    }
    if (upstream.status === 429) {
      const raw = upstream.headers.get('Retry-After') || '';
      // Forward only valid Retry-After syntax, never arbitrary upstream headers or body.
      const retry = /^\d{1,9}$/.test(raw) ? raw : (/^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(raw) && Number.isFinite(Date.parse(raw)) ? raw : '60');
      await upstream.body?.cancel().catch(() => {});
      return tooMany(retry);
    }
    const data = await readBoundedText(upstream.body, RESPONSE_LIMIT);
    if (data === null) return jsonError(502, '接口响应超过安全限制');
    return new Response(data, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json; charset=utf-8', ...noStore }
    });
  } catch (error) {
    return jsonError(502, '无法连接微信读书官方接口，请检查网络或稍后再试');
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/weread') {
      if (env.WEREAD_PROXY_ENABLED !== 'true') return jsonError(503, '此部署尚未启用微信读书同步；请联系部署者。');
      // Cloudflare must provide the binding. Local Node development calls proxyWeRead directly.
      if (!env.WEREAD_RATE_LIMITER || typeof env.WEREAD_RATE_LIMITER.limit !== 'function' ||
          !env.WEREAD_IP_LIMITER || typeof env.WEREAD_IP_LIMITER.limit !== 'function')
        return jsonError(503, '同步保护服务暂不可用，请稍后重试');
      // Cloudflare edge supplies CF-Connecting-IP. Never trust X-Forwarded-For or body fields.
      const ip = request.headers.get('CF-Connecting-IP') || '';
      if (!ip || ip.length > 64 || !/^[0-9a-f:.]+$/i.test(ip)) return jsonError(503, '同步保护服务暂不可用，请稍后重试');
      const limited = await checkRateLimit('ip:' + ip, env.WEREAD_IP_LIMITER);
      if (limited) return limited;
      return proxyWeRead(request, fetch, env.WEREAD_RATE_LIMITER);
    }
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return jsonError(404, '接口不存在');
    return env.ASSETS.fetch(request);
  }
};

// Vercel Serverless Function: CORS proxy for OpenAI-compatible APIs.
// Usage: POST/GET /api/proxy?url=<encoded target url>
// The API key is sent by the browser in the Authorization header and simply forwarded.
// Only allow-listed hosts can be reached so this cannot be abused as an open proxy.

const ALLOWED_HOSTS = [
  '100milionseek.top',
  'api.groq.com',
  'api.deepseek.com',
  'openrouter.ai',
  'generativelanguage.googleapis.com',
  'text.pollinations.ai',
];

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'authorization, content-type');
}

export default async function handler(req, res) {
  setCors(res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  let target;
  try {
    target = new URL(String(req.query.url || ''));
  } catch {
    res.status(400).json({ error: { message: 'Missing or invalid ?url= parameter' } });
    return;
  }

  if (target.protocol !== 'https:' || !ALLOWED_HOSTS.includes(target.hostname)) {
    res.status(403).json({ error: { message: `Host not allowed: ${target.hostname}` } });
    return;
  }

  const headers = { 'Content-Type': req.headers['content-type'] || 'application/json' };
  if (req.headers.authorization) headers.Authorization = req.headers.authorization;

  const init = { method: req.method, headers };
  if (req.method === 'POST') {
    init.body = typeof req.body === 'string' ? req.body : JSON.stringify(req.body ?? {});
  }

  try {
    const upstream = await fetch(target.toString(), init);
    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
    res.send(text);
  } catch (err) {
    res.status(502).json({ error: { message: `Upstream fetch failed: ${err.message}` } });
  }
}

import { randomBytes, createHash } from 'crypto';

const digest = value => createHash('sha256').update(String(value)).digest('hex');

// Shared Redis sliding-window limiter in production; bounded in-process fallback for local development.
export const limiter = (max = 10, redis = null, windowMs = 60_000) => {
  const hits = new Map();
  const script = `
    local key = KEYS[1]
    local now = tonumber(ARGV[1])
    local cutoff = now - tonumber(ARGV[2])
    redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
    local count = redis.call('ZCARD', key)
    if count >= tonumber(ARGV[3]) then return 0 end
    redis.call('ZADD', key, now, ARGV[4])
    redis.call('PEXPIRE', key, tonumber(ARGV[2]))
    return 1
  `;
  return async (req, res, next) => {
    try {
      const now = Date.now();
      // Hash the address so Redis does not retain raw client IPs.
      const client = digest(req.ip || req.socket?.remoteAddress || 'unknown');
      let allowed;
      if (redis) {
        let timer;
        try {
          allowed = await Promise.race([
            redis.eval(script, 1, `airslide:rl:${client}`, now, windowMs, max, `${now}:${randomBytes(8).toString('hex')}`),
            new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('rate-limit store timeout')), 2_000); timer.unref?.(); })
          ]);
        } finally { clearTimeout(timer); }
      } else {
        // Bound memory in long-running local development processes.
        if (hits.size > 10_000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] >= windowMs) hits.delete(k);
        const recent = (hits.get(client) || []).filter(t => now - t < windowMs);
        allowed = recent.length < max ? 1 : 0;
        if (allowed) { recent.push(now); hits.set(client, recent); }
      }
      if (!allowed) {
        res.set('Retry-After', String(Math.ceil(windowMs / 1000)));
        return res.status(429).json({ error: 'Too many requests. Wait before trying again.' });
      }
      next();
    } catch (error) {
      // Fail closed in production: losing the shared limiter must not disable abuse protection.
      if (process.env.NODE_ENV === 'production') return res.status(503).json({ error: 'Security service temporarily unavailable. Please retry.' });
      return next(error);
    }
  };
};

export function security(req, res, next) {
  const production = process.env.NODE_ENV === 'production';
  res.set({
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self' blob:; connect-src 'self' https://storage.googleapis.com; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(self), microphone=(self)',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Permitted-Cross-Domain-Policies': 'none'
  });
  if (production) res.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

  // Reject cross-site writes, including requests with a missing Origin in production.
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.get('origin');
    if (!origin && production) return res.status(403).json({ error: 'Origin header required' });
    if (origin) {
      let parsed;
      try { parsed = new URL(origin); } catch { return res.status(403).json({ error: 'Invalid request origin' }); }
      if (parsed.host.toLowerCase() !== String(req.get('host') || '').toLowerCase() || (production && parsed.protocol !== 'https:'))
        return res.status(403).json({ error: 'Cross-origin request refused' });
    }
  }
  next();
}

export function session(req, res, next) {
  let sid = (req.headers.cookie || '').match(/(?:^|; )sid=([0-9a-f]{64})(?:;|$)/)?.[1];
  if (!sid) sid = randomBytes(32).toString('hex');
  res.cookie('sid', sid, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production' || req.secure,
    path: '/',
    maxAge: 7 * 864e5
  });
  req.user = { id: digest(sid) };
  next();
}

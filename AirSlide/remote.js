import { randomBytes, createHash, timingSafeEqual } from 'crypto';
import { WebSocketServer } from 'ws';
import QRCode from 'qrcode';
const CMDS = ['prev', 'next', 'first', 'last', 'start', 'stop', 'black', 'undo', 'redo', 'clear', 'in', 'out', 'pen', 'high', 'erase', 'laser', 'point', 'draw', 'end'];
const key = () => randomBytes(24).toString('hex');
const hashKey = value => createHash('sha256').update(String(value)).digest('hex');
const matches = (value, hashed) => {
  if (typeof value !== 'string' || typeof hashed !== 'string' || !/^[0-9a-f]{64}$/.test(hashed)) return false;
  const actual = Buffer.from(hashKey(value), 'hex'), expected = Buffer.from(hashed, 'hex');
  return timingSafeEqual(actual, expected);
};
const PAIR_TTL = +process.env.PAIR_TTL || 120e3, TTL = 4 * 3600e3;
const tx = (ws, m) => ws.readyState === 1 && ws.send(JSON.stringify(m));
const valid = id => /^[0-9a-f]{48}$/.test(id);

async function invite(sessions, id, base) {
  const pair = key();
  await sessions.save(id, { pairHash: hashKey(pair), pairUntil: Date.now() + PAIR_TTL });
  const url = `${base}/remote.html#${id}.${pair}`;
  return { url, qr: await QRCode.toString(url, { type: 'svg' }), seconds: PAIR_TTL / 1000 };
}
export function remoteRoutes(app, middleware, sessions) {
  app.post('/api/remote', middleware, async (req, res, next) => {
    try {
      const id = key(), hostKey = key(), configuredBase = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || `${req.protocol}://${req.get('host')}`, base = new URL(configuredBase).origin;
      await sessions.save(id, { hostKeyHash: hashKey(hostKey), base, expires: Date.now() + TTL });
      res.status(201).json({ id, hostKey, ...await invite(sessions, id, base) });
    } catch (e) { next(e); }
  });
}
export function remoteSocket(server, sessions) {
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024,
    verifyClient: ({ origin, req }) => {
      if (!origin) return process.env.NODE_ENV !== 'production';
      try { const u = new URL(origin); return u.host.toLowerCase() === String(req.headers.host || '').toLowerCase() && (process.env.NODE_ENV !== 'production' || u.protocol === 'https:'); }
      catch { return false; }
    } });
  setInterval(() => { for (const c of wss.clients) { if (c.dead) c.terminate(); c.dead = true; c.ping(); } }, 30e3).unref();
  const to = (id, role, m) => sessions.publish(`${id}:${role}`, m);

  wss.on('connection', ws => {
    const cid = key();
    let id, role, leave, chain = Promise.resolve(), count = 0, windowStart = 0;
    const timer = setTimeout(() => ws.close(4001, 'No hello'), 5000);
    const listen = async () => {
      await to(id, role, { close: 4002, reason: 'Replaced', except: cid });
      leave = await sessions.subscribe(`${id}:${role}`, m => {
        if (!m.close) tx(ws, m.send); else if (m.except !== cid) ws.close(m.close, m.reason);
      });
    };
    async function hello(m) {
      if (!valid(m.id)) return ws.close(4003, 'Session ended');
      const s = await sessions.get(m.id);
      if (!s) return ws.close(4003, 'Session ended');
      if (m.role === 'host' && matches(m.key, s.hostKeyHash)) {
        id = m.id; role = 'host'; await listen(); tx(ws, { type: 'peer', on: !!s.phone });
      } else if (m.role === 'phone') {
        let phoneKey = null;
        if (m.pair && matches(m.pair, s.pairHash) && Date.now() < s.pairUntil && await sessions.claim(s.pairHash)) {
          phoneKey = key();
          await sessions.save(m.id, { pairHash: '', phoneKeyHash: hashKey(phoneKey), seq: 0 });
        } else if (!matches(m.key, s.phoneKeyHash)) return ws.close(4001, 'Code expired or already used');
        else phoneKey = m.key;
        id = m.id; role = 'phone'; await listen(); await sessions.save(id, { phone: cid });
        tx(ws, { type: 'paired', key: phoneKey });
        if (s.total) tx(ws, { type: 'state', n: s.n, total: s.total });
        await to(id, 'host', { send: { type: 'peer', on: true } });
      } else return ws.close(4001, 'Not allowed');
      clearTimeout(timer);
    }
    async function message(m) {
      if (!role) return hello(m);
      const s = await sessions.get(id);
      if (!s) return ws.close(4003, 'Session ended');
      if (role === 'host') {
        if (m.type === 'state') { const v = { n: +m.n || 0, total: +m.total || 0 }; if (v.n !== s.n || v.total !== s.total) { await sessions.save(id, v); await to(id, 'phone', { send: { type: 'state', ...v } }); } }
        if (m.type === 'revoke') { await sessions.remove(id); for (const r of ['phone', 'host']) await to(id, r, { close: 4003, reason: 'Session ended' }); }
        if (m.type === 'rotate') { await sessions.save(id, { phoneKeyHash: '', phone: '' }); await to(id, 'phone', { close: 4003, reason: 'Disconnected by the presenter' }); tx(ws, { type: 'peer', on: false }); tx(ws, { type: 'invite', ...await invite(sessions, id, s.base) }); }
        return;
      }
      if (s.phone !== cid || !CMDS.includes(m.cmd) || !(m.seq > (s.seq || 0))) return; // allowlist and replay protection
      if (Date.now() - windowStart > 1000) { windowStart = Date.now(); count = 0; }
      if (++count > 60) return;
      await sessions.save(id, { seq: m.seq });
      const unit = v => Math.max(0, Math.min(1, +v || 0));
      await to(id, 'host', { send: { type: 'cmd', cmd: m.cmd, x: unit(m.x), y: unit(m.y) } });
    }
    ws.on('pong', () => ws.dead = false);
    ws.on('error', () => {});
    ws.on('message', raw => {
      let m; try { m = JSON.parse(raw); } catch { return ws.close(4000, 'Bad message'); }
      if (m) chain = chain.then(() => message(m)).catch(e => { console.error('remote', e.message); ws.close(1011, 'Server error'); });
    });
    ws.on('close', () => {
      clearTimeout(timer);
      chain = chain.then(async () => {
        leave?.();
        if (role === 'phone' && (await sessions.get(id))?.phone === cid) { await sessions.save(id, { phone: '' }); await to(id, 'host', { send: { type: 'peer', on: false } }); }
      }).catch(() => {});
    });
  });
  // 1012 makes clients reconnect to the restarted server
  return () => wss.clients.forEach(c => c.close(1012, 'Restarting'));
}

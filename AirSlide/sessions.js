import { redis } from './queue.js';
// Phone-remote sessions: Redis (shared, survives restarts) or memory for local use
export async function createSessions() {
  const listeners = new Map();
  const emit = (ch, m) => listeners.get(ch)?.forEach(f => f(m));
  const add = (ch, f) => { if (!listeners.has(ch)) listeners.set(ch, new Set()); listeners.get(ch).add(f); };
  const drop = (ch, f) => { listeners.get(ch)?.delete(f); if (!listeners.get(ch)?.size) { listeners.delete(ch); return true; } };
  if (!process.env.REDIS_URL) {
    const data = new Map(), claims = new Set();
    return {
      async save(id, v) { data.set(id, { ...data.get(id), ...v }); },
      async get(id) { const s = data.get(id); return s && s.expires > Date.now() ? { ...s } : null; },
      async remove(id) { data.delete(id); },
      async claim(k) { return !claims.has(k) && !!claims.add(k); },
      async publish(ch, m) { emit(ch, m); },
      async subscribe(ch, f) { add(ch, f); return () => drop(ch, f); },
      async ping() {}
    };
  }
  const db = await redis(), sub = await redis();
  sub.on('message', (ch, m) => emit(ch, JSON.parse(m)));
  return {
    async save(id, v) { await db.hset('remote:' + id, v); if (v.expires) await db.pexpireat('remote:' + id, v.expires); },
    async get(id) {
      const s = await db.hgetall('remote:' + id);
      if (!(+s.expires > Date.now())) return null;
      for (const k of ['expires', 'pairUntil', 'seq', 'n', 'total']) s[k] = +s[k] || 0;
      return s;
    },
    async remove(id) { await db.del('remote:' + id); },
    async claim(k) { return !!await db.set('claim:' + k, 1, 'EX', 14400, 'NX'); },
    async publish(ch, m) { await db.publish(ch, JSON.stringify(m)); },
    async subscribe(ch, f) { add(ch, f); await sub.subscribe(ch); return () => { if (drop(ch, f)) sub.unsubscribe(ch); }; },
    async ping() { if (db.status !== 'ready' || sub.status !== 'ready') throw new Error('redis not ready'); await db.ping(); }
  };
}

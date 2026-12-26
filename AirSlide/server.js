import express from 'express';
import multer from 'multer';
import fs from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import { pipeline } from 'stream/promises';
import { session as user, security, limiter } from './session.js';
import { remoteRoutes, remoteSocket } from './remote.js';
import { createQueue, redis } from './queue.js';
import { processDocument } from './convert.js';
import { assertConfig } from './config.js';
import { createSessions } from './sessions.js';
import { createStore } from './storage.js';

const DIR = path.resolve(process.env.DATA_DIR || '/tmp/airslide');
const TTL = (+process.env.DOCUMENT_TTL_HOURS || 48) * 3600e3, MAX = +process.env.MAX_UPLOAD_SIZE || 50 * 1024 * 1024;
await fs.mkdir(path.join(DIR, 'tmp'), { recursive: true });
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '10kb' }));
app.use(security);
app.use(express.static('public'));
app.use('/pdfjs', express.static('node_modules/pdfjs-dist/build'));
app.use('/mp', express.static('node_modules/@mediapipe/tasks-vision'));

const fail = (status, msg) => Object.assign(new Error(msg), { status });
assertConfig();
const store = await createStore(DIR);
await store.verify().catch(e => { console.error('Storage check failed:', e.name, e.message); process.exit(1); });
const sessions = await createSessions();
const publicMeta = m => { const { owner, ...safe } = m; return safe; };
async function meta(id, owner) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw fail(404, 'Document not found');
  const m = await store.get(id);
  if (!m || m.owner !== owner) throw fail(404, 'Document not found');
  if (Date.now() >= m.expiresAt) { await store.remove(id); throw fail(410, 'Document expired'); }
  return m;
}
const rateRedis = process.env.REDIS_URL ? await redis() : null;
const limit = limiter(10, rateRedis);
const queue = await createQueue(id => processDocument(store, id, DIR));
if (queue.local) for (const id of await store.pending()) await queue.add(id);
async function ingest(src, name, owner) {
  const ext = path.extname(name).slice(1).toLowerCase();
  const handle = await fs.open(src, 'r');
  const signature = Buffer.alloc(4);
  try { await handle.read(signature, 0, 4, 0); } finally { await handle.close(); }
  const head = signature.toString('hex');
  const sig = { pdf: '25504446', pptx: '504b0304', docx: '504b0304', ppt: 'd0cf11e0', doc: 'd0cf11e0', png: '89504e47', jpg: 'ffd8ff', jpeg: 'ffd8ff' };
  if (!Object.hasOwn(sig, ext) || !head.startsWith(sig[ext])) throw fail(415, 'Unsupported or corrupted file');
  const now = Date.now(), m = { id: randomUUID(), owner, name: String(name || 'upload').replace(/\\/g, '/').split('/').pop().replace(/[\r\n\0]/g, '').slice(0, 120) || 'upload', ext, status: ext === 'pdf' ? 'ready' : 'queued', uploadedAt: now, expiresAt: now + TTL };
  await store.create(m);
  try {
    if (ext === 'pdf') await store.finish(m.id, src);
    else { await store.putSource(m.id, src); await queue.add(m.id); }
  } catch (e) { await store.remove(m.id).catch(() => {}); throw e; }
  return m;
}
const upload = multer({ dest: path.join(DIR, 'tmp'), limits: { fileSize: MAX, files: 1 } });
app.post('/api/documents/upload', user, limit, upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) throw fail(400, 'No file');
    res.status(201).json(publicMeta(await ingest(req.file.path, req.file.originalname, req.user.id)));
  } catch (e) { next(e); }
  finally { if (req.file) await fs.rm(req.file.path, { force: true }); }
});
app.post('/api/documents/import-drive', user, limit, async (req, res, next) => {
  const tmp = path.join(DIR, 'tmp', randomUUID());
  try {
    let u; try { u = new URL(req.body.url); } catch { throw fail(400, 'Invalid URL'); }
    const id = (u.pathname.match(/\/d\/([\w-]{10,})/) || [])[1] || u.searchParams.get('id');
    if (u.protocol !== 'https:' || !['drive.google.com', 'docs.google.com'].includes(u.hostname) || !/^[\w-]{10,}$/.test(id || ''))
      throw fail(400, 'Paste a Google Drive file sharing link');
    let url = new URL(`https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t`), r;
    for (let i = 0; i < 5; i++) {
      if (url.protocol !== 'https:' || !/\.(google|googleusercontent)\.com$/.test(url.hostname)) throw fail(403, 'File is not public');
      r = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(60e3) });
      if (r.status < 300 || r.status >= 400) break;
      url = new URL(r.headers.get('location'), url);
    }
    const cd = r.headers.get('content-disposition') || '';
    if (!r.ok || !cd) throw fail(403, 'File is private, missing or rate limited');
    const star = cd.match(/filename\*=UTF-8''([^;]+)/i);
    const name = star ? decodeURIComponent(star[1]) : (cd.match(/filename="([^"]+)"/) || [])[1] || '';
    const out = await fs.open(tmp, 'w'); let size = 0;
    try {
      for await (const c of r.body) {
        if ((size += c.length) > MAX) throw fail(413, 'File is over 50 MB');
        await out.write(c);
      }
    } finally { await out.close(); }
    res.status(201).json(publicMeta(await ingest(tmp, name, req.user.id)));
  } catch (e) { next(e); }
  finally { await fs.rm(tmp, { force: true }); }
});
app.get('/api/documents', user, async (req, res, next) => { try { res.json((await store.list(req.user.id)).filter(m => m.expiresAt > Date.now()).sort((a, b) => b.uploadedAt - a.uploadedAt).map(publicMeta)); } catch (e) { next(e); } });
app.get('/api/documents/:id', user, async (req, res, next) => { try { res.json(publicMeta(await meta(req.params.id, req.user.id))); } catch (e) { next(e); } });
app.get('/api/documents/:id/download', user, async (req, res, next) => {
  try {
    if (((await meta(req.params.id, req.user.id)).status || 'ready') !== 'ready') throw fail(409, 'Still converting');
    const body = await store.stream(req.params.id);
    res.set({ 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store' });
    await pipeline(body, res);
  } catch (e) { res.headersSent ? res.destroy() : next(e); }
});
app.delete('/api/documents/:id', user, async (req, res, next) => { try { await meta(req.params.id, req.user.id); await store.remove(req.params.id); res.sendStatus(204); } catch (e) { next(e); } });
remoteRoutes(app, [user, limit], sessions);
app.get('/api/ready', async (req, res) => {
  const within = p => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 3000).unref())]);
  const [storage, redis] = (await Promise.allSettled([within(store.ping()), within(sessions.ping())])).map(r => r.status === 'fulfilled');
  res.status(storage && redis ? 200 : 503).json({ ready: storage && redis, storage, redis });
});
app.post('/api/documents/:id/retry', user, limit, async (req, res, next) => {
  try {
    if ((await meta(req.params.id, req.user.id)).status !== 'failed') throw fail(409, 'Nothing to retry');
    await store.update(req.params.id, 'queued'); await queue.add(req.params.id); res.sendStatus(202);
  } catch (e) { next(e); }
});
app.get('/api/health', (req, res) => res.json({ ok: true }));
app.use((req, res) => res.status(404).sendFile(path.resolve('public/error.html')));
app.use((e, req, res, next) => {
  const status = e.code === 'LIMIT_FILE_SIZE' ? 413 : e.status || 500;
  res.status(status).json({ error: status === 500 ? 'Server error' : e.message });
});
async function sweep() {
  for (const id of await store.expired(Date.now()))
    await store.remove(id).then(() => console.log('deleted', id), e => console.error('delete failed, will retry', id, e.message));
}
await sweep();
if (process.argv.includes('--sweep')) { await store.close(); await rateRedis?.quit(); process.exit(0); }
setInterval(() => sweep().catch(console.error), 600e3);
const server = app.listen(process.env.PORT || 3000, '0.0.0.0');
const hangUp = remoteSocket(server, sessions);
process.on('SIGTERM', () => (hangUp(), server.close(async () => { await store.close().catch(() => {}); await rateRedis?.quit().catch(() => {}); process.exit(0); })));
process.on('SIGINT', () => (hangUp(), server.close(async () => { await store.close().catch(() => {}); await rateRedis?.quit().catch(() => {}); process.exit(0); })));

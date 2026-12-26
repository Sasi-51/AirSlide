import fs from 'fs/promises';
import { createReadStream, createWriteStream } from 'fs';
import { pipeline } from 'stream/promises';
import path from 'path';

export async function createStore(dir) {
  const { DATABASE_URL, S3_BUCKET, S3_ENDPOINT } = process.env;
  if (!DATABASE_URL !== !S3_BUCKET) throw new Error('Set both DATABASE_URL and S3_BUCKET, or neither');
  if (!DATABASE_URL) {
    const f = (id, e) => path.join(dir, `${id}.${e}`);
    const get = id => fs.readFile(f(id, 'json'), 'utf8').then(JSON.parse, () => null);
    return {
      get,
      async list(owner) {
        const all = await Promise.all((await fs.readdir(dir)).filter(n => n.endsWith('.json')).map(n => get(n.slice(0, -5))));
        return all.filter(m => m?.owner === owner);
      },
      async create(m) { await fs.writeFile(f(m.id, 'json'), JSON.stringify(m)); },
      async update(id, status) { const m = await get(id); if (m) await fs.writeFile(f(id, 'json'), JSON.stringify({ ...m, status })); },
      async putSource(id, file) { await fs.copyFile(file, f(id, 'src')); },
      async getSource(id, dest) { await fs.copyFile(f(id, 'src'), dest); },
      async finish(id, pdf) { if (!await get(id)) return; await fs.copyFile(pdf, f(id, 'pdf')); await this.update(id, 'ready'); await fs.rm(f(id, 'src'), { force: true }); },
      async pending() { const out = []; for (const n of await fs.readdir(dir)) if (n.endsWith('.json') && ['queued', 'processing'].includes((await get(n.slice(0, -5)))?.status)) out.push(n.slice(0, -5)); return out; },
      async stream(id) { return createReadStream(f(id, 'pdf')); },
      async remove(id) { for (const e of ['pdf', 'src', 'json']) await fs.rm(f(id, e), { force: true }); },
      async expired(now) {
        const out = [];
        for (const n of await fs.readdir(dir)) if (n.endsWith('.json') && (await get(n.slice(0, -5)))?.expiresAt <= now) out.push(n.slice(0, -5));
        return out;
      },
      async ping() { await fs.access(dir); },
      async verify() { await this.ping(); },
      async close() {}
    };
  }
  const { default: pg } = await import('pg');
  const { S3Client, HeadBucketCommand, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = await import('@aws-sdk/client-s3');
  const db = new pg.Pool({ connectionString: DATABASE_URL });
  const s3 = new S3Client({ region: process.env.S3_REGION || 'auto', ...(S3_ENDPOINT && { endpoint: S3_ENDPOINT, forcePathStyle: true }) });
  const obj = (id, ext = 'pdf') => ({ Bucket: S3_BUCKET, Key: `docs/${id}.${ext}` });
  const upload = async (key, file, type) => { const stat = await fs.stat(file); return s3.send(new PutObjectCommand({ ...key, Body: createReadStream(file), ContentLength: stat.size, ContentType: type })); };
  const row = r => ({ status: r.status, ext: r.ext, id: r.id, name: r.name, owner: r.owner, uploadedAt: +r.uploaded_at, expiresAt: +r.expires_at });
  return {
    async list(owner) { return (await db.query('select * from documents where owner=$1', [owner])).rows.map(row); },
    async get(id) {
      const r = (await db.query('select * from documents where id=$1', [id])).rows[0];
      return r ? row(r) : null;
    },
    // Row first, so an interrupted upload is still cleaned up at expiry
    async create(m) { await db.query('insert into documents (id,name,uploaded_at,expires_at,owner,status,ext) values ($1,$2,$3,$4,$5,$6,$7)', [m.id, m.name, m.uploadedAt, m.expiresAt, m.owner, m.status, m.ext]); },
    async update(id, status) { await db.query('update documents set status=$2 where id=$1', [id, status]); },
    async putSource(id, file) { await upload(obj(id, 'src'), file, 'application/octet-stream'); },
    async getSource(id, dest) { await pipeline((await s3.send(new GetObjectCommand(obj(id, 'src')))).Body, createWriteStream(dest)); },
    async finish(id, pdf) {
      await upload(obj(id), pdf, 'application/pdf');
      // Deleted while converting: do not leave an orphan object
      if (!(await db.query("update documents set status='ready' where id=$1", [id])).rowCount) await s3.send(new DeleteObjectCommand(obj(id)));
      await s3.send(new DeleteObjectCommand(obj(id, 'src')));
    },
    async pending() { return (await db.query("select id from documents where status in ('queued','processing')")).rows.map(r => r.id); },
    async stream(id) { return (await s3.send(new GetObjectCommand(obj(id)))).Body; },
    // Object first: if that fails, the row stays and the next sweep retries
    async remove(id) { for (const e of ['pdf', 'src']) await s3.send(new DeleteObjectCommand(obj(id, e))); await db.query('delete from documents where id=$1', [id]); },
    async expired(now) { return (await db.query('select id from documents where expires_at<=$1', [now])).rows.map(r => r.id); },
    async ping() { await db.query('select 1 from documents limit 1'); await s3.send(new HeadBucketCommand({ Bucket: S3_BUCKET })); },
    // Startup check: proves the credentials can write and delete, not only connect
    async verify() {
      await this.ping();
      const probe = { Bucket: S3_BUCKET, Key: 'docs/.probe' };
      await s3.send(new PutObjectCommand({ ...probe, Body: 'ok' })); await s3.send(new DeleteObjectCommand(probe));
    },
    close: () => db.end()
  };
}

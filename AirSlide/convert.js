import fs from 'fs/promises';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
const run = promisify(execFile);

export async function processDocument(store, id, dir, lastTry = true) {
  const m = await store.get(id);
  if (!m || m.status === 'ready' || m.expiresAt <= Date.now()) return;
  const work = path.join(dir, 'tmp', 'job-' + id);
  try {
    await store.update(id, 'processing');
    await fs.rm(work, { recursive: true, force: true });
    await fs.mkdir(work, { recursive: true });
    const input = `${work}/in.${m.ext}`;
    await store.getSource(id, input);
    // Hard time, CPU and output limits, and an empty environment so the converter never sees secrets
    await run('timeout', ['-s', 'KILL', String(+process.env.CONVERSION_TIMEOUT || 120), 'prlimit', '--cpu=120', '--as=4294967296', '--fsize=314572800', 'python3', path.resolve('sandbox.py'), work, 'soffice', '--headless',
      `-env:UserInstallation=file://${work}/profile`, '--convert-to', 'pdf', '--outdir', work, input], { env: { PATH: process.env.PATH, HOME: work, TMPDIR: work } });
    await fs.access(`${work}/in.pdf`);
    await store.finish(id, `${work}/in.pdf`);
  } catch (e) {
    console.error('conversion failed', id, e.code || e.message);
    await store.update(id, lastTry ? 'failed' : 'queued');
    if (!lastTry) throw e;
  } finally { await fs.rm(work, { recursive: true, force: true }); }
}

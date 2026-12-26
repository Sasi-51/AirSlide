import test from 'node:test';
import assert from 'node:assert';
import { spawn } from 'node:child_process';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhWpEHAAAAABJRU5ErkJggg==', 'base64');
async function scenario(t, port, extra, expected) {
  const B = `http://127.0.0.1:${port}/api`, env = { ...process.env, PORT: port, DATA_DIR: `/tmp/airslide-conv${port}`, ...extra };
  const procs = [spawn('node', ['server.js'], { env })];
  if (env.REDIS_URL) procs.push(spawn('node', ['worker.js'], { env }));
  t.after(() => procs.forEach(p => p.kill()));
  for (let i = 0; i < 50 && !(await fetch(B + '/health').catch(() => null)); i++) await new Promise(r => setTimeout(r, 200));
  const cookie = (await fetch(B + '/documents')).headers.get('set-cookie').split(';')[0], headers = { cookie };
  const form = new FormData(); form.append('file', new Blob([PNG]), 'a.png');
  let m = await (await fetch(B + '/documents/upload', { method: 'POST', body: form, headers })).json();
  assert.equal(m.status, 'queued');
  const url = `${B}/documents/${m.id}`;
  for (let i = 0; i < 100 && !['ready', 'failed'].includes(m.status); i++) { await new Promise(r => setTimeout(r, 300)); m = await (await fetch(url, { headers })).json(); }
  assert.equal(m.status, expected);
  return { url, headers };
}
test('image is converted in the background', { timeout: 60000 }, async t => {
  const { url, headers } = await scenario(t, 3995, {}, 'ready');
  assert.match(await (await fetch(url + '/download', { headers })).text(), /^%PDF/);
});
test('a timed-out conversion fails, can be retried, and blocks download', { timeout: 60000 }, async t => {
  const { url, headers } = await scenario(t, 3994, { CONVERSION_TIMEOUT: '0.01' }, 'failed');
  assert.equal((await fetch(url + '/download', { headers })).status, 409);
  assert.equal((await fetch(url + '/retry', { method: 'POST', headers })).status, 202);
});

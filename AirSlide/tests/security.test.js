import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { problems } from '../config.js';
test('sandbox blocks network, outside files and parent environment', t => {
  const work = fs.mkdtempSync('/tmp/box-'), secret = `/tmp/secret-${process.pid}`;
  fs.writeFileSync(secret, 'x');
  const script = `
import os, socket
def blocked(f):
    try: f(); return False
    except OSError: return True
print(blocked(lambda: socket.socket(socket.AF_INET)), blocked(lambda: open('${secret}').read()), blocked(lambda: open('/proc/%d/environ' % os.getppid()).read()), blocked(lambda: open('${work}/ok','w').write('1')))`;
  let out;
  try { out = execFileSync('python3', ['sandbox.py', work, 'python3', '-c', script]).toString().trim(); }
  catch (e) {
    if (String(e.stderr || '').includes('sandbox could not be applied') && String(e.stderr || '').includes('Errno 38')) { t.skip('Host kernel/runtime does not expose the required Landlock syscall; sandbox correctly failed closed.'); return; }
    throw e;
  }
  assert.equal(out, 'True True True False');
});
test('production refuses missing or malformed settings', () => {
  assert.equal(problems({ NODE_ENV: 'production' }).length, 6);
  assert.equal(problems({ NODE_ENV: 'production', ALLOW_LOCAL_STORAGE: 'true' }).length, 6);
  assert.match(problems({ REDIS_URL: 'http://x' }).join(), /REDIS_URL/);
  assert.deepEqual(problems({}), []);
});

test('shared limiter local fallback blocks excess requests', async () => {
  const { limiter } = await import('../session.js');
  const limit = limiter(2), req = { ip: '198.51.100.42', socket: {} };
  const makeRes = () => ({ statusCode: 200, headers: {}, set(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(v) { this.body = v; return this; } });
  let passed = 0;
  await limit(req, makeRes(), () => passed++);
  await limit(req, makeRes(), () => passed++);
  const blocked = makeRes();
  await limit(req, blocked, () => passed++);
  assert.equal(passed, 2);
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.headers['Retry-After'], '60');
});

test('production rejects state-changing requests without same-host HTTPS Origin', async () => {
  const { security } = await import('../session.js');
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const req = { method: 'POST', get: name => name === 'host' ? 'airslide.example' : undefined };
    const res = { statusCode: 200, set() {}, status(n) { this.statusCode = n; return this; }, json(v) { this.body = v; return this; } };
    let passed = false;
    security(req, res, () => { passed = true; });
    assert.equal(passed, false);
    assert.equal(res.statusCode, 403);
  } finally { if (previous === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = previous; }
});

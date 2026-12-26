import test from 'node:test';
import assert from 'node:assert';
import { spawn } from 'node:child_process';
import WebSocket from 'ws';
const open = hello => new Promise(done => {
  const ws = new WebSocket('ws://127.0.0.1:3997/ws'), inbox = [], waiting = [];
  ws.next = () => new Promise(r => inbox.length ? r(inbox.shift()) : waiting.push(r));
  ws.closed = new Promise(r => ws.on('close', r));
  ws.on('message', d => { const m = JSON.parse(d); waiting.length ? waiting.shift()(m) : inbox.push(m); });
  ws.on('open', () => { ws.send(JSON.stringify(hello)); done(ws); });
});
test('pairing: one-time, expiry, replay, allowlist, rotate, revoke', { timeout: 30000 }, async t => {
  const B = 'http://127.0.0.1:3997/api';
  const s = spawn('node', ['server.js'], { env: { ...process.env, PORT: 3997, PAIR_TTL: 1500, DATA_DIR: '/tmp/airslide-remote' } });
  t.after(() => s.kill());
  for (let i = 0; i < 50 && !(await fetch(B + '/health').catch(() => null)); i++) await new Promise(r => setTimeout(r, 200));
  const create = async () => (await fetch(B + '/remote', { method: 'POST' })).json();
  const a = await create(), pair = a.url.split('.').pop();
  const host = await open({ role: 'host', id: a.id, key: a.hostKey }); assert.equal((await host.next()).on, false);
  assert.equal(await (await open({ role: 'phone', id: a.id, pair: 'wrong' })).closed, 4001);
  const phone = await open({ role: 'phone', id: a.id, pair }); const { key } = await phone.next();
  assert.equal((await host.next()).on, true);
  assert.equal(await (await open({ role: 'phone', id: a.id, pair })).closed, 4001); // second phone / reused code
  const send = (cmd, seq) => phone.send(JSON.stringify({ cmd, seq }));
  send('next', 5); assert.equal((await host.next()).cmd, 'next');
  send('next', 5); send('rm', 6); send('prev', 7); assert.equal((await host.next()).cmd, 'prev'); // replay and unknown dropped
  phone.close(); assert.equal((await host.next()).on, false);
  const back = await open({ role: 'phone', id: a.id, key }); assert.equal((await back.next()).type, 'paired'); await host.next();
  host.send(JSON.stringify({ type: 'rotate' })); assert.equal(await back.closed, 4003);
  assert.equal(await (await open({ role: 'phone', id: a.id, key })).closed, 4001);
  const b = await create(); await new Promise(r => setTimeout(r, 1700));
  assert.equal(await (await open({ role: 'phone', id: b.id, pair: b.url.split('.').pop() })).closed, 4001); // expired
  host.send(JSON.stringify({ type: 'revoke' })); await host.closed;
  assert.equal(await (await open({ role: 'phone', id: a.id, key })).closed, 4003);
});

// Usage: start the server, then `node tests/load.js http://127.0.0.1:3000`
import WebSocket from 'ws';
const B = process.argv[2] || 'http://127.0.0.1:3000';
const cookie = (await fetch(B + '/api/documents')).headers.get('set-cookie').split(';')[0], headers = { cookie };
const form = new FormData(); form.append('file', new Blob(['%PDF-1.4\n%%EOF\n']), 'a.pdf');
const doc = await (await fetch(B + '/api/documents/upload', { method: 'POST', body: form, headers })).json();
const pct = (a, p) => a.sort((x, y) => x - y)[Math.floor((a.length - 1) * p)].toFixed(1);
for (const [name, path] of [['list', '/api/documents'], ['download', `/api/documents/${doc.id}/download`]]) {
  const times = []; let errors = 0, left = 2000; const start = performance.now();
  await Promise.all(Array.from({ length: 50 }, async () => { while (left-- > 0) { const t = performance.now(), r = await fetch(B + path, { headers }); await r.arrayBuffer(); if (!r.ok) errors++; times.push(performance.now() - t); } }));
  console.log(`${name}: ${times.length} requests, 50 concurrent, ${Math.round(times.length / (performance.now() - start) * 1000)}/s, p50 ${pct(times, .5)} ms, p95 ${pct(times, .95)} ms, errors ${errors}`);
}
const s = await (await fetch(B + '/api/remote', { method: 'POST', headers })).json();
const open = hello => new Promise(done => { const ws = new WebSocket(B.replace('http', 'ws') + '/ws'); ws.on('open', () => ws.send(JSON.stringify(hello))); ws.once('message', () => done(ws)); });
const host = await open({ role: 'host', id: s.id, key: s.hostKey }), phone = await open({ role: 'phone', id: s.id, pair: s.url.split('.').pop() });
await new Promise(r => setTimeout(r, 300));
const lag = [];
for (let i = 1; i <= 100; i++) {
  const t = performance.now();
  await new Promise(done => { const on = d => { if (JSON.parse(d).type === 'cmd') { host.off('message', on); done(); } }; host.on('message', on); phone.send(JSON.stringify({ cmd: 'next', seq: i })); });
  lag.push(performance.now() - t); await new Promise(r => setTimeout(r, 25));
}
console.log(`remote relay: 100 commands, p50 ${pct(lag, .5)} ms, p95 ${pct(lag, .95)} ms`);
process.exit(0);

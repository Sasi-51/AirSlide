const [id, pair = ''] = location.hash.slice(1).split('.'), info = document.querySelector('#info'), pad = document.querySelector('#pad'), again = document.querySelector('#again');
let busy = false, tilt = false, zero = null, last = null, ws, delay = 500, quit = false, seq = Date.now();
function connect() {
  quit = false; again.hidden = true;
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => ws.send(JSON.stringify({ role: 'phone', id, pair, key: sessionStorage['k' + id] }));
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'paired') { delay = 500; sessionStorage['k' + id] = m.key; history.replaceState(null, '', '#' + id); info.textContent = 'Connected'; }
    if (m.type === 'state') info.textContent = `Connected. Slide ${m.n} of ${m.total}`;
  };
  ws.onclose = e => {
    if (e.code >= 4000) { info.textContent = e.reason + '. Scan a new code on the computer.'; return; }
    if (quit) { info.textContent = 'Disconnected'; again.hidden = false; return; }
    info.textContent = 'Connection lost. Reconnecting…'; setTimeout(connect, delay = Math.min(delay * 2, 10000));
  };
}
function send(cmd, x, y) { if (ws.readyState === 1) ws.send(JSON.stringify({ cmd, x, y, seq: seq = Math.max(seq + 1, Date.now()) })); }
document.querySelector('#bye').onclick = () => { quit = true; ws.close(); };
again.onclick = connect;
for (const b of document.querySelectorAll('[data-c]')) b.onclick = () => send(b.dataset.c);
function point(x, y) {
  if (busy) return; busy = true; setTimeout(() => busy = false, 30);
  send(document.querySelector('#pen').checked ? 'draw' : 'point', x, y);
}
const move = e => { const r = pad.getBoundingClientRect(); point((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); move(e); };
pad.onpointermove = e => { if (e.buttons) move(e); };
pad.onpointerup = pad.onpointercancel = () => send('end');
addEventListener('deviceorientation', e => {
  if (!tilt || e.alpha == null) return;
  last = e; zero ||= { a: e.alpha, b: e.beta };
  const da = ((e.alpha - zero.a + 540) % 360) - 180;
  point(.5 - da / 40, .5 - (e.beta - zero.b) / 30);
});
document.querySelector('#tilt').onclick = async () => {
  if (!window.DeviceOrientationEvent) return info.textContent = 'No motion sensor. Use the touchpad.';
  if (DeviceOrientationEvent.requestPermission && await DeviceOrientationEvent.requestPermission() !== 'granted') return info.textContent = 'Motion permission denied. Use the touchpad.';
  tilt = !tilt; zero = null; if (!tilt) send('end');
};
document.querySelector('#center').onclick = () => zero = last && { a: last.alpha, b: last.beta };
connect();

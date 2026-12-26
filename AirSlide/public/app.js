import * as pdfjs from '/pdfjs/pdf.min.mjs';
import { classify } from './gestures.js';
import { DEFAULTS, createEngine, parseVoice } from './control.js';
pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
const $ = s => document.querySelector(s);
const slide = $('#slide'), ink = $('#ink'), g = ink.getContext('2d'), video = $('#video'), dot = $('#dot');
let pdf, n = 1, zoom = 1, task, seq = 0, strokes = {}, redo = {}, cur = null;

// Library (ids are kept in this browser; the server enforces expiry)
const load = () => { try { return JSON.parse(localStorage.airslide || '[]'); } catch { return []; } };
const save = l => localStorage.airslide = JSON.stringify(l);
function library() {
  const l = load().filter(d => d.expiresAt > Date.now()); save(l);
  $('#lib').replaceChildren(...l.map(d => {
    const li = document.createElement('li'), open_ = document.createElement('button'), del = document.createElement('button');
    const busy = d.status && d.status !== 'ready';
    open_.textContent = busy ? `${d.name}: ${{ queued: 'waiting to convert', processing: 'converting…', failed: 'conversion failed' }[d.status]}` : `Open ${d.name}`;
    open_.disabled = busy; del.textContent = 'Delete now';
    open_.onclick = () => open(d.id);
    del.onclick = async () => { if (!confirm(`Delete ${d.name} now?`)) return; const r = await fetch('/api/documents/' + d.id, { method: 'DELETE' }); if (r.ok || r.status === 404 || r.status === 410) { save(load().filter(x => x.id !== d.id)); library(); prune(); } };
    const keep = document.createElement('button'); keep.textContent = 'Save offline';
    keep.onclick = async () => { try { const r = await fetch(`/api/documents/${d.id}/download`); if (!r.ok) throw 0; await (await caches.open('airslide-docs')).put('/offline/' + d.id, r); say('Saved for offline'); } catch { say('Could not save for offline'); } };
    keep.disabled = busy;
    li.append(open_, ` ${Math.ceil((d.expiresAt - Date.now()) / 36e5)} h left `, keep, del);
    if (d.status === 'failed') { const again = document.createElement('button'); again.textContent = 'Retry'; again.onclick = async () => { await fetch(`/api/documents/${d.id}/retry`, { method: 'POST' }); refresh(); }; li.append(again); }
    return li;
  }));
}
const say = t => $('#msg').textContent = t;
function send(url, body, json) {
  const x = new XMLHttpRequest(), bar = $('#bar'), t0 = Date.now();
  x.open('POST', url); if (json) x.setRequestHeader('Content-Type', 'application/json');
  bar.hidden = false; bar.value = 0; say('Working…');
  x.upload.onprogress = e => { bar.value = e.loaded / e.total; say(e.loaded < e.total ? `Uploading at ${(e.loaded / 1048.576 / (Date.now() - t0 || 1)).toFixed(1)} MB/s` : 'Processing…'); };
  x.onload = () => { bar.hidden = true; let r = {}; try { r = JSON.parse(x.responseText); } catch {}
    if (x.status === 401) return refresh();
    if (x.status !== 201) return say(r.error || 'Upload failed. Try again.');
    say('Ready'); save([r, ...load()]); library(); };
  x.onerror = () => { bar.hidden = true; say('Server unreachable. Check your connection and try again.'); };
  x.send(body);
}
const up = f => { if (!f) return; const d = new FormData(); d.append('file', f); send('/api/documents/upload', d); };
$('#pick').onchange = e => { up(e.target.files[0]); e.target.value = ''; };
$('#drop').ondragover = e => { e.preventDefault(); $('#drop').classList.add('over'); };
$('#drop').ondragleave = () => $('#drop').classList.remove('over');
$('#drop').ondrop = e => { e.preventDefault(); $('#drop').classList.remove('over'); up(e.dataTransfer.files[0]); };
$('#imp').onclick = () => send('/api/documents/import-drive', JSON.stringify({ url: $('#url').value }), true);

async function open(id) {
  try {
    const hit = load().some(d => d.id === id && d.expiresAt > Date.now()) && await window.caches?.match('/offline/' + id);
    loading('Loading your slides…');
    const job = pdfjs.getDocument(hit ? { data: await hit.arrayBuffer() } : `/api/documents/${id}/download`);
    job.onProgress = p => p.total && loading('Loading your slides…', p.loaded / p.total);
    pdf = await job.promise; loading();
  } catch (err) {
    loading();
    if (navigator.onLine && err.status) return location.assign('/error.html#' + (err.status === 410 ? 'expired' : err.status)); return say(navigator.onLine ? 'Document expired or not found.' : 'You are offline and this document was not saved for offline use.'); }
  n = 1; zoom = 1; strokes = {}; redo = {}; began = Date.now(); $('#thumbs').replaceChildren();
  $('#home').hidden = true; $('#view').hidden = false;
  $('#total').textContent = '/ ' + pdf.numPages; render();
}
async function render() {
  const my = ++seq; task?.cancel();
  const p = await pdf.getPage(n); if (my !== seq) return;
  const st = $('#stage'), v = p.getViewport({ scale: 1 });
  const s = Math.min((st.clientWidth - 16) / v.width, (st.clientHeight - 16) / v.height) * zoom;
  const vp = p.getViewport({ scale: s * devicePixelRatio });
  for (const c of [slide, ink]) { c.width = vp.width; c.height = vp.height; c.style.width = v.width * s + 'px'; c.style.height = v.height * s + 'px'; }
  $('#num').value = n; draw();
  task = p.render({ canvasContext: slide.getContext('2d'), viewport: vp });
  task.promise.catch(() => {});
}
const go = i => { if (!pdf) return; const t = Math.max(1, Math.min(pdf.numPages, i || 1)); if (t === n) return; end(); n = t; $('#page').animate([{ opacity: 0, translate: '16px' }, { opacity: 1, translate: '0' }], 300); render(); };

// Annotations are stored as 0..1 coordinates, so they survive zoom and resize
function draw() {
  g.clearRect(0, 0, ink.width, ink.height);
  for (const s of strokes[n] || []) {
    g.strokeStyle = s.color; g.lineWidth = s.width * devicePixelRatio; g.lineCap = g.lineJoin = 'round'; g.globalAlpha = s.alpha;
    g.beginPath(); const P = s.pts.map(([x, y]) => [x * ink.width, y * ink.height]); g.moveTo(...P[0]);
    for (let i = 1; i < P.length; i++) g.quadraticCurveTo(...P[i - 1], (P[i - 1][0] + P[i][0]) / 2, (P[i - 1][1] + P[i][1]) / 2);
    g.lineTo(...P.at(-1)); g.stroke();
  }
}
function paint(x, y) {
  const tool = $('#tool').value, list = strokes[n] ||= [];
  if (tool === 'laser') return;
  if (tool === 'erase') { strokes[n] = list.filter(s => !s.pts.some(([a, b]) => Math.hypot(a - x, b - y) < .025)); return draw(); }
  if (!cur) { cur = { color: $('#color').value, width: +$('#width').value * (tool === 'high' ? 4 : 1), alpha: tool === 'high' ? .35 : 1, pts: [] }; list.push(cur); redo[n] = []; }
  cur.pts.push([x, y]); draw();
}
const end = () => cur = null;
const at = e => { const r = ink.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]; };
ink.onpointerdown = e => { ink.setPointerCapture(e.pointerId); paint(...at(e)); };
ink.onpointermove = e => { if (e.buttons) paint(...at(e)); };
ink.onpointerup = ink.onpointercancel = end;

let shade = '';
function blank(c) { shade = shade === c ? '' : c; $('#blank').hidden = !shade; $('#blank').style.background = shade; }
$('#blank').onclick = () => blank(shade);
function show(on) { $('#view').classList.toggle('show', on); setTimeout(render, 50); }
const act = {
  home() { stopCam(); stopVoice(); $('#cal').hidden = true; show(false); $('#view').hidden = true; $('#home').hidden = false; library(); },
  next: () => go(n + 1), prev: () => go(n - 1), first: () => go(1), last: () => go(pdf.numPages),
  in() { zoom = Math.min(4, zoom * 1.2); render(); }, out() { zoom = Math.max(.5, zoom / 1.2); render(); }, fit() { zoom = 1; render(); },
  undo() { const s = strokes[n]?.pop(); if (s) (redo[n] ||= []).push(s); draw(); },
  redo() { const s = redo[n]?.pop(); if (s) (strokes[n] ||= []).push(s); draw(); },
  clear() { strokes[n] = []; draw(); },
  clearall() { strokes = {}; redo = {}; draw(); },
  async width() { const v = (await pdf.getPage(n)).getViewport({ scale: 1 }), st = $('#stage'), w = (st.clientWidth - 16) / v.width; zoom = w / Math.min(w, (st.clientHeight - 16) / v.height); render(); },
  grid: () => overview(),
  black: () => blank('#000'), white: () => blank('#fff'),
  show: () => show(!$('#view').classList.contains('show')),
  full() { document.fullscreenElement ? document.exitFullscreen() : $('#view').requestFullscreen(); },
  start: () => show(true), stop: () => show(false),
  pen: () => tool('pen'), high: () => tool('high'), erase: () => tool('erase'),
  calibrate() { $('#cal').hidden = false; startCam(); }, phone: () => pair(), voice: () => voice(), laser: () => $('#tool').value = 'laser',
  cam: () => stream ? stopCam() : startCam()
};
for (const b of document.querySelectorAll('[data-a]')) b.onclick = () => { b.blur(); act[b.dataset.a](); };
$('#camera').onchange = () => { if (stream) { stopCam(); startCam(); } };
$('#num').onchange = e => go(+e.target.value);
addEventListener('resize', () => pdf && !$('#view').hidden && render());
addEventListener('keydown', e => {
  // Bluetooth clickers act as keyboards
  const clicker = { PageDown: 'next', PageUp: 'prev', F5: 'show', '.': 'black' }[e.key];
  if (clicker && !$('#view').hidden) { e.preventDefault(); return act[clicker](); }
  if ($('#view').hidden || e.target.matches('input,select,textarea,button,a') || e.ctrlKey || e.metaKey) return;
  if (e.key === ' ') e.preventDefault();
  const k = { ' ': 'next', p: 'laser', d: 'pen', e: 'erase', c: 'clear', z: 'undo', y: 'redo', ArrowRight: 'next', ArrowLeft: 'prev', Home: 'first', End: 'last', f: 'full', s: 'show', b: 'black', w: 'white', '+': 'in', '-': 'out' }[e.key];
  if (k) act[k](); else if (e.key === 'Escape') { show(false); blank(shade); }
});

// Right-hand gestures, processed locally
let frame = 0, stream, model, raf, engine, sm, py, lastT = -1, lit = 0, starting = false;
let gestureMode = 'NAV', fistSince = 0, fistToggled = false, fingerSince = 0, lastFingerPose = '', lastGestureAction = 0;
const fingerKeyReady = now => now - fingerSince >= 220 && now - lastGestureAction >= settings.cooldown;
const status = t => $('#state').textContent = t;
function fail(text) { stopCam(); $('#hud').hidden = false; status(text); }
async function startCam() {
  if (stream || starting) return;
  starting = true; $('#hud').hidden = false; status('Waiting for camera permission…');
  try {
    // Camera first, so permission problems are reported before the model downloads
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720, ...($('#camera').value ? { deviceId: { exact: $('#camera').value } } : { facingMode: 'user' }) } });
    stream.getVideoTracks()[0].onended = () => fail('Camera disconnected or permission removed.');
    const cams = (await navigator.mediaDevices.enumerateDevices()).filter(x => x.kind === 'videoinput'), pick = $('#camera'), chosen = pick.value;
    pick.replaceChildren(new Option('Default camera', ''), ...cams.map((x, i) => new Option(x.label || `Camera ${i + 1}`, x.deviceId))); pick.value = chosen;
    video.srcObject = stream; await video.play();
    if (!model) {
      status('Loading hand tracking…');
      const { HandLandmarker, FilesetResolver } = await import('/mp/vision_bundle.mjs');
      model = await HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks('/mp/wasm'), {
        baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task' },
        runningMode: 'VIDEO', numHands: 2, minHandDetectionConfidence: .6, minTrackingConfidence: .6 });
    }
    if (stream) { engine = createEngine(settings); gestureMode = 'NAV'; fistSince = 0; fistToggled = false; fingerSince = 0; lastFingerPose = ''; lastGestureAction = 0; $('#gesture-mode-label').textContent = 'NAVIGATION MODE'; $('#cal-mode').textContent = 'NAVIGATION'; document.querySelector('.mode-guide').textContent = '1 finger: Previous · 4+ fingers: Next'; status('Camera connected'); loop(); }
  } catch (e) {
    fail({ NotAllowedError: 'Camera permission denied. Allow it in the address bar.', NotFoundError: 'No camera found.', NotReadableError: 'The camera is in use by another app.' }[e.name] || 'Camera or hand tracking could not start.');
  } finally { starting = false; }
}
function stopCam() { cancelAnimationFrame(raf); stream?.getTracks().forEach(t => { t.onended = null; t.stop(); }); stream = null; video.srcObject = null; $('#hud').hidden = true; dot.hidden = true; end(); }
function lighting(now) {
  if (now - lit < 1000) return; lit = now;
  const c = document.createElement('canvas'); c.width = 32; c.height = 18;
  const x = c.getContext('2d'); x.drawImage(video, 0, 0, 32, 18);
  const d = x.getImageData(0, 0, 32, 18).data; let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
  const v = sum / (d.length / 4);
  $('#light').textContent = v < 60 ? 'Too dark: add light in front of you' : v > 200 ? 'Very bright: avoid a window behind you' : 'Lighting looks fine';
}
function loop() {
  raf = requestAnimationFrame(loop);
  if (video.currentTime === lastT) return; lastT = video.currentTime;
  const now = performance.now(), res = model.detectForVideo(video, now), fps = Math.round(1000 / Math.max(1, now - frame));
  frame = now; lighting(now);
  // Raw (unmirrored) video makes MediaPipe label a physical right hand "Left"
  const want = { right: 'Left', left: 'Right' }[settings.hand];
  const h = res.handedness.findIndex(x => (!want || x[0].categoryName === want) && x[0].score >= settings.confidence);
  const c = $('#hand'), cg = c.getContext('2d'); c.width = video.videoWidth; c.height = video.videoHeight;
  if (h < 0) { status(`${fps} FPS. Show your ${settings.hand === 'any' ? '' : settings.hand} hand`); dot.hidden = true; engine.reset(); end(); return; }
  const p = res.landmarks[h]; cg.fillStyle = '#22d3ee';
  for (const q of p) { cg.beginPath(); cg.arc(q.x * c.width, q.y * c.height, 6, 0, 7); cg.fill(); }
  const pose = classify(p), testing = !$('#cal').hidden && $('#testonly').checked;
  // SlidePilot-style two-mode control: fist hold toggles NAV/ZOOM; 2–3 fingers are a dead zone.
  const extended = [8, 12, 16, 20].map((tip, i) => Math.hypot(p[tip].x-p[0].x,p[tip].y-p[0].y) > Math.hypot(p[[6,10,14,18][i]].x-p[0].x,p[[6,10,14,18][i]].y-p[0].y) * 1.12);
  const fingerCount = extended.filter(Boolean).length;
  if (pose === 'fist') {
    fistSince ||= now;
    if (!fistToggled && now - fistSince >= 2000) {
      gestureMode = gestureMode === 'NAV' ? 'ZOOM' : 'NAV'; fistToggled = true; lastFingerPose = '';
      $('#gesture-mode-label').textContent = gestureMode === 'NAV' ? 'NAVIGATION MODE' : 'ZOOM MODE'; $('#cal-mode').textContent = gestureMode === 'NAV' ? 'NAVIGATION' : 'ZOOM';
      document.querySelector('.mode-guide').textContent = gestureMode === 'NAV' ? '1 finger: Previous · 4+ fingers: Next' : '1 finger: Zoom in · 4+ fingers: Zoom out';
    }
  } else { fistSince = 0; fistToggled = false; }
  const gestureKey = fingerCount === 1 ? 'one' : fingerCount >= 4 ? 'fourplus' : 'dead';
  if (gestureKey !== lastFingerPose) { lastFingerPose = gestureKey; fingerSince = now; }
  if (pose === 'pinch') { dot.hidden = true; py = null; }
  status(`${fps} FPS · ${Math.round(res.handedness[h][0].score * 100)}% confidence · ${gestureMode} mode · ${fingerCount} fingers`);
  if (gestureMode === 'NAV' && pose === 'point') {
    const scale = v => Math.max(0, Math.min(1, (v - .2) / .6)), t = [scale(1 - p[8].x), scale(p[8].y)];
    sm = sm ? sm.map((v, i) => v + (t[i] - v) * .45) : t;
    dot.hidden = false; dot.style.left = sm[0] * 100 + '%'; dot.style.top = sm[1] * 100 + '%';
  } else dot.hidden = true;
  if (fingerKeyReady(now) && (gestureKey === 'one' || gestureKey === 'fourplus')) {
    const action = gestureMode === 'NAV' ? (gestureKey === 'one' ? 'prev' : 'next') : (gestureKey === 'one' ? 'in' : 'out');
    if (testing) $('#tested').textContent = `Recognised ${gestureKey === 'one' ? '1 finger' : '4+ fingers'} → ${action} (${gestureMode})`;
    else act[action]?.(); lastGestureAction = now; fingerSince = now + 999999;
  } else if (testing) $('#tested').textContent = gestureKey === 'dead' ? 'Dead zone · no action' : `Hold ${gestureKey === 'one' ? '1 finger' : '4+ fingers'} steady`;
}

// Gesture mapping
const tool = t => $('#tool').value = $('#tool').value === t ? 'laser' : t;
const settings = structuredClone(DEFAULTS);
try { const saved = JSON.parse(localStorage.airslideGestures); Object.assign(settings, saved, { map: { ...DEFAULTS.map, ...saved.map } }); } catch {}
const persist = () => localStorage.airslideGestures = JSON.stringify(settings);
const names = { two: 'Two fingers', three: 'Three fingers', horns: 'Index + little finger', thumbUp: 'Thumb up', thumbDown: 'Thumb down' };
const actions = { '': 'Off', pen: 'Pen', high: 'Highlighter', erase: 'Eraser', start: 'Start slideshow', stop: 'Exit slideshow', black: 'Blank screen', undo: 'Undo', clear: 'Clear slide', first: 'First slide' };
const fields = ['hand', 'confidence', 'stable', 'hold', 'swipe', 'cooldown'];
function fill() {
  for (const f of fields) $('#s-' + f).value = settings[f];
  $('#map').replaceChildren(...Object.entries(names).map(([p, label]) => {
    const row = document.createElement('label'), s = document.createElement('select');
    for (const [v, t] of Object.entries(actions)) s.add(new Option(t, v));
    s.id = 'g-' + p; s.value = settings.map[p]; s.onchange = () => { settings.map[p] = s.value; persist(); };
    row.append(label + ' ', s); return row;
  }));
}
for (const f of fields) $('#s-' + f).oninput = e => { settings[f] = f === 'hand' ? e.target.value : +e.target.value; persist(); };
$('#restore').onclick = () => { Object.assign(settings, structuredClone(DEFAULTS)); persist(); fill(); };
$('#calclose').onclick = () => $('#cal').hidden = true;
fill();

// Phone remote (WebSocket)
let session, sock, delay = 500;
const tell = m => sock?.readyState === 1 && sock.send(JSON.stringify(m));
const invite = i => { $('#qr').innerHTML = i.qr; $('#link').href = $('#link').textContent = i.url; $('#peer').textContent = `Scan within ${i.seconds / 60} minutes. Each code works once.`; };
function link() {
  sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  sock.onopen = () => { delay = 500; tell({ role: 'host', id: session.id, key: session.hostKey }); };
  sock.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'cmd') command(m);
    if (m.type === 'invite') invite(m);
    if (m.type === 'peer') { $('#peer').textContent = m.on ? 'Phone connected' : 'No phone connected'; document.querySelector('[data-a=phone]').textContent = m.on ? 'Phone connected' : 'Phone remote'; if (m.on) $('#qr').innerHTML = $('#link').textContent = ''; else { dot.hidden = true; end(); } }
  };
  sock.onclose = e => {
    if (!session) return;
    if (e.code === 4003 || e.code === 4002) { session = null; return $('#peer').textContent = 'Session ended'; }
    $('#peer').textContent = 'Reconnecting…'; setTimeout(() => session && link(), delay = Math.min(delay * 2, 10000));
  };
}
async function pair() {
  if (!session) {
    const r = await fetch('/api/remote', { method: 'POST' }).catch(() => null);
    if (!r?.ok) return alert('Could not start the phone remote. Try again in a minute.');
    session = await r.json(); invite(session); link();
  }
  $('#pair').showModal();
}
function command({ cmd, x, y }) {
  if ($('#view').hidden) return;
  $('#pair').close();
  if (cmd === 'point' || cmd === 'draw') {
    dot.hidden = false; dot.style.left = x * 100 + '%'; dot.style.top = y * 100 + '%';
    if (cmd === 'draw') { if ($('#tool').value === 'laser') $('#tool').value = 'pen'; paint(x, y); }
  } else if (cmd === 'end') { dot.hidden = true; end(); }
  else act[cmd]?.();
}
setInterval(() => session && pdf && tell({ type: 'state', n, total: pdf.numPages }), 500);
$('#shut').onclick = () => $('#pair').close();
$('#rotate').onclick = () => tell({ type: 'rotate' });
$('#revoke').onclick = () => { tell({ type: 'revoke' }); session = null; document.querySelector('[data-a=phone]').textContent = 'Phone remote'; $('#pair').close(); };

// Opt-in voice control
let rec;
const heard = t => { $('#voicestate').hidden = !t; $('#voicestate').textContent = t; };
function stopVoice(message = '') { const r = rec; rec = null; r?.stop(); document.querySelector('[data-a=voice]').textContent = 'Voice off'; heard(message); }
async function voice() {
  if (rec) return stopVoice();
  const R = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!R) return heard('Voice commands are not supported in this browser.');
  rec = new R(); rec.continuous = true; rec.lang = 'en-US';
  rec.onresult = e => {
    const text = e.results[e.results.length - 1][0].transcript, c = parseVoice(text);
    heard(c ? `Heard “${text.trim()}”` : `Not a command: “${text.trim()}”`);
    if (c === 'hide') dot.hidden = true; else if (c && pdf) act[c]();
  };
  rec.onerror = e => {
    const why = { 'not-allowed': 'Microphone permission denied.', 'service-not-allowed': 'This browser blocks speech recognition.', 'audio-capture': 'No microphone found.', network: 'Speech service unreachable. Check your connection.' }[e.error];
    if (why) stopVoice(why);
  };
  rec.onend = () => rec?.start();
  rec.start(); document.querySelector('[data-a=voice]').textContent = 'Voice on';
  const state = await navigator.permissions?.query({ name: 'microphone' }).then(p => p.state, () => '');
  if (rec) heard(`Listening${state ? ` (microphone ${state === 'granted' ? 'allowed' : 'permission needed'})` : ''}`);
}

// Network status
let down = false;
async function check() {
  const ok = navigator.onLine && !!(await fetch('/api/health', { signal: AbortSignal.timeout(8000) }).then(r => r.ok, () => false));
  if (ok && down) refresh();
  down = !ok; $('#net').hidden = ok;
  $('#netmsg').textContent = navigator.onLine ? 'Server unreachable. Reconnecting…' : 'You are offline. Saved documents still open.';
}
addEventListener('online', check); addEventListener('offline', check); $('#retry').onclick = check; setInterval(check, 15000);

// Loader, timer and slide overview
let began = 0;
function loading(text, part) {
  $('#loader').hidden = !text; $('#loadmsg').textContent = text || '';
  part == null ? $('#loadbar').removeAttribute('value') : $('#loadbar').value = part;
}
setInterval(() => { if (!$('#view').hidden && began) { const s = Math.floor((Date.now() - began) / 1000); $('#timer').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; } }, 1000);
const lazy = new IntersectionObserver(list => list.forEach(async e => {
  if (!e.isIntersecting) return;
  lazy.unobserve(e.target);
  const p = await pdf.getPage(+e.target.dataset.page), vp = p.getViewport({ scale: 160 / p.getViewport({ scale: 1 }).width }), c = e.target.querySelector('canvas');
  c.width = vp.width; c.height = vp.height; p.render({ canvasContext: c.getContext('2d'), viewport: vp });
}));
function overview() {
  if (!$('#thumbs').children.length) for (let i = 1; i <= pdf.numPages; i++) {
    const b = document.createElement('button'); b.dataset.page = i; b.append(document.createElement('canvas'), String(i));
    b.onclick = () => { $('#grid').close(); go(i); }; $('#thumbs').append(b); lazy.observe(b);
  }
  $('#grid').showModal();
}
$('#gridclose').onclick = () => $('#grid').close();

async function prune() {
  if (!window.caches) return;
  const c = await caches.open('airslide-docs'), ok = new Set(load().filter(d => d.expiresAt > Date.now()).map(d => '/offline/' + d.id));
  for (const k of await c.keys()) if (!ok.has(new URL(k.url).pathname)) await c.delete(k);
}
async function refresh() {
  try { const r = await fetch('/api/documents'); if (!r.ok) throw 0; save(await r.json()); } catch {}
  library(); prune();
}
refresh();
setInterval(() => !$('#home').hidden && load().some(d => d.status === 'queued' || d.status === 'processing') && refresh(), 2000);
setInterval(prune, 60e3);
navigator.serviceWorker?.register('/sw.js');

import { COLORS, PENS, SLOTS, Store, sendToScreen, newKey } from './shared.js';

// Opened from the big screen's QR code: send through the database to that screen.
// Without ?t= (e.g. inside the prototype page) it works locally in this browser.
const TOPIC = new URLSearchParams(location.search).get('t');

const $ = (id) => document.getElementById(id);
const app = $('app'), ball = $('ball'), pad = $('pad'), hint = $('hint');
const btnSend = $('send'), btnUndo = $('undo'), btnClear = $('clear'), btnSize = $('size');
const ctx = pad.getContext('2d');
if (new URLSearchParams(location.search).has('mock')) document.body.classList.add('mock');
const SIZES = { thin: 0.022, thick: 0.055 }; // stroke width as a share of the bauble diameter
const NAMES = { orange: 'Orange', white: 'White', black: 'Black', grey: 'Grey' };
const TINTS = Object.keys(NAMES);

// One random id per phone, so nobody's only bauble is replaced when the tree is full.
let me = localStorage.getItem('riyo-guest');
if (!me) { me = Math.random().toString(36).slice(2, 12); localStorage.setItem('riyo-guest', me); }

let tint = null, slot = null, strokes = [], cleared = null, pen = null, size = 'thin', current = null, sent = false, sendKey = '', lastImg = '';

// ---------- Setup ----------
function start() {
  // The big screen decides the final spot; the phone only chooses a colour.
  slot = TOPIC ? SLOTS[0] : Store.reserve();
  sent = false;
  if (!slot) { app.dataset.view = 'full'; return; }
  strokes = []; cleared = null;
  // Start with a random colour (all four equally likely); the guest can change it.
  const others = TINTS.filter(c => c !== tint);
  chooseTint(others[Math.floor(Math.random() * others.length)]);
  hint.classList.remove('gone');
  $('name').value = sessionStorage.getItem('riyo-name') || '';
  app.dataset.view = 'draw';
  resize();
  sync();
}

// ---------- Bauble colour ----------
for (const c of TINTS) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'tint'; b.role = 'radio';
  b.style.setProperty('--c', COLORS[c]);
  b.dataset.color = c;
  b.setAttribute('aria-label', NAMES[c] + ' bauble');
  b.addEventListener('click', () => chooseTint(c));
  $('tints').appendChild(b);
}
function chooseTint(c) {
  tint = c;
  ball.style.background = COLORS[c];
  ball.dataset.color = c;
  for (const b of $('tints').children) b.setAttribute('aria-checked', b.dataset.color === c);
  // Keep the drawing visible: lines that would vanish on the new colour switch pen.
  for (const s of [...strokes, ...(cleared || [])]) if (!PENS[c].includes(s.color)) s.color = PENS[c][0];
  buildPens(PENS[c]);
  redraw();
}

function buildPens(list) {
  const wrap = $('pens');
  wrap.innerHTML = '';
  list.forEach((c, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'pen'; b.role = 'radio';
    b.style.setProperty('--c', COLORS[c]);
    b.setAttribute('aria-label', c + ' pen');
    b.addEventListener('click', () => choosePen(c));
    b.dataset.color = c;
    wrap.appendChild(b);
  });
  choosePen(list.includes('white') ? 'white' : list[0]);
}
function choosePen(c) {
  pen = c;
  for (const b of $('pens').children) b.setAttribute('aria-checked', b.dataset.color === c);
}

// ---------- Canvas ----------
function resize() {
  const d = pad.getBoundingClientRect().width, dpr = Math.min(devicePixelRatio || 1, 3);
  pad.width = pad.height = Math.round(d * dpr);
  redraw();
}
new ResizeObserver(resize).observe(pad);

function paint(c, px, list) {
  c.lineCap = 'round'; c.lineJoin = 'round';
  for (const s of list) {
    const p = s.pts;
    c.strokeStyle = COLORS[s.color];
    c.fillStyle = COLORS[s.color];
    c.lineWidth = s.w * px;
    if (p.length === 1) { c.beginPath(); c.arc(p[0][0] * px, p[0][1] * px, s.w * px / 2, 0, Math.PI * 2); c.fill(); continue; }
    c.beginPath();
    c.moveTo(p[0][0] * px, p[0][1] * px);
    for (let i = 1; i < p.length - 1; i++) {
      const mx = (p[i][0] + p[i + 1][0]) / 2, my = (p[i][1] + p[i + 1][1]) / 2;
      c.quadraticCurveTo(p[i][0] * px, p[i][1] * px, mx * px, my * px);
    }
    const l = p[p.length - 1]; c.lineTo(l[0] * px, l[1] * px);
    c.stroke();
  }
}
function redraw() {
  ctx.clearRect(0, 0, pad.width, pad.height);
  paint(ctx, pad.width, current ? [...strokes, current] : strokes);
}

function point(e) {
  const r = pad.getBoundingClientRect();
  return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
}
pad.addEventListener('pointerdown', (e) => {
  if (current || app.dataset.view !== 'draw') return; // ignore a second finger
  pad.setPointerCapture(e.pointerId);
  current = { color: pen, w: SIZES[size], pts: [point(e)], id: e.pointerId };
  hint.classList.add('gone');
  redraw();
});
pad.addEventListener('pointermove', (e) => {
  if (!current || e.pointerId !== current.id) return;
  const fine = e.getCoalescedEvents?.() ?? [];
  for (const ev of fine.length ? fine : [e]) current.pts.push(point(ev));
  redraw();
});
const end = (e) => {
  if (!current || e.pointerId !== current.id) return;
  strokes.push(current); current = null; cleared = null;
  redraw(); sync();
};
pad.addEventListener('pointerup', end);
pad.addEventListener('pointercancel', end);

// ---------- Tools ----------
btnUndo.addEventListener('click', () => {
  if (cleared) { strokes = cleared; cleared = null; }
  else strokes.pop();
  redraw(); sync();
});
btnClear.addEventListener('click', () => {
  if (!strokes.length) return;
  cleared = strokes; strokes = [];
  redraw(); sync();
});
btnSize.addEventListener('click', () => {
  size = size === 'thin' ? 'thick' : 'thin';
  btnSize.dataset.size = size;
  btnSize.setAttribute('aria-label', 'Pen size: ' + size);
});

function sync() {
  const has = strokes.length > 0;
  btnSend.disabled = !has;
  btnSend.querySelector('.label').textContent = has ? 'Hang it on the tree' : 'Draw or write first';
  btnUndo.disabled = !has && !cleared;
  btnClear.disabled = !has;
  if (!has && !cleared) hint.classList.remove('gone');
}

// ---------- Send ----------
function exportImage() {
  const px = 384, c = document.createElement('canvas');
  c.width = c.height = px;
  const x = c.getContext('2d');
  x.beginPath(); x.arc(px / 2, px / 2, px / 2, 0, Math.PI * 2); x.clip();
  x.fillStyle = COLORS[tint]; x.fillRect(0, 0, px, px);
  paint(x, px, strokes);
  return c.toDataURL('image/png');
}

// Busy network (everyone sending at once): try again by itself before asking the guest.
async function sendWithRetry(drawing) {
  for (let i = 0; ; i++) {
    try { return await sendToScreen(TOPIC, drawing); }
    catch (err) { if (i === 2) throw err; await new Promise(r => setTimeout(r, 1200 * (i + 1) + Math.random() * 800)); }
  }
}

btnSend.addEventListener('click', async () => {
  if (!strokes.length || sent) return;
  sent = true;
  const img = exportImage();
  if (img !== lastImg) { lastImg = img; sendKey = newKey(); } // same drawing again = same key
  const name = $('name').value.trim();
  sessionStorage.setItem('riyo-name', name);
  navigator.vibrate?.(12);

  if (TOPIC) {
    const label = btnSend.querySelector('.label');
    label.textContent = 'Sending…';
    btnSend.disabled = true;
    try {
      await Promise.all([
        sendWithRetry({ key: sendKey, img, name, color: tint, by: me }),
        new Promise(r => setTimeout(r, 300)),
      ]);
    } catch (err) {
      sent = false;
      btnSend.disabled = false;
      label.textContent = 'Could not send. Tap to try again';
      return;
    }
    app.dataset.view = 'sending';
    await new Promise(r => setTimeout(r, 650));
  } else {
    app.dataset.view = 'sending';
    await new Promise(r => setTimeout(r, 650));
    Store.hang(slot.id, img, name, tint);
  }
  lastImg = ''; // it is hanging: the next one is a new bauble
  $('preview').src = img;
  $('preview').dataset.color = tint;
  app.dataset.view = 'done';
});

$('again').addEventListener('click', start);
addEventListener('pagehide', () => { if (slot && !sent && !TOPIC) Store.release(slot.id); });

start();

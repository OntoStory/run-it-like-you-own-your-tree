import { BAUBLES, SLOTS, Store, COLORS, QUESTION, screenTopic, listenForBaubles } from './shared.js';
import { buildBackground, buildScene, onScreen, el } from './art.js';
import { createTitle } from './title.js';

buildBackground(document.getElementById('bg'));
const { nodes, fx } = buildScene(document.getElementById('scene'));
const GROW = 1.19; // a guest's bauble is bigger than the plain one it replaces
const byId = Object.fromEntries(BAUBLES.map(b => [b.id, { ...b, r: b.r * GROW }]));
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const EASE_IN_OUT = 'cubic-bezier(0.65, 0, 0.35, 1)';
const wait = (ms) => new Promise(r => setTimeout(r, ms));

// ---------- Title + logo ----------
const logo = document.getElementById('logo'), stroke = document.getElementById('stroke');
const title = createTitle(document.getElementById('title'), {
  // A brush stroke underlines the year, and the logo answers with a small nudge, like a stamp.
  onLeave() { stroke?.classList.remove('on'); },
  onQuestion() {
    stroke?.classList.add('on');
    if (!reduced) logo.animate([
      { transform: 'scale(1) rotate(0)' },
      { transform: 'scale(1.045) rotate(-1.2deg)', offset: 0.3 },
      { transform: 'scale(1) rotate(0)' },
    ], { duration: 900, easing: EASE_OUT });
  },
});
document.getElementById('card-title').textContent = QUESTION;
document.fonts.ready.then(() => title.start());

// ---------- QR code ----------
const topic = screenTopic();
const drawUrl = new URL('draw.html?t=' + topic, location.href).href;
try {
  const qr = qrcode(0, 'M');
  qr.addData(drawUrl);
  qr.make();
  document.getElementById('qr').innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
} catch { document.getElementById('qr').textContent = drawUrl; }

// ---------- Rendering ----------
// A guest's bauble; while hanging it has the same cable, loop and cap as on the phone.
// Drawn around (0,0) = centre of the ball, r = its radius.
const TOP = 2.15; // where the cable starts, in radii above the centre
function ornament(parent, r, img, edge, hanging) {
  const g = el('g', { class: 'ornament' }, parent);
  if (hanging) hanger(el('g', { class: 'hanger' }, g), r);
  if (edge) el('circle', { r: r * 1.03, fill: edge }, g);
  el('image', { href: img, x: -r, y: -r, width: r * 2, height: r * 2 }, g);
  return g;
}
// Cable, loop and cap: only while the bauble hangs, they fade once it is on the tree.
function hanger(g, r) {
  el('path', { d: `M0 ${-TOP * r}V${-1.5 * r}`, stroke: COLORS.orange, 'stroke-width': r * 0.05, fill: 'none', 'stroke-linecap': 'round' }, g);
  const loop = `M${-0.17 * r} ${-1.2 * r}V${-1.36 * r}A${0.17 * r} ${0.17 * r} 0 0 1 ${0.17 * r} ${-1.36 * r}V${-1.2 * r}`;
  const cap = { x: -0.25 * r, y: -1.23 * r, width: 0.5 * r, height: 0.3 * r, rx: 0.03 * r };
  // White edge first, so cap and loop stay visible on the black band and between other baubles.
  el('path', { d: loop, stroke: '#fff', 'stroke-width': r * 0.14, fill: 'none' }, g);
  el('rect', { ...cap, fill: '#fff', stroke: '#fff', 'stroke-width': r * 0.08 }, g);
  el('path', { d: loop, stroke: '#000', 'stroke-width': r * 0.065, fill: 'none' }, g);
  el('rect', { ...cap, fill: '#000' }, g);
}
// Fine outline, so white shows on white and black shows on the black band.
const edgeFor = (color) => ({ white: '#C4CCCC', black: '#fff' })[color] || '';
function setDrawing(id, img, color) {
  const g = nodes[id], b = byId[id];
  g.querySelector('.ornament')?.remove();
  if (img) ornament(g, b.r, img, edgeFor(color));
}
function updateCount(landing = 0) {
  const n = document.querySelectorAll('.baubles .ornament').length + landing; // what the room can see
  document.getElementById('filled').textContent = n;
  document.getElementById('total').textContent = SLOTS.length;
  document.getElementById('bar').style.transform = `scaleX(${n / SLOTS.length})`;
}
function renderAll() {
  const { filled } = Store.state();
  for (const b of SLOTS) setDrawing(b.id, filled[b.id]?.img, filled[b.id]?.color);
  updateCount();
}
renderAll();

// ---------- Celebration ----------
const T = (x, y, s = 1, rot = 0) => `translate(${x}px, ${y}px) scale(${s}) rotate(${rot}deg)`;

function burst(b) {
  // Paint splatter in the logo's colours, sprayed outwards from the bauble.
  const colors = [COLORS.orange, COLORS.orange, '#fff', COLORS.green, COLORS.orange];
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + Math.random() * 0.5;
    const d0 = b.r, d1 = b.r + 35 + Math.random() * 95, r = 2.5 + Math.random() * Math.random() * 11;
    const deg = a * 180 / Math.PI;
    const p = el('ellipse', { rx: r * 1.35, ry: r, fill: colors[i % colors.length], class: 'anim' }, fx);
    p.animate([
      { transform: T(b.x + Math.cos(a) * d0, b.y + Math.sin(a) * d0, 0.5, deg), opacity: 1 },
      { transform: T(b.x + Math.cos(a) * d1, b.y + Math.sin(a) * d1, 1, deg), opacity: 1, offset: 0.55 },
      { transform: T(b.x + Math.cos(a) * d1, b.y + Math.sin(a) * d1 + 10, 0.9, deg), opacity: 0 },
    ], { duration: 1300 + Math.random() * 500, easing: EASE_OUT, fill: 'forwards' }).finished.then(() => p.remove());
  }
  // Glow ring so the room can spot the newest bauble.
  const ring = el('circle', { class: 'anim', r: b.r + 5, fill: 'none', stroke: COLORS.orange, 'stroke-width': 5 }, fx);
  ring.animate([
    { transform: T(b.x, b.y, 0.95), opacity: 1 },
    { transform: T(b.x, b.y, 1.6), opacity: 0 },
  ], { duration: 1800, iterations: 5, easing: EASE_OUT }).finished.then(() => ring.remove());
}

// ---------- Arrival: falls in from above, shows itself, then settles in its spot ----------
const SHOW = { x: 1085, y: 800, r: 150 }; // the free space under the title
let waiting = 0; // baubles still in the queue

async function arrive(id, data) {
  if (!byId[id] || !data) return;
  const b = onScreen(byId[id]);
  // When many arrive at once, each one takes less time so nobody waits long.
  const pace = waiting >= 6 ? 0.55 : waiting >= 3 ? 0.75 : 1;
  title.moment(data.name ? ['Thank you,', data.name + '!'] : ['Thank', 'you!'], 4800 * pace);

  if (reduced) {
    setDrawing(id, data.img, data.color);
    nodes[id].animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600 });
    burst(b); updateCount();
    return;
  }

  const S = SHOW.r / b.r, time = 4800 * pace;
  const flyer = el('g', { class: 'anim' }, fx);
  const hung = ornament(flyer, b.r, data.img, edgeFor(data.color) || '#fff', true);
  hung.classList.add('anim');

  // It hangs from its cable: a small, calm swing around the top of the cable.
  const p = TOP * b.r, swing = (deg) => `translate(0px, ${-p}px) rotate(${deg}deg) translate(0px, ${p}px)`;
  hung.animate([
    { offset: 0, transform: swing(0), easing: 'ease-in-out' },
    { offset: 0.16, transform: swing(3.5), easing: 'ease-in-out' },
    { offset: 0.32, transform: swing(-2.5), easing: 'ease-in-out' },
    { offset: 0.48, transform: swing(1), easing: 'ease-in-out' },
    { offset: 0.6, transform: swing(0) },
    { offset: 1, transform: swing(0) },
  ], { duration: time, fill: 'forwards' });

  // Comes down from above, rests, then glides in an arc to its spot.
  const midX = (SHOW.x + b.x) / 2, midY = Math.min(SHOW.y, b.y) - 120;
  await flyer.animate([
    { offset: 0, transform: T(SHOW.x, -SHOW.r - 40, S), opacity: 1, easing: EASE_OUT },
    { offset: 0.22, transform: T(SHOW.x, SHOW.y, S), easing: 'linear' },
    { offset: 0.54, transform: T(SHOW.x, SHOW.y, S), easing: EASE_IN_OUT },
    { offset: 0.76, transform: T(midX, midY, S * 0.42 + 0.58), easing: EASE_IN_OUT },
    { offset: 0.9, transform: T(b.x, b.y, 1.18), easing: 'ease-out' },
    { offset: 0.95, transform: T(b.x, b.y, 0.95), easing: 'ease-in-out' },
    { offset: 1, transform: T(b.x, b.y, 1), opacity: 1 },
  ], { duration: time, fill: 'forwards' }).finished;

  burst(b);
  updateCount(1);
  // On the tree now: cable and cap lift off softly, only the bauble stays.
  await hung.querySelector('.hanger').animate([
    { opacity: 1, transform: 'translateY(0)' },
    { opacity: 0, transform: `translateY(${-0.35 * b.r}px)` },
  ], { duration: 800, easing: 'ease-in-out', fill: 'forwards' }).finished;
  setDrawing(id, data.img, data.color);
  flyer.remove();
  updateCount();
  await wait(400 * pace);
}

// One arrival at a time, in order.
let queue = Promise.resolve();
function enqueue(id) {
  const data = Store.state().filled[id]; // keep this drawing, even if the spot is reused later
  waiting++;
  queue = queue.then(() => { waiting--; return arrive(id, data); }).catch(console.error);
}
Store.subscribe(msg => {
  if (msg.type === 'hung') enqueue(msg.id);
  else renderAll();
});

// Baubles sent from real phones (scanned QR code) arrive through the database.
const live = document.getElementById('live');
listenForBaubles(topic, ({ img, name, color, by }) => {
  enqueue(Store.place(img, name, color, by));
}, (status) => { live.dataset.status = status; });

// Shift + R: empty the tree and start again (asks first).
document.addEventListener('keydown', (e) => {
  if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || e.key.toLowerCase() !== 'r') return;
  e.preventDefault();
  if (!confirm('Empty the tree and start again?')) return;
  Store.reset();
  renderAll();
});

// Double-click anywhere for full screen.
document.addEventListener('dblclick', () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
  else document.exitFullscreen?.();
});

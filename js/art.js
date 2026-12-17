// The Christmas scene, built from the artwork (1920 x 1080).
import { COLORS as C, BAUBLES } from './shared.js';
import { TREES, STAR } from './artwork.js';

const NS = 'http://www.w3.org/2000/svg';
export function el(name, attrs = {}, parent) {
  const n = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  if (parent) parent.appendChild(n);
  return n;
}

// White, the black band, and a few quiet paint specks that drift very slowly.
export function buildBackground(svg) {
  el('rect', { width: 1920, height: 1080, fill: '#fff' }, svg);
  el('polygon', { points: '1685.8,0 0,710.6 0,1080 134.7,1080 1920,327.5 1920,0', fill: '#000' }, svg);
  let seed = 11; // deterministic, so the specks never jump
  const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  const clusters = [[120, 420, C.orange, 9], [1090, 960, C.green, 9], [1010, 640, C.orange, 8]];
  clusters.forEach(([cx, cy, color, n], k) => {
    const g = el('g', { class: 'specks specks-' + (k % 2), fill: color }, svg);
    for (let i = 0; i < n; i++) {
      const a = rnd() * Math.PI * 2, d = 10 + rnd() * 60, r = 1.5 + rnd() * rnd() * 7;
      el('ellipse', { cx: cx + Math.cos(a) * d * 1.3, cy: cy + Math.sin(a) * d, rx: r, ry: r * (0.75 + rnd() * 0.4) }, g);
    }
  });
}

// The trees are the main thing: full height, on the left, with the title beside them.
export const SCENE = { s: 1, x: -205, y: 0 };
export const onScreen = (b) => ({ ...b, x: b.x * SCENE.s + SCENE.x, y: b.y * SCENE.s + SCENE.y, r: b.r * SCENE.s });

export function buildScene(svg) {
  const all = el('g', { transform: `translate(${SCENE.x} ${SCENE.y}) scale(${SCENE.s})` }, svg);
  el('g', {}, all).innerHTML = TREES;
  const star = el('g', { class: 'star' }, all);
  star.innerHTML = STAR;

  const layer = el('g', { class: 'baubles' }, all);
  const nodes = {};
  for (const b of BAUBLES) {
    const g = el('g', { class: 'bauble', 'data-id': b.id, transform: `translate(${b.x} ${b.y})` }, layer);
    nodes[b.id] = el('g', { class: 'inner' }, g);
    el('circle', { r: b.r, fill: C[b.color] }, nodes[b.id]);
  }
  const fx = el('g', { class: 'fx' }, svg);
  return { nodes, fx, star };
}

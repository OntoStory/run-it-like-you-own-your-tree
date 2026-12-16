// Shared data and state for the "Run it like you own it" Christmas tree.
// State lives in localStorage and syncs between tabs of the same browser.

// Colours taken from the artwork.
export const COLORS = {
  orange: '#FFA500',
  green: '#2DB928',
  black: '#1F1C0E',
  grey: '#E9EEEE',
  white: '#FFFFFF',
};

// Pen colours offered per bauble colour (a pen never matches its bauble).
export const PENS = {
  orange: ['white', 'black'],
  black: ['white', 'orange', 'green'],
  grey: ['black', 'orange', 'green'],
  white: ['black', 'orange', 'green'],
};

// The exact question, used on the big screen card and on the phone.
export const QUESTION = 'What is your wish for “Run it like you own it” for 2027?';

// Every bauble from the artwork (1920 x 1080): colour, x, y, radius.
// Every one can be taken by a guest, so there is room for 32 people.
const RAW = [
  ['white', 407.5, 738.3, 30.1], ['black', 491.0, 747.3, 27.2], ['orange', 643.8, 707.6, 36.4], ['black', 340.5, 548.7, 26.7],
  ['white', 693.1, 658.3, 22.3], ['orange', 481.1, 332.2, 22.3], ['black', 430.8, 288.3, 22.3], ['orange', 651.1, 453.5, 22.3],
  ['white', 551.5, 564.6, 21.9], ['white', 553.0, 349.8, 26.7], ['orange', 475.3, 578.4, 30.1], ['orange', 316.7, 700.7, 37.1],
  ['grey', 567.1, 730.3, 22.3], ['black', 611.8, 514.9, 27.2], ['grey', 399.8, 571.3, 22.3], ['grey', 625.6, 340.1, 22.3],
  ['orange', 819.1, 867.2, 22.1], ['grey', 872.0, 880.0, 18.3], ['white', 922.7, 885.5, 16.5], ['black', 1015.6, 861.4, 22.1],
  ['grey', 831.2, 764.7, 16.2], ['orange', 1045.6, 831.4, 13.5], ['white', 916.7, 633.1, 13.5], ['orange', 1003.0, 629.9, 15.6],
  ['white', 886.1, 606.4, 13.5], ['orange', 995.6, 744.4, 16.2], ['grey', 1020.1, 706.9, 13.5], ['black', 959.5, 774.4, 13.3],
  ['grey', 960.4, 643.8, 16.2], ['white', 913.2, 782.8, 18.3], ['orange', 869.2, 780.7, 13.5], ['orange', 968.9, 879.1, 18.3],
];

export const BAUBLES = RAW.map(([color, x, y, r], i) => ({
  id: 'b' + i, color, x, y, r, open: color in PENS,
}));
export const SLOTS = BAUBLES.filter(b => b.open);

// Fill order: the big tree first, from the bottom row upwards (bigger baubles
// first within a row), then the small tree the same way.
const BIG_TREE = (b) => b.x < 760;
const row = (b) => Math.round(b.y / 90);
const rowThenSize = (a, b) => (row(b) - row(a)) || (b.r - a.r);
export const ORDER = [
  ...SLOTS.filter(BIG_TREE).sort(rowThenSize),
  ...SLOTS.filter(b => !BIG_TREE(b)).sort(rowThenSize),
];

// ---------- Phone -> big screen relay (prototype) ----------
// ntfy.sh is a free public message relay: no account needed. Each big screen
// gets its own random channel name, carried in the QR code (?t=...).
// Drawings sent this way are kept by ntfy.sh for a few hours. For the real
// event this is replaced by our own backend (e.g. Supabase).
const RELAY = 'https://ntfy.sh';

export function screenTopic() {
  let t = localStorage.getItem('riyo-topic');
  if (!t) {
    t = 'riyo-' + Array.from(crypto.getRandomValues(new Uint8Array(9)), b => (b % 36).toString(36)).join('');
    localStorage.setItem('riyo-topic', t);
  }
  return t;
}

export async function sendToScreen(topic, blob, meta) {
  const res = await fetch(`${RELAY}/${encodeURIComponent(topic)}`, {
    method: 'PUT',
    body: blob,
    headers: { Filename: 'bauble.png', Message: encodeURIComponent(JSON.stringify(meta)) },
  });
  if (!res.ok) throw new Error('Relay answered ' + res.status);
}

export function listenForBaubles(topic, onBauble, onStatus) {
  // Shared between screens in the same browser, so a drawing is placed only once.
  const seenList = () => JSON.parse(localStorage.getItem('riyo-seen') || '[]');
  const seen = { has: (id) => seenList().includes(id) };
  const remember = (id) => localStorage.setItem('riyo-seen', JSON.stringify([...seenList(), id].slice(-200)));
  // since=30m catches drawings sent while the screen was reloading.
  const es = new EventSource(`${RELAY}/${encodeURIComponent(topic)}/sse?since=30m`);
  es.onopen = () => onStatus?.('live');
  es.onerror = () => onStatus?.('reconnecting');
  es.onmessage = async (e) => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.event !== 'message' || !m.attachment || seen.has(m.id)) return;
    remember(m.id);
    let meta = {};
    try { meta = JSON.parse(decodeURIComponent(m.message || '')); } catch {}
    let img = m.attachment.url;
    // Keep a copy so the tree survives a reload after the relay forgets it.
    for (let i = 0; i < 4; i++) {
      try {
        const res = await fetch(m.attachment.url);
        if (!res.ok) throw new Error('Relay answered ' + res.status);
        const blob = await res.blob();
        img = await new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(blob); });
        break;
      } catch { await new Promise(r => setTimeout(r, 1500 * (i + 1))); }
    }
    onBauble({ img, name: meta.name, color: meta.color, by: meta.by });
  };
  return es;
}

const KEY = 'riyo-tree-v1';
const RESERVE_MS = 5 * 60 * 1000;
const channel = 'BroadcastChannel' in window ? new BroadcastChannel('riyo-tree') : null;

function read() {
  try { return JSON.parse(localStorage.getItem(KEY)) || { filled: {}, reserved: {} }; }
  catch { return { filled: {}, reserved: {} }; }
}
function write(s) { localStorage.setItem(KEY, JSON.stringify(s)); }

export const Store = {
  state: read,
  // Reserve a random free slot for a new guest.
  reserve() {
    const s = read(), now = Date.now();
    for (const [id, t] of Object.entries(s.reserved)) if (now - t > RESERVE_MS) delete s.reserved[id];
    const slot = ORDER.find(b => !s.filled[b.id] && !s.reserved[b.id]);
    if (!slot) { write(s); return null; }
    s.reserved[slot.id] = now; write(s);
    return slot;
  },
  release(id) { const s = read(); delete s.reserved[id]; write(s); },
  // Big screen side: put an incoming drawing on the next free bauble in ORDER.
  // When the tree is full, make room without taking anyone's only bauble:
  // first the oldest one from a guest who has several, else the oldest of all.
  place(img, name, color, by) {
    const s = read();
    let slot = ORDER.find(b => !s.filled[b.id]);
    if (!slot) {
      const all = Object.entries(s.filled).sort((a, b) => a[1].t - b[1].t);
      const several = all.filter(([, d]) => d.by && all.filter(([, o]) => o.by === d.by).length > 1);
      const oldest = (several[0] || all[0])[0];
      slot = SLOTS.find(b => b.id === oldest);
    }
    s.filled[slot.id] = { img, name: (name || '').trim().slice(0, 24), color, by, t: Date.now() };
    write(s);
    channel?.postMessage({ type: 'hung', id: slot.id }); // other screens in this browser animate too
    return slot.id;
  },
  hang(id, img, name, color) {
    const s = read();
    delete s.reserved[id];
    s.filled[id] = { img, name: (name || '').trim().slice(0, 24), color, t: Date.now() };
    write(s);
    channel?.postMessage({ type: 'hung', id });
  },
  reset() { write({ filled: {}, reserved: {} }); channel?.postMessage({ type: 'reset' }); },
  subscribe(fn) {
    channel?.addEventListener('message', e => fn(e.data));
    // Fallback for browsers without BroadcastChannel (other tabs only).
    window.addEventListener('storage', e => { if (e.key === KEY && !channel) fn({ type: 'sync' }); });
  },
};

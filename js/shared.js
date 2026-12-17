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

// The question on the big screen.
export const QUESTION = 'What is your wish for 2027?';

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

// ---------- Phone -> big screen, through our own Supabase database ----------
// Each big screen has its own random channel name, carried in the QR code (?t=...).
// The key below is the public one, made for web pages. It only allows the three
// functions in supabase/setup.sql: send a drawing, and read one's own channel.
const DB = 'https://uunqnwljypmpbqbqfdyc.supabase.co/rest/v1/rpc/';
const DB_KEY = 'sb_publishable_tt4-gczsj2sngKKUFMTyvg_NHAsosPo';

async function call(fn, args) {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 15000);
  try {
    const res = await fetch(DB + fn, {
      method: 'POST',
      headers: { apikey: DB_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: stop.signal,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`Database answered ${res.status} ${text.slice(0, 200)}`);
    return text ? JSON.parse(text) : null;
  } finally { clearTimeout(timer); }
}

export function screenTopic() {
  let t = localStorage.getItem('riyo-topic');
  if (!t) {
    t = 'riyo-' + Array.from(crypto.getRandomValues(new Uint8Array(9)), b => (b % 36).toString(36)).join('');
    localStorage.setItem('riyo-topic', t);
  }
  return t;
}

// `key` names this one drawing, so a retry can never hang it twice.
export const sendToScreen = (topic, { key, img, name, color, by }) =>
  call('send_bauble', { p_key: key, p_topic: topic, p_img: img, p_name: name || '', p_color: color, p_guest: by || '' });

export function newKey() {
  const h = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  return h.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
}

// Asks every 1.5 seconds which drawings are there and fetches the new ones.
// After a reload or a lost connection it simply picks up what it has not shown yet.
export function listenForBaubles(topic, onBauble, onStatus) {
  // Shared between screens in the same browser, so a drawing is placed only once.
  const seen = () => JSON.parse(localStorage.getItem('riyo-seen') || '[]');
  (async function poll() {
    try {
      const ids = await call('list_baubles', { p_topic: topic });
      onStatus?.('live');
      const known = new Set(seen());
      for (const id of ids) {
        if (known.has('db' + id)) continue;
        const [b] = await call('get_bauble', { p_topic: topic, p_id: id });
        const now = seen();
        if (!b || now.includes('db' + id)) continue;
        localStorage.setItem('riyo-seen', JSON.stringify([...now, 'db' + id].slice(-2000)));
        onBauble({ img: b.img, name: b.name, color: b.color, by: b.guest });
      }
    } catch (err) { console.warn(err); onStatus?.('reconnecting'); }
    setTimeout(poll, 1500);
  })();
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

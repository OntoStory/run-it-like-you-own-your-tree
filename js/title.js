// The big kinetic title. Two columns, read one after the other: left of the
// tree, then right of it, so the tree never covers the question.
// Letters rise from behind an invisible line, hold, then slide out upwards.

export const PHRASES = [
  { cols: [['What', 'is your', 'wish', 'for'], ['“Run it', 'like you', 'own it”', 'for 2027?']], hold: 13000, question: true },
  { cols: [['Draw', 'it.'], ['Hang', 'it.']], hold: 3500 },
];

const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';
const EASE_IN_OUT = 'cubic-bezier(0.77, 0, 0.175, 1)';
const wait = (ms) => new Promise(r => setTimeout(r, ms));

export function createTitle(root, { onQuestion } = {}) {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let chars = [], index = -1, chain = Promise.resolve(), timer = null, version = 0;

  function build(cols) {
    root.innerHTML = '';
    root.classList.toggle('big', Math.max(...cols.map(c => c.length)) < 3);
    chars = [];
    cols.forEach((words, col) => {
      words.forEach((text, row) => {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.style.gridArea = `${row + 1} / ${col + 1}`;
        const line = document.createElement('div');
        line.className = 'line';
        for (const c of text) {
          const s = document.createElement('span');
          if (c === ' ') s.className = 'sp';
          else { s.className = 'ch'; s.textContent = c; chars.push(s); }
          line.appendChild(s);
        }
        cell.appendChild(line);
        root.appendChild(cell);
        // Shrink only this part if it would run into the tree or the logo.
        const over = line.scrollWidth / cell.clientWidth;
        if (over > 1) line.style.fontSize = (0.98 / over).toFixed(3) + 'em';
      });
    });
    root.setAttribute('aria-label', cols.flat().join(' '));
  }

  function enter() {
    if (reduced) return root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500 }).finished;
    return Promise.all(chars.map((c, i) => c.animate([
      { transform: 'translateY(112%) rotate(7deg)' },
      { transform: 'translateY(0) rotate(0)' },
    ], { duration: 950, delay: 55 * Math.pow(i, 0.82), easing: EASE_OUT, fill: 'backwards' }).finished));
  }

  function exit() {
    if (!chars.length) return Promise.resolve();
    if (reduced) return root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300 }).finished;
    return Promise.all(chars.map((c, i) => c.animate([
      { transform: 'translateY(0)' },
      { transform: 'translateY(-112%)' },
    ], { duration: 480, delay: i * 12, easing: EASE_IN_OUT, fill: 'forwards' }).finished));
  }

  function show(cols) {
    chain = chain.then(async () => { await exit(); build(cols); await enter(); });
    return chain;
  }

  function loop() {
    clearTimeout(timer);
    const v = ++version;
    index = (index + 1) % PHRASES.length;
    const p = PHRASES[index];
    show(p.cols).then(() => {
      if (p.question) onQuestion?.();
      if (v === version) timer = setTimeout(loop, p.hold);
    });
  }

  return {
    start: loop,
    // Interrupt the cycle for a moment (e.g. "Thank you, Anna!"), then return to the question.
    async moment(cols, hold = 4200) {
      clearTimeout(timer);
      const v = ++version;
      await show(cols);
      await wait(hold);
      if (v === version) { index = -1; loop(); }
    },
  };
}

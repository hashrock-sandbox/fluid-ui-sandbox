const $ = (id) => document.getElementById(id);
const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const body = document.body, editor = $('editor'), canvas = $('canvas'), page = $('page'), blocks = $('blocks');
const settings = { mode: 'fluid', panel: 'avoid', tab: 'light', slow: 1 };

/* ---- ばね：動作中に目標を変えても、位置と速度を引き継ぐ ---- */
const SPRING = { fluid: [340.8, 36.9], over: [110, 8] }; // 剛性, 減衰。fluid は記事の値（跳ねない）
const active = new Set();
let last = 0, ticking = false;
class Spring {
  constructor(value = 0, speed = 1) { this.value = this.target = value; this.velocity = 0; this.speed = speed; }
  to(target) {
    this.target = target;
    if (settings.mode === 'off') return this.jump(target);
    active.add(this); wake();
  }
  jump(value) { this.value = this.target = value; this.velocity = 0; active.delete(this); wake(); }
  step(dt) {
    const [k, c] = SPRING[settings.mode] ?? SPRING.fluid, s = this.speed;
    for (let left = dt; left > 0; left -= .004) {
      const h = Math.min(left, .004);
      this.velocity += ((this.target - this.value) * k * s * s - this.velocity * c * s) * h;
      this.value += this.velocity * h;
    }
    if (Math.abs(this.target - this.value) < .1 && Math.abs(this.velocity) < 4) this.jump(this.target);
  }
}
function wake() { if (!ticking) { ticking = true; last = performance.now(); requestAnimationFrame(tick); } }
function tick(now) {
  const dt = Math.min(Math.max(now - last, 0), 50) / 1000 / settings.slow; last = now;
  for (const s of [...active]) s.step(dt);
  render();
  if (active.size) requestAnimationFrame(tick); else ticking = false;
}

/* ---- 背景がつながる切り替え ---- */
const segs = [];
function segmented(root, value, onChange) {
  const buttons = [...root.querySelectorAll('button')], pill = el('<span class="pill"></span>');
  const x = new Spring(), w = new Spring(), isTabs = root.role === 'tablist';
  root.prepend(pill);
  const seg = {
    value,
    draw() { pill.style.transform = `translateX(${x.value}px)`; pill.style.width = Math.max(0, w.value) + 'px'; },
    place(jump) {
      const b = buttons.find((b) => b.dataset.value === seg.value);
      if (!b) return;
      const go = jump ? 'jump' : 'to'; x[go](b.offsetLeft); w[go](b.offsetWidth);
    },
    set(v, jump) {
      const from = buttons.findIndex((b) => b.dataset.value === seg.value), to = buttons.findIndex((b) => b.dataset.value === v);
      seg.value = v;
      buttons.forEach((b, i) => {
        b.classList.toggle('on', i === to);
        b.setAttribute(isTabs ? 'aria-selected' : 'aria-pressed', i === to);
        if (isTabs) b.tabIndex = i === to ? 0 : -1;
      });
      onChange(v, Math.sign(to - from)); seg.place(jump);
    },
  };
  buttons.forEach((b) => b.addEventListener('click', () => seg.set(b.dataset.value)));
  if (isTabs) root.addEventListener('keydown', (e) => {
    const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!d) return;
    const next = buttons.at((buttons.indexOf(document.activeElement) + d) % buttons.length);
    next.focus(); next.click();
  });
  new ResizeObserver(() => seg.place(true)).observe(root);
  segs.push(seg); seg.set(value, true);
  return seg;
}

/* ---- ページのブロック ---- */
const KINDS = {
  hero: ['見出し', `<h1 contenteditable>自転車、今日のうちに直します。</h1><p contenteditable>港のすぐそばの修理店です。パンクもブレーキも、持ち込みならその日にお返しします。</p><span class="cta">修理を頼む</span>`],
  text: ['文章', `<h2 contenteditable>長く乗るための店</h2><p contenteditable>部品を丸ごと替える前に、直せるところを探します。見積もりは無料です。古い車体も、ほかの店で買った自転車も、そのままお持ちください。</p>`],
  cards: ['3列', `<h2 contenteditable>よくある修理</h2><div class="row"><div contenteditable>パンク修理<br>約20分</div><div contenteditable>ブレーキ調整<br>約15分</div><div contenteditable>チェーン交換<br>約40分</div></div>`],
  hours: ['営業時間', `<h2 contenteditable>営業時間</h2><p contenteditable>火曜から日曜の10時から18時まで。月曜は休みです。</p>`],
};
const ys = new WeakMap(), yOf = (b) => ys.get(b), all = () => [...blocks.children];
function makeBlock(kind) {
  const b = el(`<div class="block ${kind}">${KINDS[kind][1]}</div>`);
  b.dataset.kind = kind; ys.set(b, new Spring());
  b.addEventListener('pointerdown', () => select(b)); b.addEventListener('focusin', () => { select(b); if (!fingers.size) reveal(b); });
  return b;
}

// 並びが変わる処理を包むと、各ブロックが「見えていた位置」から新しい位置へ動く
function flip(change) {
  const before = new Map(all().map((b) => [b, b.offsetTop]));
  change();
  for (const b of all()) if (before.has(b) && b !== drag?.block) {
    const d = before.get(b) - b.offsetTop, y = yOf(b);
    if (d) { y.value += d; y.to(0); }
  }
  outline(); wake();
}

/* ---- 選択枠：頻繁に使うので即時。「やりすぎ」だけ前の場所から滑らせる ---- */
let selected = null, shown = { y: 0, h: 0 };
const gapY = new Spring(0, 1.6), gapH = new Spring(0, 1.6);
function select(b) {
  if (b === selected) return;
  const first = !selected; selected = b;
  if (!first) {
    if (settings.mode === 'over') {
      gapY.value = shown.y - b.offsetTop - yOf(b).value; gapH.value = shown.h - b.offsetHeight;
      gapY.to(0); gapH.to(0);
    } else { gapY.jump(0); gapH.jump(0); }
    note('select');
  }
  outline(); syncInspector(); wake();
}

/* ---- カメラ：本文の表示位置と倍率。倍率は1000分率で持つ ---- */
const cam = { x: new Spring(), y: new Spring(), z: new Spring(1000) };
const pan = new Spring(); // パネルを避けるためのずらし。cam.x に足す
const open = { left: true, right: false };
let accepted = {}; // 自分で横に動かした時点で開いていたパネル。重なりは承知の上とみなし、以後は避けない
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const covered = (side) => (open[side] && settings.panel !== 'push' ? $(side).offsetWidth : 0);
function takeOver() {
  accepted = { ...open };
  for (const k of ['value', 'target', 'velocity']) cam.x[k] += pan[k];
  if (active.has(pan)) active.add(cam.x);
  pan.jump(0);
}
// 見失わないよう、本文の端を必ず画面に残す
function place(x, y, z, go) {
  const edge = 80, s = z / 1000;
  cam.x[go](clamp(x + page.offsetLeft, edge - page.offsetWidth * s, canvas.clientWidth - edge) - page.offsetLeft);
  cam.y[go](clamp(y + page.offsetTop, edge - page.offsetHeight * s, canvas.clientHeight - edge) - page.offsetTop);
  cam.z[go](z); closePop();
}
function moveBy(dx, dy) { if (dx) takeOver(); place(cam.x.value + dx, cam.y.value + dy, cam.z.value, 'jump'); }
// 画面上の点 (px, py) の下にある本文を動かさずに拡大縮小する
function zoomAt(px, py, factor, go = 'jump') {
  takeOver();
  const at = go === 'jump' ? 'value' : 'target', z = clamp(cam.z[at] * factor, 100, 4000), k = z / cam.z[at];
  const ox = px - page.offsetLeft, oy = py - page.offsetTop;
  place(ox - (ox - cam.x[at]) * k, oy - (oy - cam.y[at]) * k, z, go);
}
function zoomCenter(factor) {
  note('camera'); const l = covered('left'), r = canvas.clientWidth - covered('right');
  zoomAt((l + r) / 2, canvas.clientHeight / 2, factor, 'to');
}
function zoomFit() {
  note('camera'); takeOver(); const l = covered('left'), w = canvas.clientWidth - l - covered('right'), h = canvas.clientHeight;
  const s = clamp(Math.min((w - 48) / page.offsetWidth, (h - 88) / page.offsetHeight), .1, 1);
  place(l + (w - page.offsetWidth * s) / 2 - page.offsetLeft, (h + 32 - page.offsetHeight * s) / 2 - page.offsetTop, s * 1000, 'to');
}
// ブロックが隠れているときだけ、見える所まで最短で動かす
function reveal(b) {
  const s = cam.z.target / 1000, near = (a, size, lo, hi) => (size > hi - lo ? (a > hi - 40 || a + size < lo + 40 ? lo - a : 0) : clamp(a, lo, hi - size) - a);
  const dx = near(page.offsetLeft + cam.x.target + pan.target, page.offsetWidth * s, covered('left'), canvas.clientWidth - covered('right'));
  const dy = near(page.offsetTop + cam.y.target + b.offsetTop * s, b.offsetHeight * s, 40, canvas.clientHeight - (stage === 'half' ? 250 : 0) - 10);
  if (dx) takeOver();
  if (dx || dy) place(cam.x.target + dx, cam.y.target + dy, cam.z.target, 'to');
}
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect(), unit = e.deltaMode ? 16 : 1;
  if (e.ctrlKey || e.metaKey) return zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-clamp(e.deltaY * unit, -25, 25) * .01));
  let dx = e.deltaX * unit, dy = e.deltaY * unit;
  if (e.shiftKey && !dx) [dx, dy] = [dy, 0];
  if (Math.abs(dx) < Math.abs(dy) * .3) dx = 0; // 縦に送る間の横ぶれを止める
  moveBy(-dx, -dy);
}, { passive: false });
// つかんで動かす。指が2本なら間隔で拡大縮小も行う
const fingers = new Map();
let space = false, grabbed = false;
const spread = () => {
  const p = [...fingers.values()], x = p.reduce((s, q) => s + q.x, 0) / p.length, y = p.reduce((s, q) => s + q.y, 0) / p.length;
  return { x, y, d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
};
const grabs = (e) => e.pointerType === 'touch' || e.button === 1 || (e.button === 0 && (space || e.target === canvas));
canvas.addEventListener('pointerdown', (e) => {
  if (e.target.closest('.tools') || !grabs(e)) return;
  if (space || e.button === 1) e.stopPropagation(); // 移動のためのドラッグでは選択を変えない
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); grabbed ||= fingers.size > 1;
}, true);
canvas.addEventListener('mousedown', (e) => { if (space || e.button === 1) e.preventDefault(); }, true);
addEventListener('pointermove', (e) => {
  const f = fingers.get(e.pointerId); if (!f) return;
  if (!grabbed && Math.hypot(e.clientX - f.x, e.clientY - f.y) < 4) return;
  grabbed = true; body.classList.add('panning');
  const a = spread(); f.x = e.clientX; f.y = e.clientY; const b = spread(), r = canvas.getBoundingClientRect();
  moveBy(b.x - a.x, b.y - a.y);
  if (a.d && b.d) zoomAt(b.x - r.left, b.y - r.top, b.d / a.d);
});
const release = (e) => { if (fingers.delete(e.pointerId) && !fingers.size) { grabbed = false; body.classList.remove('panning'); } };
addEventListener('pointerup', release); addEventListener('pointercancel', release);
const hand = (on) => { space = on; canvas.classList.toggle('hand', on); };
addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || !canvas.matches(':hover')) return;
  const a = document.activeElement; // 文字入力中と、キーボードでボタンを選んでいるときは、本来のスペースキーを優先
  if (a.isContentEditable || a.matches('input,textarea,button:focus-visible')) return;
  e.preventDefault(); hand(true);
});
addEventListener('keyup', (e) => { if (e.code === 'Space' && space) { e.preventDefault(); hand(false); } });
addEventListener('blur', () => hand(false));
$('zoomIn').onclick = () => zoomCenter(1.25); $('zoomOut').onclick = () => zoomCenter(.8);
$('zoomReset').onclick = () => zoomCenter(1000 / cam.z.target); $('zoomFit').onclick = zoomFit;

/* ---- パネル ---- */
function layout() {
  editor.dataset.panel = settings.panel;
  editor.classList.toggle('l', open.left); editor.classList.toggle('r', open.right);
  for (const side of ['left', 'right']) {
    $(side).inert = !open[side]; if (!open[side]) accepted[side] = false;
    $(side === 'left' ? 'toggleLeft' : 'toggleRight').setAttribute('aria-expanded', open[side]);
  }
  pan.to(settings.panel === 'avoid' ? avoidance() : 0);
}
// いまの表示位置で隠れないなら 0。隠れる分だけずらす。もともと画面外にある端は気にしない
function avoidance() {
  const l = page.offsetLeft + cam.x.target, r = l + page.offsetWidth * cam.z.target / 1000, w = editor.clientWidth;
  const min = open.left && !accepted.left && l >= 0 ? $('left').offsetWidth + 12 : -Infinity;
  const max = open.right && !accepted.right && r <= w ? w - $('right').offsetWidth - 12 : Infinity;
  return l < min ? min - l : r > max ? Math.max(max - r, min - l) : 0;
}
function togglePanel(side) {
  note('panel'); open[side] = !open[side];
  if (editor.clientWidth < 760 && open[side]) open[side === 'left' ? 'right' : 'left'] = false;
  layout();
}

/* ---- ポップアップとドロップダウン ---- */
let pop = null;
function openPop(trigger, node, matchWidth) {
  if (pop?.node === node) return closePop();
  closePop(); pop = { trigger, node };
  const r = trigger.getBoundingClientRect();
  if (matchWidth) node.style.width = r.width + 'px';
  const x = Math.max(8, Math.min(r.left, innerWidth - node.offsetWidth - 8));
  const above = r.bottom + 6 + node.offsetHeight > innerHeight;
  node.style.left = x + 'px';
  node.style.top = (above ? r.top - 6 - node.offsetHeight : r.bottom + 6) + 'px';
  node.style.transformOrigin = `${r.left + r.width / 2 - x}px ${above ? '100%' : '0'}`; // 押したボタンから生える
  node.toggleAttribute('data-open', true); trigger.setAttribute('aria-expanded', true);
  (node.querySelector('[aria-selected=true]') ?? node.querySelector('button')).focus({ preventScroll: true });
}
function closePop(refocus) {
  if (!pop) return;
  pop.node.removeAttribute('data-open'); pop.trigger.setAttribute('aria-expanded', false);
  if (refocus) pop.trigger.focus({ preventScroll: true });
  pop = null;
}
addEventListener('pointerdown', (e) => { if (pop && !pop.node.contains(e.target) && !pop.trigger.contains(e.target)) closePop(); }, true);
addEventListener('resize', () => closePop());
document.querySelectorAll('.pop').forEach((n) => n.addEventListener('keydown', (e) => {
  const d = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (!d) return;
  const items = [...n.querySelectorAll('button')];
  items.at((items.indexOf(document.activeElement) + d) % items.length).focus(); e.preventDefault();
}));

/* ---- ハーフモーダル：離した速度から止まる先を予測し、近い段に吸着 ---- */
const sheet = $('sheet'), sheetY = new Spring(2000);
let stage = 'closed';
const stages = () => ({ full: 0, half: Math.max(0, sheet.offsetHeight - 250), closed: sheet.offsetHeight + 40 });
function setStage(s) {
  stage = s; sheet.inert = s === 'closed';
  $('toggleSheet').setAttribute('aria-expanded', s !== 'closed');
  if (s === 'full') fitSheet();
  sheetY.to(stages()[s]);
}
// 縮むときは動き終えてから。先に縮めると途中で中身が欠ける
function fitSheet() { $('sheetBody').style.height = sheet.offsetHeight - stages()[stage === 'full' ? 'full' : 'half'] - $('handle').offsetHeight + 'px'; }
{
  const h = $('handle'); let g = null;
  h.addEventListener('pointerdown', (e) => {
    h.setPointerCapture(e.pointerId); note('sheet');
    g = { y: e.clientY, from: sheetY.value, moved: false, log: [[e.timeStamp, e.clientY]] };
    sheetY.jump(sheetY.value); $('sheetBody').style.height = '';
  });
  h.addEventListener('pointermove', (e) => {
    if (!g) return;
    if (Math.abs(e.clientY - g.y) > 4) g.moved = true;
    g.log.push([e.timeStamp, e.clientY]);
    const y = g.from + e.clientY - g.y;
    sheetY.jump(y < 0 ? y / 4 : y);
  });
  const end = (e) => {
    if (!g) return;
    const { moved, log } = g; g = null;
    if (!moved) return setStage(stage === 'half' ? 'full' : 'half');
    const v = velocity(log, e.timeStamp), landing = sheetY.value + v * .099; // 減速率 0.990 の投影
    const near = Object.entries(stages()).sort((a, b) => Math.abs(a[1] - landing) - Math.abs(b[1] - landing))[0][0];
    sheetY.velocity = v; setStage(near);
  };
  h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  h.addEventListener('click', (e) => { if (e.detail === 0) { note('sheet'); setStage(stage === 'half' ? 'full' : 'half'); } }); // キーボード
}
function velocity(log, now) {
  const recent = log.filter(([t]) => now - t < 80); if (recent.length < 2) return 0;
  const [a, b] = [recent[0], recent.at(-1)]; return (b[1] - a[1]) / Math.max(1, b[0] - a[0]) * 1000;
}
$('toggleSheet').onclick = () => { note('sheet'); setStage(stage === 'closed' ? 'half' : 'closed'); };
$('scrim').onclick = () => setStage('half');

/* ---- 並べ替え ---- */
let drag = null;
const grip = $('grip');
grip.addEventListener('pointerdown', (e) => {
  grip.setPointerCapture(e.pointerId); note('sort');
  const y = yOf(selected); y.jump(y.value);
  drag = { block: selected, y: e.clientY, top: selected.offsetTop + y.value, camera: cam.y.value, log: [[e.timeStamp, e.clientY]] };
  selected.classList.add('lift');
});
grip.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const b = drag.block; drag.log.push([e.timeStamp, e.clientY]);
  const top = drag.top + (e.clientY - drag.y - cam.y.value + drag.camera) / (cam.z.value / 1000), mid = top + b.offsetHeight / 2;
  for (let p; (p = b.previousElementSibling) && mid < p.offsetTop + p.offsetHeight / 2;) flip(() => p.before(b));
  for (let n; (n = b.nextElementSibling) && mid > n.offsetTop + n.offsetHeight / 2;) flip(() => n.after(b));
  yOf(b).jump(top - b.offsetTop);
});
const drop = (e) => {
  if (!drag) return;
  const { block, log } = drag; drag = null; block.classList.remove('lift');
  yOf(block).velocity = velocity(log, e.timeStamp) / (cam.z.value / 1000); yOf(block).to(0);
};
grip.addEventListener('pointerup', drop); grip.addEventListener('pointercancel', drop);
$('up').onclick = () => { const p = selected.previousElementSibling; if (p) { note('sort'); flip(() => p.before(selected)); } };
$('down').onclick = () => { const n = selected.nextElementSibling; if (n) { note('sort'); flip(() => n.after(selected)); } };

/* ---- 追加・削除・元に戻す ---- */
function appear(b) { if (settings.mode !== 'off') b.animate({ opacity: [0, 1] }, 200 * settings.slow); }
function insert(kind) { const b = makeBlock(kind); flip(() => selected.after(b)); appear(b); select(b); reveal(b); }
let removed = null, toastTimer;
$('del').onclick = () => {
  if (all().length < 2) return;
  note('undo'); const b = selected, next = b.nextElementSibling;
  removed = { b, next };
  flip(() => b.remove()); select(next ?? blocks.lastElementChild); toast(true);
};
$('undo').onclick = () => {
  const { b, next } = removed; yOf(b).jump(0);
  flip(() => blocks.insertBefore(b, next?.isConnected ? next : null)); appear(b); select(b); toast(false);
};
function toast(show) { clearTimeout(toastTimer); $('toast').toggleAttribute('data-open', show); $('toast').inert = !show; if (show) toastTimer = setTimeout(toast, 7000, false); }
$('toast').onpointerenter = () => clearTimeout(toastTimer);
$('toast').onpointerleave = () => { if ($('toast').hasAttribute('data-open')) toast(true); };

/* ---- 左右パネルの中身 ---- */
function outline() {
  $('page-outline').replaceChildren(...all().map((b) => {
    const i = el('<button class="item"></button>'); i.textContent = `${KINDS[b.dataset.kind][0]}：${b.querySelector('h1,h2').textContent}`;
    i.classList.toggle('on', b === selected);
    i.onclick = () => { select(b); reveal(b); };
    return i;
  }));
}
const kindButtons = (cls, after) => Object.entries(KINDS).map(([k, [name]]) => {
  const b = el(`<button class="${cls}">${name}</button>`); b.onclick = () => { insert(k); after?.(); }; return b;
});
let tabs;
// スライド：3ページを横に並べ、タブの背景と同じばねで動かす（単位は幅の%）
// ライト：すぐ入れ替え、進む向きに少しだけずらして見せる
const slide = new Spring();
function showTab(v, dir) {
  const pages = [...$('pages').children], i = pages.findIndex((p) => p.id === 'page-' + v);
  pages.forEach((p, j) => { p.inert = j !== i; });
  pages.forEach((p) => p.getAnimations().forEach((a) => a.cancel()));
  if (settings.tab === 'slide') return slide.to(i * 100);
  slide.jump(i * 100);
  if (!dir || settings.mode === 'off') return;
  const over = settings.mode === 'over';
  pages[i].animate([{ transform: `translateX(${dir * (over ? 120 : 10)}px)`, opacity: over ? 0 : .5 }, {}], { duration: (over ? 600 : 220) * settings.slow, easing: over ? 'ease-in-out' : 'cubic-bezier(.22,1,.36,1)' });
}
$('page-parts').append(...kindButtons('item'));
$('addPop').append(...kindButtons('', () => closePop(true)));
$('addPop').querySelectorAll('button').forEach((b) => b.role = 'menuitem');
$('add').onclick = () => { note('popup'); openPop($('add'), $('addPop')); };
$('pad').onclick = () => { note('dropdown'); openPop($('pad'), $('padPop'), true); };
$('padPop').onclick = (e) => {
  const v = e.target.dataset.value; if (!v) return;
  flip(() => { selected.dataset.pad = v; selected.style.paddingBlock = v + 'px'; }); syncInspector(); closePop(true);
};
function syncInspector() {
  const v = selected.dataset.pad ?? '44';
  for (const o of $('padPop').children) { o.setAttribute('aria-selected', o.dataset.value === v); if (o.dataset.value === v) $('pad').textContent = o.textContent; }
  align?.set(selected.style.textAlign || 'left');
}
let align;
document.querySelectorAll('.acc').forEach((a) => a.querySelector('h3 button').onclick = (e) => {
  note('accordion'); a.toggleAttribute('data-open'); e.currentTarget.setAttribute('aria-expanded', a.hasAttribute('data-open'));
});

/* ---- 配色 ---- */
const THEMES = { 港: ['#fff', '#14312f', '#0f4f4a', '#ffc93c', '#fff'], 煉瓦: ['#fdf7f5', '#33201c', '#a63d2a', '#f3c9a8', '#fff'], 夜: ['#171c2b', '#e8ebf5', '#2f3c66', '#7fa3ff', '#fff'], 若草: ['#fbfdf4', '#26301a', '#b8d45c', '#f5a3b5', '#26301a'] };
function theme(name) {
  ['bg', 'ink', 'main', 'sub', 'on'].forEach((k, i) => page.style.setProperty('--p-' + k, THEMES[name][i]));
  for (const t of $('themes').children) t.classList.toggle('on', t.dataset.name === name);
}
for (const [n, c] of Object.entries(THEMES)) {
  const t = el(`<button class="theme" data-name="${n}"><i style="background:linear-gradient(90deg,${c[2]} 60%,${c[3]} 60% 80%,${c[0]} 80%)"></i><b>${n}</b></button>`);
  t.onclick = () => theme(n); $('themes').append(t);
}
$('radius').oninput = (e) => page.style.setProperty('--p-r', e.target.value + 'px');
$('fs').oninput = (e) => page.style.setProperty('--p-fs', e.target.value + 'px');

/* ---- 描画 ---- */
function render() {
  for (const s of segs) s.draw();
  $('pages').style.transform = `translateX(${-slide.value}%)`;
  const s = cam.z.value / 1000, percent = Math.round(s * 100) + '%';
  page.style.transform = `translate(${cam.x.value + pan.value}px,${cam.y.value}px) scale(${s})`;
  $('frame').style.setProperty('--iz', 1 / s); // 枠の太さとツールは倍率によらず同じ大きさ
  if ($('zoomReset').textContent !== percent) $('zoomReset').textContent = percent;
  for (const b of all()) { const y = yOf(b).value; b.style.transform = y ? `translateY(${y}px)` : ''; }
  shown = { y: selected.offsetTop + yOf(selected).value + gapY.value, h: selected.offsetHeight + gapH.value };
  $('frame').style.transform = `translateY(${shown.y}px)`; $('frame').style.height = Math.max(0, shown.h) + 'px';
  const st = stages();
  sheet.style.transform = `translateY(${Math.min(sheetY.value, st.closed)}px)`;
  sheet.style.visibility = sheetY.value >= st.closed - 1 ? 'hidden' : '';
  $('scrim').style.opacity = .4 * Math.max(0, Math.min(1, 1 - sheetY.value / st.half));
  $('scrim').style.pointerEvents = stage === 'full' ? 'auto' : 'none';
  if (stage === 'half' && !active.has(sheetY) && sheetY.value === st.half) fitSheet();
}

/* ---- 検討メモと実測 ---- */
const NOTES = {
  camera: ['パン・ズーム', '指した点が動かないので、拡大しても見ている場所を見失わない。', '標準のスクロールとスクロールバーを失う。現在地や全体へ戻る手段が別に要る。', '手で動かす間は即時に追従。ボタンで飛ぶときだけ繋ぐ。縦に送る間の横ぶれは止める。', () => (cam.z.target > 1000 ? zoomFit() : zoomCenter(1.6))],
  panel: ['パネル', '見ている場所を画面上で固定できる。「押し出す」は開くたびに本文ごと横へ動く。', '重ねる方式は、画面が狭いと本文の端が隠れる。', '「必要分だけ避ける」を採用。隠れないなら1pxも動かさない。', () => togglePanel('left')],
  tab: ['タブ', 'スライドは左右の位置関係が残る。ライトは中身をすぐ読める。', '位置の計測にJSが要る。スライドは離れたタブへ移ると間のページも横切る。ライトは位置関係が伝わりにくい。', '2〜5個の並んだ切り替えに。頻繁に行き来するならライト、場所を覚えてほしいならスライド。', () => { if (!open.left) togglePanel('left'); const o = ['outline', 'parts', 'help']; tabs.set(o[(o.indexOf(tabs.value) + 1) % 3]); }],
  popup: ['ポップアップ', '押したボタンから生えるので、何のメニューか迷わない。', '頻繁に使うと0.2秒でも待たされる。', '開く0.2秒、閉じる0.16秒。跳ねさせない。', () => $('add').click()],
  sheet: ['ハーフモーダル', '本文を見ながら調整でき、途中でつかんで投げられる。', '画面の下側を占有する。ドラッグ・吸着の実装量が最も多い。', '配色など、結果を見ながら選ぶ操作に。確認だけなら普通のダイアログで足りる。', () => $('toggleSheet').click()],
  accordion: ['details', '下の項目が押し下げられる様子が見え、現在地を失わない。', '高さの変化は毎フレームの再計算になる。長い中身には不向き。', '設定パネル程度の短い中身に。他の項目を自動で閉じない。', () => { if (!open.right) togglePanel('right'); document.querySelector('.acc:nth-child(3) h3 button').click(); }],
  dropdown: ['ドロップダウン', '即座に開くので、慣れた人の手が止まらない。閉じるときだけ余韻を残す。', '開く動きがない分、出どころは位置だけで伝える必要がある。', '開くのは0秒、閉じるのは0.16秒。クリックで開き、ホバーでは開かない。', () => { if (!open.right) togglePanel('right'); if (!$('pad').closest('.acc').hasAttribute('data-open')) $('pad').closest('.acc').querySelector('h3 button').click(); $('pad').click(); }],
  select: ['選択枠', '押した瞬間に枠が移り、連続で選んでも待たされない。', '離れた場所へ移ったとき、どこへ移ったかを目で追えない。', '頻繁に使うので即時にする。「やりすぎ」に切り替えると、枠が滑る動きと比べられる。', () => { const a = all(); select(a[(a.indexOf(selected) + 1) % a.length]); reveal(selected); }],
  sort: ['並べ替え', '落とす前に結果が見える。入れ替わった相手も見失わない。', 'ブロックが多いと計測が重くなる。', 'ドラッグと↑↓ボタンの両方を用意する。', () => (selected.nextElementSibling ? $('down') : $('up')).click()],
  undo: ['削除と復元', '確認ダイアログで手を止めず、間違えても戻せる。', '元に戻せる処理に限る。通知を見逃すことがある。', '確認の代わりに「元に戻す」。公開など戻せない操作には使わない。', () => $('del').click()],
};
let noteKey = null, probe = 0;
for (const [k, [name]] of Object.entries(NOTES)) { const c = el(`<button data-key="${k}">${name}</button>`); c.onclick = () => showNote(k); $('chips').append(c); }
function showNote(k) {
  if (k === noteKey) return; noteKey = k;
  const [, good, bad, use, run] = NOTES[k];
  for (const c of $('chips').children) c.classList.toggle('on', c.dataset.key === k);
  $('noteBody').innerHTML = `<button class="run">試す</button><div><b>効果</b>${good}</div><div><b>代償</b>${bad}</div><div><b>使い方の案</b>${use}</div><div><b>実測</b><output id="out">操作すると表示します</output></div>`;
  $('noteBody').querySelector('.run').onclick = run;
}
function note(k) { showNote(k); measure(); }
// 操作の直前に選んでいたブロックが、画面上で最大何px動いたか
function measure() {
  const id = ++probe, b = selected, a = b.getBoundingClientRect(), t0 = performance.now(), h = b.offsetHeight;
  let far = 0, slowest = 0, prev = null, wrapped = false;
  requestAnimationFrame(function f(now) {
    if (id !== probe) return;
    if (prev !== null) slowest = Math.max(slowest, now - prev); prev = now;
    if (b.isConnected) { const r = b.getBoundingClientRect(); far = Math.max(far, Math.hypot(r.left - a.left, r.top - a.top)); wrapped ||= b.offsetHeight !== h; }
    if (now - t0 < 900 * settings.slow) return requestAnimationFrame(f);
    $('out').innerHTML = `本文の移動 ${Math.round(far)}px<br>高さの変化 ${wrapped ? 'あり' : 'なし'}<br>最長フレーム ${Math.round(slowest)}ms`;
  });
}

/* ---- 起動 ---- */
blocks.append(...['hero', 'text', 'cards', 'hours'].map(makeBlock));
theme('港'); selected = blocks.children[1];
$('toggleLeft').onclick = () => togglePanel('left'); $('toggleRight').onclick = () => togglePanel('right');
// 文字入力中に押しても、入力位置を失わない
for (const id of ['toggleLeft', 'toggleRight', 'toggleSheet']) $(id).addEventListener('mousedown', (e) => e.preventDefault());
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const modeSeg = segmented($('modeSeg'), calm.matches ? 'off' : 'fluid', (v) => { settings.mode = body.dataset.mode = v; });
calm.onchange = () => modeSeg.set(calm.matches ? 'off' : 'fluid');
segmented($('panelSeg'), 'avoid', (v) => { settings.panel = v; layout(); });
segmented($('tabSeg'), 'light', (v, dir) => { settings.tab = v; if (dir) showNote('tab'); });
segmented($('slowSeg'), '1', (v) => { settings.slow = +v; body.style.setProperty('--slow', v); });
tabs = segmented($('tabs'), 'outline', (v, dir) => { if (dir) note('tab'); showTab(v, dir); });
outline();
align = segmented($('alignSeg'), 'left', (v) => { selected.style.textAlign = v; });
syncInspector(); toast(false); showNote('panel'); setStage('closed'); sheetY.jump(stages().closed); pan.jump(avoidance());
new ResizeObserver(() => {
  const follow = (s, v) => (active.has(s) ? s.to(v) : s.jump(v)); // 動作中なら飛ばさず行き先だけ変える
  follow(pan, settings.panel === 'avoid' ? avoidance() : 0); follow(sheetY, stages()[stage]);
}).observe(editor);
new ResizeObserver(wake).observe(blocks);
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (pop) closePop(true); else if (stage !== 'closed') { setStage('closed'); $('toggleSheet').focus(); } });

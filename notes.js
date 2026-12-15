const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };
const STEP = 1 / 120, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const OLD = 'var(--old)', MID = 'var(--mid)', NEW = 'var(--new)';

// 固定刻みで実時間どおりに再生する。画面の更新頻度が違っても測定値は変わらない
function play(seconds, step, draw) {
  return new Promise((done) => {
    let n = 0, start = null; const total = Math.round(seconds / STEP);
    requestAnimationFrame(function frame(now) {
      start ??= now;
      for (const until = Math.min(total, Math.floor((now - start) / 1000 / STEP)); n < until; n++) step(n * STEP, n);
      draw?.(); n < total ? requestAnimationFrame(frame) : done();
    });
  });
}

const tests = [];
function experiment({ title, kind, problem, idea, cost, use, variants, metrics, mount }) {
  const s = el(`<section><div><div class="kind">${kind}</div><h2>${title}</h2><dl><dt>問題</dt><dd>${problem}</dd><dt>仮説</dt><dd>${idea}</dd><dt>代償</dt><dd>${cost}</dd><dt>適用先</dt><dd>${use}</dd></dl></div>
    <div><div class="ctl"><button class="measure">同じ入力で測る</button></div><div class="demo"></div>
    <table><thead><tr><th>方式</th>${metrics.map((m) => `<th>${m}</th>`).join('')}</tr></thead><tbody>${variants.map(([n, c]) => `<tr style="--c:${c}"><th>${n}</th>${metrics.map(() => '<td>未測定</td>').join('')}</tr>`).join('')}</tbody></table></div></section>`);
  document.getElementById('main').append(s);
  const report = (i, ...values) => values.forEach((v, j) => { s.querySelectorAll('tbody tr')[i].cells[j + 1].textContent = v; });
  const columns = (cls, inner = '') => {
    const vs = el(`<div class="vs" style="--n:${variants.length}"></div>`);
    vs.append(...variants.map(([n, c]) => el(`<div class="v" style="--c:${c}"><h3>${n}</h3><div class="stage ${cls}">${inner}</div></div>`)));
    s.querySelector('.demo').append(vs); return [...vs.querySelectorAll('.stage')];
  };
  const auto = mount({ demo: s.querySelector('.demo'), ctl: s.querySelector('.ctl'), report, columns });
  const button = s.querySelector('.measure');
  const run = async () => { button.disabled = true; try { await auto(); } finally { button.disabled = false; } };
  button.onclick = run; tests.push(run);
}
const relative = (e, node) => { const r = node.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }; };

/* 1 ---------------------------------------------------------------- */
experiment({
  title: '動いている途中で、向きを変える', kind: '時間の連続性',
  problem: '動き終わるまで次の操作が効かない。効いても、向きが変わる瞬間にカクつく。',
  idea: '位置だけでなく速度も引き継げば、途中で何度変えても途切れない。',
  cost: 'CSSだけでは速度を引き継げず、JSのばねが要る。勢いの分だけ、反対向きに動き出すのが遅れる。', use: 'パネル開閉、ズーム、並べ替え',
  variants: [['終わるまで待つ', OLD], ['位置だけ引き継ぐ', MID], ['位置と速度を引き継ぐ', NEW]],
  metrics: ['無視された操作', '向きを変えた瞬間の速度の飛び'],
  mount({ demo, ctl, report }) {
    const W = 500, D = .5, ease = (p) => 1 - (1 - p) ** 5, slope = (p) => 5 * (1 - p) ** 4;
    const tween = (blocking) => ({
      reset() { Object.assign(this, { x: 0, v: 0, from: 0, to: 0, t: D }); },
      flip(to) { if (blocking && this.t < D) return false; this.from = this.x; this.to = to ?? (this.to ? 0 : W); this.t = 0; this.v = (this.to - this.from) * slope(0) / D; },
      step() { this.t = Math.min(D, this.t + STEP); const p = this.t / D; this.x = this.from + (this.to - this.from) * ease(p); this.v = (this.to - this.from) * slope(p) / D; },
    });
    const spring = {
      reset() { Object.assign(this, { x: 0, v: 0, to: 0 }); }, flip() { this.to = this.to ? 0 : W; },
      step() { for (let i = 0; i < 4; i++) { const h = STEP / 4; this.v += ((this.to - this.x) * 340.8 - this.v * 36.9) * h; this.x += this.v * h; } },
    };
    const models = [tween(true), tween(false), spring], colors = ['#c2452d', '#a87400', '#1f5eff'];
    const balls = colors.map((c) => { const t = el(`<div class="stage track" style="--c:${c}"><i></i></div>`); demo.append(t); return t.firstChild; });
    const chart = el('<canvas role="img" aria-label="3方式の位置の変化。横が時間、縦が位置"></canvas>'); demo.append(chart);
    let trace, marks, stats, playing = false, clock;
    const reset = () => { models.forEach((m) => m.reset()); trace = [[], [], []]; marks = []; stats = models.map(() => ({ lost: 0, jump: 0 })); clock = 0; };
    const flip = () => {
      marks.push(clock);
      models.forEach((m, i) => { const before = m.v, moving = Math.abs(before) > 5; if (m.flip() === false) stats[i].lost++; else if (moving) stats[i].jump = Math.max(stats[i].jump, Math.abs(m.v - before)); });
    };
    const step = () => { clock += STEP; models.forEach((m, i) => { m.step(); trace[i].push(m.x); }); };
    const draw = () => {
      balls.forEach((b, i) => { b.style.transform = `translateX(${models[i].x / W * (b.parentNode.clientWidth - 32)}px)`; });
      const w = chart.width = chart.clientWidth * 2, h = chart.height = 300, g = chart.getContext('2d'), n = Math.max(240, trace[0].length), X = (i) => i / n * w;
      g.strokeStyle = '#b9c4c0'; g.lineWidth = 2; for (const m of marks) { g.beginPath(); g.moveTo(X(m / STEP), 0); g.lineTo(X(m / STEP), h); g.stroke(); }
      g.lineWidth = 5; trace.forEach((t, j) => { g.strokeStyle = colors[j]; g.beginPath(); t.forEach((x, i) => g.lineTo(X(i), h - 16 - x / W * (h - 32))); g.stroke(); });
    };
    const show = () => stats.forEach((s, i) => report(i, `${s.lost} / ${marks.length}回`, `${Math.round(s.jump).toLocaleString()} px/秒`));
    const b = el('<button class="sub">反対へ動かす（連打してみる）</button>'); ctl.append(b);
    let left = 0;
    b.onclick = async () => {
      if (playing === 'auto') return;
      if (!playing) reset();
      flip(); show(); left = 1.2; if (playing) return;
      playing = 'hand'; while (left > 0) { left -= .1; await play(.1, step, draw); } playing = false;
    };
    reset(); draw();
    return async () => {
      while (playing) await wait(50);
      playing = 'auto'; reset(); const at = [0, 12, 24, 36, 48]; // 0.1秒おきに5回
      await play(2, (t, n) => { if (at.includes(n)) flip(); step(); }, draw); show(); playing = false;
    };
  },
});

/* 2 ---------------------------------------------------------------- */
experiment({
  title: '見ている場所を中心に拡大する', kind: '空間の連続性',
  problem: '拡大したら見ていたものが画面の外へ飛び、探し直すことになる。',
  idea: '指している点を固定して拡大縮小すれば、探し直しがなくなる。',
  cost: '戻したときに表示位置が元とずれることがある。全体表示に戻る手段も要る。', use: 'キャンバス、画像、タイムライン',
  variants: [['画面の中央を基準', OLD], ['指した点を基準', NEW]], metrics: ['指した点が動いた距離', '画面の中に残ったか'],
  mount({ ctl, report, columns }) {
    const views = columns('zoom', '<div class="world"></div><div class="ring" hidden></div>').map((node, i) => {
      const world = node.firstChild;
      for (let k = 0; k < 15; k++) world.append(el(`<span style="left:${3 + k % 5 * 19.5}%;top:${6 + (k / 5 | 0) * 31}%">${k + 1}</span>`));
      const pin = el('<div class="pin" hidden></div>'); world.append(pin);
      return { node, world, pin, ring: node.lastChild, s: 1, x: 0, y: 0, fromPoint: i === 1 };
    });
    const apply = (v) => { v.world.style.transform = `translate(${v.x}px,${v.y}px) scale(${v.s})`; };
    const reset = () => views.forEach((v) => { Object.assign(v, { s: 1, x: 0, y: 0 }); v.pin.hidden = v.ring.hidden = true; apply(v); });
    let run = 0;
    async function zoom(p, factor) {
      const id = ++run;
      views.forEach((v, i) => {
        const w = v.node.clientWidth, h = v.node.clientHeight, px = p.x * w, py = p.y * h;
        const s = Math.max(1, Math.min(8, v.s * factor)), k = s / v.s;
        v.pin.hidden = v.ring.hidden = false;
        v.pin.style.left = (px - v.x) / v.s + 'px'; v.pin.style.top = (py - v.y) / v.s + 'px';
        v.ring.style.left = px + 'px'; v.ring.style.top = py + 'px';
        const ax = v.fromPoint ? px : w / 2, ay = v.fromPoint ? py : h / 2;
        v.x = ax - (ax - v.x) * k; v.y = ay - (ay - v.y) * k; v.s = s; apply(v);
      });
      await wait(420); if (id !== run) return;
      views.forEach((v, i) => {
        const a = v.pin.getBoundingClientRect(), b = v.node.getBoundingClientRect();
        const x = a.left - b.left - v.node.clientLeft, y = a.top - b.top - v.node.clientTop;
        report(i, Math.round(Math.hypot(x - p.x * v.node.clientWidth, y - p.y * v.node.clientHeight)) + 'px', x >= 0 && y >= 0 && x <= b.width && y <= b.height ? '残った' : '外へ出た');
      });
    }
    views.forEach((v) => { v.node.onclick = (e) => zoom(relative(e, v.node), e.shiftKey ? .5 : 2); });
    const b = el('<button class="sub">全体に戻す</button>'); b.onclick = reset; ctl.append(b, el('<span class="kind">クリックで拡大、Shift＋クリックで縮小</span>'));
    return async () => { reset(); await wait(400); await zoom({ x: .8, y: .25 }, 2); };
  },
});

/* 3 ---------------------------------------------------------------- */
experiment({
  title: '手の動きに、遅れずついてくる', kind: '操作の連続性',
  problem: '反応が遅れると、対象を直接つかんでいる感じが消える。',
  idea: '遅れをなくすのが最善。なくせない分は、動きを予測して補える。',
  cost: '予測は、急に向きを変えると行きすぎる。', use: 'ドラッグ、描画、共同編集のカーソル',
  variants: [['遅れあり', OLD], ['遅れあり＋予測', MID], ['遅れなし', NEW]], metrics: ['手元とのずれ（平均）', 'ずれ（最大）'],
  mount({ ctl, report, columns }) {
    let delay = .1, log = [], stats, auto = false;
    const pads = columns('pad', '<i></i><b></b>');
    const at = (t) => { let i = log.length - 1; while (i > 0 && log[i].t > t) i--; return log[i]; };
    const guess = (t) => { const a = at(t - delay), b = at(t - delay - .03), dt = a.t - b.t, k = dt > 0 ? delay / dt : 0; return { x: a.x + (a.x - b.x) * k, y: a.y + (a.y - b.y) * k }; };
    const shown = (t) => [at(t - delay), guess(t), log.at(-1)];
    const reset = () => { log = []; stats = pads.map(() => ({ sum: 0, n: 0, max: 0 })); };
    const observe = (t) => { const p = log.at(-1); shown(t).forEach((q, i) => { const d = Math.hypot((p.x - q.x) * pads[i].clientWidth, (p.y - q.y) * pads[i].clientHeight), s = stats[i]; s.sum += d; s.n++; s.max = Math.max(s.max, d); }); };
    const put = (n, p, pad) => { n.style.transform = `translate(${p.x * pad.clientWidth}px,${p.y * pad.clientHeight}px)`; };
    const draw = (t) => shown(t).forEach((q, i) => { put(pads[i].firstChild, q, pads[i]); put(pads[i].lastChild, log.at(-1), pads[i]); });
    const show = () => stats.forEach((s, i) => report(i, Math.round(s.sum / Math.max(1, s.n)) + 'px', Math.round(s.max) + 'px'));
    let until = 0;
    const follow = () => { const t = performance.now() / 1000; if (auto) return until = 0; log.push({ ...log.at(-1), t }); observe(t); draw(t); show(); t < until ? requestAnimationFrame(follow) : until = 0; };
    pads.forEach((pad) => pad.addEventListener('pointermove', (e) => {
      if (auto) return; const t = performance.now() / 1000, idle = !until;
      if (idle) reset();
      log.push({ ...relative(e, pad), t }); if (log.length > 2000) log.splice(0, 1000);
      until = t + .5; if (idle) requestAnimationFrame(follow);
    }));
    const set = [50, 100, 200].map((ms) => { const b = el(`<button class="sub" aria-pressed="${ms === 100}">${ms}ms</button>`); b.onclick = () => { delay = ms / 1000; set.forEach((x) => x.setAttribute('aria-pressed', x === b)); }; return b; });
    ctl.append(el('<span class="kind">遅れ</span>'), ...set, el('<span class="kind">枠の中でポインタを動かす。黒い点が手元</span>'));
    reset(); log.push({ x: .5, y: .5, t: 0 }); draw(0);
    return async () => {
      auto = true; reset(); let now = 0;
      const tri = (t) => 1 - 4 * Math.abs((t % 1) - .5);
      await play(3.6, (t) => { now = t; log.push({ t, x: .5 + .36 * tri(t / 1.2), y: .5 + .3 * Math.sin(t * 2) }); if (t > .3) observe(t); }, () => log.length && draw(now));
      show(); auto = false;
    };
  },
});

/* 4 ---------------------------------------------------------------- */
experiment({
  title: '寄り道しても、元の場所に戻れる', kind: '文脈の連続性',
  problem: '別のページを見て戻ると先頭に戻され、選択も消えている。',
  idea: 'ページごとに表示位置と選択を覚えておけば、続きから始められる。',
  cost: '覚えた項目が、戻る前に消えている場合の扱いを決める必要がある。', use: 'タブ、ページ切り替え、設定パネル',
  variants: [['毎回はじめから', OLD], ['位置と選択を覚える', NEW]], metrics: ['戻ったときの位置のずれ', '選択', 'やり直す操作'],
  mount({ report, columns }) {
    const views = columns('list').map((node, i) => {
      const tabs = el('<div class="tabs"></div>'), state = { 表紙: { top: 0, pick: null }, 記事: { top: 0, pick: null } };
      let page = '表紙'; node.before(tabs);
      const render = () => {
        node.replaceChildren(...Array.from({ length: 30 }, (_, k) => { const b = el(`<button>${page}の部品 ${k + 1}</button>`); b.classList.toggle('on', state[page].pick === k); b.onclick = () => view.pick(k); return b; }));
        for (const t of tabs.children) t.setAttribute('aria-selected', t.textContent === page);
      };
      const view = {
        node, pick(k) { state[page].pick = k; [...node.children].forEach((b, j) => b.classList.toggle('on', j === k)); },
        go(next) {
          if (next === page) return;
          state[page].top = node.scrollTop; page = next; const was = { ...state[page] };
          if (i === 0) state[page] = { top: 0, pick: null };
          render(); node.scrollTop = state[page].top;
          const off = Math.abs(node.scrollTop - was.top), lost = was.pick !== null && state[page].pick === null;
          if (was.top || was.pick !== null) report(i, Math.round(off) + 'px', was.pick === null ? '選択なし' : lost ? '消えた' : '残った', (off > 1) + lost + '回');
        },
      };
      for (const n of Object.keys(state)) { const t = el(`<button class="sub">${n}</button>`); t.onclick = () => view.go(n); tabs.append(t); }
      render(); return view;
    });
    const both = (f) => views.forEach(f);
    return async () => {
      both((v) => { v.go('表紙'); v.node.scrollTop = 520; v.pick(16); }); await wait(700);
      both((v) => v.go('記事')); await wait(700); both((v) => v.go('表紙'));
    };
  },
});

/* 5 ---------------------------------------------------------------- */
experiment({
  title: '境目で、表示をちらつかせない', kind: '注意の連続性',
  problem: '境目の近くで手が少し揺れるだけで、表示が何度も切り替わって目を奪われる。',
  idea: '切り替わる位置と戻る位置をずらせば、揺れを無視できる（ヒステリシス）。',
  cost: 'ずらした幅の分だけ、切り替わりが遅れる。', use: 'ドロップ先の判定、吸着、幅による表示の切り替え',
  variants: [['境目は1本', OLD], ['入る線と戻る線を分ける', NEW]], metrics: ['切り替わった回数', '余分に動かす距離'],
  mount({ ctl, report, columns }) {
    const BAND = .06, stages = columns('edge', '<div class="on">左に置く</div><div>右に置く</div><b style="left:25%"></b>');
    let side, count, auto = false;
    const reset = (x) => { side = [x > .5, x > .5]; count = [0, 0]; };
    const move = (x) => {
      const next = [x > .5, side[1] ? x > .5 - BAND : x > .5 + BAND];
      next.forEach((s, i) => { if (s !== side[i]) count[i]++; }); side = next;
      stages.forEach((n, i) => { n.children[0].classList.toggle('on', !side[i]); n.children[1].classList.toggle('on', side[i]); n.lastChild.style.left = x * 100 + '%'; });
    };
    const show = () => count.forEach((c, i) => report(i, c + '回', i ? Math.round(BAND * stages[i].clientWidth) + 'px' : '0px'));
    stages.forEach((n) => { n.onpointerenter = (e) => { if (!auto) { reset(relative(e, n).x); } }; n.onpointermove = (e) => { if (!auto) { move(relative(e, n).x); show(); } }; });
    ctl.append(el('<span class="kind">枠の中央あたりで、ポインタを小刻みに動かす</span>'));
    reset(.25);
    return async () => {
      auto = true; reset(.35);
      await play(3, (t) => move(.35 + .1 * t + .02 * Math.sin(t * 50) + .012 * Math.sin(t * 83)));
      show(); auto = false;
    };
  },
});

/* 6 ---------------------------------------------------------------- */
experiment({
  title: '1回の操作は、1回で戻せる', kind: '試行錯誤の連続性',
  problem: 'スライダーを1回動かしただけなのに、戻すには何十回も押すことになる。',
  idea: 'つかんでから離すまでを1つの履歴にすれば、気軽に試せる。',
  cost: '途中の値には戻れない。どこからどこまでを1回とするかを、操作ごとに決める必要がある。', use: '色、余白、ドラッグ移動、文字入力',
  variants: [['値が変わるたびに記録', OLD], ['1回の操作をまとめて記録', NEW]], metrics: ['増えた履歴', '元に戻すまで'],
  mount({ ctl, report, columns }) {
    const range = el('<input type="range" min="0" max="55" value="6" aria-label="角の丸み">'); ctl.append(el('<span class="kind">角の丸み</span>'), range);
    const views = columns('undo', '<div class="box"></div><div class="hist"></div>').map((node) => {
      const v = { node, value: 6, history: [] }, b = el('<button class="sub">元に戻す</button>');
      b.style.marginTop = '8px'; v.button = b; node.after(b);
      v.draw = () => { node.firstChild.style.borderRadius = v.value + 'px'; node.lastChild.replaceChildren(...v.history.map(() => el('<i></i>'))); b.disabled = !v.history.length; };
      v.undo = () => { v.value = v.history.pop(); v.draw(); }; b.onclick = v.undo; v.draw(); return v;
    });
    let base = null;
    const input = (value) => {
      base ??= views.map((v) => ({ value: v.value, size: v.history.length }));
      views.forEach((v, i) => { if (i === 0 || v.history.length === base[1].size) v.history.push(v.value); v.value = value; v.draw(); });
    };
    const commit = () => { if (!base) return; views.forEach((v, i) => { const n = v.history.length - base[i].size; report(i, n + '件', n + '回押す'); }); base = null; };
    range.oninput = () => input(+range.value); range.onchange = commit;
    return async () => {
      views.forEach((v) => { v.value = 6; v.history = []; v.draw(); }); base = null;
      await play(1, (t, n) => { if (n % 5 === 0) { range.value = 8 + n / 5 * 2; input(+range.value); } });
      commit(); await wait(300);
      for (const [i, v] of views.entries()) { let n = 0; const size = v.history.length; while (v.value !== 6) { v.undo(); n++; await wait(40); } report(i, size + '件', n + '回押す'); }
      range.value = 6;
    };
  },
});

/* 7 ---------------------------------------------------------------- */
experiment({
  title: '何度も繰り返す操作は、動きを減らす', kind: '即時性',
  problem: '1回なら心地よい動きも、繰り返すと待ち時間になる。',
  idea: '頻繁な操作は即時にし、動きは変化を見失いやすい操作に使う。',
  cost: '即時だと、どちらから来たかは伝わらない。', use: 'タブ、選択、文字入力',
  variants: [['即時', NEW], ['150ms', MID], ['450ms', OLD]], metrics: ['10回で動いている時間', 'あなたの1回あたり', '押し間違い'],
  mount({ demo, ctl, report }) {
    const TIMES = [0, 150, 450], COUNT = 10;
    const stage = el('<div class="stage flash"><p>「自分で測る」を押すと始まります</p></div>'), keys = el('<div class="keys"></div>');
    const start = el('<button class="sub">自分で測る（30回）</button>'), hint = el('<span class="kind">出てきた数字を、できるだけ速く押す。キーボードの1〜4でも可</span>');
    ctl.append(start, hint); demo.append(stage, keys);
    let digit = 0, answer = null, busy = false;
    // 次のページが右から入る。動いている途中でも答えられる
    function show(ms) {
      let next; do next = 1 + Math.floor(Math.random() * 4); while (next === digit);
      digit = next;
      const old = stage.lastElementChild, page = el(`<p class="digit">${next}</p>`), o = { duration: ms, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' };
      while (stage.children.length > 1) stage.firstElementChild.remove();
      stage.append(page);
      if (!ms) { old.remove(); return Promise.resolve(); }
      old.animate({ transform: ['none', 'translateX(-100%)'] }, o).finished.then(() => old.remove(), () => {});
      return page.animate({ transform: ['translateX(100%)', 'none'] }, o).finished;
    }
    const press = (n) => answer?.(n);
    for (let n = 1; n <= 4; n++) { const b = el(`<button class="sub">${n}</button>`); b.onpointerdown = () => press(n); b.onclick = (e) => { if (e.detail === 0) press(n); }; keys.append(b); }
    addEventListener('keydown', (e) => { if (answer && !e.repeat && '1234'.includes(e.key)) { e.preventDefault(); press(+e.key); } });
    const message = (t) => { const p = el('<p></p>'); p.textContent = t; stage.replaceChildren(p); digit = 0; };
    start.onclick = async () => {
      if (busy) return; busy = start.disabled = true;
      const order = [0, 1, 2].sort(() => Math.random() - .5);
      for (const [k, i] of order.entries()) {
        message(`${k + 1}つ目 / 3`); await wait(1200);
        const times = []; let misses = 0;
        for (let n = 0; n <= COUNT; n++) { // 最初の1回は慣らしなので数えない
          const t = performance.now(); show(TIMES[i]).catch(() => {});
          await new Promise((ok) => { answer = (a) => { if (a === digit) ok(); else if (n) misses++; }; });
          if (n) times.push(performance.now() - t);
        }
        answer = null; times.sort((a, b) => a - b);
        const cells = document.querySelectorAll('section')[6].querySelectorAll('tbody tr')[i].cells;
        cells[2].textContent = Math.round((times[4] + times[5]) / 2) + 'ms'; cells[3].textContent = misses + '回';
      }
      message('終わりました。表を見比べてください'); busy = start.disabled = false;
    };
    return async () => {
      if (busy) return; busy = start.disabled = true;
      for (const [i, ms] of TIMES.entries()) {
        let total = 0; message('');
        for (let n = 0; n < COUNT; n++) { const t = performance.now(); await show(ms); if (ms) total += performance.now() - t; await wait(60); }
        report(i, (total / 1000).toFixed(1) + '秒');
      }
      message('「自分で測る」を押すと始まります'); busy = start.disabled = false;
    };
  },
});

/* 8 ---------------------------------------------------------------- */
experiment({
  title: '動かなくてよいものは、動かさない', kind: '安定性',
  problem: '桁数や保存表示が変わるたびに、隣のボタンや本文まで動く。',
  idea: '変わりうる分の場所を先に確保すれば、周りは静止したままになる。',
  cost: '使っていない間も余白が残る。最大の桁数や長さを決めておく必要がある。', use: 'ツールバー、数値欄、保存状態、画像の読み込み',
  variants: [['中身に合わせて伸び縮み', OLD], ['場所を確保しておく', NEW]], metrics: ['ボタンと本文が動いた回数', '最大で動いた距離'],
  mount({ ctl, report, columns }) {
    const range = el('<input type="range" min="1" max="1400" value="90" aria-label="幅">'); ctl.append(el('<span class="kind">幅</span>'), range);
    const views = columns('calm', '<div class="tool"><span class="num"></span><span class="save"></span><button class="sub" tabindex="-1">公開</button></div><div class="photo"></div><p>ここを読んでいる途中です。</p>').map((node, i) => {
      node.classList.toggle('fixed', i === 1);
      return { node, marks: [node.querySelector('button'), node.querySelector('p')] };
    });
    let stats;
    const places = (v) => { const r = v.node.getBoundingClientRect(); return v.marks.map((m) => { const q = m.getBoundingClientRect(); return [q.left - r.left, q.top - r.top]; }); };
    const reset = () => { stats = views.map((v) => ({ n: 0, max: 0, first: places(v), last: places(v) })); };
    const change = (f) => {
      views.forEach((v, i) => {
        f(v.node); const now = places(v), s = stats?.[i]; if (!s) return;
        const d = (a, b) => Math.max(...a.map((p, j) => Math.hypot(p[0] - b[j][0], p[1] - b[j][1])));
        if (d(now, s.last) > .5) s.n++; s.max = Math.max(s.max, d(now, s.first)); s.last = now;
        report(i, s.n + '回', Math.round(s.max) + 'px');
      });
    };
    const width = (n) => change((v) => { v.querySelector('.num').textContent = `幅 ${n}px`; });
    const save = (t) => change((v) => { v.querySelector('.save').textContent = t; });
    const photo = (on) => change((v) => v.querySelector('.photo').classList.toggle('loaded', on));
    let timer;
    range.oninput = () => { width(range.value); save('保存中…'); clearTimeout(timer); timer = setTimeout(() => save('保存済み'), 500); };
    const load = el('<button class="sub">画像の読み込みを切り替える</button>'); let on = false; load.onclick = () => photo(on = !on); ctl.append(load);
    width(90); reset();
    return async () => {
      clearTimeout(timer); stats = null; width(90); save(''); photo(false); reset();
      for (const n of [94, 98, 102, 106, 400, 980, 1004, 1020]) { width(n); range.value = n; await wait(120); }
      save('保存中…'); await wait(400); photo(on = true); await wait(400); save('保存済み'); await wait(400); save('');
    };
  },
});

document.getElementById('runAll').onclick = async (e) => {
  e.target.disabled = true;
  for (const [i, run] of tests.entries()) { document.querySelectorAll('section')[i].scrollIntoView({ block: 'center' }); await run(); await wait(500); }
  e.target.disabled = false;
};
